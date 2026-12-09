'use strict';

/**
 * Antigravity Account Switcher — 原始备份校验与原位无损卸载调度器 (restore.js)
 * 完整支持还原/剥离新版及旧版 antigravity-context-viewer 0.8.x 注入痕迹。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const {
  getStateDir,
  getAppDataDir,
  isIsolatedTestPath,
  builtinAsar,
  collectUnpackedPaths,
  loadAsarEngine
} = require('./asar-engine');
const { discoverAntigravityCdp, createCdpClient } = require('./local-api');
const { acquireFileLock } = require('./modules-config');
const {
  TAGS,
  validateSyntax,
  cleanUtilsSource,
  cleanPreloadSource,
  verifyCleanStructure
} = require('./modular-installer');

const asar = loadAsarEngine();
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const ALL_PLUGIN_DIST_FILES = [
  'asar-engine.js',
  'modules-config.js',
  'modular-installer.js',
  'install.js',
  'restore.js',
  'autostart.js',
  'host-guard.js',
  'host-recovery.js',
  'live-i18n.js',
  'meter-main.js',
  'meter-maintenance.js',
  'meter-guard.js',
  'meter-core.js',
  'meter-renderer.js',
  'meter-autoguard.js',
  'meter-collector.js',
  'meter-storage.js',
  'meter-proxy.js',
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
  'meter-accounts.js',
  'macos-binary-utils.js',
  'local-api.js',
  'attachment_scan.py',
  'autoguard/auto_guard_hook.js',
  'rehydrate/rehydrate_after_compact.py',
  'meter-manifest.json'
];

function clearAsarCache(archivePath) {
  try {
    if (asar && typeof asar.uncacheAll === 'function') asar.uncacheAll();
    if (asar && typeof asar.uncache === 'function' && archivePath) asar.uncache(archivePath);
  } catch {}
}

function extractAllAsar(archivePath, destDir) {
  clearAsarCache(archivePath);
  try { builtinAsar.extractAll(archivePath, destDir); }
  catch { asar.extractAll(archivePath, destDir); }
}

function extractAsarFile(archivePath, relPath) {
  clearAsarCache(archivePath);
  try { return builtinAsar.extractFile(archivePath, relPath); }
  catch { return asar.extractFile(archivePath, relPath); }
}

async function tryHotDispose(options = {}) {
  try {
    const appData = getAppDataDir(options);
    if ((process.env.AG_METER_TEST_MODE === '1' || process.env.NODE_ENV === 'test') && !options.port && !options.appDataDir) {
      if (!isIsolatedTestPath(appData)) return false;
    }
    const cdp = await discoverAntigravityCdp(options);
    const targets = Array.isArray(cdp.pages) ? cdp.pages : [];
    for (const target of targets) {
      let client = null;
      try {
        client = await createCdpClient(target.webSocketDebuggerUrl, { timeoutMs: 3000 });
        await client.evaluate('window.__AGAccountSwitcher?.dispose?.(); window.__AGContextMeter?.dispose?.();', { timeoutMs: 3000 });
      } catch {} finally {
        try { client?.close(); } catch {}
      }
    }
    return targets.length > 0;
  } catch {
    return false;
  }
}

async function restore(options = {}) {
  const customPathIdx = process.argv.indexOf('--path');
  const customPath = options.path || (customPathIdx >= 0 ? process.argv[customPathIdx + 1] : null);
  const previous = process.argv.includes('--previous') || Boolean(options.previous);
  const force = process.argv.includes('--force') || Boolean(options.force);
  const inPlaceExplicit = process.argv.includes('--in-place') || Boolean(options.inPlace);

  const manifestPath = path.join(getStateDir(), 'installation.json');
  const hasManifest = fs.existsSync(manifestPath);
  if (!hasManifest && (!customPath || previous || force)) {
    throw new Error('未找到 installation.json 安装记录；如需指定文件原位清理，请传入 --path <app.asar> --in-place。');
  }

  const info = hasManifest ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : { installed: path.resolve(customPath) };
  const targetFile = customPath ? path.resolve(customPath) : (info.installed ? path.resolve(info.installed) : null);
  if (!targetFile || !fs.existsSync(targetFile)) {
    throw new Error(`目标文件不存在: ${targetFile || info.installed}`);
  }

  const isSameTarget = Boolean(info.installed && path.resolve(info.installed) === path.resolve(targetFile));
  if (hasManifest && customPath && !isSameTarget && !inPlaceExplicit) {
    throw new Error(`指定目标 (${targetFile}) 与安装记录 (${info.installed}) 不一致，拒绝跨目标还原。`);
  }

  const fileLock = acquireFileLock(targetFile);
  try {
    // 卸载前自动关闭并注销桌面端更新守护任务，避免卸载后被定时任务重新装回
    if (options.keepGuard !== true) {
      try {
        const { disableAutoGuard } = require('./meter-guard');
        disableAutoGuard({ stateDir: getStateDir(), fromUninstall: true, ...(options.guardOptions || {}) });
      } catch {}
    }

    const currentSha = sha(targetFile);

    let targetHostVer = null;
    let currentUtilsRaw = '';
    let currentPreloadRaw = '';
    let targetValid = false;
    try {
      clearAsarCache(targetFile);
      targetHostVer = JSON.parse(extractAsarFile(targetFile, 'package.json').toString('utf8'))?.version || null;
      currentUtilsRaw = extractAsarFile(targetFile, 'dist/utils.js').toString('utf8');
      try { currentPreloadRaw = extractAsarFile(targetFile, 'dist/preload.js').toString('utf8'); } catch {}
      targetValid = Boolean(currentUtilsRaw.trim());
    } catch {}

    const hasTraces = Boolean(
      targetValid && (
        currentUtilsRaw.includes('installContextMeter') ||
        currentUtilsRaw.includes(TAGS.METER_UTILS_START) ||
        currentUtilsRaw.includes(TAGS.PROXY_START) ||
        currentPreloadRaw.includes(TAGS.CHINESE_START) ||
        currentPreloadRaw.includes(TAGS.METER_PRELOAD_START)
      )
    );

    const backupCandidates = previous
      ? [{ path: info.previousInstalledBackup, expected: info.previousInstalledSha256 }]
      : [
          { path: info.previousInstalledBackup, expected: info.previousInstalledSha256 },
          { path: info.backup, expected: info.originalSha256 }
        ];

    let anyBackupExists = false;
    let validBackup = null;
    let validExpectedSha = null;
    for (const c of backupCandidates) {
      if (c.path && fs.existsSync(c.path)) {
        anyBackupExists = true;
        if (c.expected && sha(c.path) === c.expected) {
          validBackup = c.path;
          validExpectedSha = c.expected;
          break;
        }
      }
    }

    let backupHostVer = null;
    if (validBackup) {
      try { backupHostVer = JSON.parse(extractAsarFile(validBackup, 'package.json').toString('utf8'))?.version || null; }
      catch { validBackup = null; validExpectedSha = null; }
    }
    const versionMatches = Boolean(!backupHostVer || !targetHostVer || backupHostVer === targetHostVer);

    if (validBackup && versionMatches && currentSha === validExpectedSha) {
      const hotDisposed = await tryHotDispose(options);
      return { restored: targetFile, fromBackup: validBackup, alreadyRestored: true, hotDisposed };
    }

    // 优先：精确匹配补丁哈希且存在完整原版备份 -> 整包无损还原
    if (!inPlaceExplicit && validBackup && versionMatches && (currentSha === info.patchedSha256 || force || previous)) {
      try {
        fs.copyFileSync(validBackup, targetFile);
        clearAsarCache(targetFile);
      } catch (err) {
        if (err.code === 'EBUSY' || err.code === 'EPERM') {
          throw new Error(`无法还原 ${targetFile}：文件正被运行中的 Antigravity 锁定。请先完全退出 Antigravity 后重试！`);
        }
        throw err;
      }
      if (sha(targetFile) !== validExpectedSha) throw new Error('还原后校验和不匹配');
      const hotDisposed = await tryHotDispose(options);
      if (hasManifest) {
        try {
          info.restoredAt = new Date().toISOString();
          info.inPlaceCleaned = false;
          fs.writeFileSync(manifestPath, JSON.stringify(info, null, 2));
        } catch {}
      }
      return { restored: targetFile, fromBackup: validBackup, inPlaceCleaned: false, hotDisposed };
    }

    if (previous) throw new Error('未找到校验通过的 --previous 备份');
    if (!validBackup && anyBackupExists && !inPlaceExplicit) {
      throw new Error('备份文件校验和不匹配，已拒绝覆盖还原（如需原位剥离插件注入，请追加 --in-place）。');
    }

    // 原位手术刀剥离
    if (!targetValid) throw new Error(`目标 ASAR 无法解析: ${targetFile}`);
    if (!hasTraces) {
      const hotDisposed = await tryHotDispose(options);
      return { restored: targetFile, alreadyRestored: true, hotDisposed };
    }

    const cleanUtils = cleanUtilsSource(currentUtilsRaw);
    const cleanPreload = currentPreloadRaw ? cleanPreloadSource(currentPreloadRaw) : '';
    if (!verifyCleanStructure(cleanUtils) || (cleanPreload && !validateSyntax(cleanPreload, 'dist/preload.js'))) {
      throw new Error('原位剥离后的结构或语法校验未通过，已保留原文件未改动。');
    }

    const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const staging = path.join(os.tmpdir(), `ag-restore-staging-${stamp}`);
    const packed = path.join(os.tmpdir(), `ag-restore-packed-${stamp}.asar`);
    try {
      fs.mkdirSync(staging, { recursive: true });
      extractAllAsar(targetFile, staging);
      fs.writeFileSync(path.join(staging, 'dist', 'utils.js'), cleanUtils, 'utf8');
      if (currentPreloadRaw && fs.existsSync(path.join(staging, 'dist', 'preload.js'))) {
        fs.writeFileSync(path.join(staging, 'dist', 'preload.js'), cleanPreload, 'utf8');
      }
      for (const f of ALL_PLUGIN_DIST_FILES) {
        const p = path.join(staging, 'dist', f);
        try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
      }
      try { fs.rmSync(path.join(staging, 'dist', 'i18n'), { recursive: true, force: true }); } catch {}

      const snapshotDir = path.join(getStateDir(), 'backups', 'snapshots');
      fs.mkdirSync(snapshotDir, { recursive: true });
      const snapshotFile = path.join(snapshotDir, `app-${targetHostVer || 'unknown'}-prerestore-${stamp}.asar`);
      fs.copyFileSync(targetFile, snapshotFile);

      const unpackedPaths = collectUnpackedPaths(asar, targetFile);
      await builtinAsar.createPackageWithOptions(staging, packed, unpackedPaths.size > 0 ? { unpackedPaths } : {});

      const tempReplacement = path.join(path.dirname(targetFile), `app.asar.restore_tmp_${stamp}`);
      fs.copyFileSync(packed, tempReplacement);
      let committed = false;
      try {
        try {
          fs.copyFileSync(tempReplacement, targetFile);
          clearAsarCache(targetFile);
        } catch (err) {
          if (err.code === 'EBUSY' || err.code === 'EPERM') {
            throw new Error(`无法还原 ${targetFile}：文件正被运行中的 Antigravity 锁定。请先完全退出 Antigravity 后重试！`);
          }
          throw err;
        } finally {
          try { if (fs.existsSync(tempReplacement)) fs.unlinkSync(tempReplacement); } catch {}
        }

        const postUtils = extractAsarFile(targetFile, 'dist/utils.js').toString('utf8');
        if (postUtils.includes('installContextMeter') || !verifyCleanStructure(postUtils)) {
          throw new Error('原位卸载后校验失败，已自动回滚。');
        }
        committed = true;
        const hotDisposed = await tryHotDispose(options);
        if (hasManifest) {
          info.restoredAt = new Date().toISOString();
          info.inPlaceCleaned = true;
          fs.writeFileSync(manifestPath, JSON.stringify(info, null, 2));
        }
        return { restored: targetFile, inPlaceCleaned: true, hotDisposed };
      } catch (err) {
        if (!committed && fs.existsSync(snapshotFile)) {
          try { fs.copyFileSync(snapshotFile, targetFile); clearAsarCache(targetFile); } catch {}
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
  restore()
    .then(r => console.log(`✅ 已还原: ${r.restored}，请重启 Antigravity 生效。`))
    .catch(err => {
      console.error(err.message);
      process.exitCode = 1;
    });
}

module.exports = { ALL_PLUGIN_DIST_FILES, restore, tryHotDispose };
