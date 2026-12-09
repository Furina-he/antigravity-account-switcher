'use strict';

/**
 * Antigravity Account Switcher — 免改盘 CDP 热挂载本地回环桥接服务 (live-host.js)
 * 仅用于 `node cli.js live`；持久化安装 (`node cli.js install`) 时由 Electron IPC 直接处理。
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { connect, normalizeLoopbackOrigin, getAppDataDir } = require('./local-api');
const { normalizeProxyUrl, normalizeBypassListForCompare, parseAndValidateProxyUrl } = require('./meter-proxy');
const { getStateDir } = require('./asar-engine');
const { PROJECT_VERSION, getHostCoreBuildId } = require('./modules-config');

const MAX_BODY_BYTES = 256 * 1024;
const ALLOWED_ROUTES = [
  '/runtime-info',
  '/accounts-overview',
  '/accounts-action',
  '/quota',
  '/modules-status',
  '/toggle-module',
  '/test-proxy',
  '/maintenance-status',
  '/maintenance-action',
  '/shutdown'
];

const LIVE_HOST_STARTED_AT = Date.now();
const LIVE_HOST_BUILD_ID = getHostCoreBuildId(__dirname);
const LIVE_CAPABILITIES = Object.freeze({
  accounts: true,
  quota: true,
  modules: true,
  restartHost: false
});

function timingSafeTokenEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function buildRuntimeMeta(cfg) {
  const envProxy = normalizeProxyUrl(process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '');
  const envBypass = normalizeBypassListForCompare(process.env.NO_PROXY || '');
  const dp = cfg?.modules?.proxy || {};
  const dUrl = normalizeProxyUrl(dp.proxyUrl || '');
  const dBypass = normalizeBypassListForCompare(dp.bypassList || '');
  return {
    proxyActive: Boolean(envProxy),
    runtimeProxyUrl: envProxy || null,
    proxyNeedsRestart: Boolean(dp.enabled) !== Boolean(envProxy) || (Boolean(dp.enabled) && (dUrl !== envProxy || dBypass !== envBypass)),
    chineseActive: Boolean(cfg?.modules?.chinese?.enabled),
    chineseNeedsRestart: true
  };
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function createLiveRequestHandler({ api, secret, getAllowedOrigins = null, onShutdown = null, startedAt = LIVE_HOST_STARTED_AT }) {
  const resolveAllowedSet = () => {
    const set = new Set();
    const add = (raw) => {
      if (!raw || typeof raw !== 'string') return;
      const t = raw.trim();
      if (!t) return;
      set.add(normalizeLoopbackOrigin(t) || t);
    };
    if (typeof getAllowedOrigins === 'function') (getAllowedOrigins() || []).forEach(add);
    if (Array.isArray(api?.origins)) api.origins.forEach(add);
    if (api?.origin) add(api.origin);
    return set;
  };

  return async (req, res) => {
    const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const reqOrigin = normalizeLoopbackOrigin(rawOrigin) || rawOrigin;
    const allowedSet = resolveAllowedSet();
    if (!reqOrigin || !allowedSet.has(reqOrigin)) { res.writeHead(403); res.end(); return; }

    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,X-AG-Context-Token');
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== 'POST' || !ALLOWED_ROUTES.includes(req.url) || !timingSafeTokenEqual(req.headers['x-ag-context-token'], secret)) {
      res.writeHead(403);
      res.end();
      return;
    }

    let body = '';
    let bodyBytes = 0;
    let exceeded = false;
    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        exceeded = true;
        sendJson(res, 413, { ok: false, error: '请求体积超出限制' });
        req.destroy();
        return;
      }
      body += chunk;
    });

    req.on('end', async () => {
      if (exceeded) return;
      try {
        const request = JSON.parse(body || '{}');
        const targetOrigin = normalizeLoopbackOrigin(request?.origin) || reqOrigin;

        if (req.url === '/runtime-info') {
          return sendJson(res, 200, {
            ok: true,
            backendVersion: PROJECT_VERSION,
            hostBuildId: LIVE_HOST_BUILD_ID,
            backendSource: 'live-host',
            pid: process.pid,
            startedAt,
            capabilities: { ...LIVE_CAPABILITIES },
            origins: Array.from(allowedSet)
          });
        }
        if (req.url === '/shutdown') {
          sendJson(res, 200, { ok: true, shuttingDown: true, pid: process.pid });
          if (typeof onShutdown === 'function') setImmediate(() => { try { onShutdown(); } catch {} });
          return;
        }
        if (req.url === '/accounts-overview') {
          const { getSharedAccountsManager } = require('./meter-accounts');
          const mgr = getSharedAccountsManager({ origin: targetOrigin });
          await mgr.detectCurrentActiveAccount();
          if (typeof mgr.hydrateMissingAvatars === 'function') {
            try { await mgr.hydrateMissingAvatars({ localOnly: true }); } catch {}
          }
          return sendJson(res, 200, mgr.getOverviewState());
        }
        if (req.url === '/accounts-action') {
          const { getSharedAccountsManager, dispatchAccountsAction, fetchActiveHostQuotaSnapshot } = require('./meter-accounts');
          const mgr = getSharedAccountsManager({ origin: targetOrigin });
          return sendJson(res, 200, await dispatchAccountsAction(mgr, request, {
            requiresClientRestart: true,
            canAutoRestart: false,
            deferRestart: request?.deferRestart === true,
            allowManualRestartPending: true,
            persistOnVerifyMismatch: request?.persistOnVerifyMismatch !== false,
            fetchActiveHostSnapshot: () => fetchActiveHostQuotaSnapshot({ origin: targetOrigin })
          }));
        }
        if (req.url === '/quota') {
          const { getSharedAccountsManager, fetchActiveHostQuotaSnapshot } = require('./meter-accounts');
          const mgr = getSharedAccountsManager({ origin: targetOrigin });
          const data = await fetchActiveHostQuotaSnapshot({ origin: targetOrigin });
          if (data?.email && data?.snapshot) mgr.syncActiveHostQuotaSnapshot(data, data.email);
          return sendJson(res, 200, { ok: true, data, overview: mgr.getOverviewState() });
        }
        if (req.url === '/modules-status') {
          const { loadModulesConfig, inspectDiskModules } = require('./modules-config');
          const cfg = loadModulesConfig();
          return sendJson(res, 200, {
            ok: true,
            data: cfg,
            disk: inspectDiskModules(request?.asarPath || null),
            runtime: buildRuntimeMeta(cfg)
          });
        }
        if (req.url === '/toggle-module') {
          const { loadModulesConfig, saveModulesConfig, inspectDiskModules, normalizeClientLanguage } = require('./modules-config');
          const cfg = loadModulesConfig();
          const mod = request?.name;
          const targetEnable = Boolean(request?.enable);
          const extra = request?.opts || {};
          if (mod === 'meter') {
            if (typeof extra.directBackupAccountQuotaQueryEnabled === 'boolean') {
              cfg.modules.meter.directBackupAccountQuotaQueryEnabled = extra.directBackupAccountQuotaQueryEnabled;
            } else if (extra.key === 'directBackupAccountQuotaQueryEnabled') {
              cfg.modules.meter.directBackupAccountQuotaQueryEnabled = targetEnable;
            } else {
              return sendJson(res, 200, { ok: false, error: '未指定可修改的 meter 配置项' });
            }
            cfg.modules.meter.lastUpdated = new Date().toISOString();
            saveModulesConfig(cfg);
            return sendJson(res, 200, {
              ok: true,
              status: 'config_toggled',
              data: cfg,
              disk: inspectDiskModules(extra.asarPath || null),
              runtime: buildRuntimeMeta(cfg),
              restartRequired: false,
              message: '已保存设置'
            });
          }
          if (mod !== 'chinese' && mod !== 'proxy') return sendJson(res, 200, { ok: false, error: `不支持的模块: ${mod}` });
          const disk = inspectDiskModules(extra.asarPath || null);
          const ready = mod === 'chinese' ? Boolean(disk.chineseReady) : Boolean(disk.proxyReady);
          if (targetEnable && !ready) {
            return sendJson(res, 200, {
              ok: false,
              status: 'not_injected',
              data: cfg,
              disk,
              runtime: buildRuntimeMeta(cfg),
              error: `当前客户端尚未持久化注入${mod === 'chinese' ? '汉化' : '免 TUN 代理'}组件，请退出客户端后运行 node cli.js install。`
            });
          }
          if (mod === 'proxy') {
            if (extra.proxyUrl !== undefined) {
              const check = parseAndValidateProxyUrl(extra.proxyUrl);
              if (!check.ok) return sendJson(res, 200, { ok: false, status: 'invalid_config', error: check.error, data: cfg });
              cfg.modules.proxy.proxyUrl = check.value;
            }
            if (typeof extra.bypassList === 'string') cfg.modules.proxy.bypassList = extra.bypassList.trim();
            cfg.modules.proxy.enabled = targetEnable;
            cfg.modules.proxy.lastUpdated = new Date().toISOString();
          } else {
            const nextLang = normalizeClientLanguage(extra.language, targetEnable);
            cfg.modules.chinese.language = nextLang;
            cfg.modules.chinese.enabled = nextLang === 'zh-CN';
            cfg.modules.chinese.lastUpdated = new Date().toISOString();
          }
          saveModulesConfig(cfg);
          return sendJson(res, 200, {
            ok: true,
            status: 'config_toggled',
            data: cfg,
            disk,
            runtime: buildRuntimeMeta(cfg),
            restartRequired: true,
            message: '已保存设置，重启客户端后生效'
          });
        }
        if (req.url === '/test-proxy') {
          const { testProxyHealth } = require('./modules-config');
          return sendJson(res, 200, { ok: true, data: await testProxyHealth(request?.proxyUrl) });
        }
        if (req.url === '/maintenance-status') {
          const { getMaintenanceStatus } = require('./meter-maintenance');
          return sendJson(res, 200, await getMaintenanceStatus({ checkRemote: Boolean(request?.checkRemote), currentDir: __dirname }));
        }
        if (req.url === '/maintenance-action') {
          const { getMaintenanceStatus, prepareUpdateSource } = require('./meter-maintenance');
          const act = String(request?.action || '').trim();
          if (act === 'check') {
            return sendJson(res, 200, await getMaintenanceStatus({ checkRemote: true, currentDir: __dirname }));
          }
          if (act === 'guard_enable') {
            const { enableAutoGuard } = require('./meter-guard');
            return sendJson(res, 200, enableAutoGuard({ currentDir: __dirname }));
          }
          if (act === 'guard_disable') {
            const { disableAutoGuard } = require('./meter-guard');
            return sendJson(res, 200, disableAutoGuard({}));
          }
          if (act === 'guard_check') {
            const { runGuardOnce, getGuardStatus } = require('./meter-guard');
            const checkRes = await runGuardOnce({ force: true, waitOnLockMs: 0 });
            return sendJson(res, 200, { ...checkRes, guard: getGuardStatus({}) });
          }
          if (act === 'update_local' || act === 'update_github' || act === 'update_auto') {
            const mode = act === 'update_local' ? 'local' : (act === 'update_github' ? 'github' : 'auto');
            const prep = await prepareUpdateSource({ mode, currentDir: __dirname });
            return sendJson(res, 200, prep?.ok
              ? { ok: false, error: '当前处于 CDP 热挂载模式，请退出 Antigravity 后运行 node cli.js update 或 install.bat 完成持久化更新' }
              : (prep || { ok: false, error: '准备更新源失败' }));
          }
          return sendJson(res, 200, { ok: false, error: '当前处于 CDP 热挂载模式，请运行 node cli.js restore 完成卸载' });
        }
      } catch (e) {
        sendJson(res, 200, { ok: false, error: e.message });
      }
    });
  };
}

function getCliArgValue(flagName) {
  const idx = process.argv.indexOf(flagName);
  return idx >= 0 && idx + 1 < process.argv.length ? String(process.argv[idx + 1] || '').trim() : '';
}

function parseInitialOrigins() {
  const b64 = getCliArgValue('--origins-b64');
  let raw = String(process.env.AG_LIVE_ORIGINS || '').trim();
  if (!raw && b64) {
    try { raw = Buffer.from(b64, 'base64').toString('utf8').trim(); } catch {}
  }
  if (!raw) return [];
  try {
    if (raw.startsWith('[')) {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? Array.from(new Set(arr.map(normalizeLoopbackOrigin).filter(Boolean))) : [];
    }
  } catch {}
  return Array.from(new Set(raw.split(/[,;\s]+/).map(normalizeLoopbackOrigin).filter(Boolean)));
}

function probeOriginAlive(origin) {
  return new Promise((resolve) => {
    const safe = normalizeLoopbackOrigin(origin);
    if (!safe) return resolve(false);
    const transport = safe.startsWith('https:') ? https : http;
    const req = transport.request(safe + '/', { agent: false, rejectUnauthorized: false, method: 'GET' }, res => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
    req.end();
  });
}

function discoverCdpPageOrigins() {
  return new Promise((resolve) => {
    try {
      const portFile = path.join(getAppDataDir(), 'Antigravity', 'DevToolsActivePort');
      if (!fs.existsSync(portFile)) return resolve([]);
      const port = Number(fs.readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
      if (!Number.isFinite(port) || port <= 0) return resolve([]);
      const req = http.get(`http://127.0.0.1:${port}/json/list`, { agent: false }, res => {
        let d = '';
        res.on('data', c => d += c);
        res.on('end', () => {
          try {
            const pages = JSON.parse(d);
            resolve(Array.from(new Set(
              (Array.isArray(pages) ? pages : [])
                .filter(p => p && p.type === 'page' && /^https?:\/\/127\.0\.0\.1:\d+\//.test(p.url))
                .map(p => normalizeLoopbackOrigin(p.url))
                .filter(Boolean)
            )));
          } catch { resolve([]); }
        });
      });
      req.setTimeout(2000, () => { req.destroy(); resolve([]); });
      req.on('error', () => resolve([]));
    } catch { resolve([]); }
  });
}

async function startLiveHost() {
  const envOrigins = parseInitialOrigins();
  let currentOrigins = envOrigins;
  let api = null;
  if (currentOrigins.length > 0) {
    let lastErr = null;
    for (const o of currentOrigins) {
      try { api = await connect({ origin: o }); break; } catch (e) { lastErr = e; }
    }
    if (!api) throw lastErr || new Error('Antigravity 本地连接尚未就绪');
    api.origins = currentOrigins.includes(api.origin) ? currentOrigins : [api.origin, ...currentOrigins];
  } else {
    api = await connect();
    currentOrigins = Array.isArray(api.origins) && api.origins.length ? api.origins : [api.origin];
  }

  const secret = crypto.randomBytes(32).toString('hex');
  const stampRaw = process.env.AG_LIVE_STAMP_PATH || getCliArgValue('--stamp');
  const stamp = stampRaw ? path.resolve(stampRaw) : path.join(getStateDir(), '.live-session.json');

  let checkTimer = null;
  let server = null;
  let shuttingDown = false;
  const shutdownGracefully = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (checkTimer) { clearInterval(checkTimer); checkTimer = null; }
    for (const p of Array.from(new Set([stamp, path.join(getStateDir(), '.live-session.json')]))) {
      try {
        if (fs.existsSync(p) && JSON.parse(fs.readFileSync(p, 'utf8'))?.pid === process.pid) fs.unlinkSync(p);
      } catch {}
    }
    if (server) {
      try {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 500).unref();
      } catch { process.exit(0); }
    } else {
      process.exit(0);
    }
  };

  server = http.createServer(createLiveRequestHandler({
    api,
    secret,
    getAllowedOrigins: () => currentOrigins,
    onShutdown: shutdownGracefully
  }));

  server.listen(0, '127.0.0.1', () => {
    const info = {
      port: server.address().port,
      token: secret,
      pid: process.pid,
      origin: api.origin,
      origins: currentOrigins,
      version: PROJECT_VERSION,
      hostBuildId: LIVE_HOST_BUILD_ID,
      backendSource: 'live-host',
      capabilities: Object.keys(LIVE_CAPABILITIES).filter(k => LIVE_CAPABILITIES[k]),
      startedAt: LIVE_HOST_STARTED_AT
    };
    fs.mkdirSync(path.dirname(stamp), { recursive: true });
    const tmp = `${stamp}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(info, null, 2));
    fs.renameSync(tmp, stamp);
    console.log('Account Switcher local bridge ready on loopback port ' + info.port);
  });

  let misses = 0;
  checkTimer = setInterval(async () => {
    if (shuttingDown) return;
    try {
      const cdpOrigins = await discoverCdpPageOrigins();
      if (cdpOrigins.length > 0) {
        currentOrigins = Array.from(new Set([...cdpOrigins, ...envOrigins]));
        misses = 0;
        return;
      }
      if (envOrigins.length > 0 && (await Promise.all(envOrigins.map(probeOriginAlive))).some(Boolean)) {
        misses = 0;
        return;
      }
      if (++misses >= 3) shutdownGracefully();
    } catch {
      if (++misses >= 3) shutdownGracefully();
    }
  }, 10000);
}

if (require.main === module) {
  startLiveHost().catch(e => { console.error(e.message); process.exitCode = 1; });
}

module.exports = {
  ALLOWED_ROUTES,
  LIVE_CAPABILITIES,
  LIVE_HOST_BUILD_ID,
  createLiveRequestHandler,
  startLiveHost
};
