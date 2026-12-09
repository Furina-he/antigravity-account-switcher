#!/usr/bin/env node
'use strict';
process.noAsar = true;

/**
 * Antigravity Account Switcher CLI (cli.js)
 * 轻量命令行管理器：install / live / status / check / restore / accounts / modules / chinese:* / proxy:*
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { getStateDir, getAppDataDir, isIsolatedTestPath } = require('./asar-engine');
const { discoverAntigravityCdp, createCdpClient, parseExplicitPort, normalizeLoopbackOrigin } = require('./local-api');
const {
  install,
  findAsarPath,
  tryHotInjectDetailed,
  probeLiveHostRuntimeInfo,
  shutdownLiveHostGracefully,
  extractAsarFile,
  getHostCoreBuildId
} = require('./install');
const { restore } = require('./restore');
const {
  PROJECT_VERSION,
  loadModulesConfig,
  saveModulesConfig,
  inspectDiskModules,
  testProxyHealth
} = require('./modules-config');
const { parseAndValidateProxyUrl, redactProxyUrl } = require('./meter-proxy');
const { discoverDaemonHubOrigins, getSharedAccountsManager } = require('./meter-accounts');

const CLI_VALUE_FLAGS = new Set(['--path', '--backup', '--port']);
const CLI_BOOLEAN_FLAGS = new Set(['--force', '--previous', '--in-place', '--json', '--local', '--no-guard']);
const CLI_KNOWN_COMMANDS = new Set([
  'install',
  'update',
  'live',
  'restore',
  'uninstall',
  'status',
  'check',
  'accounts',
  'modules',
  'chinese:enable',
  'chinese:disable',
  'proxy:enable',
  'proxy:disable',
  'proxy:set',
  'proxy:test',
  'guard:status',
  'guard:enable',
  'guard:disable',
  'guard:check'
]);
const CLI_POS_ARG_COMMANDS = new Set(['proxy:set', 'proxy:test']);

function printUsage() {
  console.log(`Antigravity Account Switcher v${PROJECT_VERSION}

用法:
  node cli.js install [--path <app.asar>] [--backup <clean.asar>] [--force]
                                         持久化安装（含账号切换、可选汉化与免 TUN 代理）
  node cli.js update [--local] [--path <app.asar>]
                                         从 GitHub 拉取最新版（或加 --local 使用本地源码）并重新安装
  node cli.js live [--port <port>]       免改盘 CDP 热挂载到当前运行窗口
  node cli.js status [--port <port>]     查看磁盘安装状态与运行中窗口状态
  node cli.js check [--port <port>]      执行环境预检
  node cli.js restore [--in-place] [--force]
                                         一键无损卸载并恢复原版 app.asar（别名: uninstall）
  node cli.js accounts [--json]          查看本地已保存的账号列表与缓存额度
  node cli.js modules                    查看汉化与免 TUN 代理模块状态
  node cli.js chinese:enable|disable     开启 / 关闭客户端简体中文汉化（重启生效）
  node cli.js proxy:enable|disable       开启 / 关闭免 TUN 本地代理（重启生效）
  node cli.js proxy:set <url>            设置本地代理地址（如 http://127.0.0.1:7897）
  node cli.js proxy:test [url]           测试本地代理连通性
  node cli.js guard:status [--json]      查看桌面端更新后自动恢复守护状态
  node cli.js guard:enable|disable       开启 / 关闭桌面端更新后自动恢复（每 10 分钟静默检查，零常驻内存）
  node cli.js guard:check [--json]       立即执行一次补丁完整性检测与按需恢复`);
}

function parseCliArgs(args = []) {
  let cmd = null;
  let posArg = null;

  for (let i = 0; i < args.length; i++) {
    const a = String(args[i] ?? '');
    if (a === '--help' || a === '-h') {
      return { cmd: 'help', showHelp: true, exitCode: 0, posArg: null, unknownArg: null };
    }
    if (a.startsWith('-')) {
      if (CLI_VALUE_FLAGS.has(a)) {
        if (i + 1 >= args.length) {
          return { cmd: 'unknown', showHelp: true, exitCode: 1, posArg: null, unknownArg: a };
        }
        i++;
        continue;
      }
      if (CLI_BOOLEAN_FLAGS.has(a)) continue;
      return { cmd: 'unknown', showHelp: true, exitCode: 1, posArg: null, unknownArg: a };
    }
    if (!cmd) {
      const lower = a.toLowerCase();
      if (!CLI_KNOWN_COMMANDS.has(lower)) {
        return { cmd: 'unknown', showHelp: true, exitCode: 1, posArg: null, unknownArg: a };
      }
      cmd = lower;
      continue;
    }
    if (CLI_POS_ARG_COMMANDS.has(cmd) && posArg === null) {
      posArg = a;
      continue;
    }
    return { cmd: 'unknown', showHelp: true, exitCode: 1, posArg: null, unknownArg: a };
  }

  return { cmd: cmd || 'help', showHelp: !cmd, exitCode: 0, posArg, unknownArg: null };
}

async function stopLiveBridge(stateDir = getStateDir()) {
  const liveFile = path.join(stateDir, '.live-session.json');
  if (!fs.existsSync(liveFile)) return { stopped: false, pid: null };
  let pid = null;
  try {
    const info = JSON.parse(fs.readFileSync(liveFile, 'utf8'));
    if (info?.pid) {
      pid = info.pid;
      await shutdownLiveHostGracefully(info);
    }
  } catch {}
  try { fs.unlinkSync(liveFile); } catch {}
  return { stopped: Boolean(pid), pid };
}

async function queryLiveWindow(options = {}) {
  try {
    const appData = getAppDataDir(options);
    if ((process.env.AG_METER_TEST_MODE === '1' || process.env.NODE_ENV === 'test') && !options.port && !options.appDataDir) {
      if (!isIsolatedTestPath(appData)) return { running: false };
    }
    const discovered = await discoverAntigravityCdp(options);
    const pages = Array.isArray(discovered.pages) ? discovered.pages : [];
    const target = discovered.page || pages[0];
    if (!target) return { running: true, cdpEnabled: true, cdpPort: discovered.port, pageFound: false, origins: [] };
    const origin = normalizeLoopbackOrigin(target.url) || new URL(target.url).origin;
    const origins = Array.from(new Set(pages.map(p => normalizeLoopbackOrigin(p.url)).filter(Boolean)));
    const client = await createCdpClient(target.webSocketDebuggerUrl, { timeoutMs: 4000 });
    try {
      const status = await client.evaluateValue(`(async () => {
        const sw = window.__AGAccountSwitcher || null;
        let ipcInfo = null;
        if (typeof window.contextMeterAPI?.getRuntimeInfo === 'function') {
          try { ipcInfo = await window.contextMeterAPI.getRuntimeInfo(); } catch {}
        }
        return {
          active: Boolean(sw),
          legacyActive: Boolean(!sw && window.__AGContextMeter),
          version: sw?.version || window.__AGContextMeter?.version || null,
          hasAccountsIpcBridge: Boolean(window.contextMeterAPI?.getAccountsOverview && window.contextMeterAPI?.accountsAction),
          ipcBackendVersion: ipcInfo?.backendVersion || null,
          liveBridgeAttached: window.__AGContextMeterLive ? {
            version: window.__AGContextMeterLive.version || null,
            port: window.__AGContextMeterLive.port || null
          } : null
        };
      })()`, { timeoutMs: 4000 });
      return { running: true, cdpEnabled: true, cdpPort: discovered.port, pageFound: true, origin, origins, windowCount: pages.length, ...(status || {}) };
    } finally {
      client.close();
    }
  } catch (e) {
    const hubs = discoverDaemonHubOrigins();
    if (hubs.length > 0) {
      return {
        running: true,
        cdpEnabled: false,
        pageFound: false,
        origin: hubs[0].origin,
        origins: hubs.map(h => h.origin),
        reason: 'cdp_not_enabled'
      };
    }
    return { running: false, cdpEnabled: false, pageFound: false, origins: [], error: e.message };
  }
}

async function ensureLiveBridgeIfNeeded(live, options = {}) {
  if (!live?.running || !live?.pageFound) return { needed: false, ready: false, liveInfo: null, previousLiveInfo: null };
  const stateDir = options.stateDir || getStateDir();
  const statePath = path.join(stateDir, '.live-session.json');
  let existing = null;
  if (fs.existsSync(statePath)) {
    try { existing = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch {}
  }

  if (live.hasAccountsIpcBridge && live.ipcBackendVersion === PROJECT_VERSION) {
    return { needed: false, ready: true, clearStaleLiveBridge: true, liveInfo: null, previousLiveInfo: existing };
  }

  const expectedOrigins = live.origins?.length ? live.origins : (live.origin ? [live.origin] : []);
  const expectedBuildId = getHostCoreBuildId(__dirname);

  if (existing?.pid) {
    let alive = false;
    try { process.kill(existing.pid, 0); alive = true; } catch {}
    const covered = new Set([...(existing.origins || []), existing.origin].filter(Boolean));
    if (alive && expectedOrigins.every(o => covered.has(o)) && existing.version === PROJECT_VERSION && existing.hostBuildId === expectedBuildId) {
      const probe = await probeLiveHostRuntimeInfo(existing, expectedOrigins[0]);
      if (probe?.ok && probe.capabilities?.accounts && probe.backendVersion === PROJECT_VERSION) {
        return { needed: true, ready: true, reused: true, liveInfo: existing, previousLiveInfo: null };
      }
    }
  }

  const stagingStamp = path.join(stateDir, `.live-session.staging.${process.pid}.${Date.now()}.json`);
  fs.mkdirSync(stateDir, { recursive: true });
  const originsB64 = expectedOrigins.length ? Buffer.from(JSON.stringify(expectedOrigins), 'utf8').toString('base64') : '';
  const hostArgs = [path.join(__dirname, 'live-host.js'), '--stamp', stagingStamp];
  if (originsB64) hostArgs.push('--origins-b64', originsB64);

  const childEnv = { ...process.env, AG_LIVE_STAMP_PATH: stagingStamp };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  const child = spawn(process.execPath, hostArgs, {
    cwd: __dirname,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: childEnv
  });
  child.unref();

  let newInfo = null;
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 150));
    if (!fs.existsSync(stagingStamp)) continue;
    try {
      const cand = JSON.parse(fs.readFileSync(stagingStamp, 'utf8'));
      if (cand?.pid && cand?.port && cand?.token) {
        const probe = await probeLiveHostRuntimeInfo(cand, cand.origin || expectedOrigins[0]);
        if (probe?.ok && probe.backendVersion === PROJECT_VERSION) {
          newInfo = { ...cand, version: probe.backendVersion, backendSource: 'live-host', origins: probe.origins || expectedOrigins };
          break;
        }
      }
    } catch {}
  }
  try { if (fs.existsSync(stagingStamp)) fs.unlinkSync(stagingStamp); } catch {}

  if (!newInfo) {
    try { if (child.pid) process.kill(child.pid); } catch {}
    return { needed: true, ready: false, liveInfo: null, previousLiveInfo: existing };
  }

  const tmp = `${statePath}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(newInfo, null, 2));
  fs.renameSync(tmp, statePath);
  return {
    needed: true,
    ready: true,
    reused: false,
    liveInfo: newInfo,
    previousLiveInfo: existing?.pid && existing.pid !== newInfo.pid ? existing : null
  };
}

async function cmdCheck(customPath, cdpOptions) {
  console.log(`🔍 [Antigravity Account Switcher v${PROJECT_VERSION}] 环境预检`);
  console.log(`  - Node.js: ${process.version}`);
  try {
    const asarPath = findAsarPath(customPath);
    const hostVer = JSON.parse(extractAsarFile(asarPath, 'package.json').toString('utf8')).version;
    console.log(`  - Antigravity app.asar: ${asarPath} (v${hostVer})`);
  } catch (e) {
    console.error(`  ❌ 未找到 app.asar: ${e.message}`);
    process.exitCode = 1;
    return;
  }
  const live = await queryLiveWindow(cdpOptions);
  if (live.running && live.cdpEnabled) {
    console.log(`  - 运行中窗口: 已连接 CDP (端口 ${live.cdpPort})`);
  } else if (live.running) {
    console.log('  - 运行中窗口: 检测到运行中客户端（未开启 CDP 调试端口，安装后重启生效）');
  } else {
    console.log('  - 运行中窗口: 未运行');
  }
  console.log('✅ 预检通过');
}

async function cmdStatus(customPath, cdpOptions) {
  let asarPath = null;
  let hostVersion = null;
  let asarPatched = false;
  let diskVersion = null;
  try {
    asarPath = findAsarPath(customPath);
    hostVersion = JSON.parse(extractAsarFile(asarPath, 'package.json').toString('utf8')).version;
    const disk = inspectDiskModules(asarPath);
    asarPatched = Boolean(disk.meterReady);
    try {
      const m = JSON.parse(extractAsarFile(asarPath, 'dist/meter-manifest.json').toString('utf8'));
      diskVersion = m?.version || null;
    } catch {}
  } catch {}

  const cfg = loadModulesConfig();
  const liveWindow = await queryLiveWindow(cdpOptions);
  let guard = null;
  try {
    const { getGuardStatus } = require('./meter-guard');
    const g = getGuardStatus({ asarPath });
    guard = {
      enabled: g.enabled,
      registered: g.registered,
      status: g.status,
      intervalMinutes: g.intervalMinutes,
      recoverCount: g.recoverCount,
      lastRecoveredAt: g.lastRecoveredAt
    };
  } catch {}
  const report = {
    name: 'antigravity-account-switcher',
    pluginVersion: PROJECT_VERSION,
    diskVersion,
    asarPath,
    antigravityVersion: hostVersion,
    asarPatched,
    modules: {
      chinese: { enabled: Boolean(cfg.modules.chinese.enabled) },
      proxy: { enabled: Boolean(cfg.modules.proxy.enabled), proxyUrl: redactProxyUrl(cfg.modules.proxy.proxyUrl) }
    },
    guard,
    liveWindow
  };
  console.log(JSON.stringify(report, null, 2));
  return report;
}

async function main() {
  const args = process.argv.slice(2);
  const parsed = parseCliArgs(args);
  if (parsed.showHelp) {
    if (parsed.unknownArg) console.error(`❌ 未知或无效参数: ${parsed.unknownArg}`);
    printUsage();
    process.exitCode = parsed.exitCode;
    return;
  }

  const getFlag = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : null;
  };
  const customPath = getFlag('--path');
  const customBackup = getFlag('--backup');
  const rawPort = getFlag('--port');
  const explicitPort = rawPort ? parseExplicitPort(rawPort) : null;
  if (rawPort && !explicitPort) throw new Error(`无效的 --port 参数: ${rawPort}`);
  const cdpOptions = explicitPort ? { port: explicitPort, strictPort: true } : {};
  const isForce = args.includes('--force');
  const isJson = args.includes('--json');

  switch (parsed.cmd) {
    case 'check':
      return cmdCheck(customPath, cdpOptions);

    case 'status':
      return cmdStatus(customPath, cdpOptions);

    case 'install': {
      console.log(`🚀 [Antigravity Account Switcher v${PROJECT_VERSION}] 正在安装...`);
      const liveBefore = await queryLiveWindow(cdpOptions);
      const bridgePrep = await ensureLiveBridgeIfNeeded(liveBefore, cdpOptions);
      const manifest = await install({
        path: customPath,
        backup: customBackup,
        force: isForce,
        noGuard: args.includes('--no-guard'),
        hotInjectOptions: {
          ...cdpOptions,
          liveInfo: bridgePrep.liveInfo || null,
          liveVerified: Boolean(bridgePrep.ready && bridgePrep.liveInfo),
          clearStaleLiveBridge: Boolean(bridgePrep.clearStaleLiveBridge)
        }
      });
      if (manifest.liveInjected && bridgePrep.previousLiveInfo) {
        await shutdownLiveHostGracefully(bridgePrep.previousLiveInfo);
      } else if (!manifest.liveInjected && bridgePrep.liveInfo && !bridgePrep.reused) {
        await shutdownLiveHostGracefully(bridgePrep.liveInfo);
      }
      const cfg = loadModulesConfig();
      console.log(`✅ 安装完成 (Antigravity v${manifest.version}，校验 ${manifest.originalFilesVerified} 个原版文件未改动)`);
      console.log(`   - 目标文件: ${manifest.installed}`);
      console.log(`   - 客户端汉化: ${cfg.modules.chinese.enabled ? '已开启' : '默认关闭（可在左下角账号面板设置中开启）'}`);
      console.log(`   - 免 TUN 代理: ${cfg.modules.proxy.enabled ? `已开启 (${redactProxyUrl(cfg.modules.proxy.proxyUrl)})` : '默认关闭'}`);
      console.log(`   - 更新自动恢复: ${manifest.guardResult?.enabled ? '已自动开启（退出自动检测 + 每 10 分钟兜底，零常驻内存）' : (manifest.guardResult?.reason === 'explicitly_disabled' ? '已保持关闭（遵循此前手动关闭设置）' : '未开启')}`);
      console.log(`   - 生效方式: ${manifest.liveInjected ? '已热挂载到运行窗口（建议完全重启客户端以加载最新主进程 IPC）' : '请完全重启 Antigravity 客户端生效'}`);
      return;
    }

    case 'live': {
      const liveBefore = await queryLiveWindow(cdpOptions);
      if (!liveBefore.running || !liveBefore.pageFound) {
        throw new Error('未检测到开启 CDP 调试端口的 Antigravity 窗口。建议使用持久化安装：node cli.js install');
      }
      const bridgePrep = await ensureLiveBridgeIfNeeded(liveBefore, cdpOptions);
      const report = await tryHotInjectDetailed({
        ...cdpOptions,
        liveInfo: bridgePrep.liveInfo || null,
        liveVerified: Boolean(bridgePrep.ready && bridgePrep.liveInfo),
        clearStaleLiveBridge: Boolean(bridgePrep.clearStaleLiveBridge)
      });
      if (!report.ok) {
        if (bridgePrep.liveInfo && !bridgePrep.reused) await shutdownLiveHostGracefully(bridgePrep.liveInfo);
        throw new Error(`热挂载失败: ${report.reason || 'unknown'}`);
      }
      if (bridgePrep.previousLiveInfo) await shutdownLiveHostGracefully(bridgePrep.previousLiveInfo);
      console.log(`✅ 已热挂载至 ${report.injectedCount}/${report.windowCount} 个 Antigravity 窗口`);
      return;
    }

    case 'update': {
      const { prepareUpdateSource } = require('./meter-maintenance');
      const useLocal = args.includes('--local');
      console.log(useLocal ? '📦 正在使用本地源码目录准备更新...' : '🌐 正在从 GitHub 拉取最新代码...');
      const prep = await prepareUpdateSource({ mode: useLocal ? 'local' : 'github', currentDir: __dirname });
      if (!prep || !prep.ok) throw new Error(prep?.error || '准备更新失败');
      const { install: runTargetInstall } = require(path.join(prep.sourceDir, 'install.js'));
      const res = await runTargetInstall({ path: customPath, force: isForce, ...cdpOptions });
      if (prep.commitSha || prep.sourceKind === 'github') {
        try {
          const instPath = path.join(getStateDir(), 'installation.json');
          if (fs.existsSync(instPath)) {
            const info = JSON.parse(fs.readFileSync(instPath, 'utf8'));
            if (prep.commitSha) info.installedCommitSha = prep.commitSha;
            if (prep.sourceKind === 'github') info.lastUpdateSourceDir = prep.sourceDir;
            info.installerDir = __dirname;
            info.cliPath = path.join(__dirname, 'cli.js');
            fs.writeFileSync(instPath, JSON.stringify(info, null, 2), 'utf8');
          }
        } catch {}
      }
      try {
        const guardMod = path.join(prep.sourceDir, 'meter-guard.js');
        if (fs.existsSync(guardMod)) {
          const gm = require(guardMod);
          if (typeof gm.ensureAutoGuardOnInstall === 'function') {
            gm.ensureAutoGuardOnInstall({ sourceDir: prep.sourceDir, asarPath: res.installed });
          } else if (typeof gm.refreshGuardRuntimeIfEnabled === 'function') {
            gm.refreshGuardRuntimeIfEnabled({ sourceDir: prep.sourceDir });
          }
        }
      } catch {}
      console.log(`✅ 一键更新完成 (${prep.sourceKind === 'github' && prep.commitShortSha ? `GitHub ${prep.commitShortSha}` : '本地源码'}): ${res.installed}`);
      console.log('   - 请重新启动 Antigravity 客户端生效。');
      return;
    }

    case 'restore':
    case 'uninstall': {
      await stopLiveBridge();
      const res = await restore({
        path: customPath,
        force: isForce,
        previous: args.includes('--previous'),
        inPlace: args.includes('--in-place'),
        ...cdpOptions
      });
      console.log(`✅ 已卸载还原: ${res.restored}`);
      console.log(`   - 方式: ${res.alreadyRestored ? '已是原版状态' : (res.inPlaceCleaned ? '原位精准剥离' : '官方原版备份整包还原')}`);
      console.log('   - 请完全重启 Antigravity 客户端以确保干净恢复。');
      return;
    }

    case 'accounts': {
      const mgr = getSharedAccountsManager();
      await mgr.detectCurrentActiveAccount();
      const ov = mgr.getOverviewState();
      if (isJson) {
        console.log(JSON.stringify(ov, null, 2));
        return;
      }
      if (!ov.accounts.length) {
        console.log('暂无已保存账号。打开 Antigravity 左下角账号切换器即可登录添加或导入当前账号。');
        return;
      }
      console.log(`已保存 ${ov.accounts.length} 个账号：`);
      for (const acc of ov.accounts) {
        const tag = acc.isActive ? '[当前]' : '      ';
        const tier = acc.tierName ? ` (${acc.tierName})` : '';
        const pools = (acc.quotaSnapshot?.pools || [])
          .filter(p => !(p.poolKey === 'shared_gemini_carbon' && p.noPermission))
          .map(p => `${p.poolKey.replace('shared_', '')}:${p.noPermission ? '无权限' : p.percentText}`)
          .join(' | ');
        console.log(`  ${tag} ${acc.email}${tier}${pools ? `  —  ${pools}` : ''}`);
      }
      return;
    }

    case 'modules': {
      const cfg = loadModulesConfig();
      const disk = inspectDiskModules(customPath);
      console.log('模块状态:');
      console.log(`  - 账号切换核心: 磁盘${disk.meterReady ? '已注入' : '未注入'}`);
      console.log(`  - 客户端汉化:   配置${cfg.modules.chinese.enabled ? '已开启' : '已关闭'} / 磁盘${disk.chineseReady ? '已注入' : '未注入'}`);
      console.log(`  - 免 TUN 代理:  配置${cfg.modules.proxy.enabled ? '已开启' : '已关闭'} (${redactProxyUrl(cfg.modules.proxy.proxyUrl) || '未配置'}) / 磁盘${disk.proxyReady ? '已注入' : '未注入'}`);
      return;
    }

    case 'chinese:enable':
    case 'chinese:disable': {
      const enable = parsed.cmd === 'chinese:enable';
      const cfg = loadModulesConfig();
      cfg.modules.chinese.enabled = enable;
      cfg.modules.chinese.language = enable ? 'zh-CN' : 'en';
      cfg.modules.chinese.lastUpdated = new Date().toISOString();
      saveModulesConfig(cfg);
      console.log(`✅ 客户端汉化已${enable ? '开启' : '关闭'}，重启 Antigravity 后生效。`);
      return;
    }

    case 'proxy:enable':
    case 'proxy:disable': {
      const enable = parsed.cmd === 'proxy:enable';
      const cfg = loadModulesConfig();
      cfg.modules.proxy.enabled = enable;
      cfg.modules.proxy.lastUpdated = new Date().toISOString();
      saveModulesConfig(cfg);
      console.log(`✅ 免 TUN 本地代理已${enable ? '开启' : '关闭'} (${redactProxyUrl(cfg.modules.proxy.proxyUrl) || '未配置'})，重启 Antigravity 后生效。`);
      return;
    }

    case 'proxy:set': {
      if (!parsed.posArg) throw new Error('请提供代理地址，例如: node cli.js proxy:set http://127.0.0.1:7897');
      const check = parseAndValidateProxyUrl(parsed.posArg);
      if (!check.ok) throw new Error(check.error);
      const cfg = loadModulesConfig();
      cfg.modules.proxy.proxyUrl = check.value;
      cfg.modules.proxy.lastUpdated = new Date().toISOString();
      saveModulesConfig(cfg);
      console.log(`✅ 代理地址已更新为 ${redactProxyUrl(check.value)}（当前状态: ${cfg.modules.proxy.enabled ? '已开启' : '已关闭'}）`);
      return;
    }

    case 'proxy:test': {
      const cfg = loadModulesConfig();
      const targetUrl = parsed.posArg || cfg.modules.proxy.proxyUrl;
      const report = await testProxyHealth(targetUrl);
      console.log(JSON.stringify(report, null, 2));
      if (!report.internetReachable) process.exitCode = 1;
      return;
    }

    case 'guard:status': {
      const { getGuardStatus } = require('./meter-guard');
      const st = getGuardStatus({ asarPath: customPath || undefined });
      if (isJson) {
        console.log(JSON.stringify(st, null, 2));
        return;
      }
      console.log('桌面端更新自动恢复状态:');
      console.log(`  - 自动恢复开关: ${st.enabled ? '已开启' : '未开启（默认关闭）'}`);
      console.log(`  - 系统定时任务: ${st.registered ? `已注册（每 ${st.intervalMinutes} 分钟静默检测一次）` : '未注册'}`);
      console.log(`  - 磁盘补丁状态: ${st.diskPatched === true ? '完好' : (st.diskPatched === false ? '检测到缺失/被覆盖' : '未知')}`);
      console.log(`  - 恢复快照就绪: ${st.runtimeReady ? '是' : '否'}`);
      if (st.recoverCount > 0) {
        console.log(`  - 累计自动恢复: ${st.recoverCount} 次${st.lastRecoveredAt ? `（最近：${st.lastRecoveredAt}）` : ''}`);
      }
      if (st.lastError) console.log(`  - 最近异常:     ${st.lastError}`);
      return;
    }

    case 'guard:enable': {
      const { enableAutoGuard } = require('./meter-guard');
      const res = enableAutoGuard({ asarPath: customPath || undefined, currentDir: __dirname });
      if (!res?.ok) throw new Error(res?.error || '开启自动恢复失败');
      console.log(`✅ ${res.message}`);
      return;
    }

    case 'guard:disable': {
      const { disableAutoGuard } = require('./meter-guard');
      const res = disableAutoGuard({});
      if (!res?.ok) throw new Error(res?.error || '关闭自动恢复失败');
      console.log(`✅ ${res.message}`);
      return;
    }

    case 'guard:check': {
      const { runGuardOnce, getGuardStatus } = require('./meter-guard');
      const res = await runGuardOnce({
        force: true,
        asarPath: customPath || undefined,
        waitOnLockMs: 0
      });
      const st = getGuardStatus({ asarPath: customPath || undefined });
      if (isJson) {
        console.log(JSON.stringify({ ...res, guard: st }, null, 2));
      } else if (res.ok) {
        console.log(`✅ ${res.message || res.action}`);
      } else {
        throw new Error(res.error || '检查失败');
      }
      if (!res.ok) process.exitCode = 1;
      return;
    }
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(`❌ ${err.message}`);
    process.exitCode = 1;
  });
}

module.exports = { parseCliArgs, CLI_KNOWN_COMMANDS };
