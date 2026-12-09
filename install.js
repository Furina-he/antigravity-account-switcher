'use strict';

/**
 * Antigravity Account Switcher — ASAR 持久化安装与可选 CDP 热挂载调度器 (install.js)
 *
 * 特性：
 * - 自动备份官方原版 app.asar，并记录 SHA-256 校验清单（完全兼容旧版 AntigravityContextMeter/installation.json）
 * - 升级覆盖旧版 antigravity-context-viewer 0.8.x 时自动原位清洗旧注入并清理残留文件
 * - 不修改原生窗口菜单栏、不拷贝任何外部 .exe、不修改二进制文件
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const {
  loadAsarEngine,
  builtinAsar,
  collectUnpackedPaths,
  getStateDir,
  getAppDataDir,
  isIsolatedTestPath,
  findAsarPath
} = require('./asar-engine');
const { discoverAntigravityCdp, createCdpClient } = require('./local-api');
const {
  PROJECT_VERSION,
  loadModulesConfig,
  saveModulesConfig,
  acquireFileLock,
  getHostCoreBuildId
} = require('./modules-config');
const {
  TAGS,
  validateSyntax,
  generateProxyUtilsCode,
  generateMeterUtilsCode,
  generateMeterPreloadCode,
  generateChinesePreloadCode,
  cleanUtilsSource,
  cleanPreloadSource,
  injectWindowLoadHook,
  verifyCleanStructure
} = require('./modular-installer');

const asar = loadAsarEngine();
const sha = buffer => crypto.createHash('sha256').update(buffer).digest('hex');

const RUNTIME_ADDITIONS = [
  'asar-engine.js',
  'modules-config.js',
  'modular-installer.js',
  'meter-storage.js',
  'meter-proxy.js',
  'local-api.js',
  'meter-core.js',
  'meter-accounts.js',
  'meter-maintenance.js',
  'meter-guard.js',
  'restore.js',
  'meter-main.js',
  'meter-renderer.js'
];

const LEGACY_FILES_TO_REMOVE = [
  'install.js',
  'autostart.js',
  'host-guard.js',
  'host-recovery.js',
  'live-i18n.js',
  'meter-autoguard.js',
  'meter-collector.js',
  'meter-cli-adapter.js',
  'meter-cli-companion.js',
  'meter-cli-launcher.js',
  'meter-cli-monitor.js',
  'meter-cli-ui.js',
  'meter-context-unlock.js',
  'meter-enhance.js',
  'meter-next-prompt.js',
  'meter-rehydrate.js',
  'meter-task-quota.js',
  'macos-binary-utils.js',
  'attachment_scan.py',
  'autoguard/auto_guard_hook.js',
  'rehydrate/rehydrate_after_compact.py'
];

function clearAsarCache(archivePath) {
  try {
    if (asar && typeof asar.uncacheAll === 'function') asar.uncacheAll();
    if (asar && typeof asar.uncache === 'function' && archivePath) asar.uncache(archivePath);
  } catch {}
}

function extractAsarFile(archivePath, relPath) {
  clearAsarCache(archivePath);
  try { return builtinAsar.extractFile(archivePath, relPath); }
  catch { return asar.extractFile(archivePath, relPath); }
}

function extractAllAsar(archivePath, destDir) {
  clearAsarCache(archivePath);
  try { builtinAsar.extractAll(archivePath, destDir); }
  catch { asar.extractAll(archivePath, destDir); }
}

function postLiveHttpJson(port, token, routePath, origin, body = {}, timeoutMs = 2500) {
  return new Promise((resolve) => {
    try {
      const net = require('net');
      const dataStr = JSON.stringify(body || {});
      const numPort = Number(port);
      const req = http.request({
        hostname: '127.0.0.1',
        port: numPort,
        path: routePath,
        method: 'POST',
        agent: false,
        createConnection: () => net.connect(numPort, '127.0.0.1'),
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(dataStr),
          Origin: origin,
          'X-AG-Context-Token': String(token || '')
        }
      }, res => {
        let raw = '';
        res.on('data', c => raw += c);
        res.on('end', () => {
          try { resolve({ statusCode: res.statusCode, ...JSON.parse(raw || '{}') }); }
          catch { resolve({ ok: false, statusCode: res.statusCode }); }
        });
      });
      req.setTimeout(timeoutMs, () => { req.destroy(); resolve({ ok: false, error: 'timeout' }); });
      req.on('error', e => resolve({ ok: false, error: e.message }));
      req.end(dataStr);
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });
}

async function probeLiveHostRuntimeInfo(liveInfo, origin = null) {
  if (!liveInfo?.port || !liveInfo?.token) return { ok: false, error: 'missing_live_info' };
  const probeOrigin = origin || liveInfo.origin || (Array.isArray(liveInfo.origins) && liveInfo.origins[0]) || null;
  if (!probeOrigin) return { ok: false, error: 'missing_origin' };
  return postLiveHttpJson(liveInfo.port, liveInfo.token, '/runtime-info', probeOrigin, {}, 2500);
}

async function shutdownLiveHostGracefully(liveInfo) {
  if (!liveInfo?.pid) return { ok: false, reason: 'no_pid' };
  const targetOrigin = liveInfo.origin || (Array.isArray(liveInfo.origins) && liveInfo.origins[0]) || 'https://127.0.0.1:1';
  if (liveInfo.port && liveInfo.token) {
    const res = await postLiveHttpJson(liveInfo.port, liveInfo.token, '/shutdown', targetOrigin, {}, 1200);
    if (res?.ok) {
      await new Promise(r => setTimeout(r, 120));
      return { ok: true, method: 'http_shutdown', pid: liveInfo.pid };
    }
  }
  try {
    process.kill(liveInfo.pid, 0);
    process.kill(liveInfo.pid);
    return { ok: true, method: 'process_kill', pid: liveInfo.pid };
  } catch {
    return { ok: true, method: 'already_exited', pid: liveInfo.pid };
  }
}

async function tryHotInjectDetailed(options = {}) {
  const report = {
    ok: false,
    reason: null,
    windowCount: 0,
    injectedCount: 0,
    backendSource: options.backendSource || null,
    backendVersion: options.backendVersion || null,
    backendVerified: false,
    windows: []
  };
  try {
    const appData = getAppDataDir(options);
    if ((process.env.AG_METER_TEST_MODE === '1' || process.env.NODE_ENV === 'test') && !options.port && !options.appDataDir) {
      if (!isIsolatedTestPath(appData)) {
        report.reason = 'test_mode_isolated';
        return report;
      }
    }

    let targets;
    try {
      const cdp = await discoverAntigravityCdp(options);
      targets = Array.isArray(cdp.pages) ? cdp.pages : [];
    } catch (cdpErr) {
      const msg = String(cdpErr?.message || '');
      report.reason = msg.includes('未找到 Antigravity 主窗口')
        ? 'no_page_targets'
        : (msg.includes('连接信息无效') ? 'invalid_cdp_port' : 'cdp_not_enabled');
      return report;
    }
    report.windowCount = targets.length;
    if (!targets.length) { report.reason = 'no_page_targets'; return report; }

    const stateDir = options.stateDir || getStateDir();
    const livePath = path.join(stateDir, '.live-session.json');
    let liveInfo = options.liveInfo || (fs.existsSync(livePath) ? JSON.parse(fs.readFileSync(livePath, 'utf8')) : null);
    let liveProbeOk = Boolean(options.liveVerified);
    if (liveInfo && !liveProbeOk) {
      const probe = await probeLiveHostRuntimeInfo(liveInfo, new URL(targets[0].url).origin);
      if (probe?.ok && probe.backendVersion) {
        liveProbeOk = probe.backendVersion === PROJECT_VERSION;
        liveInfo = {
          ...liveInfo,
          version: probe.backendVersion,
          backendSource: 'live-host',
          capabilities: probe.capabilities || liveInfo.capabilities || {},
          origins: probe.origins || liveInfo.origins || [liveInfo.origin]
        };
      }
    }

    const rendererBundle = fs.readFileSync(path.join(__dirname, 'meter-renderer.js'), 'utf8');

    for (const target of targets) {
      const targetOrigin = new URL(target.url).origin;
      const winEntry = { origin: targetOrigin, injected: false, rendererVersion: null, backendSource: null, backendVersion: null, error: null };
      let cdpClient = null;
      try {
        cdpClient = await createCdpClient(target.webSocketDebuggerUrl, { timeoutMs: 5000 });
        const evalExpr = (expression, ms = 6000) => cdpClient.evaluate(expression, { timeoutMs: ms });

        const liveCoversOrigin = Boolean(
          liveInfo?.port && liveInfo?.token &&
          (liveInfo.origin === targetOrigin || (Array.isArray(liveInfo.origins) && liveInfo.origins.includes(targetOrigin)))
        );
        if (options.clearStaleLiveBridge) {
          await evalExpr('window.__AGContextMeterLive = null;');
        } else if (liveCoversOrigin) {
          await evalExpr('window.__AGContextMeterLive=' + JSON.stringify({
            port: liveInfo.port,
            token: liveInfo.token,
            origin: targetOrigin,
            origins: liveInfo.origins || [liveInfo.origin],
            version: liveInfo.version || PROJECT_VERSION,
            backendSource: 'live-host',
            capabilities: liveInfo.capabilities || null,
            verified: liveProbeOk
          }));
        }

        const evalRes = await evalExpr(rendererBundle, 8000);
        if (evalRes && !evalRes.exceptionDetails) {
          winEntry.injected = true;
          report.injectedCount++;
          try {
            const v = await evalExpr(`(() => {
              const api = window.__AGAccountSwitcher;
              if (!api) return null;
              return { rendererVersion: api.version || null, backend: api.getBackendInfo?.() || null };
            })()`, 4000);
            const val = v?.result?.value;
            if (val) {
              winEntry.rendererVersion = val.rendererVersion || PROJECT_VERSION;
              winEntry.backendSource = val.backend?.source || null;
              winEntry.backendVersion = val.backend?.version || null;
              if (winEntry.backendVersion === PROJECT_VERSION) {
                report.backendVerified = true;
                report.backendSource = winEntry.backendSource;
                report.backendVersion = winEntry.backendVersion;
              }
            }
          } catch {}
        } else {
          winEntry.error = evalRes?.exceptionDetails?.text || 'eval_failed';
        }
      } catch (e) {
        winEntry.error = e.message;
      } finally {
        try { cdpClient?.close(); } catch {}
      }
      report.windows.push(winEntry);
    }

    report.ok = report.injectedCount > 0;
    if (!report.ok && !report.reason) report.reason = 'injection_failed';
    return report;
  } catch (e) {
    report.reason = e?.message || 'unknown_error';
    return report;
  }
}

async function install(options = {}) {
  const customPathIdx = process.argv.indexOf('--path');
  const customPath = options.path || (customPathIdx >= 0 ? process.argv[customPathIdx + 1] : null);
  const customBackupIdx = process.argv.indexOf('--backup');
  const explicitBackup = options.backup || (customBackupIdx >= 0 ? process.argv[customBackupIdx + 1] : null);

  const installed = findAsarPath(customPath);
  const stateDir = getStateDir();
  const manifestPath = path.join(stateDir, 'installation.json');
  let previousManifest = null;
  if (fs.existsSync(manifestPath)) {
    try { previousManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch {}
  }

  let sourceArchive = installed;
  const fileLock = acquireFileLock(installed);

  try {
    if (explicitBackup) {
      const resolvedBackup = path.resolve(String(explicitBackup).trim());
      if (!fs.existsSync(resolvedBackup) || !fs.statSync(resolvedBackup).isFile()) {
        throw new Error(`指定的 --backup 文件不存在: ${resolvedBackup}`);
      }
      const bHostVer = JSON.parse(extractAsarFile(resolvedBackup, 'package.json').toString('utf8')).version;
      const bUtils = extractAsarFile(resolvedBackup, 'dist/utils.js').toString('utf8');
      let tHostVer = null;
      try { tHostVer = JSON.parse(extractAsarFile(installed, 'package.json').toString('utf8')).version; } catch {}
      if (bHostVer && tHostVer && bHostVer !== tHostVer) {
        throw new Error(`--backup 版本 (v${bHostVer}) 与当前目标版本 (v${tHostVer}) 不匹配`);
      }
      if (bUtils.includes('installContextMeter') || bUtils.includes(TAGS.METER_UTILS_START)) {
        throw new Error('--backup 文件包含补丁痕迹，不能作为原版基底');
      }
      if (!verifyCleanStructure(bUtils)) {
        throw new Error('--backup 文件的 dist/utils.js 结构或语法校验未通过');
      }
      sourceArchive = resolvedBackup;
    }

    let inPlaceCleanedUtils = null;
    let inPlaceCleanedPreload = null;

    if (sourceArchive === installed) {
      const currentUtilsRaw = extractAsarFile(installed, 'dist/utils.js').toString('utf8');
      const currentPreloadRaw = extractAsarFile(installed, 'dist/preload.js').toString('utf8');
      const targetHostVer = JSON.parse(extractAsarFile(installed, 'package.json').toString('utf8')).version;

      const hasPluginTrace = currentUtilsRaw.includes('installContextMeter') ||
        currentUtilsRaw.includes(TAGS.METER_UTILS_START) ||
        currentUtilsRaw.includes(TAGS.PROXY_START) ||
        currentPreloadRaw.includes(TAGS.CHINESE_START);

      if (hasPluginTrace) {
        const isKnown = Boolean(
          previousManifest?.installed && path.resolve(previousManifest.installed) === path.resolve(installed)
        );
        if (!isKnown && !options.force) {
          throw new Error(
            '当前 app.asar 包含未知补丁痕迹且本地无安装记录。为保护宿主文件，已中止安装。\n' +
            '请通过 --backup <官方原版.asar> 指定基底，或确认无误后追加 --force 执行原位清洗覆盖。'
          );
        }

        const potentialCleanUtils = cleanUtilsSource(currentUtilsRaw);
        const potentialCleanPreload = cleanPreloadSource(currentPreloadRaw);
        if (verifyCleanStructure(potentialCleanUtils)) {
          inPlaceCleanedUtils = potentialCleanUtils;
          inPlaceCleanedPreload = potentialCleanPreload;
          console.log('[Install] 检测到已有补丁，已通过原位清洗精准剥离旧注入并准备写入精简版。');
        } else if (isKnown) {
          const candidates = [
            { p: previousManifest.backup, expected: previousManifest.originalSha256 },
            { p: previousManifest.previousInstalledBackup, expected: previousManifest.previousInstalledSha256 }
          ];
          for (const c of candidates) {
            if (c.p && fs.existsSync(c.p) && c.expected && sha(fs.readFileSync(c.p)) === c.expected) {
              try {
                const bVer = JSON.parse(extractAsarFile(c.p, 'package.json').toString('utf8')).version;
                const bUtils = extractAsarFile(c.p, 'dist/utils.js').toString('utf8');
                if (bVer === targetHostVer && verifyCleanStructure(bUtils)) {
                  sourceArchive = c.p;
                  console.log(`[Install] 已选用与当前宿主版本 (v${bVer}) 匹配的原版备份作为基底。`);
                  break;
                }
              } catch {}
            }
          }
          if (sourceArchive === installed) {
            throw new Error('原位清洗未通过结构校验，且未找到匹配的官方原版备份，已中止安装。');
          }
        } else {
          throw new Error('原位清洗未通过结构校验，已中止安装。');
        }
      }
    }

    const modulesConfig = loadModulesConfig();
    if (options.modules?.chinese) {
      Object.assign(modulesConfig.modules.chinese, options.modules.chinese);
      if (options.modules.chinese.language === undefined && typeof options.modules.chinese.enabled === 'boolean') {
        modulesConfig.modules.chinese.language = options.modules.chinese.enabled ? 'zh-CN' : 'en';
      }
      modulesConfig.modules.chinese.enabled = modulesConfig.modules.chinese.language === 'zh-CN';
    }
    if (options.modules?.proxy) {
      Object.assign(modulesConfig.modules.proxy, options.modules.proxy);
    }
    saveModulesConfig(modulesConfig);

    const hostVersion = JSON.parse(extractAsarFile(sourceArchive, 'package.json').toString('utf8')).version;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2, 8);
    const backupDir = path.join(stateDir, 'backups');
    const snapshotDir = path.join(backupDir, 'snapshots');
    fs.mkdirSync(snapshotDir, { recursive: true });

    const currentInstalledSha = sha(fs.readFileSync(installed));
    const snapshotFile = path.join(snapshotDir, `app-${hostVersion}-preinstall-${stamp}-${currentInstalledSha.slice(0, 8)}.asar`);
    fs.copyFileSync(installed, snapshotFile);

    const targetKey = crypto.createHash('sha256').update(path.resolve(installed)).digest('hex').slice(0, 8);
    const backup = path.join(backupDir, `app-${hostVersion}-${targetKey}-base.asar`);
    const isReadableAsar = (fp) => {
      try {
        if (!fp || !fs.existsSync(fp)) return false;
        return Boolean(JSON.parse(extractAsarFile(fp, 'package.json').toString('utf8'))?.name);
      } catch { return false; }
    };
    if (!isReadableAsar(backup)) {
      if (sourceArchive !== installed && isReadableAsar(sourceArchive)) {
        fs.copyFileSync(sourceArchive, backup);
      } else if (!extractAsarFile(sourceArchive, 'dist/utils.js').toString('utf8').includes('installContextMeter')) {
        fs.copyFileSync(sourceArchive, backup);
      }
    }

    const staging = path.join(os.tmpdir(), `ag-acct-switcher-pkg-${stamp}`);
    const packed = path.join(os.tmpdir(), `ag-acct-switcher-${stamp}.asar`);

    try {
      fs.mkdirSync(staging, { recursive: true });
      clearAsarCache(sourceArchive);
      extractAllAsar(sourceArchive, staging);

      // 清理旧版 antigravity-context-viewer 遗留在 dist/ 中的多余文件
      for (const oldFile of LEGACY_FILES_TO_REMOVE) {
        const oldPath = path.join(staging, 'dist', oldFile);
        try { if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath); } catch {}
      }

      const cleanUtils = cleanUtilsSource(inPlaceCleanedUtils || extractAsarFile(sourceArchive, 'dist/utils.js').toString('utf8'));
      const cleanPreload = cleanPreloadSource(inPlaceCleanedPreload || extractAsarFile(sourceArchive, 'dist/preload.js').toString('utf8'));
      if (!verifyCleanStructure(cleanUtils)) {
        throw new Error('清洗后的 dist/utils.js 结构或语法校验未通过，中止安装。');
      }

      let finalUtils = cleanUtils;
      let finalPreload = cleanPreload;

      // 1. 免 TUN 代理启动钩子（受 modules.json 开关门禁控制）
      if (options.injectProxy !== false) {
        finalUtils = generateProxyUtilsCode(modulesConfig.modules.proxy) + '\n' + finalUtils;
      }

      // 2. 最小化窗口加载钩子（不改菜单栏、不改 storageManager、不拦截窗口关闭）
      const meterUtils = generateMeterUtilsCode();
      finalUtils = finalUtils
        .replace('"use strict";', `"use strict";\n${meterUtils.headerProxyHook}`)
        .replace('function setupNodeWrapper(env) {', `function setupNodeWrapper(env) {${meterUtils.nodeWrapperHook}`);
      finalUtils = injectWindowLoadHook(finalUtils, meterUtils.windowLoadHook);

      // 3. 最小化 preload IPC 桥接（无主世界请求拦截）
      finalPreload += generateMeterPreloadCode();

      // 4. 客户端简体中文汉化（受 modules.json 开关门禁控制，无品牌名改写）
      if (options.injectChinese !== false) {
        const dictPath = path.join(__dirname, 'i18n', 'zh-CN.json');
        const rtPath = path.join(__dirname, 'i18n', 'i18n-runtime.js');
        if (!fs.existsSync(dictPath) || !fs.existsSync(rtPath)) {
          throw new Error('缺少汉化资源文件 i18n/zh-CN.json 或 i18n/i18n-runtime.js');
        }
        finalPreload += generateChinesePreloadCode(
          fs.readFileSync(dictPath, 'utf8'),
          fs.readFileSync(rtPath, 'utf8')
        );
      }

      if (!validateSyntax(finalUtils, 'dist/utils.js')) {
        throw new Error('注入后的 dist/utils.js 语法校验失败，中止写入。');
      }
      if (!validateSyntax(finalPreload, 'dist/preload.js')) {
        throw new Error('注入后的 dist/preload.js 语法校验失败，中止写入。');
      }

      fs.writeFileSync(path.join(staging, 'dist', 'utils.js'), finalUtils, 'utf8');
      fs.writeFileSync(path.join(staging, 'dist', 'preload.js'), finalPreload, 'utf8');

      for (const file of RUNTIME_ADDITIONS) {
        const srcP = path.join(__dirname, file);
        if (!fs.existsSync(srcP)) throw new Error(`缺少必需运行文件: ${file}`);
        if (file === 'modules-config.js') {
          const synced = fs.readFileSync(srcP, 'utf8').replace(
            /const FALLBACK_PROJECT_VERSION = '[^']*';/,
            `const FALLBACK_PROJECT_VERSION = '${String(PROJECT_VERSION).replace(/'/g, '')}';`
          );
          fs.writeFileSync(path.join(staging, 'dist', file), synced, 'utf8');
        } else {
          fs.copyFileSync(srcP, path.join(staging, 'dist', file));
        }
      }

      const i18nSrc = path.join(__dirname, 'i18n');
      if (options.injectChinese !== false && fs.existsSync(i18nSrc)) {
        const i18nDst = path.join(staging, 'dist', 'i18n');
        fs.mkdirSync(i18nDst, { recursive: true });
        for (const item of ['zh-CN.json', 'i18n-runtime.js']) {
          const p = path.join(i18nSrc, item);
          if (fs.existsSync(p)) fs.copyFileSync(p, path.join(i18nDst, item));
        }
      }

      fs.writeFileSync(path.join(staging, 'dist', 'meter-manifest.json'), JSON.stringify({
        name: 'antigravity-account-switcher',
        version: PROJECT_VERSION,
        hostVersion,
        updatedAt: new Date().toISOString()
      }, null, 2), 'utf8');

      const originalEntries = asar.listPackage(sourceArchive);
      const unpackedPaths = collectUnpackedPaths(asar, sourceArchive);
      await builtinAsar.createPackageWithOptions(
        staging,
        packed,
        unpackedPaths.size > 0 ? { unpackedPaths } : {}
      );

      // 校验除白名单外所有原版宿主文件 SHA-256 完全未变
      const allowedSet = new Set([
        'dist/utils.js',
        'dist/preload.js',
        'dist/meter-manifest.json',
        'dist/i18n/zh-CN.json',
        'dist/i18n/i18n-runtime.js',
        ...RUNTIME_ADDITIONS.map(f => 'dist/' + f),
        ...LEGACY_FILES_TO_REMOVE.map(f => 'dist/' + f)
      ].map(p => path.normalize(p)));

      let verified = 0;
      for (const file of originalEntries) {
        const name = path.normalize(file.slice(1));
        let before = null;
        let after = null;
        try { before = asar.statFile(sourceArchive, name); } catch {}
        try { after = asar.statFile(packed, name); } catch {}
        if (!before || before.files || before.link) continue;
        const isAllowed = allowedSet.has(name) || name.startsWith('dist' + path.sep + 'i18n' + path.sep);
        if (isAllowed) continue;
        if (!after) throw new Error(`打包后缺少原版文件: ${name}`);
        if (!!before.unpacked !== !!after.unpacked) throw new Error(`unpacked 标记异常变更: ${name}`);
        if (!before.unpacked) {
          if (sha(asar.extractFile(sourceArchive, name)) !== sha(asar.extractFile(packed, name))) {
            throw new Error(`原版文件发生意外改动: ${name}`);
          }
        }
        verified++;
      }

      const isSameTarget = Boolean(previousManifest?.installed && path.resolve(previousManifest.installed) === path.resolve(installed));
      const previousInstalledBackup = (isSameTarget && previousManifest?.previousInstalledBackup && fs.existsSync(previousManifest.previousInstalledBackup))
        ? previousManifest.previousInstalledBackup
        : path.join(backupDir, `pre-meter-${hostVersion}-${targetKey}.asar`);
      if (isReadableAsar(backup) && !isReadableAsar(previousInstalledBackup)) {
        try { fs.copyFileSync(backup, previousInstalledBackup); } catch {}
      }
      const previousInstalledSha256 = isReadableAsar(previousInstalledBackup) ? sha(fs.readFileSync(previousInstalledBackup)) : null;
      const originalSha256 = isReadableAsar(backup) ? sha(fs.readFileSync(backup)) : (previousInstalledSha256 || previousManifest?.originalSha256);

      const preservedInstallerDir = (
        options.preserveInstallerMeta &&
        previousManifest?.installerDir &&
        fs.existsSync(previousManifest.installerDir)
      ) ? previousManifest.installerDir : __dirname;

      let detectedLocalCommitSha = null;
      try {
        const { readGitHeadSha } = require('./meter-maintenance');
        detectedLocalCommitSha = readGitHeadSha(__dirname);
      } catch {}
      const resolvedCommitSha = (options.preserveInstallerMeta && previousManifest?.installedCommitSha)
        ? previousManifest.installedCommitSha
        : (detectedLocalCommitSha || null);

      const manifest = {
        name: 'antigravity-account-switcher',
        meterVersion: PROJECT_VERSION,
        version: hostVersion,
        installed,
        installerDir: preservedInstallerDir,
        cliPath: path.join(preservedInstallerDir, 'cli.js'),
        ...(resolvedCommitSha ? { installedCommitSha: resolvedCommitSha } : {}),
        ...(options.preserveInstallerMeta && previousManifest?.lastUpdateSourceDir && fs.existsSync(previousManifest.lastUpdateSourceDir)
          ? { lastUpdateSourceDir: previousManifest.lastUpdateSourceDir }
          : {}),
        backup,
        previousInstalledBackup,
        previousInstalledSha256,
        originalSha256,
        patchedSha256: sha(fs.readFileSync(packed)),
        originalFilesVerified: verified,
        added: RUNTIME_ADDITIONS.map(f => 'dist/' + f),
        modified: ['dist/utils.js', 'dist/preload.js'],
        installedAt: new Date().toISOString()
      };

      let committed = false;
      const tempReplacement = path.join(path.dirname(installed), `app.asar.tmp_${stamp}`);
      try {
        fs.copyFileSync(packed, tempReplacement);
        if (sha(fs.readFileSync(tempReplacement)) !== manifest.patchedSha256) {
          throw new Error('临时 ASAR 校验和不匹配，中止写入。');
        }
        try {
          fs.copyFileSync(tempReplacement, installed);
          clearAsarCache(installed);
        } catch (err) {
          if (err.code === 'EBUSY' || err.code === 'EPERM') {
            throw new Error(`无法写入 ${installed}：文件正被运行中的 Antigravity 锁定。请先完全退出 Antigravity 后重试！`);
          }
          throw err;
        } finally {
          try { if (fs.existsSync(tempReplacement)) fs.unlinkSync(tempReplacement); } catch {}
        }

        if (sha(fs.readFileSync(installed)) !== manifest.patchedSha256) {
          throw new Error('写入后 app.asar 校验和不匹配');
        }

        fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
        committed = true;

        let guardResult = null;
        if (!options.skipGuardRefresh && !options.noGuard) {
          try {
            const { ensureAutoGuardOnInstall } = require('./meter-guard');
            guardResult = ensureAutoGuardOnInstall({
              stateDir,
              asarPath: installed,
              sourceDir: __dirname,
              ...(options.guardOptions || {})
            });
          } catch {}
        }

        const hotInjectReport = options.skipHotInject
          ? { ok: false, reason: 'skipped' }
          : await tryHotInjectDetailed(options.hotInjectOptions || {});
        return { ...manifest, guardResult, liveInjected: hotInjectReport.ok, hotInjectReport };
      } catch (err) {
        if (!committed && fs.existsSync(snapshotFile)) {
          try {
            fs.copyFileSync(snapshotFile, installed);
            clearAsarCache(installed);
          } catch {}
        }
        throw err;
      }
    } finally {
      try { fs.rmSync(staging, { recursive: true, force: true }); } catch {}
      try { fs.rmSync(packed, { force: true }); } catch {}
      try { fs.rmSync(packed + '.unpacked', { recursive: true, force: true }); } catch {}
    }
  } finally {
    fileLock.release();
  }
}

if (require.main === module) {
  install()
    .then(m => console.log(JSON.stringify(m, null, 2)))
    .catch(err => {
      console.error(err.message);
      process.exitCode = 1;
    });
}

module.exports = {
  RUNTIME_ADDITIONS,
  LEGACY_FILES_TO_REMOVE,
  install,
  findAsarPath,
  tryHotInjectDetailed,
  probeLiveHostRuntimeInfo,
  shutdownLiveHostGracefully,
  extractAsarFile,
  getHostCoreBuildId
};
