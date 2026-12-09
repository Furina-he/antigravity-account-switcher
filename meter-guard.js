'use strict';

/**
 * Antigravity Account Switcher — 轻量级桌面端更新自动恢复模块 (meter-guard.js)
 *
 * 设计原则：
 * - 默认关闭（opt-in），仅在用户显式开启时注册系统级轻量定时检查（每 10 分钟，无常驻内存占用）。
 * - 常规检查若检测到 app.asar 补丁完好，约 15ms 内直接退出；零磁盘写入、零网络请求。
 * - 检测到官方客户端升级覆盖 app.asar 后：
 *   1) 若文件未锁定且 1.5 秒防抖内大小/mtime 稳定，立即从 guard/runtime 静默重装；
 *   2) 若客户端正运行导致文件锁定，单实例静默等待至客户端退出释放文件锁后自动重装（绝不强杀客户端）。
 * - 卸载插件（restore / 一键卸载）时自动停用并注销系统定时任务，防止卸载后被自动装回。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const { getStateDir, findAsarPath, isIsolatedTestPath } = require('./asar-engine');
const { inspectDiskModules } = require('./modules-config');
const { safeWriteJsonSync } = require('./meter-storage');
const { resolveSystemNodeBinary, REQUIRED_PACKAGE_FILES } = require('./meter-maintenance');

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
    vbsLauncher: path.join(guardDir, 'guard-launch.vbs')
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
const path = require('path');
const { runGuardOnce } = require(${JSON.stringify(path.join(runtimeDir, 'meter-guard.js'))});
runGuardOnce({
  stateDir: ${JSON.stringify(stateDir)},
  runtimeDir: ${JSON.stringify(runtimeDir)},
  waitOnLockMs: ${Math.max(1000, (CHECK_INTERVAL_MINUTES - 1) * 60 * 1000)}
}).catch(() => {});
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
    const tr = `"${wscript}" //B "${paths.vbsLauncher}"`;
    const res = execFn('schtasks.exe', [
      '/Create',
      '/F',
      '/SC', 'MINUTE',
      '/MO', String(CHECK_INTERVAL_MINUTES),
      '/TN', WINDOWS_TASK_NAME,
      '/TR', tr
    ], { timeoutMs: 10000 });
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
    asarPath,
    status: 'watching',
    intervalMinutes: CHECK_INTERVAL_MINUTES,
    lastError: null
  });

  return {
    ok: true,
    enabled: true,
    registered: true,
    message: `已开启轻量自动恢复（每 ${CHECK_INTERVAL_MINUTES} 分钟静默检测一次，无常驻内存占用）`,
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

async function waitForFileStable(filePath, stabilityMs = 1500) {
  if (stabilityMs <= 0) return true;
  try {
    const st1 = fs.statSync(filePath);
    await sleep(stabilityMs);
    const st2 = fs.statSync(filePath);
    return st1.size === st2.size && st1.mtimeMs === st2.mtimeMs;
  } catch {
    return false;
  }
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

  if (!asarPath || !fs.existsSync(asarPath)) {
    writeGuardState(stateDir, { lastCheckAt: nowIso, status: 'missing_asar', lastError: '未找到 app.asar' });
    return { ok: false, action: 'missing_asar', error: '未找到 app.asar' };
  }

  // 快路径：检查补丁是否完好（绝不写磁盘）
  let meterReady = false;
  try {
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

    const waitOnLockMs = Number.isFinite(Number(options.waitOnLockMs)) ? Number(options.waitOnLockMs) : 0;
    const pollIntervalMs = Number(options.pollIntervalMs) > 0 ? Number(options.pollIntervalMs) : 3000;
    const stabilityMs = Number.isFinite(Number(options.stabilityMs)) ? Number(options.stabilityMs) : 1500;

    if (!canWriteFile(asarPath)) {
      writeGuardState(stateDir, {
        lastCheckAt: nowIso,
        status: 'waiting_exit',
        lastError: null
      });
      if (waitOnLockMs <= 0) {
        return {
          ok: true,
          action: 'waiting_exit',
          message: '检测到客户端已更新，当前文件被占用；待 Antigravity 退出后将自动静默恢复'
        };
      }
      const deadline = Date.now() + waitOnLockMs;
      while (Date.now() < deadline) {
        await sleep(pollIntervalMs);
        // 再次检查开关，若用户在等待期间卸载或关闭了自动恢复则立即退出
        if (!options.force && readGuardState(stateDir).enabled !== true) {
          return { ok: true, action: 'cancelled_disabled' };
        }
        if (canWriteFile(asarPath)) break;
      }
      if (!canWriteFile(asarPath)) {
        return {
          ok: true,
          action: 'waiting_exit',
          message: 'Antigravity 仍在运行，将在下次退出后自动恢复'
        };
      }
    }

    // 确认 app.asar 写入已稳定，避免与官方安装器并发写盘
    const stable = await waitForFileStable(asarPath, stabilityMs);
    if (!stable) {
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'waiting_stable' });
      return { ok: true, action: 'waiting_stable', message: '检测到客户端正在更新文件，稍后重试' };
    }

    // 二次确认未被其他进程抢先恢复
    if (Boolean(inspectDiskModules(asarPath).meterReady)) {
      writeGuardState(stateDir, { lastCheckAt: new Date().toISOString(), status: 'healthy', lastError: null });
      return { ok: true, action: 'healthy', message: '插件补丁已就绪' };
    }

    const installFn = typeof options.installFn === 'function'
      ? options.installFn
      : require(installEntry).install;
    const res = await installFn({
      path: asarPath,
      skipHotInject: true,
      skipGuardRefresh: true,
      preserveInstallerMeta: true
    });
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
  buildMacOsLaunchAgentPlist,
  syncGuardRuntimeSnapshot,
  getScheduledTaskStatus,
  getGuardStatus,
  enableAutoGuard,
  disableAutoGuard,
  refreshGuardRuntimeIfEnabled,
  runGuardOnce
};
