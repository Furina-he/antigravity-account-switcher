'use strict';

/**
 * Antigravity Account Switcher — 轻量级桌面端更新自动恢复模块 (meter-guard.js)
 *
 * 设计原则：
 * - 安装/更新插件时默认自动开启（可随时在设置页或 CLI 关闭，零常驻内存占用；若用户手动关闭过，后续更新尊重关闭状态）。
 * - 双重轻量触发：
 *   1) 客户端退出钩子（will-quit → --post-quit）：Antigravity 退出触发官方更新器覆盖 app.asar 后，短时守望 30~90 秒即可立即捕获并重装；
 *   2) 系统级轻量定时兜底（每 10 分钟，零常驻内存）：补丁完好时约 15ms 直接退出，零网络请求、近零磁盘写入。
 * - 检测到官方客户端升级覆盖 app.asar 后：
 *   1) 若文件未锁定且 1.5 秒防抖内大小/mtime 稳定，立即从 guard/runtime 静默重装；
 *   2) 若客户端正运行导致文件锁定，单实例静默等待至客户端退出释放文件锁后 ~2 秒内自动重装（绝不强杀客户端）。
 * - 卸载插件（restore / 一键卸载）时自动停用并注销系统定时任务，防止卸载后被自动装回。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const { getStateDir, findAsarPath, isIsolatedTestPath } = require('./asar-engine');
const { inspectDiskModules, invalidateDiskModulesCache } = require('./modules-config');
const { safeWriteJsonSync } = require('./meter-storage');
const { resolveSystemNodeBinary, REQUIRED_PACKAGE_FILES } = require('./meter-maintenance');
const { resolveAntigravityExecutable } = require('./meter-proxy');

const WINDOWS_TASK_NAME = 'AntigravityAccountSwitcherGuard';
const MACOS_AGENT_LABEL = 'com.antigravity.account-switcher.guard';
const CHECK_INTERVAL_MINUTES = 10;

const GUARD_SYNC_FILES = Array.from(new Set([
  ...REQUIRED_PACKAGE_FILES,
  'meter-guard.js',
  'package.json'
]));

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function getGuardPaths(stateDir = getStateDir()) {
  const guardDir = path.join(stateDir, 'guard');
  return {
    stateDir,
    guardDir,
    runtimeDir: path.join(guardDir, 'runtime'),
    stateFile: path.join(guardDir, 'guard-state.json'),
    lockFile: path.join(guardDir, 'guard-active.lock'),
    runnerScript: path.join(guardDir, 'guard-runner.js'),
    vbsLauncher: path.join(guardDir, 'guard-launch.vbs'),
    taskXml: path.join(guardDir, 'guard-task.xml')
  };
}

function defaultExecSync(cmd, args, opts = {}) {
  return spawnSync(cmd, args, {
    encoding: 'utf8',
    timeout: Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 8000,
    windowsHide: true
  });
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function canWriteFile(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r+');
    fs.closeSync(fd);
    return true;
  } catch {
    return false;
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isOsRegistrationAllowed(options = {}) {
  if (typeof options.execFn === 'function') return true;
  const inTest = process.env.AG_METER_TEST_MODE === '1' || process.env.NODE_ENV === 'test';
  if (inTest && options.allowRealOsInTest !== true) {
    return false;
  }
  if (options.stateDir && isIsolatedTestPath(options.stateDir) && options.allowRealOsInTest !== true) {
    return false;
  }
  return true;
}

function escapeVbsString(str) {
  return String(str || '').replace(/"/g, '""');
}

function buildWindowsSilentVbs(nodeBin, runnerScript, stateDir) {
  const cmd = `"${nodeBin}" "${runnerScript}" --once`;
  return [
    'Option Explicit',
    'Dim shell, env',
    'Set shell = CreateObject("WScript.Shell")',
    'Set env = shell.Environment("Process")',
    `env("AG_METER_STATE_DIR") = "${escapeVbsString(stateDir)}"`,
    `shell.Run "${escapeVbsString(cmd)}", 0, False`,
    ''
  ].join('\r\n');
}

function buildWindowsTaskXml(wscriptBin, vbsLauncher) {
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Antigravity Account Switcher lightweight post-update auto-recovery</Description>
  </RegistrationInfo>
  <Triggers>
    <TimeTrigger>
      <Repetition>
        <Interval>PT${CHECK_INTERVAL_MINUTES}M</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>2025-01-01T00:00:00</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
  </Triggers>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>true</Hidden>
    <ExecutionTimeLimit>PT15M</ExecutionTimeLimit>
    <Priority>7</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${esc(wscriptBin)}</Command>
      <Arguments>//B &quot;${esc(vbsLauncher)}&quot;</Arguments>
    </Exec>
  </Actions>
</Task>
`;
}

function buildMacOsLaunchAgentPlist(nodeBin, runnerScript, stateDir) {
  const esc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${MACOS_AGENT_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(nodeBin)}</string>
    <string>${esc(runnerScript)}</string>
    <string>--once</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>AG_METER_STATE_DIR</key>
    <string>${esc(stateDir)}</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>${CHECK_INTERVAL_MINUTES * 60}</integer>
</dict>
</plist>
`;
}

function buildGuardRunnerScript(runtimeDir, stateDir) {
  return `'use strict';
process.noAsar = true;
const { runGuardOnce, runPostQuitWatch } = require(${JSON.stringify(path.join(runtimeDir, 'meter-guard.js'))});
const isPostQuit = process.argv.includes('--post-quit');
const opts = {
  stateDir: ${JSON.stringify(stateDir)},
  runtimeDir: ${JSON.stringify(runtimeDir)},
  waitOnLockMs: ${Math.max(1000, (CHECK_INTERVAL_MINUTES - 1) * 60 * 1000)},
  pollIntervalMs: 1500
};
(isPostQuit ? runPostQuitWatch(opts) : runGuardOnce(opts)).catch(() => {});
`;
}

function syncGuardRuntimeSnapshot(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const candidateDirs = [
    options.sourceDir,
    installInfo?.lastUpdateSourceDir,
    installInfo?.installerDir,
    options.currentDir || __dirname
  ].filter(Boolean);

  let chosenDir = null;
  for (const dir of candidateDirs) {
    const okAll = REQUIRED_PACKAGE_FILES.every((rel) => fs.existsSync(path.join(dir, rel)))
      && fs.existsSync(path.join(dir, 'meter-guard.js'));
    if (okAll) {
      chosenDir = dir;
      break;
    }
  }
  if (!chosenDir) {
    return {
      ok: false,
      error: '未找到完整的插件源码目录（含 i18n 词库与 install.js），请先在下载目录执行一次 install.bat'
    };
  }

  fs.mkdirSync(paths.runtimeDir, { recursive: true });
  if (path.resolve(chosenDir) === path.resolve(paths.runtimeDir)) {
    fs.writeFileSync(paths.runnerScript, buildGuardRunnerScript(paths.runtimeDir, stateDir), 'utf8');
    return { ok: true, sourceDir: chosenDir, runtimeDir: paths.runtimeDir, copied: 0, alreadyInRuntime: true };
  }

  let copied = 0;
  for (const rel of GUARD_SYNC_FILES) {
    const src = path.join(chosenDir, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(paths.runtimeDir, rel);
    if (path.resolve(src) === path.resolve(dst)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    copied += 1;
  }

  fs.writeFileSync(paths.runnerScript, buildGuardRunnerScript(paths.runtimeDir, stateDir), 'utf8');
  return { ok: true, sourceDir: chosenDir, runtimeDir: paths.runtimeDir, copied };
}

function getScheduledTaskStatus(options = {}) {
  const platform = options.platform || process.platform;
  const execFn = typeof options.execFn === 'function' ? options.execFn : defaultExecSync;
  if (!isOsRegistrationAllowed(options)) {
    return { registered: false, platform, skippedInTest: true };
  }
  if (platform === 'win32') {
    try {
      const res = execFn('schtasks.exe', ['/Query', '/TN', WINDOWS_TASK_NAME], { timeoutMs: 5000 });
      return { registered: res && res.status === 0, platform, taskName: WINDOWS_TASK_NAME };
    } catch {
      return { registered: false, platform, taskName: WINDOWS_TASK_NAME };
    }
  }
  if (platform === 'darwin') {
    const plistPath = path.join(options.homeDir || os.homedir(), 'Library', 'LaunchAgents', `${MACOS_AGENT_LABEL}.plist`);
    return { registered: fs.existsSync(plistPath), platform, plistPath };
  }
  return { registered: false, platform, unsupported: true };
}

function registerOsSchedule(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  const platform = options.platform || process.platform;
  const execFn = typeof options.execFn === 'function' ? options.execFn : defaultExecSync;
  const nodeBin = resolveSystemNodeBinary(options);
  if (!nodeBin) {
    return { ok: false, error: '未检测到系统 Node.js，无法注册轻量自动恢复任务' };
  }
  fs.mkdirSync(paths.guardDir, { recursive: true });

  if (platform === 'win32') {
    const vbsText = buildWindowsSilentVbs(nodeBin, paths.runnerScript, stateDir);
    // 使用 UTF-16 LE BOM 写入 .vbs，确保中文或含空格的 Windows 用户名路径下 wscript.exe 也能正确解析
    fs.writeFileSync(paths.vbsLauncher, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(vbsText, 'utf16le')]));
    if (!isOsRegistrationAllowed(options)) {
      return { ok: true, registered: true, platform, taskName: WINDOWS_TASK_NAME, simulatedInTest: true };
    }
    const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
    const xmlText = buildWindowsTaskXml(wscript, paths.vbsLauncher);
    fs.writeFileSync(paths.taskXml, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(xmlText, 'utf16le')]));
    let res = execFn('schtasks.exe', [
      '/Create',
      '/F',
      '/TN', WINDOWS_TASK_NAME,
      '/XML', paths.taskXml
    ], { timeoutMs: 10000 });
    if (!res || res.status !== 0) {
      const tr = `"${wscript}" //B "${paths.vbsLauncher}"`;
      res = execFn('schtasks.exe', [
        '/Create',
        '/F',
        '/SC', 'MINUTE',
        '/MO', String(CHECK_INTERVAL_MINUTES),
        '/TN', WINDOWS_TASK_NAME,
        '/TR', tr
      ], { timeoutMs: 10000 });
    }
    if (!res || res.status !== 0) {
      return {
        ok: false,
        error: `注册 Windows 计划任务失败: ${(res?.stderr || res?.stdout || '').trim() || '未知错误'}`
      };
    }
    return { ok: true, registered: true, platform, taskName: WINDOWS_TASK_NAME, vbsLauncher: paths.vbsLauncher };
  }

  if (platform === 'darwin') {
    const agentsDir = path.join(options.homeDir || os.homedir(), 'Library', 'LaunchAgents');
    const plistPath = path.join(agentsDir, `${MACOS_AGENT_LABEL}.plist`);
    if (!isOsRegistrationAllowed(options)) {
      return { ok: true, registered: true, platform, plistPath, simulatedInTest: true };
    }
    fs.mkdirSync(agentsDir, { recursive: true });
    fs.writeFileSync(plistPath, buildMacOsLaunchAgentPlist(nodeBin, paths.runnerScript, stateDir), 'utf8');
    try { execFn('launchctl', ['unload', plistPath], { timeoutMs: 5000 }); } catch { }
    const res = execFn('launchctl', ['load', '-w', plistPath], { timeoutMs: 5000 });
    if (!res || res.status !== 0) {
      return { ok: false, error: `注册 macOS LaunchAgent 失败: ${(res?.stderr || '').trim() || '未知错误'}` };
    }
    return { ok: true, registered: true, platform, plistPath };
  }

  return { ok: false, error: `当前系统 (${platform}) 暂请通过 cron 定期运行 node cli.js guard:check` };
}

function unregisterOsSchedule(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  const platform = options.platform || process.platform;
  const execFn = typeof options.execFn === 'function' ? options.execFn : defaultExecSync;

  if (platform === 'win32') {
    if (isOsRegistrationAllowed(options)) {
      try {
        execFn('schtasks.exe', ['/Delete', '/TN', WINDOWS_TASK_NAME, '/F'], { timeoutMs: 8000 });
      } catch { }
    }
    try { if (fs.existsSync(paths.vbsLauncher)) fs.unlinkSync(paths.vbsLauncher); } catch { }
    try { if (fs.existsSync(paths.taskXml)) fs.unlinkSync(paths.taskXml); } catch { }
    return { ok: true, unregistered: true, platform };
  }

  if (platform === 'darwin') {
    const plistPath = path.join(options.homeDir || os.homedir(), 'Library', 'LaunchAgents', `${MACOS_AGENT_LABEL}.plist`);
    if (isOsRegistrationAllowed(options)) {
      try { execFn('launchctl', ['unload', '-w', plistPath], { timeoutMs: 5000 }); } catch { }
      try { if (fs.existsSync(plistPath)) fs.unlinkSync(plistPath); } catch { }
    }
    return { ok: true, unregistered: true, platform };
  }

  return { ok: true, unregistered: true, platform };
}

function readGuardState(stateDir = getStateDir()) {
  const paths = getGuardPaths(stateDir);
  return readJsonSafe(paths.stateFile, {
    enabled: false,
    status: 'disabled',
    intervalMinutes: CHECK_INTERVAL_MINUTES,
    lastCheckAt: null,
    lastRecoveredAt: null,
    lastError: null,
    recoverCount: 0
  });
}

function writeGuardState(stateDir, patch = {}) {
  const paths = getGuardPaths(stateDir);
  fs.mkdirSync(paths.guardDir, { recursive: true });
  const prev = readGuardState(stateDir);
  const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
  safeWriteJsonSync(paths.stateFile, next);
  return next;
}

function getGuardStatus(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  const saved = readGuardState(stateDir);
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const asarPath = options.asarPath || installInfo?.installed || findAsarPath() || null;
  const sched = getScheduledTaskStatus(options);
  const runtimeReady = fs.existsSync(path.join(paths.runtimeDir, 'install.js'))
    && fs.existsSync(path.join(paths.runtimeDir, 'meter-renderer.js'));
  const nodeBin = resolveSystemNodeBinary(options);

  let diskPatched = null;
  if (asarPath && fs.existsSync(asarPath)) {
    try {
      invalidateDiskModulesCache();
      diskPatched = Boolean(inspectDiskModules(asarPath).meterReady);
    } catch {
      diskPatched = null;
    }
  }

  return {
    ok: true,
    enabled: Boolean(saved.enabled),
    registered: Boolean(sched.registered),
    runtimeReady,
    supported: (options.platform || process.platform) === 'win32' || (options.platform || process.platform) === 'darwin',
    nodeBinAvailable: Boolean(nodeBin),
    intervalMinutes: Number(saved.intervalMinutes || CHECK_INTERVAL_MINUTES),
    status: saved.enabled ? (saved.status || 'watching') : 'disabled',
    diskPatched,
    asarPath,
    lastCheckAt: saved.lastCheckAt || null,
    lastRecoveredAt: saved.lastRecoveredAt || null,
    lastError: saved.lastError || null,
    recoverCount: Number(saved.recoverCount || 0)
  };
}

function enableAutoGuard(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const asarPath = options.asarPath || installInfo?.installed || findAsarPath();
  if (!asarPath || !fs.existsSync(asarPath)) {
    return { ok: false, error: '未检测到 Antigravity 的 app.asar，请先完成安装' };
  }

  const syncRes = syncGuardRuntimeSnapshot({ ...options, stateDir });
  if (!syncRes.ok) return syncRes;

  const regRes = registerOsSchedule({ ...options, stateDir });
  if (!regRes.ok) return regRes;

  writeGuardState(stateDir, {
    enabled: true,
    explicitlyDisabled: false,
    asarPath,
    status: 'watching',
    intervalMinutes: CHECK_INTERVAL_MINUTES,
    lastError: null
  });

  return {
    ok: true,
    enabled: true,
    registered: true,
    message: `已开启轻量自动恢复（客户端退出自动检测 + 每 ${CHECK_INTERVAL_MINUTES} 分钟定时兜底，无常驻内存占用）`,
    guard: getGuardStatus({ ...options, stateDir, asarPath })
  };
}

function disableAutoGuard(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  unregisterOsSchedule({ ...options, stateDir });

  // 如果存在正在等待文件解锁的单实例，尝试读取锁文件清理
  try {
    const lock = readJsonSafe(paths.lockFile, null);
    if (lock?.pid && lock.pid !== process.pid && isPidAlive(lock.pid)) {
      try { process.kill(lock.pid); } catch { }
    }
    if (fs.existsSync(paths.lockFile)) fs.unlinkSync(paths.lockFile);
  } catch { }

  writeGuardState(stateDir, {
    enabled: false,
    explicitlyDisabled: options.fromUninstall === true ? false : true,
    status: 'disabled',
    lastError: null
  });

  return {
    ok: true,
    enabled: false,
    registered: false,
    message: '已关闭桌面端更新自动恢复并移除定时检查任务',
    guard: getGuardStatus({ ...options, stateDir })
  };
}

function refreshGuardRuntimeIfEnabled(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const saved = readGuardState(stateDir);
  if (!saved.enabled) return { ok: true, skipped: true };
  return syncGuardRuntimeSnapshot({ ...options, stateDir });
}

function ensureAutoGuardOnInstall(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const saved = readGuardState(stateDir);
  if (saved.explicitlyDisabled === true) {
    return { ok: true, skipped: true, reason: 'explicitly_disabled' };
  }
  const platform = options.platform || process.platform;
  if (platform !== 'win32' && platform !== 'darwin') {
    return { ok: true, skipped: true, reason: 'unsupported_platform' };
  }
  if (saved.enabled === true) {
    const syncRes = syncGuardRuntimeSnapshot({ ...options, stateDir });
    if (!syncRes.ok) return syncRes;
    const sched = getScheduledTaskStatus({ ...options, stateDir });
    if (!sched.registered && isOsRegistrationAllowed({ ...options, stateDir })) {
      return registerOsSchedule({ ...options, stateDir });
    }
    return { ok: true, enabled: true, refreshed: true };
  }
  return enableAutoGuard({ ...options, stateDir });
}

function hasPendingAntigravityInstaller(options = {}) {
  try {
    if ((options.platform || process.platform) !== 'win32') return false;
    const localApp = options.localAppData || process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    const pendingDir = path.join(localApp, 'antigravity-updater', 'pending');
    if (!fs.existsSync(pendingDir)) return false;
    const files = fs.readdirSync(pendingDir);
    return files.some((f) => /\.(exe|msi|nupkg|tmp)$/i.test(f));
  } catch {
    return false;
  }
}

function hasRecentPendingMaintenance(stateDir) {
  try {
    const rec = readJsonSafe(path.join(stateDir, 'last-maintenance.json'), null);
    if (!rec || rec.pending !== true) return false;
    const ts = rec.scheduledAt ? Date.parse(rec.scheduledAt) : 0;
    return Number.isFinite(ts) && (Date.now() - ts) < 2 * 60 * 1000;
  } catch {
    return false;
  }
}

function queryRunningMainHostProcesses(exePath, options = {}) {
  if (typeof options.queryProcessesFn === 'function') {
    return options.queryProcessesFn(exePath, options) || [];
  }
  const platform = options.platform || process.platform;
  const execFn = typeof options.execFn === 'function' ? options.execFn : defaultExecSync;
  if (!exePath) return [];
  try {
    if (platform === 'win32') {
      const targetNorm = path.win32.normalize(String(exePath).trim()).toLowerCase();
      const psScript = [
        '$target = $env:AG_GUARD_HOST_EXE',
        '$procs = Get-CimInstance Win32_Process -Filter "Name = \'Antigravity.exe\'" | Where-Object {',
        '  $_.ExecutablePath -and ($_.ExecutablePath.ToLower() -eq $target) -and ($_.CommandLine -notmatch \'(^|\\s)(--type=|--import=|--eval|--print)\') -and ($_.CommandLine -notmatch \'sidecar_sdk|register_loader\')',
        '}',
        '$out = @()',
        'foreach ($p in $procs) {',
        '  $ms = 0',
        '  try { $ms = [DateTimeOffset]::new($p.CreationDate.ToUniversalTime()).ToUnixTimeMilliseconds() } catch {}',
        '  $out += [PSCustomObject]@{ pid = [int]$p.ProcessId; startedAtMs = [long]$ms }',
        '}',
        '$out | ConvertTo-Json -Compress'
      ].join('\n');
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true,
        env: { ...process.env, AG_GUARD_HOST_EXE: targetNorm }
      });
      if (!res || res.status !== 0) return [];
      const raw = String(res.stdout || '').trim();
      if (!raw || raw === 'null') return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      return list
        .filter((item) => item && Number.isInteger(Number(item.pid)) && Number(item.pid) > 0)
        .map((item) => ({ pid: Number(item.pid), startedAtMs: Number(item.startedAtMs || 0) }));
    }
    if (platform === 'darwin') {
      const res = execFn('ps', ['-ww', '-eo', 'pid=,lstart=,command='], { timeoutMs: 4000 });
      if (!res || res.status !== 0 || !res.stdout) return [];
      const out = [];
      for (const line of String(res.stdout).split('\n')) {
        const m = line.trim().match(/^(\d+)\s+([A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d+\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+)$/);
        if (!m) continue;
        const pid = Number(m[1]);
        const startedAtMs = Date.parse(m[2]);
        const cmd = m[3];
        if ((cmd === exePath || cmd.startsWith(`${exePath} `)) && !/\s(--type=|--import=|--eval|--print)/.test(cmd) && !/sidecar_sdk|register_loader/.test(cmd)) {
          out.push({ pid, startedAtMs: Number.isFinite(startedAtMs) ? startedAtMs : 0 });
        }
      }
      return out;
    }
  } catch { }
  return [];
}

function requestGracefulCloseHostProcesses(pids, options = {}) {
  if (typeof options.gracefulCloseFn === 'function') {
    return options.gracefulCloseFn(pids, options);
  }
  const platform = options.platform || process.platform;
  const execFn = typeof options.execFn === 'function' ? options.execFn : defaultExecSync;
  const validPids = (Array.isArray(pids) ? pids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!validPids.length) return false;
  try {
    if (platform === 'win32') {
      const psScript = [
        '$ids = ($env:AG_GUARD_CLOSE_PIDS -split ",") | Where-Object { $_ -match "^\\d+$" } | ForEach-Object { [int]$_ }',
        '$ok = $false',
        'foreach ($id in $ids) {',
        '  try {',
        '    $proc = Get-Process -Id $id -ErrorAction Stop',
        '    if ($proc.CloseMainWindow()) { $ok = $true }',
        '  } catch {}',
        '}',
        'if ($ok) { "closed" }'
      ].join('\n');
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], {
        encoding: 'utf8',
        timeout: 5000,
        windowsHide: true,
        env: { ...process.env, AG_GUARD_CLOSE_PIDS: validPids.join(',') }
      });
      return Boolean(res && res.status === 0 && String(res.stdout || '').trim() === 'closed');
    }
    if (platform === 'darwin') {
      const res = execFn('osascript', ['-e', 'tell application "Antigravity" to quit'], { timeoutMs: 5000 });
      return Boolean(res && res.status === 0);
    }
  } catch { }
  return false;
}

/**
 * 仅在 --post-quit 刚刚完成新版 app.asar 恢复时调用：
 * 若官方更新器抢先拉起了一个未加载插件的全新空窗口（进程启动时间晚于守望开始时间且存活 < 120s），
 * 优雅关闭该新窗口并重新拉起一次 Antigravity，让插件直接显示出来，免去手动退出再重开。
 * 严禁强杀进程，也绝不触碰任何早于本次更新的工作会话。
 */
async function relaunchFreshUpdatedHostIfNeeded(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const asarPath = options.asarPath;
  const hasMockHooks = typeof options.queryProcessesFn === 'function' || typeof options.spawnFn === 'function';
  if (options.relaunchFreshHost === false) {
    return { attempted: false, relaunched: false, reason: 'disabled_by_option' };
  }
  if (!hasMockHooks && !isOsRegistrationAllowed({ ...options, stateDir })) {
    return { attempted: false, relaunched: false, reason: 'skipped_in_test' };
  }
  const exePath = options.exePath || resolveAntigravityExecutable({ asarPath });
  if (!exePath || (!hasMockHooks && !fs.existsSync(exePath))) {
    return { attempted: false, relaunched: false, reason: 'missing_exe' };
  }
  try {
    invalidateDiskModulesCache();
    if (!asarPath || !inspectDiskModules(asarPath).meterReady) {
      return { attempted: false, relaunched: false, reason: 'not_patched' };
    }
  } catch {
    return { attempted: false, relaunched: false, reason: 'inspect_failed' };
  }

  const procs = queryRunningMainHostProcesses(exePath, options);
  if (!procs.length) {
    return { attempted: false, relaunched: false, reason: 'host_not_running' };
  }

  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const watchStartedAtMs = Number(options.watchStartedAtMs || 0);
  const maxFreshAgeMs = Number(options.maxFreshAgeMs) > 0 ? Number(options.maxFreshAgeMs) : 120000;
  const minStartBoundary = watchStartedAtMs > 0 ? (watchStartedAtMs - 5000) : (nowMs - maxFreshAgeMs);

  const allFresh = procs.every((p) => (
    Number.isFinite(p.startedAtMs) &&
    p.startedAtMs > 0 &&
    p.startedAtMs >= minStartBoundary &&
    (nowMs - p.startedAtMs) <= maxFreshAgeMs
  ));
  if (!allFresh) {
    return { attempted: false, relaunched: false, reason: 'host_not_fresh' };
  }

  const closeWaitMs = Number.isFinite(Number(options.closeWaitMs)) ? Number(options.closeWaitMs) : 10000;
  const closePollMs = Number(options.closePollMs) > 0 ? Number(options.closePollMs) : 500;
  const relaunchDelayMs = Number.isFinite(Number(options.relaunchDelayMs)) ? Number(options.relaunchDelayMs) : 1000;

  requestGracefulCloseHostProcesses(procs.map((p) => p.pid), options);
  const closeDeadline = Date.now() + Math.max(0, closeWaitMs);
  let closedCleanly = false;
  let closeAttempts = 1;
  while (Date.now() < closeDeadline) {
    await sleep(closePollMs);
    const remaining = queryRunningMainHostProcesses(exePath, options);
    if (remaining.length === 0) {
      closedCleanly = true;
      break;
    }
    // 刚启动的窗口可能在前 1~2 秒尚未创建完 MainWindowHandle，最多温和重试 3 次 CloseMainWindow
    if (closeAttempts < 4) {
      closeAttempts += 1;
      requestGracefulCloseHostProcesses(remaining.map((p) => p.pid), options);
    }
  }
  if (!closedCleanly) {
    return { attempted: true, relaunched: false, reason: 'graceful_close_timeout' };
  }

  if (relaunchDelayMs > 0) await sleep(relaunchDelayMs);
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const spawnImpl = typeof options.spawnFn === 'function' ? options.spawnFn : spawn;
  const child = spawnImpl(exePath, [], {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
    env
  });
  if (child && typeof child.unref === 'function') child.unref();

  writeGuardState(stateDir, {
    lastAutoRelaunchedAt: new Date().toISOString()
  });
  return { attempted: true, relaunched: true, pid: child?.pid || null, exePath };
}

/**
 * Antigravity 退出（will-quit）后短时守望：
 * 若官方更新器（NSIS/Squirrel）在退出后的 30~90 秒内覆盖了 app.asar，立即触发自动恢复，无需干等 10 分钟定时任务。
 * 若恢复完成后官方更新器刚抢先拉起了未带插件的新窗口，温和自动重启一次让插件即刻加载。
 */
async function runPostQuitWatch(options = {}) {
  const watchStartedAtMs = Number.isFinite(Number(options.watchStartedAtMs)) ? Number(options.watchStartedAtMs) : Date.now();
  const stateDir = options.stateDir || getStateDir();
  const saved = readGuardState(stateDir);
  if (!options.force && saved.enabled !== true) {
    return { ok: true, action: 'skipped_disabled' };
  }
  if (hasRecentPendingMaintenance(stateDir)) {
    return { ok: true, action: 'skipped_pending_maintenance' };
  }
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const asarPath = options.asarPath || saved.asarPath || installInfo?.installed || findAsarPath();
  if (!asarPath) {
    return { ok: false, action: 'missing_asar', error: '未找到 app.asar 路径' };
  }

  const checkIntervalMs = Number(options.checkIntervalMs) > 0 ? Number(options.checkIntervalMs) : 1500;
  const hasExplicitWatchWindow = Number.isFinite(Number(options.watchWindowMs));
  const defaultWatchMs = hasPendingAntigravityInstaller(options) ? 90000 : 35000;
  const watchWindowMs = hasExplicitWatchWindow ? Number(options.watchWindowMs) : defaultWatchMs;
  let deadline = Date.now() + Math.max(0, watchWindowMs);
  let sawMissingAsar = false;

  while (true) {
    if (!options.force && readGuardState(stateDir).enabled !== true) {
      return { ok: true, action: 'cancelled_disabled' };
    }
    if (hasRecentPendingMaintenance(stateDir)) {
      return { ok: true, action: 'skipped_pending_maintenance' };
    }

    // NSIS / Squirrel 更新时会先删除旧 app.asar，数秒至数十秒后才写出新版本；
    // 遇到短暂缺失时绝不能直接报错退出，而是持续等待新文件落盘。
    if (!fs.existsSync(asarPath)) {
      if (!sawMissingAsar) {
        sawMissingAsar = true;
        if (!hasExplicitWatchWindow) {
          deadline = Math.max(deadline, Date.now() + 90000);
        }
        writeGuardState(stateDir, {
          lastCheckAt: new Date().toISOString(),
          status: 'waiting_installer',
          lastError: null
        });
      }
      if (Date.now() >= deadline) {
        writeGuardState(stateDir, {
          lastCheckAt: new Date().toISOString(),
          status: 'missing_asar',
          lastError: '等待官方更新器写出新 app.asar 超时'
        });
        return { ok: false, action: 'missing_asar', error: '等待官方更新器写出新 app.asar 超时' };
      }
      await sleep(checkIntervalMs);
      continue;
    }

    let meterReady = false;
    try {
      invalidateDiskModulesCache();
      meterReady = Boolean(inspectDiskModules(asarPath).meterReady);
    } catch {
      // 文件刚被创建尚未写完时 inspect 可能抛错，继续等待稳定后再交给 runGuardOnce
      if (Date.now() < deadline) {
        await sleep(checkIntervalMs);
        continue;
      }
      meterReady = false;
    }
    if (!meterReady) {
      const recRes = await runGuardOnce({ ...options, stateDir, asarPath });
      if (recRes?.ok && recRes.action === 'recovered') {
        const relaunch = await relaunchFreshUpdatedHostIfNeeded({
          ...options,
          stateDir,
          asarPath,
          watchStartedAtMs
        });
        return { ...recRes, relaunch };
      }
      return recRes;
    }
    if (Date.now() >= deadline) {
      return { ok: true, action: 'healthy_post_quit', message: '客户端退出后补丁完好，守望已结束' };
    }
    await sleep(checkIntervalMs);
  }
}

function spawnPostQuitGuardWatcher(options = {}) {
  try {
    const stateDir = options.stateDir || getStateDir();
    const saved = readGuardState(stateDir);
    if (saved.enabled !== true) return { ok: true, skipped: true, reason: 'disabled' };
    if (hasRecentPendingMaintenance(stateDir)) return { ok: true, skipped: true, reason: 'pending_maintenance' };
    const paths = getGuardPaths(stateDir);
    if (!fs.existsSync(paths.runnerScript)) return { ok: false, skipped: true, reason: 'missing_runner' };
    const nodeBin = resolveSystemNodeBinary(options);
    if (!nodeBin) return { ok: false, skipped: true, reason: 'missing_node' };
    if (!isOsRegistrationAllowed({ ...options, stateDir }) && typeof options.spawnFn !== 'function') {
      return { ok: true, skipped: true, reason: 'test_mode' };
    }
    const env = { ...process.env, AG_METER_STATE_DIR: stateDir };
    delete env.ELECTRON_RUN_AS_NODE;
    const spawnImpl = typeof options.spawnFn === 'function' ? options.spawnFn : spawn;
    const child = spawnImpl(nodeBin, [paths.runnerScript, '--post-quit'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env
    });
    if (child && typeof child.unref === 'function') child.unref();
    return { ok: true, spawned: true, pid: child?.pid || null };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function acquireGuardLock(lockFile) {
  try {
    const existing = readJsonSafe(lockFile, null);
    if (existing?.pid && existing.pid !== process.pid && isPidAlive(existing.pid)) {
      const ageMs = Date.now() - Number(existing.startedAtMs || 0);
      if (ageMs < 15 * 60 * 1000) return false;
    }
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, startedAtMs: Date.now() }), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function releaseGuardLock(lockFile) {
  try {
    const existing = readJsonSafe(lockFile, null);
    if (!existing || existing.pid === process.pid) {
      if (fs.existsSync(lockFile)) fs.unlinkSync(lockFile);
    }
  } catch { }
}

async function waitForFileStable(filePath, stabilityMs = 1500, maxAttempts = 15) {
  if (stabilityMs <= 0) return fs.existsSync(filePath);
  const tries = Math.max(1, Number(maxAttempts) || 1);
  for (let i = 0; i < tries; i += 1) {
    try {
      if (!fs.existsSync(filePath)) {
        await sleep(stabilityMs);
        continue;
      }
      const st1 = fs.statSync(filePath);
      await sleep(stabilityMs);
      if (!fs.existsSync(filePath)) continue;
      const st2 = fs.statSync(filePath);
      if (st1.size > 0 && st1.size === st2.size && st1.mtimeMs === st2.mtimeMs) {
        return true;
      }
    } catch {
      await sleep(stabilityMs);
    }
  }
  return false;
}

/**
 * 执行一次轻量健康检查；仅在 app.asar 被官方升级覆盖（缺少插件标记）时触发自动重装。
 */
async function runGuardOnce(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const paths = getGuardPaths(stateDir);
  const saved = readGuardState(stateDir);
  if (!options.force && saved.enabled !== true) {
    return { ok: true, action: 'skipped_disabled' };
  }

  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const asarPath = options.asarPath || saved.asarPath || installInfo?.installed || findAsarPath();
  const nowIso = new Date().toISOString();
  const waitOnLockMs = Number.isFinite(Number(options.waitOnLockMs)) ? Number(options.waitOnLockMs) : 0;
  const pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : 1500;
  const waitMissingMs = Number.isFinite(Number(options.waitMissingMs))
    ? Number(options.waitMissingMs)
    : (waitOnLockMs > 0 ? Math.min(waitOnLockMs, 90000) : 0);

  if (!asarPath) {
    writeGuardState(stateDir, { lastCheckAt: nowIso, status: 'missing_asar', lastError: '未找到 app.asar' });
    return { ok: false, action: 'missing_asar', error: '未找到 app.asar' };
  }

  // 若恰好撞上 NSIS 更新器“先删旧包再解压新包”的窗口期，耐心等待新 app.asar 落盘
  if (!fs.existsSync(asarPath)) {
    if (waitMissingMs > 0) {
      writeGuardState(stateDir, { lastCheckAt: nowIso, status: 'waiting_installer', lastError: null });
      const missingDeadline = Date.now() + waitMissingMs;
      while (!fs.existsSync(asarPath) && Date.now() < missingDeadline) {
        await sleep(pollIntervalMs);
        if (!options.force && readGuardState(stateDir).enabled !== true) {
          return { ok: true, action: 'cancelled_disabled' };
        }
      }
    }
    if (!fs.existsSync(asarPath)) {
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'missing_asar', lastError: '未找到 app.asar' });
      return { ok: false, action: 'missing_asar', error: '未找到 app.asar' };
    }
  }

  // 快路径：检查补丁是否完好（绝不写磁盘）
  let meterReady = false;
  try {
    invalidateDiskModulesCache();
    meterReady = Boolean(inspectDiskModules(asarPath).meterReady);
  } catch {
    meterReady = false;
  }
  if (meterReady) {
    const lastTs = saved.lastCheckAt ? Date.parse(saved.lastCheckAt) : 0;
    const skipDiskWrite = !options.force
      && (saved.status === 'healthy' || saved.status === 'recovered')
      && !saved.lastError
      && Number.isFinite(lastTs)
      && (Date.now() - lastTs) < 60 * 60 * 1000;
    if (!skipDiskWrite) {
      writeGuardState(stateDir, {
        lastCheckAt: nowIso,
        status: saved.status === 'recovered' ? 'recovered' : 'healthy',
        lastError: null
      });
    }
    return { ok: true, action: 'healthy', message: '插件补丁状态完好，无需恢复' };
  }

  // 检测到官方升级覆盖：单实例加锁并执行防抖/解锁等待
  if (!acquireGuardLock(paths.lockFile)) {
    return { ok: true, action: 'already_running', message: '已有恢复任务在等待执行' };
  }

  try {
    const runtimeDir = options.runtimeDir || paths.runtimeDir;
    const installEntry = path.join(runtimeDir, 'install.js');
    if (!fs.existsSync(installEntry)) {
      const err = '自动恢复快照缺失，请重新开启自动恢复或运行 install.bat';
      writeGuardState(stateDir, { lastCheckAt: nowIso, status: 'error', lastError: err });
      return { ok: false, action: 'missing_runtime', error: err };
    }

    const stabilityMs = Number.isFinite(Number(options.stabilityMs)) ? Number(options.stabilityMs) : 1500;
    const stabilityRetries = Number.isFinite(Number(options.stabilityRetries)) ? Number(options.stabilityRetries) : 15;
    const overallDeadline = Date.now() + Math.max(0, waitOnLockMs);

    const waitUntilWritable = async () => {
      if (canWriteFile(asarPath)) return true;
      writeGuardState(stateDir, {
        lastCheckAt: new Date().toISOString(),
        status: 'waiting_exit',
        lastError: null
      });
      if (waitOnLockMs <= 0) return false;
      while (Date.now() < overallDeadline) {
        await sleep(pollIntervalMs);
        if (!options.force && readGuardState(stateDir).enabled !== true) {
          return 'cancelled';
        }
        if (fs.existsSync(asarPath) && canWriteFile(asarPath)) return true;
      }
      return fs.existsSync(asarPath) && canWriteFile(asarPath);
    };

    const writableState = await waitUntilWritable();
    if (writableState === 'cancelled') {
      return { ok: true, action: 'cancelled_disabled' };
    }
    if (!writableState) {
      return {
        ok: true,
        action: 'waiting_exit',
        message: waitOnLockMs <= 0
          ? '检测到客户端已更新，当前文件被占用；待 Antigravity 退出后将自动静默恢复'
          : 'Antigravity 仍在运行，将在下次退出后自动恢复'
      };
    }

    // 确认 app.asar 写入已稳定，避免与官方安装器并发写盘（允许多次防抖重试）
    const stable = await waitForFileStable(asarPath, stabilityMs, stabilityRetries);
    if (!stable) {
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'waiting_stable' });
      return { ok: true, action: 'waiting_stable', message: '检测到客户端正在更新文件，稍后重试' };
    }

    // 二次确认未被其他进程抢先恢复
    invalidateDiskModulesCache();
    if (Boolean(inspectDiskModules(asarPath).meterReady)) {
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'healthy', lastError: null });
      return { ok: true, action: 'healthy', message: '插件补丁已就绪' };
    }

    const installFn = typeof options.installFn === 'function'
      ? options.installFn
      : require(installEntry).install;
    const runInstallAttempt = () => installFn({
      path: asarPath,
      skipHotInject: true,
      skipGuardRefresh: true,
      preserveInstallerMeta: true
    });
    let res;
    try {
      res = await runInstallAttempt();
    } catch (installErr) {
      const msg = String(installErr?.message || installErr || '');
      const isLockErr = installErr?.code === 'EBUSY' || installErr?.code === 'EPERM' || /锁定|EBUSY|EPERM/i.test(msg);
      if (isLockErr && waitOnLockMs > 0) {
        const retryWritable = await waitUntilWritable();
        if (retryWritable === 'cancelled') return { ok: true, action: 'cancelled_disabled' };
        if (!retryWritable) {
          return { ok: true, action: 'waiting_exit', message: 'Antigravity 仍在运行，将在下次退出后自动恢复' };
        }
        await waitForFileStable(asarPath, stabilityMs, stabilityRetries);
        res = await runInstallAttempt();
      } else {
        throw installErr;
      }
    }
    if (!res || res.ok === false) {
      const err = res?.error || '自动恢复安装失败';
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'error', lastError: err });
      return { ok: false, action: 'recover_failed', error: err };
    }

    const prevCount = Number(readGuardState(stateDir).recoverCount || 0);
    const doneIso = new Date().toISOString();
    writeGuardState(stateDir, {
      lastCheckAt: doneIso,
      lastRecoveredAt: doneIso,
      status: 'recovered',
      lastError: null,
      recoverCount: prevCount + 1
    });
    return {
      ok: true,
      action: 'recovered',
      message: '检测到 Antigravity 已更新，已自动无损恢复账号切换插件'
    };
  } catch (e) {
    const err = e?.message || String(e);
    writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'error', lastError: err });
    return { ok: false, action: 'error', error: err };
  } finally {
    releaseGuardLock(paths.lockFile);
  }
}

module.exports = {
  WINDOWS_TASK_NAME,
  MACOS_AGENT_LABEL,
  CHECK_INTERVAL_MINUTES,
  getGuardPaths,
  buildWindowsSilentVbs,
  buildWindowsTaskXml,
  buildMacOsLaunchAgentPlist,
  syncGuardRuntimeSnapshot,
  getScheduledTaskStatus,
  getGuardStatus,
  enableAutoGuard,
  disableAutoGuard,
  refreshGuardRuntimeIfEnabled,
  ensureAutoGuardOnInstall,
  hasPendingAntigravityInstaller,
  queryRunningMainHostProcesses,
  relaunchFreshUpdatedHostIfNeeded,
  runGuardOnce,
  runPostQuitWatch,
  spawnPostQuitGuardWatcher
};
