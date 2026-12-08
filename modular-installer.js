'use strict';

/**
 * Antigravity Account Switcher — 最小化 ASAR 注入与原位清洗引擎 (modular-installer.js)
 *
 * 原则：
 * - 不修改原生窗口菜单栏 (`autoHideMenuBar`)
 * - 不篡改宿主 `storageManager`
 * - 不向主世界注入请求拦截器 (`__JETSKI_LS_CLIENT_DECORATOR__` / `fetch` / `XHR`)
 * - 不改写左上角品牌名与 `document.title`
 * - 清洗函数 (`cleanUtilsSource` / `cleanPreloadSource`) 完整兼容清理旧版 `antigravity-context-viewer` 0.8.x 的全部注入痕迹
 */

const vm = require('vm');

const TAGS = {
  PROXY_START: '// --- Antigravity Proxy NoTun Injection Start ---',
  PROXY_END: '// --- Antigravity Proxy NoTun Injection End ---',
  CHINESE_START: '// --- Antigravity Chinese Localization Injection Start ---',
  CHINESE_END: '// --- Antigravity Chinese Localization Injection End ---',
  METER_UTILS_START: '// --- Antigravity Context Meter utils Injection Start ---',
  METER_UTILS_END: '// --- Antigravity Context Meter utils Injection End ---',
  METER_PRELOAD_START: '// --- Antigravity Context Meter preload Injection Start ---',
  METER_PRELOAD_END: '// --- Antigravity Context Meter preload Injection End ---'
};

function validateSyntax(code, filename = 'script.js') {
  if (typeof code !== 'string') return false;
  try {
    new vm.Script(code, { filename });
    return true;
  } catch {
    return false;
  }
}

/**
 * 生成免 TUN 代理主进程注入代码（受 modules.json 开关门禁控制，默认关闭）
 */
function generateProxyUtilsCode(cfg = {}) {
  const defaultEnabled = cfg.enabled === true;
  const rawDefaultUrl = String(cfg.proxyUrl || '').trim().replace(/^([a-zA-Z0-9+.-]+:\/\/[^/?#]+)\/+$/, '$1');
  const proxyUrl = defaultEnabled && rawDefaultUrl ? rawDefaultUrl : null;
  const rawBypass = cfg.bypassList !== undefined && cfg.bypassList !== null
    ? cfg.bypassList
    : (cfg.noProxy !== undefined && cfg.noProxy !== null
      ? cfg.noProxy
      : 'localhost,127.0.0.1,::1,127.0.0.0/8,10.0.0.0/8,192.168.0.0/16,172.16.0.0/12,<local>');
  const bypassList = String(rawBypass).trim();
  return `\n${TAGS.PROXY_START}
try {
  const _fs = require('fs');
  const _path = require('path');
  const _os = require('os');
  const _electron = require('electron');

  let _proxyUrl = ${JSON.stringify(proxyUrl)};
  let _noProxy = ${JSON.stringify(bypassList)};
  let _matchedCfgPath = null;
  const _normalizeUrl = (v) => String(v || '').trim().replace(/^([a-zA-Z0-9+.-]+:\\/\\/[^/?#]+)\\/+$/, '$1');

  const _localApp = process.platform === 'win32'
    ? (process.env.LOCALAPPDATA || _path.join(_os.homedir(), 'AppData', 'Local'))
    : (process.platform === 'darwin'
      ? _path.join(_os.homedir(), 'Library', 'Application Support')
      : (process.env.XDG_STATE_HOME || _path.join(_os.homedir(), '.local', 'state')));

  const _cfgCandidates = [];
  if (process.env.ANTIGRAVITY_PROXY_CONFIG && process.env.ANTIGRAVITY_PROXY_CONFIG.trim()) {
    _cfgCandidates.push(_path.resolve(process.env.ANTIGRAVITY_PROXY_CONFIG.trim()));
  }
  if (process.env.AG_METER_STATE_DIR && process.env.AG_METER_STATE_DIR.trim()) {
    const _stateDir = _path.resolve(process.env.AG_METER_STATE_DIR.trim());
    _cfgCandidates.push(
      _path.join(_stateDir, 'modules.json'),
      _path.join(_stateDir, 'proxy.json')
    );
  }
  _cfgCandidates.push(
    _path.join(_localApp, 'AntigravityContextMeter', 'modules.json'),
    _path.join(_localApp, 'AntigravityContextMeter', 'proxy.json'),
    _path.join(_localApp, 'AntigravityProxyNoTun', 'config.json')
  );

  for (const _p of _cfgCandidates) {
    if (_fs.existsSync(_p)) {
      const _isUnified = _path.basename(_p) === 'modules.json';
      try {
        const _rawText = _fs.readFileSync(_p, 'utf8');
        if (!_rawText || !_rawText.trim()) {
          if (_isUnified) { _proxyUrl = null; _matchedCfgPath = _p; break; }
          continue;
        }
        const _d = JSON.parse(_rawText);
        const _pCfg = (_d && _d.modules && _d.modules.proxy) ? _d.modules.proxy : _d;
        _matchedCfgPath = _p;
        if (!_pCfg || _pCfg.enabled === false) { _proxyUrl = null; break; }
        if (_isUnified && _pCfg.enabled !== true) { _proxyUrl = null; break; }
        const _candUrl = _normalizeUrl(_pCfg.proxyUrl || _pCfg.httpProxy || '');
        if (_candUrl) _proxyUrl = _candUrl;
        else if (_isUnified) { _proxyUrl = null; break; }
        const _rawNoProxy = Object.prototype.hasOwnProperty.call(_pCfg, 'bypassList')
          ? _pCfg.bypassList
          : _pCfg.noProxy;
        if (_rawNoProxy !== undefined && _rawNoProxy !== null) {
          _noProxy = String(_rawNoProxy).trim();
        }
        break;
      } catch (_cfgErr) {
        if (_isUnified) {
          _proxyUrl = null;
          _matchedCfgPath = _p;
          console.warn('[ProxyNoTun] modules.json parse failed; fail-closed:', _cfgErr);
          break;
        }
      }
    }
  }

  let _chromiumProxy = null;
  if (_proxyUrl) {
    _proxyUrl = _normalizeUrl(_proxyUrl);
    _chromiumProxy = _proxyUrl.replace(/^socks5h:\\/\\//i, 'socks5://');
    for (const _k of ['HTTP_PROXY', 'http_proxy', 'HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy']) {
      process.env[_k] = _proxyUrl;
    }
    if (_noProxy) {
      process.env['NO_PROXY'] = _noProxy;
      process.env['no_proxy'] = _noProxy;
    } else {
      delete process.env['NO_PROXY'];
      delete process.env['no_proxy'];
    }
    process.env['NODE_USE_ENV_PROXY'] = '1';

    if (_electron && _electron.app && _electron.app.commandLine) {
      try {
        _electron.app.commandLine.appendSwitch('proxy-server', _chromiumProxy);
        if (_noProxy) _electron.app.commandLine.appendSwitch('proxy-bypass-list', _noProxy);
      } catch {}
    }

    const _applySessionProxy = (_sess) => {
      try {
        if (_sess && typeof _sess.setProxy === 'function') {
          _sess.setProxy({ proxyRules: _chromiumProxy, proxyBypassRules: _noProxy }).catch(() => {});
        }
      } catch {}
    };

    if (_electron && _electron.app && typeof _electron.app.on === 'function') {
      try { _electron.app.on('session-created', (_sess) => _applySessionProxy(_sess)); } catch {}
    }
    if (_electron && _electron.app && typeof _electron.app.whenReady === 'function') {
      _electron.app.whenReady().then(() => {
        try {
          if (_electron.session?.defaultSession) _applySessionProxy(_electron.session.defaultSession);
          if (typeof _electron.session?.fromPartition === 'function') {
            _applySessionProxy(_electron.session.fromPartition('persist:hub-browser-anonymous'));
          }
        } catch {}
      }).catch(() => {});
    }
  }

  try {
    globalThis.__AG_PROXY_BOOT_INFO__ = {
      injectedAtStartup: true,
      active: Boolean(_proxyUrl),
      proxyUrl: _proxyUrl || null,
      chromiumProxyUrl: _chromiumProxy || null,
      bypassList: typeof _noProxy === 'string' ? _noProxy : '',
      configPath: _matchedCfgPath,
      recordedAt: new Date().toISOString()
    };
  } catch {}
} catch (_pErr) {
  console.warn('[ProxyNoTun] Injection init warning:', _pErr);
}
${TAGS.PROXY_END}\n`;
}

/**
 * 最小化 dist/utils.js 挂载代码（不改菜单栏、不改 storageManager、不拦截窗口关闭）
 */
function generateMeterUtilsCode() {
  const hookLine = '    require("./meter-main").installContextMeter(win);\n';
  return {
    headerProxyHook: `try { require("./meter-main").ensureProxyEnvironment(process.env); } catch {}`,
    nodeWrapperHook: `\n    try { require("./meter-main").ensureProxyEnvironment(env); } catch {}`,
    windowLoadHook: `${TAGS.METER_UTILS_START}\n${hookLine}${TAGS.METER_UTILS_END}\n`
  };
}

/**
 * 最小化 dist/preload.js 桥接代码（仅暴露账号/额度/汉化与代理配置/重启 IPC，无主世界请求拦截）
 */
function generateMeterPreloadCode() {
  return `\n${TAGS.METER_PRELOAD_START}
// Antigravity Account Switcher: minimal preload IPC bridge (zero request interception)
electron_1.contextBridge.exposeInMainWorld("contextMeterAPI", { getRuntimeInfo: () => electron_1.ipcRenderer.invoke("context-meter:runtime-info"), getAccountsOverview: () => electron_1.ipcRenderer.invoke("context-meter:accounts-overview"), accountsAction: (payload) => electron_1.ipcRenderer.invoke("context-meter:accounts-action", payload), getQuota: (opts) => electron_1.ipcRenderer.invoke("context-meter:get-quota", opts), getModulesStatus: () => electron_1.ipcRenderer.invoke("context-meter:modules-status"), toggleModule: (name, enable, opts) => electron_1.ipcRenderer.invoke("context-meter:toggle-module", name, enable, opts), testProxy: (url) => electron_1.ipcRenderer.invoke("context-meter:test-proxy", url), openExternal: (url) => electron_1.ipcRenderer.invoke("context-meter:open-external", url), getMaintenanceStatus: (opts) => electron_1.ipcRenderer.invoke("context-meter:maintenance-status", opts), maintenanceAction: (payload) => electron_1.ipcRenderer.invoke("context-meter:maintenance-action", payload), restartHost: () => electron_1.ipcRenderer.invoke("context-meter:restart-host") });
${TAGS.METER_PRELOAD_END}\n`;
}

/**
 * 纯界面汉化注入代码（默认 fail-closed，受 modules.json 开关控制，不修改品牌名与窗口标题）
 */
function generateChinesePreloadCode(dictContent, runtimeContent) {
  return `\n${TAGS.CHINESE_START}
(function() {
  try {
    var _i18nConfig = { enabled: false, language: 'en' };
    var _resolved = false;
    try {
      if (typeof electron_1 !== 'undefined' && electron_1.ipcRenderer && typeof electron_1.ipcRenderer.sendSync === 'function') {
        var _syncCfg = electron_1.ipcRenderer.sendSync('context-meter:get-chinese-config-sync');
        if (_syncCfg && typeof _syncCfg === 'object' && _syncCfg.resolved !== false) {
          _i18nConfig.enabled = _syncCfg.enabled !== false && _syncCfg.language !== 'en';
          _i18nConfig.language = _syncCfg.language || (_i18nConfig.enabled ? 'zh-CN' : 'en');
          _resolved = true;
        }
      }
    } catch(ipcErr) {}
    var _fs = typeof require === 'function' ? (function() { try { return require('fs'); } catch(e) { return null; } })() : null;
    var _path = typeof require === 'function' ? (function() { try { return require('path'); } catch(e) { return null; } })() : null;
    var _os = typeof require === 'function' ? (function() { try { return require('os'); } catch(e) { return null; } })() : null;
    if (!_resolved && _fs && _path && _os) {
      var _stateOverride = (typeof process !== 'undefined' && process && process.env && process.env.AG_METER_STATE_DIR)
        ? String(process.env.AG_METER_STATE_DIR).trim()
        : '';
      var _localApp = process.platform === 'win32'
        ? (process.env.LOCALAPPDATA || _path.join(_os.homedir(), 'AppData', 'Local'))
        : (process.platform === 'darwin'
          ? _path.join(_os.homedir(), 'Library', 'Application Support')
          : (process.env.XDG_STATE_HOME || _path.join(_os.homedir(), '.local', 'state')));
      var _cfgP = _stateOverride
        ? _path.join(_path.resolve(_stateOverride), 'modules.json')
        : _path.join(_localApp, 'AntigravityContextMeter', 'modules.json');
      if (_fs.existsSync(_cfgP)) {
        try {
          var _c = JSON.parse(_fs.readFileSync(_cfgP, 'utf8'));
          var _ch = _c && _c.modules && _c.modules.chinese ? _c.modules.chinese : null;
          if (_ch) {
            if (_c.modules.chinese.enabled === false) return;
            _i18nConfig.enabled = _ch.enabled !== false && _ch.language !== 'en';
            _i18nConfig.language = _ch.language || (_i18nConfig.enabled ? 'zh-CN' : 'en');
            _resolved = true;
          }
        } catch(e) {
          _resolved = false;
        }
      }
    }
    if (!_resolved || !_i18nConfig.enabled) return;

    var _dictData = ${dictContent.trim()};
    if (typeof window !== 'undefined') {
      window.__AGY_I18N_CONFIG__ = _i18nConfig;
      window.__AGY_I18N_DATA__ = _dictData;
    }
    if (typeof globalThis !== 'undefined') {
      globalThis.__AGY_I18N_CONFIG__ = _i18nConfig;
      globalThis.__AGY_I18N_DATA__ = _dictData;
    }
    ${runtimeContent}
  } catch(e) {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn('[AGY-i18n] Runtime Injection Error:', e);
    }
  }
})();
${TAGS.CHINESE_END}\n`;
}

/**
 * 原位清洗 dist/utils.js（完整移除新版及旧版 antigravity-context-viewer 0.8.x 全部注入）
 */
function cleanUtilsSource(source) {
  if (!source || typeof source !== 'string') return source;
  let code = source;

  const proxyRegex = new RegExp(`\\r?\\n?[ \\t]*${TAGS.PROXY_START}[\\s\\S]*?${TAGS.PROXY_END}\\r?\\n?`, 'g');
  code = code.replace(proxyRegex, '\n');

  const meterRegex = new RegExp(`\\r?\\n?[ \\t]*${TAGS.METER_UTILS_START}[\\s\\S]*?${TAGS.METER_UTILS_END}\\r?\\n?`, 'g');
  code = code.replace(meterRegex, '\n');

  const storageFallbackLine = '    if (storageManager) globalThis.__agDefaultStorageManager = storageManager; else if (globalThis.__agDefaultStorageManager) storageManager = globalThis.__agDefaultStorageManager;';
  code = code
    .replace(/\s*try\s*\{\s*require\("\.\/meter-main"\)\.ensureProxyEnvironment\(process\.env\);\s*\}\s*catch\s*\{\}\r?\n?/g, '\n')
    .replace(/\s*try\s*\{\s*require\("\.\/meter-main"\)\.ensureProxyEnvironment\(env\);\s*\}\s*catch\s*\{\}\r?\n?/g, '\n')
    .replace('\r\n' + storageFallbackLine, '')
    .replace('\n' + storageFallbackLine, '')
    .replace(/\s*require\("\.\/meter-main"\)\.installContextMeter\(win\);?\r?\n?/g, '\n')
    .replace(/\r?\n\s*try\s*\{\s*require\("\.\/meter-main"\)\.installContextMeter\(wins\[0\]\);[\s\S]*?\}\s*catch\s*\{\}/g, '')
    .replace(/const _mWin = createWindow\(`\$\{constants_1\.WINDOW_ORIGIN\}:\$\{port\}\/`\);\s*\r?\n\s*try\s*\{\s*require\("\.\/meter-main"\)\.installContextMeter\(_mWin\);[\s\S]*?\}\s*catch\s*\{\}/g, 'createWindow(`${constants_1.WINDOW_ORIGIN}:${port}/`);')
    .replace(/\r?\n {8}autoHideMenuBar:\s*true,/, '');

  return code.replace(/^\n+/, '');
}

/**
 * 原位清洗 dist/preload.js（完整移除新版及旧版注入）
 */
function cleanPreloadSource(source) {
  if (!source || typeof source !== 'string') return source;
  let code = source;

  const chineseRegex = new RegExp(`\\r?\\n?[ \\t]*${TAGS.CHINESE_START}[\\s\\S]*?${TAGS.CHINESE_END}\\r?\\n?`, 'g');
  code = code.replace(chineseRegex, '\n');

  const meterRegex = new RegExp(`\\r?\\n?[ \\t]*${TAGS.METER_PRELOAD_START}[\\s\\S]*?${TAGS.METER_PRELOAD_END}\\r?\\n?`, 'g');
  code = code.replace(meterRegex, '\n');

  const legacyMeterRegex = /\r?\n?\/\/ Context Meter v2: narrow read-only conversation scan API\r?\nelectron_1\.contextBridge\.exposeInMainWorld\("contextMeterAPI",\s*\{[\s\S]*?\}\);\r?\n?/g;
  code = code.replace(legacyMeterRegex, '\n');

  return code;
}

const LEGACY_WINDOW_LOAD_MARKER = '    void win.loadURL(url);';
const HUB_WINDOW_LOAD_RE = /^[ \t]+(?:void\s+)?loadHubWindowUrl\(\s*win\s*,\s*url(?:\s*,[^)\r\n]*)?\);[ \t]*\r?$/gm;

function findWindowLoadHookTarget(cleanUtils) {
  if (!cleanUtils || typeof cleanUtils !== 'string') return null;
  const matches = [];

  let legacyPos = cleanUtils.indexOf(LEGACY_WINDOW_LOAD_MARKER);
  while (legacyPos !== -1) {
    matches.push({ kind: 'legacy', index: legacyPos, match: LEGACY_WINDOW_LOAD_MARKER });
    legacyPos = cleanUtils.indexOf(LEGACY_WINDOW_LOAD_MARKER, legacyPos + LEGACY_WINDOW_LOAD_MARKER.length);
  }

  HUB_WINDOW_LOAD_RE.lastIndex = 0;
  let m;
  while ((m = HUB_WINDOW_LOAD_RE.exec(cleanUtils)) !== null) {
    matches.push({ kind: 'hub_loader_v234', index: m.index, match: m[0] });
  }

  return matches.length === 1 ? matches[0] : null;
}

function injectWindowLoadHook(utilsCode, windowLoadHook) {
  const target = findWindowLoadHookTarget(utilsCode);
  if (!target) {
    throw new Error('未找到唯一的宿主窗口加载锚点 (createWindow loadURL/loadHubWindowUrl)，中止写入以保护宿主环境。');
  }
  return utilsCode.slice(0, target.index) + windowLoadHook + utilsCode.slice(target.index);
}

function verifyCleanStructure(cleanUtils) {
  if (!cleanUtils) return false;
  if (cleanUtils.includes('installContextMeter')) return false;
  if (cleanUtils.includes(TAGS.PROXY_START) || cleanUtils.includes(TAGS.METER_UTILS_START)) return false;
  const structuralOk = Boolean(findWindowLoadHookTarget(cleanUtils)) && cleanUtils.includes('function setupNodeWrapper(env) {');
  return structuralOk && validateSyntax(cleanUtils, 'dist/utils.js');
}

module.exports = {
  TAGS,
  validateSyntax,
  generateProxyUtilsCode,
  generateMeterUtilsCode,
  generateMeterPreloadCode,
  generateChinesePreloadCode,
  cleanUtilsSource,
  cleanPreloadSource,
  findWindowLoadHookTarget,
  injectWindowLoadHook,
  verifyCleanStructure
};
