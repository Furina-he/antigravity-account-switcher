'use strict';

/**
 * Antigravity Account Switcher — 模块配置中心 (modules-config.js)
 * 仅管理：
 * - chinese: 客户端简体中文界面汉化开关
 * - proxy: 免 TUN 本地代理开关与地址
 * 保持与旧版 AntigravityContextMeter/modules.json 完全兼容。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { getStateDir } = require('./asar-engine');
const { safeWriteJsonSync } = require('./meter-storage');
const { parseAndValidateProxyUrl } = require('./meter-proxy');

const SCHEMA_VERSION = '1.0.0';
const FALLBACK_PROJECT_VERSION = '1.0.0';

const DEFAULT_BYPASS_LIST = 'localhost,127.0.0.1,::1,127.0.0.0/8,10.0.0.0/8,192.168.0.0/16,172.16.0.0/12,<local>';

function resolveProjectVersion() {
  for (const pkgPath of [
    path.join(__dirname, 'package.json'),
    path.join(__dirname, '..', 'package.json')
  ]) {
    try {
      if (fs.existsSync(pkgPath)) {
        const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        if (
          parsed &&
          (parsed.name === 'antigravity-account-switcher' || parsed.name === 'antigravity-context-viewer') &&
          typeof parsed.version === 'string' &&
          parsed.version.trim()
        ) {
          return parsed.version.trim();
        }
      }
    } catch {}
  }
  return FALLBACK_PROJECT_VERSION;
}

const PROJECT_VERSION = resolveProjectVersion();

const DEFAULT_CONFIG = {
  schemaVersion: SCHEMA_VERSION,
  modules: {
    meter: {
      enabled: true,
      directBackupAccountQuotaQueryEnabled: false
    },
    chinese: {
      enabled: false,
      language: 'en',
      lastUpdated: null
    },
    proxy: {
      enabled: false,
      proxyUrl: 'http://127.0.0.1:7897',
      bypassList: DEFAULT_BYPASS_LIST,
      lastTestedAt: null
    }
  }
};

function normalizeClientLanguage(val, enabledHint) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'zh-cn' || s === 'zh' || s === 'zh-hans' || s === 'cn') return 'zh-CN';
  if (s === 'en' || s === 'english' || s === 'en-us') return 'en';
  if (enabledHint === true) return 'zh-CN';
  return 'en';
}

function resolveModulesStateDir(options = {}) {
  if (options && typeof options.stateDir === 'string' && options.stateDir.trim()) {
    return path.resolve(options.stateDir.trim());
  }
  return getStateDir();
}

function getModulesConfigPath(options = {}) {
  return path.join(resolveModulesStateDir(options), 'modules.json');
}

function detectAndMigrateLegacyConfigs(options = {}) {
  const home = options.homeDir || os.homedir();
  const platform = options.platform || process.platform;
  const localApp = platform === 'win32'
    ? (options.localAppData || process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'))
    : platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : (process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'));

  let legacyProxyFound = null;
  for (const lp of [
    path.join(localApp, 'AntigravityProxyNoTun', 'config.json'),
    path.join(resolveModulesStateDir(options), 'proxy.json')
  ]) {
    if (fs.existsSync(lp)) {
      try {
        const raw = JSON.parse(fs.readFileSync(lp, 'utf8'));
        if (raw.proxyUrl || raw.httpProxy) {
          legacyProxyFound = {
            enabled: raw.enabled !== false,
            proxyUrl: raw.proxyUrl || raw.httpProxy || 'http://127.0.0.1:7897',
            bypassList: raw.bypassList || raw.noProxy || DEFAULT_BYPASS_LIST,
            source: lp
          };
          break;
        }
      } catch {}
    }
  }

  let legacyChineseFound = null;
  for (const lcp of [
    path.join(localApp, 'AntigravityChinese', 'installation.json'),
    path.join(localApp, 'AntigravityChinese', 'config.json')
  ]) {
    if (fs.existsSync(lcp)) {
      legacyChineseFound = { detected: true, source: lcp };
      break;
    }
  }

  return { proxy: legacyProxyFound, chinese: legacyChineseFound };
}

function isPlainObject(val) {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function validateModulesSchema(parsed) {
  if (!isPlainObject(parsed)) return { ok: false, error: '配置文件根节点必须是 JSON 对象' };
  if (!isPlainObject(parsed.modules)) return { ok: false, error: '配置文件缺少有效的 modules 对象' };
  const mods = parsed.modules;
  for (const key of ['meter', 'chinese', 'proxy']) {
    if (mods[key] !== undefined && !isPlainObject(mods[key])) {
      return { ok: false, error: `配置文件中 modules.${key} 字段格式非法` };
    }
  }
  if (mods.meter) {
    if (mods.meter.directBackupAccountQuotaQueryEnabled !== undefined && typeof mods.meter.directBackupAccountQuotaQueryEnabled !== 'boolean') {
      return { ok: false, error: 'modules.meter.directBackupAccountQuotaQueryEnabled 必须为布尔值' };
    }
  }
  if (mods.proxy) {
    if (mods.proxy.enabled !== undefined && typeof mods.proxy.enabled !== 'boolean') {
      return { ok: false, error: 'modules.proxy.enabled 必须为布尔值' };
    }
    if (mods.proxy.proxyUrl !== undefined && mods.proxy.proxyUrl !== null && typeof mods.proxy.proxyUrl !== 'string') {
      return { ok: false, error: 'modules.proxy.proxyUrl 必须为字符串' };
    }
  }
  if (mods.chinese) {
    if (mods.chinese.enabled !== undefined && typeof mods.chinese.enabled !== 'boolean') {
      return { ok: false, error: 'modules.chinese.enabled 必须为布尔值' };
    }
    if (mods.chinese.language !== undefined && mods.chinese.language !== null && typeof mods.chinese.language !== 'string') {
      return { ok: false, error: 'modules.chinese.language 必须为字符串' };
    }
  }
  return { ok: true };
}

function attachConfigCorruptionMeta(target, cfgPath, errorMsg) {
  Object.defineProperties(target, {
    __configCorrupted: { value: true, enumerable: false, configurable: true },
    __configError: { value: errorMsg, enumerable: false, configurable: true },
    __corruptedConfigPath: { value: cfgPath, enumerable: false, configurable: true }
  });
  return target;
}

function loadModulesConfig(options = {}) {
  const cfgPath = getModulesConfigPath(options);
  const current = JSON.parse(JSON.stringify(DEFAULT_CONFIG));

  if (fs.existsSync(cfgPath)) {
    try {
      const rawText = fs.readFileSync(cfgPath, 'utf8');
      if (!rawText || !rawText.trim()) {
        return attachConfigCorruptionMeta(current, cfgPath, '配置文件为空，已保持默认关闭状态');
      }
      const parsed = JSON.parse(rawText);
      const check = validateModulesSchema(parsed);
      if (!check.ok) {
        return attachConfigCorruptionMeta(current, cfgPath, `${check.error}，已保持默认关闭状态`);
      }

      current.modules.meter = Object.assign({}, DEFAULT_CONFIG.modules.meter, parsed.modules.meter || {});
      current.modules.chinese = {
        ...DEFAULT_CONFIG.modules.chinese,
        ...(parsed.modules.chinese || {})
      };
      delete current.modules.chinese.brandTitle;
      current.modules.chinese.language = normalizeClientLanguage(
        parsed.modules.chinese?.language,
        current.modules.chinese.enabled === true
      );
      current.modules.chinese.enabled = current.modules.chinese.language === 'zh-CN';
      current.modules.proxy = Object.assign({}, DEFAULT_CONFIG.modules.proxy, parsed.modules.proxy || {});
      return current;
    } catch (e) {
      return attachConfigCorruptionMeta(current, cfgPath, `配置文件解析失败: ${e?.message || 'JSON 语法错误'}`);
    }
  }

  const legacy = detectAndMigrateLegacyConfigs(options);
  if (legacy.proxy) {
    current.modules.proxy.enabled = legacy.proxy.enabled;
    current.modules.proxy.proxyUrl = legacy.proxy.proxyUrl;
    current.modules.proxy.bypassList = legacy.proxy.bypassList;
    current.modules.proxy.migratedFrom = legacy.proxy.source;
  }
  if (legacy.chinese?.detected) {
    current.modules.chinese.enabled = true;
    current.modules.chinese.language = 'zh-CN';
    current.modules.chinese.migratedFrom = legacy.chinese.source;
  }

  saveModulesConfig(current, options);
  return current;
}

function saveModulesConfig(cfg, options = {}) {
  const cfgPath = getModulesConfigPath(options);
  fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
  if (fs.existsSync(cfgPath)) {
    try {
      const existingRaw = fs.readFileSync(cfgPath, 'utf8');
      const parsed = existingRaw && existingRaw.trim() ? JSON.parse(existingRaw) : null;
      if (!parsed || !validateModulesSchema(parsed).ok) {
        fs.copyFileSync(cfgPath, `${cfgPath}.corrupt.${Date.now()}.bak`);
      }
    } catch {
      try { fs.copyFileSync(cfgPath, `${cfgPath}.corrupt.${Date.now()}.bak`); } catch {}
    }
  }
  const res = safeWriteJsonSync(cfgPath, cfg, {
    validate: (data) => isPlainObject(data) && validateModulesSchema(data).ok
  });
  if (!res.ok) {
    throw new Error(`保存模块配置失败 (${res.phase || 'write'}): ${res.error || '未知错误'}`);
  }
}

function testSocks5Proxy(host, port, targetHost = null, targetPort = 80, timeoutMs = 2500) {
  const net = require('net');
  return new Promise((resolve) => {
    let settled = false;
    const sock = net.createConnection({ host, port });
    const done = (ok, detail = null) => {
      if (settled) return;
      settled = true;
      try { sock.destroy(); } catch {}
      resolve({ ok, detail });
    };
    const timer = setTimeout(() => done(false, 'timeout'), timeoutMs);
    sock.setTimeout(timeoutMs, () => { clearTimeout(timer); done(false, 'timeout'); });
    sock.on('error', (e) => { clearTimeout(timer); done(false, e?.code || e?.message || 'socket_error'); });

    let stage = 'greeting';
    let chunks = [];
    sock.on('connect', () => sock.write(Buffer.from([0x05, 0x01, 0x00])));
    sock.on('data', (chunk) => {
      chunks.push(chunk);
      const buf = Buffer.concat(chunks);
      if (stage === 'greeting') {
        if (buf.length < 2) return;
        if (buf[0] !== 0x05 || buf[1] === 0xff) { clearTimeout(timer); return done(false, 'socks5_greeting_rejected'); }
        if (!targetHost) { clearTimeout(timer); return done(true, null); }
        chunks = [buf.subarray(2)];
        stage = 'connect';
        const hostBuf = Buffer.from(targetHost, 'utf8');
        const req = Buffer.alloc(7 + hostBuf.length);
        req[0] = 0x05;
        req[1] = 0x01;
        req[2] = 0x00;
        req[3] = 0x03;
        req[4] = hostBuf.length;
        hostBuf.copy(req, 5);
        req.writeUInt16BE(targetPort, 5 + hostBuf.length);
        sock.write(req);
        return;
      }
      if (stage === 'connect') {
        if (buf.length < 4) return;
        if (buf[0] === 0x05 && buf[1] === 0x00) {
          stage = 'http';
          chunks = [];
          sock.write(`GET /generate_204 HTTP/1.1\r\nHost: ${targetHost}\r\nConnection: close\r\n\r\n`);
          return;
        }
        clearTimeout(timer);
        return done(false, `socks5_connect_err_${buf[1]}`);
      }
      if (stage === 'http') {
        const m = buf.toString('latin1').match(/^HTTP\/\d\.\d\s+(\d{3})/);
        if (m) {
          const code = Number(m[1]);
          clearTimeout(timer);
          done(code >= 200 && code < 400, `http_${code}`);
        }
      }
    });
  });
}

async function testProxyHealth(proxyUrlStr) {
  const report = {
    configValid: false,
    proxyReachable: false,
    internetReachable: false,
    error: null,
    testedAt: new Date().toISOString()
  };

  const parsedCheck = parseAndValidateProxyUrl(proxyUrlStr);
  if (!parsedCheck.ok) {
    report.error = parsedCheck.error;
    return report;
  }
  report.configValid = true;
  const u = new URL(parsedCheck.value);
  const { isSocks, port } = parsedCheck;

  try {
    let reachable = false;
    if (isSocks) {
      reachable = (await testSocks5Proxy(u.hostname, port, null, 80, 2500)).ok;
    } else {
      reachable = await new Promise(resolve => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const req = http.request({
          host: u.hostname,
          port,
          method: 'CONNECT',
          path: 'www.google.com:443',
          timeout: 2500
        });
        req.on('connect', (_res, socket) => { try { socket?.destroy(); } catch {} req.destroy(); finish(true); });
        req.on('response', (res) => { res.resume(); req.destroy(); finish(res.statusCode >= 200 && res.statusCode < 500); });
        req.on('error', () => { req.destroy(); finish(false); });
        req.on('timeout', () => { req.destroy(); finish(false); });
        req.end();
      });
    }
    report.proxyReachable = reachable;
    if (!reachable) {
      report.error = `本地代理端口 (${u.hostname}:${port}) 无法连接，请确认代理软件已启动`;
      return report;
    }
  } catch (e) {
    report.error = `本地代理端口检测异常: ${e.message}`;
    return report;
  }

  try {
    let internetOk = false;
    if (isSocks) {
      internetOk = (await testSocks5Proxy(u.hostname, port, 'www.google.com', 80, 3500)).ok;
    } else {
      internetOk = await new Promise(resolve => {
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const req = http.request({
          host: u.hostname,
          port,
          method: 'GET',
          path: 'http://www.google.com/generate_204',
          timeout: 3500,
          headers: { Host: 'www.google.com' }
        }, res => {
          res.resume();
          finish(res.statusCode >= 200 && res.statusCode < 400);
        });
        req.on('error', () => finish(false));
        req.on('timeout', () => { req.destroy(); finish(false); });
        req.end();
      });
    }
    report.internetReachable = internetOk;
    if (!internetOk) {
      report.error = '代理端口可连接，但外网访问无响应，请检查节点状态';
    }
  } catch (e) {
    report.error = `外网连通性测试异常: ${e.message}`;
  }

  return report;
}

function acquireFileLock(targetPath, timeoutMs = 6000) {
  const lockFile = targetPath + '.lock';
  const start = Date.now();
  while (true) {
    try {
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      return {
        lockFile,
        release: () => { try { fs.unlinkSync(lockFile); } catch {} }
      };
    } catch {
      if (Date.now() - start >= timeoutMs) {
        throw new Error(`获取目标文件互斥锁超时 (${lockFile})：当前有其他安装或卸载任务正在操作。`);
      }
      try {
        const pid = parseInt(fs.readFileSync(lockFile, 'utf8'), 10);
        if (pid && !isNaN(pid)) {
          let running = true;
          try { process.kill(pid, 0); } catch { running = false; }
          if (!running) {
            fs.unlinkSync(lockFile);
            continue;
          }
        }
      } catch {}
      const endWait = Date.now() + 50;
      while (Date.now() < endWait) {}
    }
  }
}

const diskModulesCache = new Map();

function invalidateDiskModulesCache(customPath = null) {
  if (!customPath) diskModulesCache.clear();
  else diskModulesCache.delete(path.resolve(String(customPath)));
}

function inspectDiskModules(customPath = null, options = {}) {
  const { findAsarPath, builtinAsar, loadAsarEngine, getRawFs } = require('./asar-engine');
  const { TAGS } = require('./modular-installer');
  const rawFs = typeof getRawFs === 'function' ? getRawFs() : fs;
  let asarPath = null;
  try { asarPath = findAsarPath(customPath); } catch {}
  if ((!asarPath || !rawFs.existsSync(asarPath)) && !customPath) {
    try {
      const manifestPath = path.join(resolveModulesStateDir(options), 'installation.json');
      if (rawFs.existsSync(manifestPath)) {
        const m = JSON.parse(rawFs.readFileSync(manifestPath, 'utf8'));
        const recPath = m && (m.installed || m.targetPath);
        if (typeof recPath === 'string' && recPath.trim() && rawFs.existsSync(recPath.trim())) {
          asarPath = recPath.trim();
        }
      }
    } catch {}
  }
  if (!asarPath || !rawFs.existsSync(asarPath)) {
    return {
      found: false,
      asarPath: null,
      meter: false,
      meterReady: false,
      chinese: false,
      chineseReady: false,
      chineseStatus: 'unknown',
      chineseReason: '未找到 Antigravity app.asar',
      proxy: false,
      proxyReady: false,
      proxyStatus: 'unknown',
      proxyReason: '未找到 Antigravity app.asar'
    };
  }

  const useCache = !options._asar && !options._builtinAsar && options.forceRefresh !== true;
  const cacheKey = path.resolve(asarPath);
  let statSig = null;
  if (useCache) {
    try {
      const st = rawFs.statSync(asarPath);
      statSig = `${st.size}:${st.mtimeMs}`;
      const hit = diskModulesCache.get(cacheKey);
      if (hit && hit.statSig === statSig) return { ...hit.result };
    } catch {}
  }

  let utilsStr = '';
  let preloadStr = '';
  let entries = [];
  try {
    const asar = options._asar || loadAsarEngine();
    const primaryAsar = options._builtinAsar || builtinAsar;
    try { utilsStr = primaryAsar.extractFile(asarPath, 'dist/utils.js').toString('utf8'); }
    catch { utilsStr = asar.extractFile(asarPath, 'dist/utils.js').toString('utf8'); }
    try { preloadStr = primaryAsar.extractFile(asarPath, 'dist/preload.js').toString('utf8'); }
    catch { preloadStr = asar.extractFile(asarPath, 'dist/preload.js').toString('utf8'); }
    try { entries = primaryAsar.listPackage(asarPath); }
    catch { entries = asar.listPackage(asarPath); }
  } catch (e) {
    return {
      found: false,
      asarPath,
      meter: false,
      meterReady: false,
      chinese: false,
      chineseReady: false,
      chineseStatus: 'unknown',
      chineseReason: '读取 ASAR 异常: ' + e.message,
      proxy: false,
      proxyReady: false,
      proxyStatus: 'unknown',
      proxyReason: '读取 ASAR 异常: ' + e.message
    };
  }

  const normalizedEntries = new Set(
    (Array.isArray(entries) ? entries : [])
      .map(item => {
        const clean = String(item || '').replace(/\\/g, '/').replace(/^\/+/, '');
        return clean ? '/' + clean : '';
      })
      .filter(Boolean)
  );

  const meterInjected = utilsStr.includes(TAGS.METER_UTILS_START) || utilsStr.includes('installContextMeter');
  const meterPreload = preloadStr.includes(TAGS.METER_PRELOAD_START) || preloadStr.includes('contextMeterAPI');
  const meterFilesOk = normalizedEntries.has('/dist/meter-main.js') && normalizedEntries.has('/dist/meter-accounts.js');
  const meterReady = meterInjected && meterPreload && meterFilesOk;

  const chineseHasTags = preloadStr.includes(TAGS.CHINESE_START) && preloadStr.includes(TAGS.CHINESE_END);
  let chineseStatus = 'not_injected';
  let chineseReady = false;
  let chineseReason = null;
  if (!chineseHasTags) {
    chineseReason = '磁盘尚未注入汉化脚本';
  } else {
    const hasDict = preloadStr.includes('__AGY_I18N_DATA__') && preloadStr.includes('_dictData');
    const hasRuntime = preloadStr.includes('createI18nEngine') || preloadStr.includes('MutationObserver');
    const hasGate = preloadStr.includes('chinese.enabled === false') && preloadStr.includes('modules.json');
    const dictOk = normalizedEntries.has('/dist/i18n/zh-CN.json') || (hasDict && preloadStr.length > 5000);
    if (!hasDict || !dictOk) {
      chineseStatus = 'missing_resources';
      chineseReason = '汉化词典缺失或为空';
    } else if (!hasRuntime) {
      chineseStatus = 'missing_resources';
      chineseReason = '汉化运行时引擎缺失';
    } else if (!hasGate) {
      chineseStatus = 'missing_gate';
      chineseReason = '缺少动态配置门禁';
    } else {
      chineseStatus = 'ready';
      chineseReady = true;
    }
  }

  const proxyHasTags = utilsStr.includes(TAGS.PROXY_START) && utilsStr.includes(TAGS.PROXY_END);
  let proxyStatus = 'not_injected';
  let proxyReady = false;
  let proxyReason = null;
  if (!proxyHasTags) {
    proxyReason = '磁盘尚未注入免 TUN 代理代码';
  } else if (utilsStr.includes('modules.json') && utilsStr.includes('_cfgCandidates') && (utilsStr.includes('setProxy') || utilsStr.includes('HTTP_PROXY'))) {
    proxyStatus = 'ready';
    proxyReady = true;
  } else {
    proxyStatus = 'unknown';
    proxyReason = '磁盘代理代码不完整';
  }

  const result = {
    found: true,
    asarPath,
    meter: meterInjected,
    meterReady,
    chinese: chineseHasTags,
    chineseReady,
    chineseStatus,
    chineseReason,
    proxy: proxyHasTags,
    proxyReady,
    proxyStatus,
    proxyReason
  };
  if (useCache && statSig) diskModulesCache.set(cacheKey, { statSig, result });
  return result;
}

function getHostCoreBuildId(baseDir = null) {
  try {
    const root = baseDir || __dirname;
    const h = crypto.createHash('sha256');
    for (const f of ['cli.js', 'install.js', 'restore.js', 'live-host.js', 'local-api.js', 'meter-storage.js', 'meter-proxy.js', 'meter-core.js', 'meter-accounts.js', 'meter-main.js', 'modules-config.js', 'modular-installer.js', 'asar-engine.js', 'package.json']) {
      const p = path.join(root, f);
      if (fs.existsSync(p)) h.update(f + ':').update(fs.readFileSync(p));
    }
    return h.digest('hex').slice(0, 12);
  } catch {
    return null;
  }
}

module.exports = {
  SCHEMA_VERSION,
  PROJECT_VERSION,
  DEFAULT_CONFIG,
  DEFAULT_BYPASS_LIST,
  normalizeClientLanguage,
  parseAndValidateProxyUrl,
  getModulesConfigPath,
  loadModulesConfig,
  saveModulesConfig,
  detectAndMigrateLegacyConfigs,
  testProxyHealth,
  acquireFileLock,
  inspectDiskModules,
  invalidateDiskModulesCache,
  getHostCoreBuildId
};
