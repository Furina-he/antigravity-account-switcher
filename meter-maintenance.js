'use strict';

/**
 * Antigravity Account Switcher — 一键更新与一键卸载维护模块 (meter-maintenance.js)
 *
 * 设计原则：
 * - 绝不在后台静默联网检查更新，仅在用户显式点击「检查更新 / 一键更新 / 一键卸载」或执行 `node cli.js update` 时触发。
 * - 纯 Node.js 内置模块实现 ZIP 解压、代理下载与延迟应用（零外部依赖、零未签名二进制）。
 * - Windows 下 app.asar 在客户端运行时被锁定，因此通过 detached 系统 Node 子进程等待客户端优雅退出并释放文件锁后，
 *   自动执行 install.js / restore.js，完成后自动重新拉起 Antigravity。
 * - 一键卸载前将 restore 所需最小脚本拷贝到状态目录的独立 runner 中，即使原始下载目录已被删除也能安全还原。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const { getStateDir, findAsarPath } = require('./asar-engine');
const { PROJECT_VERSION } = require('./modules-config');
const { safeWriteJsonSync } = require('./meter-storage');
const { requestWithProxyTunnel } = require('./meter-proxy');

const GITHUB_REPO = 'Furina-he/antigravity-account-switcher';
const GITHUB_BRANCH = 'main';
const GITHUB_COMMIT_API = `https://api.github.com/repos/${GITHUB_REPO}/commits/${GITHUB_BRANCH}`;
const GITHUB_ARCHIVE_URL = `https://codeload.github.com/${GITHUB_REPO}/zip/refs/heads/${GITHUB_BRANCH}`;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'api.github.com',
  'github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

const REQUIRED_PACKAGE_FILES = [
  'cli.js',
  'install.js',
  'restore.js',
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
  'meter-main.js',
  'meter-renderer.js',
  'i18n/zh-CN.json',
  'i18n/i18n-runtime.js'
];

const FINGERPRINT_FILES = [
  'meter-renderer.js',
  'meter-accounts.js',
  'meter-core.js',
  'meter-main.js',
  'meter-maintenance.js',
  'meter-guard.js',
  'modular-installer.js',
  'modules-config.js'
];

const RESTORE_RUNNER_FILES = [
  'restore.js',
  'asar-engine.js',
  'modular-installer.js',
  'modules-config.js',
  'meter-storage.js',
  'meter-proxy.js',
  'meter-maintenance.js',
  'meter-guard.js',
  'local-api.js'
];

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function readGitHeadSha(dirPath) {
  try {
    if (!dirPath) return null;
    const dotGit = path.join(dirPath, '.git');
    if (!fs.existsSync(dotGit)) return null;
    let gitDir = dotGit;
    if (fs.statSync(dotGit).isFile()) {
      const m = fs.readFileSync(dotGit, 'utf8').match(/^gitdir:\s*(.+)$/m);
      if (!m) return null;
      gitDir = path.resolve(dirPath, m[1].trim());
    }
    const headFile = path.join(gitDir, 'HEAD');
    if (!fs.existsSync(headFile)) return null;
    const head = fs.readFileSync(headFile, 'utf8').trim();
    if (/^[0-9a-f]{40}$/i.test(head)) return head.toLowerCase();
    const refMatch = head.match(/^ref:\s*(.+)$/);
    if (!refMatch) return null;
    const refName = refMatch[1].trim();
    const refPath = path.join(gitDir, ...refName.split('/'));
    if (fs.existsSync(refPath)) {
      const sha = fs.readFileSync(refPath, 'utf8').trim();
      if (/^[0-9a-f]{40}$/i.test(sha)) return sha.toLowerCase();
    }
    const packedRefs = path.join(gitDir, 'packed-refs');
    if (fs.existsSync(packedRefs)) {
      for (const line of fs.readFileSync(packedRefs, 'utf8').split(/\r?\n/)) {
        if (!line || line.startsWith('#') || line.startsWith('^')) continue;
        const [sha, ref] = line.trim().split(/\s+/);
        if (ref === refName && /^[0-9a-f]{40}$/i.test(sha || '')) return sha.toLowerCase();
      }
    }
    return null;
  } catch {
    return null;
  }
}

function sha256File(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return '';
    return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  } catch {
    return '';
  }
}

function computeDirFingerprint(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return '';
  const hash = crypto.createHash('sha256');
  let matched = 0;
  for (const rel of FINGERPRINT_FILES) {
    const fp = path.join(dirPath, rel);
    if (!fs.existsSync(fp)) continue;
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(fp));
    hash.update('\0');
    matched += 1;
  }
  return matched > 0 ? hash.digest('hex') : '';
}

function validateSourcePackageDir(sourceDir) {
  if (!sourceDir || !fs.existsSync(sourceDir)) {
    return { ok: false, error: '更新源目录不存在' };
  }
  const missing = [];
  for (const rel of REQUIRED_PACKAGE_FILES) {
    if (!fs.existsSync(path.join(sourceDir, rel))) missing.push(rel);
  }
  if (missing.length > 0) {
    return { ok: false, error: `更新包缺少必需文件: ${missing.slice(0, 4).join(', ')}` };
  }
  const pkg = readJsonSafe(path.join(sourceDir, 'package.json'), null);
  return {
    ok: true,
    version: String(pkg?.version || PROJECT_VERSION),
    fingerprint: computeDirFingerprint(sourceDir)
  };
}

function resolveSystemNodeBinary(options = {}) {
  const explicit = options.nodeBin || process.env.AG_NODE_BIN;
  if (explicit && fs.existsSync(explicit)) return explicit;
  if (!(process.versions && process.versions.electron) && process.execPath && fs.existsSync(process.execPath)) {
    return process.execPath;
  }
  const home = os.homedir();
  const candidates = process.platform === 'win32'
    ? [
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
        path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'nodejs', 'node.exe'),
        path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs', 'nodejs', 'node.exe'),
        path.join(home, 'AppData', 'Roaming', 'nvm', 'current', 'node.exe'),
        path.join(home, '.volta', 'bin', 'node.exe')
      ]
    : [
        '/opt/homebrew/bin/node',
        '/usr/local/bin/node',
        '/usr/bin/node',
        path.join(home, '.volta', 'bin', 'node')
      ];
  for (const cand of candidates) {
    try {
      if (cand && fs.existsSync(cand)) return cand;
    } catch { }
  }
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const res = spawnSync(cmd, ['node'], { encoding: 'utf8', timeout: 3000, windowsHide: true });
    if (res.status === 0 && res.stdout) {
      const first = res.stdout.split(/\r?\n/).map(s => s.trim()).find(p => p && fs.existsSync(p));
      if (first) return first;
    }
  } catch { }
  return null;
}

function isAllowedDownloadUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || '').trim());
    return u.protocol === 'https:' && ALLOWED_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

async function fetchBufferWithProxy(urlStr, opts = {}, depth = 0) {
  if (depth > 5) throw new Error('下载重定向次数过多');
  if (!isAllowedDownloadUrl(urlStr)) {
    throw new Error(`拒绝访问非白名单更新源: ${urlStr}`);
  }
  if (typeof opts.fetchBuffer === 'function') {
    return opts.fetchBuffer(urlStr, opts);
  }
  const res = await requestWithProxyTunnel(urlStr, {
    method: 'GET',
    binary: true,
    maxBytes: Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : (32 * 1024 * 1024),
    timeoutMs: Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : 30000,
    headers: {
      'User-Agent': `antigravity-account-switcher/${PROJECT_VERSION}`,
      'Accept': opts.accept || '*/*',
      ...(opts.headers || {})
    }
  });
  const status = Number(res?.statusCode || res?.status || 0);
  const location = res?.headers?.location || res?.headers?.Location || '';
  if ([301, 302, 303, 307, 308].includes(status) && location) {
    const nextUrl = new URL(location, urlStr).toString();
    return fetchBufferWithProxy(nextUrl, opts, depth + 1);
  }
  if (status < 200 || status >= 300) {
    throw new Error(`HTTP ${status || 'ERR'} (${new URL(urlStr).hostname})`);
  }
  const body = Buffer.isBuffer(res?.body)
    ? res.body
    : Buffer.from(res?.body ?? res?.text ?? '', 'utf8');
  return { statusCode: status, body, headers: res?.headers || {} };
}

/**
 * 纯 Node.js ZIP 解压器（支持 STORE 与 DEFLATE，内置路径穿越拦截）
 */
function extractZipBufferToDir(zipBuf, destDir, options = {}) {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw new Error('无效的 ZIP 归档数据');
  }
  const stripFirstDir = options.stripFirstDir !== false;

  // 从尾部搜索 End of Central Directory (0x06054b50)
  const minPos = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minPos; i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('ZIP 文件损坏：缺少中央目录尾记录');

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  let cursor = cdOffset;
  let extractedCount = 0;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > zipBuf.length || zipBuf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('ZIP 中央目录记录损坏');
    }
    const method = zipBuf.readUInt16LE(cursor + 10);
    const compSize = zipBuf.readUInt32LE(cursor + 20);
    const nameLen = zipBuf.readUInt16LE(cursor + 28);
    const extraLen = zipBuf.readUInt16LE(cursor + 30);
    const commentLen = zipBuf.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(cursor + 42);
    const rawName = zipBuf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    cursor += 46 + nameLen + extraLen + commentLen;

    const normName = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normName || normName.endsWith('/')) continue;

    let relName = normName;
    if (stripFirstDir) {
      const slashIdx = relName.indexOf('/');
      if (slashIdx < 0) continue;
      relName = relName.slice(slashIdx + 1);
      if (!relName) continue;
    }
    if (relName.split('/').some(seg => seg === '..' || seg === '.')) {
      throw new Error(`拒绝解压不安全路径: ${rawName}`);
    }

    const outPath = path.resolve(resolvedDest, relName);
    if (!outPath.startsWith(resolvedDest + path.sep) && outPath !== resolvedDest) {
      throw new Error(`拒绝解压越界路径: ${rawName}`);
    }

    if (localHeaderOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`ZIP 本地文件头损坏: ${rawName}`);
    }
    const lNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);

    let fileData;
    if (method === 0) {
      fileData = compData;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`不支持的 ZIP 压缩算法 (${method}): ${rawName}`);
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, fileData);
    extractedCount += 1;
  }
  return { ok: true, extractedCount, destDir: resolvedDest };
}

function readMaintenanceRecord(stateDir = getStateDir()) {
  return readJsonSafe(path.join(stateDir, 'last-maintenance.json'), null);
}

async function fetchRemoteLatestCommit(options = {}) {
  const res = await fetchBufferWithProxy(GITHUB_COMMIT_API, {
    ...options,
    accept: 'application/vnd.github+json',
    timeoutMs: options.timeoutMs || 12000
  });
  const rawText = res?.body ? res.body.toString('utf8').trim() : '';
  if (!rawText) throw new Error('GitHub API 返回空响应，请检查代理或网络后重试');
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('GitHub API 响应格式异常，请稍后重试');
  }
  const sha = String(parsed?.sha || '').trim();
  if (!sha) throw new Error('GitHub API 未返回有效提交哈希');
  return {
    sha,
    shortSha: sha.slice(0, 7),
    date: parsed?.commit?.committer?.date || parsed?.commit?.author?.date || null,
    message: String(parsed?.commit?.message || '').split(/\r?\n/)[0].trim()
  };
}

async function getMaintenanceStatus(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const currentDir = options.currentDir || __dirname;
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const lastMaintenance = readMaintenanceRecord(stateDir);
  const asarPath = options.asarPath || installInfo?.installed || findAsarPath() || null;
  const installerDir = installInfo?.installerDir && fs.existsSync(installInfo.installerDir)
    ? installInfo.installerDir
    : null;

  const runningFingerprint = computeDirFingerprint(currentDir);
  let localValid = false;
  let localVersion = null;
  let localFingerprint = '';
  if (installerDir) {
    const check = validateSourcePackageDir(installerDir);
    if (check.ok) {
      localValid = true;
      localVersion = check.version;
      localFingerprint = check.fingerprint;
    }
  }
  const localUpdateAvailable = Boolean(
    localValid && runningFingerprint && localFingerprint && localFingerprint !== runningFingerprint
  );

  let remote = null;
  let remoteError = null;
  if (options.checkRemote === true) {
    try {
      remote = await fetchRemoteLatestCommit(options);
    } catch (e) {
      remoteError = e?.message || String(e);
    }
  }

  const localGitHeadSha = (!localUpdateAvailable && localValid && installerDir)
    ? readGitHeadSha(installerDir)
    : null;
  const installedCommitSha = String(
    installInfo?.installedCommitSha || lastMaintenance?.commitSha || localGitHeadSha || ''
  ).trim() || null;
  const remoteUpdateAvailable = Boolean(
    remote?.sha && (!installedCommitSha || installedCommitSha !== remote.sha)
  );
  const nodeBin = resolveSystemNodeBinary(options);
  let guard = null;
  try {
    const { getGuardStatus } = require('./meter-guard');
    guard = getGuardStatus({ stateDir, asarPath, ...(options.guardOptions || {}) });
  } catch { }

  return {
    ok: true,
    repo: GITHUB_REPO,
    currentVersion: PROJECT_VERSION,
    installedVersion: installInfo?.meterVersion || PROJECT_VERSION,
    installedCommitSha,
    installedAt: installInfo?.installedAt || null,
    asarPath,
    hasBackup: Boolean(installInfo?.backup && fs.existsSync(installInfo.backup)),
    installerDir,
    localValid,
    localVersion,
    localUpdateAvailable,
    remote,
    remoteError,
    remoteUpdateAvailable,
    updateAvailable: localUpdateAvailable || remoteUpdateAvailable,
    canAutoApply: Boolean(nodeBin && asarPath),
    nodeBinAvailable: Boolean(nodeBin),
    lastMaintenance,
    guard
  };
}

async function prepareUpdateSource(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const mode = String(options.mode || 'auto').trim().toLowerCase();
  const status = await getMaintenanceStatus({ ...options, checkRemote: false });

  if (mode === 'local' || (mode === 'auto' && status.localUpdateAvailable && status.installerDir)) {
    if (!status.installerDir) {
      return { ok: false, error: '未找到本地源码安装目录，请改用从 GitHub 更新' };
    }
    const check = validateSourcePackageDir(status.installerDir);
    if (!check.ok) return check;
    return {
      ok: true,
      sourceDir: status.installerDir,
      sourceKind: 'local',
      version: check.version,
      commitSha: null
    };
  }

  // 从 GitHub main 拉取最新 ZIP 归档并安全解压到暂存目录
  let remoteCommit = null;
  try {
    remoteCommit = await fetchRemoteLatestCommit(options);
  } catch { }

  const dl = await fetchBufferWithProxy(GITHUB_ARCHIVE_URL, {
    ...options,
    timeoutMs: options.timeoutMs || 45000
  });
  const stagingParent = path.join(stateDir, 'staging-update');
  const stagingDir = path.join(stagingParent, `main-${Date.now()}`);
  try {
    if (fs.existsSync(stagingParent)) {
      fs.rmSync(stagingParent, { recursive: true, force: true });
    }
  } catch { }

  extractZipBufferToDir(dl.body, stagingDir, { stripFirstDir: true });
  const check = validateSourcePackageDir(stagingDir);
  if (!check.ok) {
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch { }
    return check;
  }

  return {
    ok: true,
    sourceDir: stagingDir,
    sourceKind: 'github',
    version: check.version,
    commitSha: remoteCommit?.sha || null,
    commitShortSha: remoteCommit?.shortSha || null,
    commitMessage: remoteCommit?.message || null
  };
}

function prepareStandaloneRestoreRunner(stateDir, currentDir = __dirname) {
  const runnerDir = path.join(stateDir, 'restore-runner');
  try {
    if (fs.existsSync(runnerDir)) fs.rmSync(runnerDir, { recursive: true, force: true });
  } catch { }
  fs.mkdirSync(runnerDir, { recursive: true });

  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const candidateDirs = [currentDir, installInfo?.installerDir].filter(Boolean);

  for (const file of RESTORE_RUNNER_FILES) {
    let copied = false;
    for (const dir of candidateDirs) {
      const src = path.join(dir, file);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(runnerDir, file));
        copied = true;
        break;
      }
    }
    if (!copied) {
      return { ok: false, error: `缺少卸载所需文件: ${file}` };
    }
  }
  return { ok: true, runnerDir };
}

function buildMaintenanceWorkerScript(cfg) {
  return `'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const CFG = ${JSON.stringify(cfg, null, 2)};
const RESULT_PATH = path.join(CFG.stateDir, 'last-maintenance.json');

function writeResult(obj) {
  try {
    fs.mkdirSync(CFG.stateDir, { recursive: true });
    fs.writeFileSync(RESULT_PATH, JSON.stringify({
      ...obj,
      mode: CFG.mode,
      completedAt: new Date().toISOString()
    }, null, 2), 'utf8');
  } catch {}
}

function isPidAlive(pid) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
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
  return new Promise(r => setTimeout(r, ms));
}

async function waitForUnlock() {
  const deadline = Date.now() + Number(CFG.waitTimeoutMs || 30000);
  await sleep(600);
  while (Date.now() < deadline) {
    const alive = isPidAlive(CFG.hostPid);
    const writable = !CFG.asarPath || canWriteFile(CFG.asarPath);
    if (!alive && writable) return true;
    await sleep(300);
  }
  return !CFG.asarPath || canWriteFile(CFG.asarPath);
}

function relaunchHost() {
  if (!CFG.hostExe || !fs.existsSync(CFG.hostExe)) return;
  try {
    const child = spawn(CFG.hostExe, Array.isArray(CFG.hostArgs) ? CFG.hostArgs : [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
  } catch {}
}

(async () => {
  try {
    const unlocked = await waitForUnlock();
    if (!unlocked) {
      writeResult({ ok: false, error: '等待 Antigravity 释放 app.asar 超时，请手动退出客户端后重试' });
      relaunchHost();
      return;
    }
    if (CFG.mode === 'update') {
      const { install } = require(path.join(CFG.sourceDir, 'install.js'));
      const res = await install({ path: CFG.asarPath });
      if (!res || res.ok === false) {
        writeResult({ ok: false, error: res?.error || '更新安装失败' });
      } else {
        try {
          const instPath = path.join(CFG.stateDir, 'installation.json');
          if (fs.existsSync(instPath)) {
            const info = JSON.parse(fs.readFileSync(instPath, 'utf8'));
            if (CFG.commitSha) info.installedCommitSha = CFG.commitSha;
            if (CFG.sourceKind === 'github') {
              info.lastUpdateSourceDir = CFG.sourceDir;
            } else {
              delete info.lastUpdateSourceDir;
            }
            if (CFG.previousInstallerDir && fs.existsSync(CFG.previousInstallerDir)) {
              info.installerDir = CFG.previousInstallerDir;
              info.cliPath = path.join(CFG.previousInstallerDir, 'cli.js');
            }
            fs.writeFileSync(instPath, JSON.stringify(info, null, 2), 'utf8');
          }
        } catch {}
        try {
          const guardMod = path.join(CFG.sourceDir, 'meter-guard.js');
          if (fs.existsSync(guardMod)) {
            const gm = require(guardMod);
            if (typeof gm.ensureAutoGuardOnInstall === 'function') {
              gm.ensureAutoGuardOnInstall({ stateDir: CFG.stateDir, asarPath: CFG.asarPath, sourceDir: CFG.sourceDir });
            } else if (typeof gm.refreshGuardRuntimeIfEnabled === 'function') {
              gm.refreshGuardRuntimeIfEnabled({ stateDir: CFG.stateDir, sourceDir: CFG.sourceDir });
            }
          }
        } catch {}
        writeResult({
          ok: true,
          sourceKind: CFG.sourceKind || 'github',
          commitSha: CFG.commitSha || null,
          message: CFG.commitSha
            ? ('已完成一键更新 (' + String(CFG.commitSha).slice(0, 7) + ')')
            : '已完成本地一键更新'
        });
      }
    } else if (CFG.mode === 'uninstall') {
      try {
        const guardMod = path.join(CFG.sourceDir, 'meter-guard.js');
        if (fs.existsSync(guardMod)) {
          require(guardMod).disableAutoGuard({ stateDir: CFG.stateDir, fromUninstall: true });
        }
      } catch {}
      const { restore } = require(path.join(CFG.sourceDir, 'restore.js'));
      let res = await restore({ path: CFG.asarPath });
      if (!res || res.ok === false) {
        res = await restore({ path: CFG.asarPath, inPlace: true });
      }
      if (!res || res.ok === false) {
        writeResult({ ok: false, error: res?.error || '卸载还原失败' });
      } else {
        writeResult({ ok: true, message: '已完成卸载并还原为纯净原版 Antigravity' });
      }
    }
  } catch (e) {
    writeResult({ ok: false, error: e?.message || String(e) });
  } finally {
    relaunchHost();
  }
})();
`;
}

function scheduleDeferredMaintenance(options = {}) {
  const mode = options.mode === 'uninstall' ? 'uninstall' : 'update';
  const stateDir = options.stateDir || getStateDir();
  const installInfo = readJsonSafe(path.join(stateDir, 'installation.json'), null);
  const asarPath = options.asarPath || installInfo?.installed || findAsarPath();
  if (!asarPath) {
    return { ok: false, error: '未检测到 Antigravity 的 app.asar 路径' };
  }

  const nodeBin = resolveSystemNodeBinary(options);
  if (!nodeBin) {
    return { ok: false, error: '未检测到系统 Node.js，请退出 Antigravity 后手动运行 install.bat 或 uninstall.bat' };
  }

  let sourceDir = options.sourceDir || '';
  if (mode === 'uninstall' && !sourceDir) {
    const prep = prepareStandaloneRestoreRunner(stateDir, options.currentDir || __dirname);
    if (!prep.ok) return prep;
    sourceDir = prep.runnerDir;
  }
  if (!sourceDir || !fs.existsSync(sourceDir)) {
    return { ok: false, error: '维护脚本目录不可用' };
  }

  fs.mkdirSync(stateDir, { recursive: true });
  const workerScript = path.join(stateDir, 'pending-maintenance.js');
  const cfg = {
    mode,
    stateDir,
    sourceDir,
    sourceKind: options.sourceKind || (mode === 'uninstall' ? 'restore' : 'local'),
    commitSha: options.commitSha || null,
    previousInstallerDir: installInfo?.installerDir || null,
    asarPath,
    hostPid: Number.isInteger(options.hostPid) ? options.hostPid : process.pid,
    hostExe: options.hostExe || ((process.versions && process.versions.electron) ? process.execPath : null),
    hostArgs: Array.isArray(options.hostArgs) ? options.hostArgs : [],
    waitTimeoutMs: Number(options.waitTimeoutMs) > 0 ? Number(options.waitTimeoutMs) : 30000
  };
  fs.writeFileSync(workerScript, buildMaintenanceWorkerScript(cfg), 'utf8');

  safeWriteJsonSync(path.join(stateDir, 'last-maintenance.json'), {
    ok: true,
    pending: true,
    mode,
    scheduledAt: new Date().toISOString()
  });

  if (options.dryRun === true) {
    return { ok: true, scheduled: true, dryRun: true, mode, workerScript, nodeBin, cfg };
  }

  const spawnImpl = typeof options.spawnFn === 'function' ? options.spawnFn : spawn;
  const child = spawnImpl(nodeBin, [workerScript], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: {
      ...process.env,
      AG_METER_STATE_DIR: stateDir
    }
  });
  if (child && typeof child.unref === 'function') child.unref();

  return {
    ok: true,
    scheduled: true,
    mode,
    workerScript,
    nodeBin,
    sourceKind: cfg.sourceKind,
    commitSha: cfg.commitSha
  };
}

module.exports = {
  GITHUB_REPO,
  GITHUB_BRANCH,
  GITHUB_COMMIT_API,
  GITHUB_ARCHIVE_URL,
  ALLOWED_DOWNLOAD_HOSTS,
  REQUIRED_PACKAGE_FILES,
  resolveSystemNodeBinary,
  isAllowedDownloadUrl,
  readGitHeadSha,
  computeDirFingerprint,
  validateSourcePackageDir,
  extractZipBufferToDir,
  fetchRemoteLatestCommit,
  getMaintenanceStatus,
  prepareUpdateSource,
  prepareStandaloneRestoreRunner,
  buildMaintenanceWorkerScript,
  scheduleDeferredMaintenance
};
