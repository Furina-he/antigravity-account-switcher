'use strict';

/**
 * Antigravity Account Switcher — 最小化 Electron 主进程入口 (meter-main.js)
 *
 * 严格保持宿主原生行为：
 * - 不隐藏 Windows 菜单栏
 * - 不修改 titleBarOverlay 高度/颜色
 * - 不拦截窗口关闭事件（不做托盘常驻劫持）
 * - 不含联网自动更新与对话扫描
 */

const fs = require('fs');
const path = require('path');

let ipcMain = null;
let app = null;
try {
  const electron = require('electron');
  if (electron && typeof electron === 'object') {
    ipcMain = electron.ipcMain;
    app = electron.app;
  }
} catch {}

const { PROJECT_VERSION } = require('./modules-config');
const {
  applyProxyEnvironment,
  normalizeProxyUrl,
  normalizeBypassListForCompare,
  parseAndValidateProxyUrl
} = require('./meter-proxy');
const { getStateDir } = require('./asar-engine');

const MAIN_STARTED_AT = Date.now();
const MAIN_CAPABILITIES = Object.freeze({
  accounts: true,
  quota: true,
  modules: true,
  restartHost: true
});

function resolveBootProxySnapshot() {
  const bootInfo = globalThis.__AG_PROXY_BOOT_INFO__?.injectedAtStartup ? globalThis.__AG_PROXY_BOOT_INFO__ : null;
  if (bootInfo) {
    return {
      injectedAtStartup: true,
      enabled: Boolean(bootInfo.active && bootInfo.proxyUrl),
      proxyUrl: bootInfo.proxyUrl || null,
      bypassList: typeof bootInfo.bypassList === 'string' ? bootInfo.bypassList : null
    };
  }
  const envProxy = normalizeProxyUrl(process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy || '');
  const envBypass = String(process.env.NO_PROXY || process.env.no_proxy || '').trim() || null;
  return {
    injectedAtStartup: false,
    enabled: Boolean(envProxy),
    proxyUrl: envProxy || null,
    bypassList: envBypass
  };
}

const bootProxySnapshot = resolveBootProxySnapshot();
const bootChineseSnapshots = new Map();

function resolveBootChineseSnapshot(customAsarPath = null) {
  const rawTarget = customAsarPath || process.env.AG_METER_TEST_HOST_ASAR || null;
  const asarKey = rawTarget ? path.resolve(String(rawTarget)).toLowerCase() : '__default__';
  const key = `${String(process.env.AG_METER_STATE_DIR || '__default__')}::${asarKey}`;
  if (bootChineseSnapshots.has(key)) return bootChineseSnapshots.get(key);
  let snap = { enabled: false, language: 'en' };
  try {
    const { loadModulesConfig, inspectDiskModules } = require('./modules-config');
    const cfg = loadModulesConfig();
    const disk = inspectDiskModules(rawTarget);
    const ch = cfg?.modules?.chinese || {};
    const active = Boolean(ch.enabled && String(ch.language || '').toLowerCase() !== 'en' && Boolean(disk.chineseReady));
    snap = { enabled: active, language: String(ch.language || (ch.enabled ? 'zh-CN' : 'en')) };
  } catch {}
  bootChineseSnapshots.set(key, snap);
  return snap;
}
try { resolveBootChineseSnapshot(); } catch {}

function buildRuntimeModulesMeta(cfg, customAsarPath = null) {
  const diskProxy = cfg?.modules?.proxy || {};
  const diskEnabled = Boolean(diskProxy.enabled);
  const diskUrl = normalizeProxyUrl(diskProxy.proxyUrl || '');
  const diskBypass = normalizeBypassListForCompare(diskProxy.bypassList || '');
  const runtimeEnabled = Boolean(bootProxySnapshot.enabled);
  const runtimeUrl = normalizeProxyUrl(bootProxySnapshot.proxyUrl || '');
  const runtimeBypass = normalizeBypassListForCompare(bootProxySnapshot.bypassList || '');
  const proxyNeedsRestart = runtimeEnabled !== diskEnabled ||
    (diskEnabled && runtimeEnabled && (diskUrl !== runtimeUrl || diskBypass !== runtimeBypass));
  const bootZh = resolveBootChineseSnapshot(customAsarPath);
  const diskCh = cfg?.modules?.chinese || {};
  const diskZhActive = Boolean(diskCh.enabled && String(diskCh.language || '').toLowerCase() !== 'en');
  return {
    injectedAtStartup: Boolean(bootProxySnapshot.injectedAtStartup),
    proxyActive: runtimeEnabled,
    runtimeProxyUrl: runtimeUrl || null,
    proxyNeedsRestart,
    chineseActive: Boolean(bootZh.enabled),
    chineseBootLanguage: bootZh.language,
    chineseNeedsRestart: diskZhActive !== Boolean(bootZh.enabled)
  };
}

function ensureProxyEnvironment(targetEnv = process.env) {
  try {
    return applyProxyEnvironment(targetEnv, { overrideExisting: true });
  } catch {
    return targetEnv;
  }
}
ensureProxyEnvironment(process.env);

function buildBootBackendPayload() {
  return {
    backendVersion: PROJECT_VERSION,
    backendSource: 'electron-ipc',
    pid: process.pid,
    startedAt: MAIN_STARTED_AT,
    capabilities: { ...MAIN_CAPABILITIES }
  };
}

function getRendererSource() {
  try {
    const rendererCode = fs.readFileSync(path.join(__dirname, 'meter-renderer.js'), 'utf8');
    const bootstrap = `window.__AGContextMeterBootBackend = ${JSON.stringify(buildBootBackendPayload())};\n`;
    return `${bootstrap}${rendererCode}\ntrue;`;
  } catch {
    return '';
  }
}

function isLocalMainFrameSender(event) {
  try {
    const rawUrl = event?.senderFrame?.url || event?.sender?.getURL?.() || '';
    const url = new URL(rawUrl);
    const portNum = url.port ? Number(url.port) : (url.protocol === 'https:' ? 443 : (url.protocol === 'http:' ? 80 : 0));
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.hostname !== '127.0.0.1' || !Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return null;
    }
    if (event.senderFrame && event.sender?.mainFrame && event.senderFrame !== event.sender.mainFrame) return null;
    return url;
  } catch {
    return null;
  }
}

function getWindowWebContents(win) {
  if (!win || win.isDestroyed?.()) return null;
  if (win.webContents && !win.webContents.isDestroyed?.()) return win.webContents;
  try {
    const utils = require('./utils');
    if (typeof utils.getHubWebContents === 'function') {
      const wc = utils.getHubWebContents(win);
      if (wc && !wc.isDestroyed?.()) return wc;
    }
  } catch {}
  try {
    const children = win.contentView?.children;
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child?.webContents && !child.webContents.isDestroyed?.()) {
          const url = child.webContents.getURL?.() || '';
          if (/^https?:\/\/127\.0\.0\.1:\d+\//.test(url)) return child.webContents;
        }
      }
      for (const child of children) {
        if (child?.webContents && !child.webContents.isDestroyed?.()) {
          const url = child.webContents.getURL?.() || '';
          if (!url.startsWith('data:')) return child.webContents;
        }
      }
    }
  } catch {}
  return null;
}

function getActiveHubWindowOrigins() {
  const origins = [];
  const pushUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    try {
      if (!/^https?:\/\/127\.0\.0\.1:\d+/i.test(rawUrl.trim())) return;
      const o = new URL(rawUrl.trim()).origin;
      if (o && !origins.includes(o)) origins.push(o);
    } catch {}
  };
  try {
    const utils = require('./utils');
    const wins = typeof utils.getHubWindows === 'function' ? utils.getHubWindows() : [];
    for (const win of wins) pushUrl(getWindowWebContents(win)?.getURL?.());
  } catch {}
  try {
    const { BrowserWindow } = require('electron');
    const allWins = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : [];
    for (const win of allWins) pushUrl(getWindowWebContents(win)?.getURL?.());
  } catch {}
  return origins;
}

async function handleModulesStatus(event, customAsar = null) {
  if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
  try {
    const { loadModulesConfig, inspectDiskModules } = require('./modules-config');
    const cfg = loadModulesConfig();
    return {
      ok: true,
      data: cfg,
      disk: inspectDiskModules(customAsar),
      runtime: buildRuntimeModulesMeta(cfg, customAsar),
      configCorrupted: Boolean(cfg.__configCorrupted),
      configError: cfg.__configError || null
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function handleToggleModule(event, moduleName, enable, extraOpts = {}) {
  if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
  try {
    const { loadModulesConfig, saveModulesConfig, inspectDiskModules, normalizeClientLanguage } = require('./modules-config');
    const cfg = loadModulesConfig();
    if (moduleName === 'meter') {
      if (typeof extraOpts?.directBackupAccountQuotaQueryEnabled === 'boolean') {
        cfg.modules.meter.directBackupAccountQuotaQueryEnabled = extraOpts.directBackupAccountQuotaQueryEnabled;
      } else if (extraOpts?.key === 'directBackupAccountQuotaQueryEnabled') {
        cfg.modules.meter.directBackupAccountQuotaQueryEnabled = Boolean(enable);
      } else {
        return { ok: false, error: '未指定可修改的 meter 配置项' };
      }
      cfg.modules.meter.lastUpdated = new Date().toISOString();
      saveModulesConfig(cfg);
      const disk = inspectDiskModules(extraOpts?.asarPath || null);
      return {
        ok: true,
        status: 'config_toggled',
        data: cfg,
        disk,
        runtime: buildRuntimeModulesMeta(cfg, extraOpts?.asarPath),
        restartRequired: false,
        message: '已保存设置'
      };
    }
    if (moduleName !== 'chinese' && moduleName !== 'proxy') {
      return { ok: false, error: `不支持的模块: ${moduleName}` };
    }
    const targetEnable = Boolean(enable);
    const disk = inspectDiskModules(extraOpts?.asarPath || null);
    const ready = moduleName === 'chinese' ? Boolean(disk.chineseReady) : Boolean(disk.proxyReady);

    if (targetEnable && !ready) {
      const label = moduleName === 'chinese' ? '汉化' : '免 TUN 代理';
      return {
        ok: false,
        status: 'not_injected',
        data: cfg,
        disk,
        runtime: buildRuntimeModulesMeta(cfg, extraOpts?.asarPath),
        error: `当前客户端尚未注入${label}组件，请退出客户端后重新运行 install.bat 或 node cli.js install。`
      };
    }

    resolveBootChineseSnapshot(extraOpts?.asarPath);

    if (moduleName === 'proxy') {
      if (extraOpts.proxyUrl !== undefined) {
        const check = parseAndValidateProxyUrl(extraOpts.proxyUrl);
        if (!check.ok) {
          return { ok: false, status: 'invalid_config', data: cfg, disk, runtime: buildRuntimeModulesMeta(cfg, extraOpts?.asarPath), error: check.error };
        }
        cfg.modules.proxy.proxyUrl = check.value;
      } else if (targetEnable && !cfg.modules.proxy.proxyUrl) {
        return { ok: false, status: 'invalid_config', data: cfg, disk, runtime: buildRuntimeModulesMeta(cfg, extraOpts?.asarPath), error: '请先填写有效的本地代理地址' };
      }
      if (typeof extraOpts.bypassList === 'string') {
        cfg.modules.proxy.bypassList = extraOpts.bypassList.trim();
      }
      cfg.modules.proxy.enabled = targetEnable;
      cfg.modules.proxy.lastUpdated = new Date().toISOString();
    } else {
      const nextLang = normalizeClientLanguage(extraOpts?.language, targetEnable);
      cfg.modules.chinese.language = nextLang;
      cfg.modules.chinese.enabled = nextLang === 'zh-CN';
      cfg.modules.chinese.lastUpdated = new Date().toISOString();
    }

    saveModulesConfig(cfg);
    const runtime = buildRuntimeModulesMeta(cfg, extraOpts?.asarPath);
    const restartRequired = moduleName === 'proxy' ? Boolean(runtime.proxyNeedsRestart) : Boolean(runtime.chineseNeedsRestart);
    return {
      ok: true,
      status: 'config_toggled',
      data: cfg,
      disk,
      runtime,
      restartRequired,
      message: restartRequired ? '已保存设置，重启客户端后生效' : '已保存设置'
    };
  } catch (e) {
    return { ok: false, status: 'error', error: e.message };
  }
}

async function handleRestartHost(event, options = {}) {
  if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
  const targetApp = options?.appOverride || app;
  if (!targetApp || typeof targetApp.relaunch !== 'function' || typeof targetApp.quit !== 'function') {
    return { ok: true, supported: false };
  }
  const args = Array.isArray(options?.args) ? options.args : (Array.isArray(process.argv) ? process.argv.slice(1) : []);
  const delayMs = Number.isFinite(Number(options?.delayMs)) ? Number(options.delayMs) : 80;
  const trigger = () => {
    try {
      targetApp.relaunch({ args });
      targetApp.quit();
    } catch {}
  };
  if (delayMs <= 0) trigger();
  else setTimeout(trigger, delayMs);
  return { ok: true, supported: true };
}

let registered = false;
function registerIpcOnce() {
  if (registered || !ipcMain) return;
  registered = true;
  registerMeterIpcHandlers(ipcMain);
}

function registerMeterIpcHandlers(targetIpc) {
  if (!targetIpc) return;

  targetIpc.handle('context-meter:runtime-info', async (event) => {
    if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
    return { ok: true, ...buildBootBackendPayload() };
  });

  targetIpc.handle('context-meter:accounts-overview', async (event) => {
    const url = isLocalMainFrameSender(event);
    if (!url) throw new Error('仅允许本机主聊天窗口');
    try {
      const { getSharedAccountsManager } = require('./meter-accounts');
      const mgr = getSharedAccountsManager({ origin: url.origin, getLiveOrigins: getActiveHubWindowOrigins });
      await mgr.detectCurrentActiveAccount();
      if (typeof mgr.hydrateMissingAvatars === 'function') {
        try { await mgr.hydrateMissingAvatars({ localOnly: true }); } catch {}
      }
      return mgr.getOverviewState();
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

function isHostVersionAtLeast(minVer = '2.34.0') {
  try {
    const raw = typeof app?.getVersion === 'function' ? String(app.getVersion() || '').trim() : '';
    if (!raw) return true;
    const parse = (s) => s.replace(/^v/i, '').split(/[-+]/)[0].split('.').map(n => Number.parseInt(n, 10) || 0);
    const a = parse(raw);
    const b = parse(minVer);
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      const da = a[i] || 0;
      const db = b[i] || 0;
      if (da !== db) return da > db;
    }
    return true;
  } catch {
    return true;
  }
}

  targetIpc.handle('context-meter:accounts-action', async (event, payload) => {
    const url = isLocalMainFrameSender(event);
    if (!url) throw new Error('仅允许本机主聊天窗口');
    try {
      const { getSharedAccountsManager, dispatchAccountsAction, fetchActiveHostQuotaSnapshot } = require('./meter-accounts');
      const mgr = getSharedAccountsManager({ origin: url.origin, getLiveOrigins: getActiveHubWindowOrigins });
      const openWindowCount = Math.max(1, getActiveHubWindowOrigins().length);
      const requiresClientRestart = isHostVersionAtLeast('2.34.0');
      const hasRestartApi = typeof app?.relaunch === 'function' && typeof app?.quit === 'function';
      const deferRestart = payload?.deferRestart === true;
      const canAutoRestart = Boolean(requiresClientRestart && hasRestartApi);
      const restartClient = (!deferRestart && canAutoRestart)
        ? () => handleRestartHost(event)
        : undefined;
      let openExternalFn;
      try {
        const { shell } = require('electron');
        if (typeof shell?.openExternal === 'function') {
          openExternalFn = (authUrl) => shell.openExternal(authUrl);
        }
      } catch {}
      return await dispatchAccountsAction(mgr, payload || {}, {
        restartClient,
        requiresClientRestart,
        canAutoRestart,
        deferRestart,
        allowManualRestartPending: true,
        persistOnVerifyMismatch: payload?.persistOnVerifyMismatch !== false,
        ...(openExternalFn ? { openExternal: openExternalFn } : {}),
        fetchActiveHostSnapshot: () => fetchActiveHostQuotaSnapshot({ origin: url.origin }),
        openWindowCount
      });
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  targetIpc.handle('context-meter:open-external', async (event, targetUrl) => {
    if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
    let parsed = null;
    try { parsed = new URL(String(targetUrl || '').trim()); } catch {}
    const hostOk = parsed && parsed.protocol === 'https:' && (
      parsed.hostname === 'antigravity.google' ||
      (parsed.hostname === 'github.com' && parsed.pathname.toLowerCase().startsWith('/furina-he/antigravity-account-switcher'))
    );
    if (!hostOk) {
      return { ok: false, error: '仅允许打开官方白名单链接' };
    }
    try {
      const { shell } = require('electron');
      await shell.openExternal(parsed.toString());
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  targetIpc.handle('context-meter:get-quota', async (event) => {
    const url = isLocalMainFrameSender(event);
    if (!url) throw new Error('仅允许本机主聊天窗口');
    try {
      const { getSharedAccountsManager, fetchActiveHostQuotaSnapshot } = require('./meter-accounts');
      const mgr = getSharedAccountsManager({ origin: url.origin, getLiveOrigins: getActiveHubWindowOrigins });
      const res = await fetchActiveHostQuotaSnapshot({ origin: url.origin });
      if (res?.email && res?.snapshot) {
        mgr.syncActiveHostQuotaSnapshot(res, res.email);
      }
      return { ok: true, data: res, overview: mgr.getOverviewState() };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  targetIpc.handle('context-meter:modules-status', handleModulesStatus);
  targetIpc.handle('context-meter:toggle-module', handleToggleModule);

  targetIpc.handle('context-meter:test-proxy', async (event, proxyUrl) => {
    if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
    try {
      const { testProxyHealth } = require('./modules-config');
      return { ok: true, data: await testProxyHealth(proxyUrl) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  targetIpc.handle('context-meter:restart-host', handleRestartHost);

  targetIpc.handle('context-meter:maintenance-status', async (event, opts) => {
    if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
    try {
      const { getMaintenanceStatus } = require('./meter-maintenance');
      return await getMaintenanceStatus({
        checkRemote: Boolean(opts?.checkRemote),
        currentDir: __dirname
      });
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  targetIpc.handle('context-meter:maintenance-action', async (event, payload) => {
    if (!isLocalMainFrameSender(event)) throw new Error('仅允许本机主聊天窗口');
    try {
      const {
        getMaintenanceStatus,
        prepareUpdateSource,
        scheduleDeferredMaintenance
      } = require('./meter-maintenance');
      const act = String(payload?.action || '').trim();
      if (act === 'check') {
        return await getMaintenanceStatus({ checkRemote: true, currentDir: __dirname });
      }
      if (act === 'update_local' || act === 'update_github' || act === 'update_auto') {
        const mode = act === 'update_local' ? 'local' : (act === 'update_github' ? 'github' : 'auto');
        const prep = await prepareUpdateSource({ mode, currentDir: __dirname });
        if (!prep || !prep.ok) return prep || { ok: false, error: '准备更新源失败' };
        const sched = scheduleDeferredMaintenance({
          mode: 'update',
          sourceDir: prep.sourceDir,
          sourceKind: prep.sourceKind,
          commitSha: prep.commitSha || null,
          currentDir: __dirname,
          hostPid: process.pid,
          hostExe: (process.versions && process.versions.electron) ? process.execPath : null,
          hostArgs: Array.isArray(process.argv) ? process.argv.slice(1) : []
        });
        if (!sched || !sched.ok) return sched || { ok: false, error: '启动后台更新进程失败' };
        if (app && typeof app.quit === 'function' && payload?.noQuit !== true) {
          setTimeout(() => { try { app.quit(); } catch {} }, 220);
        }
        return {
          ...sched,
          restarting: Boolean(app && typeof app.quit === 'function'),
          message: prep.sourceKind === 'local'
            ? '已准备本地更新，Antigravity 将自动关闭、更新并重启'
            : `已下载最新更新${prep.commitShortSha ? ` (${prep.commitShortSha})` : ''}，Antigravity 将自动关闭、更新并重启`
        };
      }
      if (act === 'uninstall') {
        const sched = scheduleDeferredMaintenance({
          mode: 'uninstall',
          currentDir: __dirname,
          hostPid: process.pid,
          hostExe: (process.versions && process.versions.electron) ? process.execPath : null,
          hostArgs: Array.isArray(process.argv) ? process.argv.slice(1) : []
        });
        if (!sched || !sched.ok) return sched || { ok: false, error: '启动后台卸载进程失败' };
        if (app && typeof app.quit === 'function' && payload?.noQuit !== true) {
          setTimeout(() => { try { app.quit(); } catch {} }, 220);
        }
        return {
          ...sched,
          restarting: Boolean(app && typeof app.quit === 'function'),
          message: '已安排卸载还原，Antigravity 将自动关闭、恢复原版并重启'
        };
      }
      if (act === 'guard_enable') {
        const { enableAutoGuard } = require('./meter-guard');
        return enableAutoGuard({ currentDir: __dirname });
      }
      if (act === 'guard_disable') {
        const { disableAutoGuard } = require('./meter-guard');
        return disableAutoGuard({});
      }
      if (act === 'guard_check') {
        const { runGuardOnce, getGuardStatus } = require('./meter-guard');
        const res = await runGuardOnce({ force: true, waitOnLockMs: 0 });
        return { ...res, guard: getGuardStatus({}) };
      }
      return { ok: false, error: `未知维护操作: ${act}` };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });

  if (typeof targetIpc.on === 'function') {
    targetIpc.on('context-meter:get-chinese-config-sync', (event) => {
      if (!isLocalMainFrameSender(event)) {
        event.returnValue = { enabled: false, language: 'en', resolved: false };
        return;
      }
      try {
        const { loadModulesConfig } = require('./modules-config');
        const ch = loadModulesConfig()?.modules?.chinese;
        if (ch && typeof ch === 'object') {
          const enabled = ch.enabled !== false && ch.language !== 'en';
          event.returnValue = { enabled, language: ch.language || (enabled ? 'zh-CN' : 'en'), resolved: true };
          return;
        }
      } catch {}
      event.returnValue = { enabled: false, language: 'en', resolved: false };
    });
  }
}

const boundWindows = new WeakSet();
const boundWebContents = new WeakSet();
const injectionTimers = new WeakMap();
const wcProbeTimers = new WeakMap();

async function ensureMeterInjected(win, options = {}) {
  try {
    if (!win || win.isDestroyed?.()) return false;
    const wc = getWindowWebContents(win);
    const url = wc?.getURL?.() || '';
    if (!wc || wc.isDestroyed?.() || !/^https?:\/\/127\.0\.0\.1:\d+\//.test(url)) {
      const attempt = Number(options.attempt || 0);
      const delays = [300, 600, 1200, 2200];
      if (attempt < delays.length && !win.isDestroyed?.()) {
        const prev = injectionTimers.get(win);
        if (prev) clearTimeout(prev);
        injectionTimers.set(win, setTimeout(() => {
          injectionTimers.delete(win);
          void ensureMeterInjected(win, { ...options, attempt: attempt + 1 });
        }, delays[attempt]));
      }
      return false;
    }

    if (!options.force) {
      try {
        const alive = await wc.executeJavaScript(
          'Boolean(window.__AGAccountSwitcher && document.getElementById("ag-account-switcher"))'
        );
        if (alive === true) return true;
      } catch {}
    }

    const src = getRendererSource();
    if (!src) return false;
    await wc.executeJavaScript(src);
    return true;
  } catch (err) {
    const attempt = Number(options.attempt || 0);
    const delays = [400, 1200, 2500];
    if (attempt < delays.length && win && !win.isDestroyed?.()) {
      const prev = injectionTimers.get(win);
      if (prev) clearTimeout(prev);
      injectionTimers.set(win, setTimeout(() => {
        injectionTimers.delete(win);
        void ensureMeterInjected(win, { ...options, attempt: attempt + 1 });
      }, delays[attempt]));
    } else {
      console.warn('[Account Switcher]', err?.message || String(err));
    }
    return false;
  }
}

function installContextMeter(win) {
  registerIpcOnce();
  if (!win || win.isDestroyed?.()) return;

  if (!boundWindows.has(win)) {
    boundWindows.add(win);
    const onActive = () => { void ensureMeterInjected(win, { force: false }); };
    win.on?.('show', onActive);
    win.on?.('restore', onActive);
  }

  const bindToWc = (wc) => {
    if (!wc || boundWebContents.has(wc)) return;
    boundWebContents.add(wc);
    wc.on('did-finish-load', () => { void ensureMeterInjected(win, { force: true }); });
    wc.on('dom-ready', () => { void ensureMeterInjected(win, { force: false }); });
  };

  const initialWc = getWindowWebContents(win);
  if (initialWc) {
    bindToWc(initialWc);
  } else {
    const prevProbe = wcProbeTimers.get(win);
    if (prevProbe) clearInterval(prevProbe);
    let retries = 0;
    const probe = setInterval(() => {
      retries++;
      const wc = getWindowWebContents(win);
      if (wc) {
        clearInterval(probe);
        wcProbeTimers.delete(win);
        bindToWc(wc);
        void ensureMeterInjected(win, { force: false });
      } else if (retries >= 12 || !win || win.isDestroyed?.()) {
        clearInterval(probe);
        wcProbeTimers.delete(win);
      }
    }, 150);
    wcProbeTimers.set(win, probe);
    win.once?.('closed', () => {
      const t = wcProbeTimers.get(win);
      if (t) { clearInterval(t); wcProbeTimers.delete(win); }
    });
  }
}

try {
  if (app && typeof app.on === 'function') {
    const handleCreated = (_event, win) => {
      try {
        installContextMeter(win);
        void ensureMeterInjected(win, { force: false });
      } catch {}
    };
    app.on('browser-window-created', handleCreated);
    app.on('base-window-created', handleCreated);
    // 严格非阻塞退出钩子（不拦截窗口关闭、不做托盘劫持）：
    // 若开启了更新自动恢复，则在客户端退出时唤起短时独立守望进程以第一时间捕捉官方更新器覆盖 app.asar
    app.on('will-quit', () => {
      try {
        const { spawnPostQuitGuardWatcher } = require('./meter-guard');
        spawnPostQuitGuardWatcher();
      } catch {}
    });
  }
} catch {}

module.exports = {
  MAIN_CAPABILITIES,
  ensureProxyEnvironment,
  installContextMeter,
  ensureMeterInjected,
  registerMeterIpcHandlers,
  handleModulesStatus,
  handleToggleModule,
  handleRestartHost,
  getWindowWebContents,
  getActiveHubWindowOrigins,
  getStateDir
};
