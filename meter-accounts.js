'use strict';

/**
 * Antigravity Account Switcher — 多账号管理、凭据安全切换与剩余额度查询引擎 (meter-accounts.js)
 *
 * 复用与许可说明（MIT License）：
 * - 上游源自 `elviscjn-cjn/antigravity-context-viewer`（MIT License）。
 * - Google OAuth2 回环授权、Token 刷新与 CloudCode 配额查询接口参考自 MIT 项目 `jlcodes99/vscode-antigravity-cockpit`。
 * - 仅保留多账号导入/登录/移除、各账号剩余额度查询与安全切号（含重启语言服务、GetUserStatus 核验与失败自动回滚）。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { URL } = require('url');
const { execFile, execFileSync, spawnSync } = require('child_process');

const { getStateDir } = require('./asar-engine');
const {
  buildModelQuotaSnapshot,
  getSharedQuotaGroupKey,
  parseUserPlanStatus
} = require('./meter-core');
const {
  requestWithProxyTunnel,
  sanitizeDiagnosticErrorText,
  redactProxyUrl
} = require('./meter-proxy');

// 官方 OAuth Client 成对非敏感摘要锚点（运行时按需从环境变量或本机已安装的 language_server 只读扫描）
const OFFICIAL_OAUTH_CLIENT_PAIRS = Object.freeze([
  {
    key: 'antigravity_default',
    clientIdSha256: 'bf00c418024ba6bf606ccdc37120976e41bc429dd1d46ecf16a729aa532626ea',
    clientSecretSha256: '1d2f041093fd95aa8995a038c711d50a7960da09a505381c09a745d6ad0ecc60'
  },
  {
    key: 'antigravity_enterprise',
    clientIdSha256: '69dee430c4e956f6b672b99a846566d6a86814999fc3b3b050697c0d65ea80c3',
    clientSecretSha256: 'a2ddedc84850a9c48b7e01d61700848083bf0e10fb8d6c99c496803e8b48ced0'
  }
]);
const OAUTH_GOOGLE_SUFFIX = '.apps.googleusercontent.com';
const OAUTH_SECRET_TAG = 'GOCSP' + 'X-';
let cachedHostOAuthPairs = null;
let cachedHostOAuthBinPath = '';

const ANTIGRAVITY_OAUTH_SCOPES = [
  'https://www.googleapis.com/auth/cloud-platform',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/cclog',
  'https://www.googleapis.com/auth/experimentsandconfigs',
  'https://www.googleapis.com/auth/aicode'
];
const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const OAUTH_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
const CLOUDCODE_PROD_URL = 'https://cloudcode-pa.googleapis.com';
const CLOUDCODE_DAILY_URL = 'https://daily-cloudcode-pa.googleapis.com';

const CALLBACK_PORT_START = 11451;
const CALLBACK_PORT_RANGE = 80;
const DEFAULT_SWITCH_VERIFY_TIMEOUT_MS = 20000;

/**
 * 只读定位本机 Antigravity language_server 二进制路径（不修改任何二进制文件）
 */
function detectLanguageServerBinary(customPath = null) {
  if (customPath) {
    const resolved = path.resolve(customPath);
    return fs.existsSync(resolved) ? resolved : null;
  }
  const home = os.homedir();
  const candidates = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
    candidates.push(
      path.join(localAppData, 'Programs', 'antigravity', 'resources', 'bin', 'language_server.exe'),
      path.join(programFiles, 'antigravity', 'resources', 'bin', 'language_server.exe'),
      path.join(programFiles, 'Google Antigravity', 'resources', 'bin', 'language_server.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Antigravity.app/Contents/Resources/bin/language_server',
      path.join(home, 'Applications', 'Antigravity.app', 'Contents', 'Resources', 'bin', 'language_server'),
      '/Applications/Google Antigravity.app/Contents/Resources/bin/language_server',
      path.join(home, 'Applications', 'Google Antigravity.app', 'Contents', 'Resources', 'bin', 'language_server')
    );
  } else {
    candidates.push(
      '/opt/antigravity/resources/bin/language_server',
      '/usr/lib/antigravity/resources/bin/language_server',
      path.join(home, '.local', 'share', 'antigravity', 'resources', 'bin', 'language_server')
    );
  }
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

/**
 * 重启后台 language_server 进程以加载新账号凭据（绝不终止 Antigravity 主 UI 进程）
 */
async function restartLanguageServersAsync() {
  if (process.platform === 'darwin' || process.platform === 'linux') {
    return new Promise((resolve) => {
      execFile('ps', ['-ax', '-o', 'pid=,comm='], { encoding: 'utf8', timeout: 4000 }, (err, stdout) => {
        if (err || !stdout) return resolve({ ok: false, killed: [], error: err?.message || 'ps failed' });
        const killed = [];
        for (const line of String(stdout).split(/\r?\n/)) {
          const m = line.trim().match(/^(\d+)\s+(.+)$/);
          if (!m) continue;
          const pid = Number(m[1]);
          const comm = m[2].trim();
          const base = path.basename(comm);
          if (base === 'language_server' && /antigravity/i.test(comm) && Number.isInteger(pid) && pid > 0) {
            try {
              process.kill(pid, 'SIGTERM');
              killed.push(`${base}#${pid}`);
            } catch {}
          }
        }
        resolve({ ok: true, killed });
      });
    });
  }
  if (process.platform !== 'win32') {
    return { ok: false, killed: [], error: '当前平台不支持自动重启后台语言服务' };
  }
  const images = ['language_server.exe', 'language_server_windows_x64.exe'];
  const killed = [];
  await Promise.all(images.map((img) => new Promise((resolve) => {
    execFile('taskkill.exe', ['/F', '/IM', img], {
      encoding: 'utf8',
      timeout: 4000,
      windowsHide: true
    }, (err) => {
      if (!err) killed.push(img);
      resolve();
    });
  })));
  return { ok: true, killed };
}

function streamScanLanguageServerOAuthPairs(binPath) {
  if (!binPath || !fs.existsSync(binPath)) return [];
  const CHUNK_SIZE = 4 * 1024 * 1024;
  const OVERLAP = 512;
  const fd = fs.openSync(binPath, 'r');
  const idByHash = new Map();
  const secByHash = new Map();
  const wantedIdHashes = new Set(OFFICIAL_OAUTH_CLIENT_PAIRS.map(p => p.clientIdSha256));
  const wantedSecHashes = new Set(OFFICIAL_OAUTH_CLIENT_PAIRS.map(p => p.clientSecretSha256));

  try {
    const stat = fs.fstatSync(fd);
    let offset = 0;
    let tailBuf = Buffer.alloc(0);
    const idAnchor = Buffer.from(OAUTH_GOOGLE_SUFFIX, 'utf8');
    const secAnchor = Buffer.from(OAUTH_SECRET_TAG, 'utf8');

    while (offset < stat.size && (idByHash.size < wantedIdHashes.size || secByHash.size < wantedSecHashes.size)) {
      const readLen = Math.min(CHUNK_SIZE, stat.size - offset);
      const chunk = Buffer.allocUnsafe(readLen);
      const bytesRead = fs.readSync(fd, chunk, 0, readLen, offset);
      if (bytesRead <= 0) break;
      const work = tailBuf.length > 0 ? Buffer.concat([tailBuf, chunk.subarray(0, bytesRead)]) : chunk.subarray(0, bytesRead);

      if (idByHash.size < wantedIdHashes.size) {
        let idx = 0;
        while ((idx = work.indexOf(idAnchor, idx)) !== -1) {
          const sliceStart = Math.max(0, idx - 64);
          const candidateWindow = work.subarray(sliceStart, idx + idAnchor.length).toString('utf8');
          const m = candidateWindow.match(/[0-9]{10,}-[a-z0-9_-]+\.apps\.googleusercontent\.com$/);
          if (m) {
            const h = crypto.createHash('sha256').update(m[0]).digest('hex');
            if (wantedIdHashes.has(h) && !idByHash.has(h)) idByHash.set(h, m[0]);
          }
          idx += idAnchor.length;
        }
      }

      if (secByHash.size < wantedSecHashes.size) {
        let idx = 0;
        while ((idx = work.indexOf(secAnchor, idx)) !== -1) {
          if (idx + 35 <= work.length) {
            const cand = work.subarray(idx, idx + 35).toString('utf8');
            if (/^[A-Za-z0-9_-]{35}$/.test(cand)) {
              const h = crypto.createHash('sha256').update(cand).digest('hex');
              if (wantedSecHashes.has(h) && !secByHash.has(h)) secByHash.set(h, cand);
            }
          }
          idx += secAnchor.length;
        }
      }

      offset += bytesRead;
      tailBuf = work.length > OVERLAP ? Buffer.from(work.subarray(work.length - OVERLAP)) : Buffer.from(work);
    }
  } finally {
    fs.closeSync(fd);
  }

  const pairs = [];
  for (const spec of OFFICIAL_OAUTH_CLIENT_PAIRS) {
    const clientId = idByHash.get(spec.clientIdSha256);
    const clientSecret = secByHash.get(spec.clientSecretSha256);
    if (clientId && clientSecret) {
      pairs.push({ key: spec.key, clientId, clientSecret, source: 'antigravity_host_binary' });
    }
  }
  return pairs;
}

function getHostBinaryOAuthPairs(options = {}) {
  try {
    const lsPath = detectLanguageServerBinary(options.languageServerPath);
    if (lsPath) {
      if (cachedHostOAuthPairs && cachedHostOAuthBinPath === lsPath) return cachedHostOAuthPairs;
      const scanned = streamScanLanguageServerOAuthPairs(lsPath);
      if (scanned.length) {
        cachedHostOAuthPairs = scanned;
        cachedHostOAuthBinPath = lsPath;
        return scanned;
      }
    }
  } catch {}
  return cachedHostOAuthPairs || [];
}

function resolveAllAntigravityOAuthConfigs(options = {}) {
  const optId = typeof options.oauthClientId === 'string' ? options.oauthClientId.trim() : '';
  const optSec = typeof options.oauthClientSecret === 'string' ? options.oauthClientSecret.trim() : '';
  if (optId && optSec) {
    return [{ key: options.oauthClientKey || 'explicit_option', clientId: optId, clientSecret: optSec, source: 'explicit_option' }];
  }
  const envId = String(process.env.ANTIGRAVITY_OAUTH_CLIENT_ID || process.env.AG_OAUTH_CLIENT_ID || '').trim();
  const envSec = String(process.env.ANTIGRAVITY_OAUTH_CLIENT_SECRET || process.env.AG_OAUTH_CLIENT_SECRET || '').trim();
  if (envId && envSec) {
    return [{ key: 'environment', clientId: envId, clientSecret: envSec, source: 'environment' }];
  }
  const pairs = getHostBinaryOAuthPairs(options);
  if (!pairs.length) return [];

  const preferredKey = typeof options.oauthClientKey === 'string' ? options.oauthClientKey.trim() : '';
  const preferredId = typeof options.preferredClientId === 'string' ? options.preferredClientId.trim() : '';
  if (!preferredKey && !preferredId) return pairs;

  return [...pairs].sort((a, b) => {
    const aHit = (preferredId && a.clientId === preferredId) || (preferredKey && a.key === preferredKey) ? 1 : 0;
    const bHit = (preferredId && b.clientId === preferredId) || (preferredKey && b.key === preferredKey) ? 1 : 0;
    return bHit - aHit;
  });
}

function resolveAntigravityOAuthConfig(options = {}) {
  const list = resolveAllAntigravityOAuthConfigs(options);
  return list.length ? list[0] : null;
}

function normalizeEmail(email) {
  const s = typeof email === 'string' ? email.trim().toLowerCase() : '';
  return s && s.includes('@') ? s : '';
}

function buildAccountScopeKey(emailOrId) {
  const raw = typeof emailOrId === 'string' ? emailOrId.trim().toLowerCase() : '';
  if (!raw) return 'unattributed';
  return 'acct_' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
}

function maskEmail(email) {
  const clean = normalizeEmail(email);
  if (!clean) return '';
  const [local, domain] = clean.split('@');
  if (!domain) return clean;
  if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
  if (local.length <= 5) return `${local.slice(0, 2)}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-2)}@${domain}`;
}

function redactAccountDiagnosticEntry(entry = {}) {
  return {
    at: entry.at || new Date().toISOString(),
    action: String(entry.action || 'oauth'),
    stage: String(entry.stage || 'unknown'),
    targetHost: entry.targetHost ? String(entry.targetHost).split(/[/?#]/)[0] : null,
    proxySource: entry.proxySource || 'direct',
    proxyProtocol: entry.proxyProtocol || 'direct',
    proxyEndpoint: entry.proxyEndpoint ? (redactProxyUrl(String(entry.proxyEndpoint)) || null) : null,
    httpStatus: Number.isFinite(Number(entry.httpStatus)) ? Number(entry.httpStatus) : null,
    errorCode: entry.errorCode ? String(entry.errorCode) : null,
    ok: Boolean(entry.ok),
    message: sanitizeDiagnosticErrorText(entry.message || entry.error || '').slice(0, 300)
  };
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

function atomicWriteJson(filePath, obj) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

// =========================================================================
// 零依赖 Protobuf 编解码器（匹配 Antigravity 2.x state.vscdb 结构）
// =========================================================================

function encodeVarint(num) {
  let n = BigInt(num);
  if (n < 0n) n = BigInt.asUintN(64, n);
  const bytes = [];
  do {
    let b = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) b |= 0x80;
    bytes.push(b);
  } while (n > 0n);
  return Buffer.from(bytes);
}

function decodeVarint(buf, offset) {
  let result = 0n;
  let shift = 0n;
  let pos = offset;
  while (pos < buf.length) {
    const b = BigInt(buf[pos++]);
    result |= (b & 0x7fn) << shift;
    if ((b & 0x80n) === 0n) return [Number(result), pos];
    shift += 7n;
  }
  throw new Error('Protobuf varint 截断');
}

function encodeProtoFieldBytes(fieldNum, payloadBuf) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(payloadBuf.length), payloadBuf]);
}

function encodeProtoFieldString(fieldNum, str) {
  return encodeProtoFieldBytes(fieldNum, Buffer.from(String(str || ''), 'utf8'));
}

function encodeProtoFieldVarint(fieldNum, value) {
  return Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(value)]);
}

function skipProtoField(buf, offset, wireType) {
  if (wireType === 0) return decodeVarint(buf, offset)[1];
  if (wireType === 1) return offset + 8;
  if (wireType === 2) {
    const [len, p] = decodeVarint(buf, offset);
    return p + len;
  }
  if (wireType === 5) return offset + 4;
  throw new Error(`不支持的 Protobuf wireType=${wireType}`);
}

function decodeProtoFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const [tag, p1] = decodeVarint(buf, pos);
    pos = p1;
    const field = tag >> 3;
    const wire = tag & 7;
    if (wire === 0) {
      const [val, p2] = decodeVarint(buf, pos);
      pos = p2;
      fields.push({ field, wire, value: val });
    } else if (wire === 2) {
      const [len, p2] = decodeVarint(buf, pos);
      pos = p2;
      fields.push({ field, wire, bytes: buf.subarray(pos, pos + len) });
      pos += len;
    } else {
      pos = skipProtoField(buf, pos, wire);
    }
  }
  return fields;
}

function buildUnifiedOAuthTokenTopicBase64({ accessToken, refreshToken, expirySeconds, tokenType = 'Bearer', idToken = '' }) {
  const parts = [];
  if (accessToken) parts.push(encodeProtoFieldString(1, accessToken));
  if (tokenType) parts.push(encodeProtoFieldString(2, tokenType));
  if (refreshToken) parts.push(encodeProtoFieldString(3, refreshToken));
  if (Number.isFinite(Number(expirySeconds)) && Number(expirySeconds) > 0) {
    const tsBuf = Buffer.concat([
      encodeProtoFieldVarint(1, Math.floor(Number(expirySeconds))),
      encodeProtoFieldVarint(2, 0)
    ]);
    parts.push(encodeProtoFieldBytes(4, tsBuf));
  }
  if (idToken) parts.push(encodeProtoFieldString(5, idToken));

  const oauthInfoB64 = Buffer.concat(parts).toString('base64');
  const valMsg = encodeProtoFieldString(1, oauthInfoB64);
  const entryMsg = Buffer.concat([
    encodeProtoFieldString(1, 'oauthTokenInfoSentinelKey'),
    encodeProtoFieldBytes(2, valMsg)
  ]);
  return encodeProtoFieldBytes(1, entryMsg).toString('base64');
}

function parseUnifiedOAuthTokenTopicBase64(topicBase64) {
  if (!topicBase64 || typeof topicBase64 !== 'string') return null;
  try {
    const topicBuf = Buffer.from(topicBase64.trim(), 'base64');
    const entries = decodeProtoFields(topicBuf).filter(f => f.field === 1 && f.bytes);
    for (const entry of entries) {
      const eFields = decodeProtoFields(entry.bytes);
      const keyF = eFields.find(f => f.field === 1 && f.bytes);
      const valF = eFields.find(f => f.field === 2 && f.bytes);
      if (!keyF || !valF || keyF.bytes.toString('utf8') !== 'oauthTokenInfoSentinelKey') continue;
      const b64F = decodeProtoFields(valF.bytes).find(f => f.field === 1 && f.bytes);
      if (!b64F) continue;
      const infoFields = decodeProtoFields(Buffer.from(b64F.bytes.toString('utf8'), 'base64'));
      const out = { accessToken: '', tokenType: 'Bearer', refreshToken: '', expirySeconds: null, idToken: '' };
      for (const f of infoFields) {
        if (f.field === 1 && f.bytes) out.accessToken = f.bytes.toString('utf8');
        else if (f.field === 2 && f.bytes) out.tokenType = f.bytes.toString('utf8');
        else if (f.field === 3 && f.bytes) out.refreshToken = f.bytes.toString('utf8');
        else if (f.field === 4 && f.bytes) {
          const tsF = decodeProtoFields(f.bytes).find(x => x.field === 1 && typeof x.value === 'number');
          if (tsF) out.expirySeconds = tsF.value;
        } else if (f.field === 5 && f.bytes) out.idToken = f.bytes.toString('utf8');
      }
      if (out.refreshToken || out.accessToken) return out;
    }
    return null;
  } catch {
    return null;
  }
}

function buildUnifiedUserStatusTopicBase64({ email, name }) {
  const parts = [];
  if (name || email) parts.push(encodeProtoFieldString(3, name || email.split('@')[0] || 'User'));
  if (email) parts.push(encodeProtoFieldString(7, email));
  const innerB64 = Buffer.concat(parts).toString('base64');
  const valMsg = encodeProtoFieldString(1, innerB64);
  const entryMsg = Buffer.concat([
    encodeProtoFieldString(1, 'userStatusSentinelKey'),
    encodeProtoFieldBytes(2, valMsg)
  ]);
  return encodeProtoFieldBytes(1, entryMsg).toString('base64');
}

function parseUnifiedUserStatusTopicBase64(topicBase64) {
  if (!topicBase64 || typeof topicBase64 !== 'string') return null;
  try {
    const topicBuf = Buffer.from(topicBase64.trim(), 'base64');
    const entries = decodeProtoFields(topicBuf).filter(f => f.field === 1 && f.bytes);
    for (const entry of entries) {
      const eFields = decodeProtoFields(entry.bytes);
      const keyF = eFields.find(f => f.field === 1 && f.bytes);
      const valF = eFields.find(f => f.field === 2 && f.bytes);
      if (!keyF || !valF || keyF.bytes.toString('utf8') !== 'userStatusSentinelKey') continue;
      const b64F = decodeProtoFields(valF.bytes).find(f => f.field === 1 && f.bytes);
      if (!b64F) continue;
      const uFields = decodeProtoFields(Buffer.from(b64F.bytes.toString('utf8'), 'base64'));
      const nameF = uFields.find(f => f.field === 3 && f.bytes);
      const emailF = uFields.find(f => f.field === 7 && f.bytes);
      return {
        name: nameF ? nameF.bytes.toString('utf8') : '',
        email: emailF ? normalizeEmail(emailF.bytes.toString('utf8')) : ''
      };
    }
    return null;
  } catch {
    return null;
  }
}

function decodeJwtEmail(idToken) {
  if (!idToken || typeof idToken !== 'string') return '';
  try {
    const parts = idToken.split('.');
    if (parts.length < 2) return '';
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return normalizeEmail(payload?.email || '');
  } catch {
    return '';
  }
}

// =========================================================================
// Windows Credential Manager / macOS Keychain / state.vscdb / CLI 凭据读写
// =========================================================================

function getSqliteSyncCtor() {
  try {
    const sqliteMod = require('node:sqlite');
    if (sqliteMod?.DatabaseSync) return sqliteMod.DatabaseSync;
  } catch {}
  return null;
}

function resolveSystemNodeBinary() {
  const candidates = process.platform === 'win32'
    ? ['node.exe', 'node']
    : ['/usr/local/bin/node', '/opt/homebrew/bin/node', 'node'];
  for (const cand of candidates) {
    try {
      const out = spawnSync(cand, ['-e', 'require("node:sqlite");console.log("ok")'], {
        encoding: 'utf8',
        timeout: 3000,
        windowsHide: true
      });
      if (out.status === 0 && String(out.stdout || '').includes('ok')) return cand;
    } catch {}
  }
  return null;
}

function readStateDbItems(dbPath, keys) {
  if (!dbPath || !fs.existsSync(dbPath)) return {};
  const DatabaseSync = getSqliteSyncCtor();
  if (DatabaseSync) {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      const out = {};
      const stmt = db.prepare('SELECT value FROM ItemTable WHERE key = ?');
      for (const k of keys) {
        const row = stmt.get(k);
        out[k] = row ? row.value : null;
      }
      return out;
    } finally {
      db.close();
    }
  }
  const nodeBin = resolveSystemNodeBinary();
  if (!nodeBin) return {};
  const res = spawnSync(nodeBin, [
    '-e',
    'const{DatabaseSync}=require("node:sqlite"),p=JSON.parse(process.argv[1]);const db=new DatabaseSync(p.db,{readOnly:true});const out={};for(const k of p.keys){const r=db.prepare("SELECT value FROM ItemTable WHERE key=?").get(k);out[k]=r?r.value:null;}db.close();console.log(JSON.stringify(out));',
    JSON.stringify({ db: dbPath, keys })
  ], { encoding: 'utf8', timeout: 5000, windowsHide: true });
  if (res.status === 0) {
    try { return JSON.parse(res.stdout || '{}'); } catch { return {}; }
  }
  return {};
}

function writeStateDbItems(dbPath, entriesMap) {
  if (!dbPath || !fs.existsSync(dbPath)) return { ok: false, skipped: true, reason: 'db_missing' };
  const DatabaseSync = getSqliteSyncCtor();
  if (DatabaseSync) {
    const db = new DatabaseSync(dbPath);
    try {
      db.exec('PRAGMA busy_timeout = 5000;');
      db.exec('BEGIN IMMEDIATE');
      const upsert = db.prepare('INSERT OR REPLACE INTO ItemTable (key, value) VALUES (?, ?)');
      const del = db.prepare('DELETE FROM ItemTable WHERE key = ?');
      for (const [k, v] of Object.entries(entriesMap)) {
        if (v === null || v === undefined) del.run(k);
        else upsert.run(k, String(v));
      }
      db.exec('COMMIT');
      return { ok: true };
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch {}
      return { ok: false, error: e.message };
    } finally {
      db.close();
    }
  }
  const nodeBin = resolveSystemNodeBinary();
  if (!nodeBin) return { ok: false, error: '当前环境不可用 node:sqlite' };
  const res = spawnSync(nodeBin, [
    '-e',
    'const{DatabaseSync}=require("node:sqlite"),p=JSON.parse(process.argv[1]);const db=new DatabaseSync(p.db);db.exec("PRAGMA busy_timeout = 5000;");db.exec("BEGIN IMMEDIATE");const up=db.prepare("INSERT OR REPLACE INTO ItemTable (key,value) VALUES (?,?)"),dl=db.prepare("DELETE FROM ItemTable WHERE key=?");for(const[k,v]of Object.entries(p.entries)){if(v===null||v===undefined)dl.run(k);else up.run(k,String(v));}db.exec("COMMIT");db.close();',
    JSON.stringify({ db: dbPath, entries: entriesMap })
  ], { encoding: 'utf8', timeout: 6000, windowsHide: true });
  return res.status === 0
    ? { ok: true }
    : { ok: false, error: (res.stderr || res.stdout || '写入 state.vscdb 失败').trim() };
}

const WIN_CREDMGR_PS_PREFIX = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class AgCredMan {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags;
    public uint Type;
    public string TargetName;
    public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize;
    public IntPtr CredentialBlob;
    public uint Persist;
    public uint AttributeCount;
    public IntPtr Attributes;
    public string TargetAlias;
    public string UserName;
  }

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredWrite([In] ref CREDENTIAL userCredential, [In] uint flags);

  [DllImport("advapi32.dll", SetLastError = true)]
  public static extern void CredFree([In] IntPtr buffer);

  public static string ReadUtf8(string target) {
    IntPtr ptr;
    if (!CredRead(target, 1, 0, out ptr)) return null;
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
      if (c.CredentialBlobSize == 0 || c.CredentialBlob == IntPtr.Zero) return "";
      byte[] bytes = new byte[c.CredentialBlobSize];
      Marshal.Copy(c.CredentialBlob, bytes, 0, (int)c.CredentialBlobSize);
      return Encoding.UTF8.GetString(bytes);
    } finally {
      CredFree(ptr);
    }
  }

  public static bool WriteUtf8(string target, string user, string secret) {
    byte[] bytes = Encoding.UTF8.GetBytes(secret);
    CREDENTIAL c = new CREDENTIAL();
    c.Type = 1;
    c.TargetName = target;
    c.UserName = user;
    c.Persist = 2;
    c.CredentialBlobSize = (uint)bytes.Length;
    c.CredentialBlob = Marshal.AllocCoTaskMem(bytes.Length);
    try {
      Marshal.Copy(bytes, 0, c.CredentialBlob, bytes.Length);
      return CredWrite(ref c, 0);
    } finally {
      Marshal.FreeCoTaskMem(c.CredentialBlob);
    }
  }
}
"@
`;

function createDefaultSystemCredentialStore(dirs = {}) {
  const homeDir = dirs.homeDir || os.homedir();
  const appDataDir = dirs.appDataDir || process.env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
  const desktopDbPath = dirs.desktopDbPath || (process.platform === 'darwin'
    ? path.join(homeDir, 'Library', 'Application Support', 'Antigravity', 'User', 'globalStorage', 'state.vscdb')
    : path.join(appDataDir, 'Antigravity', 'User', 'globalStorage', 'state.vscdb'));
  const ideDbPath = dirs.ideDbPath || (process.platform === 'darwin'
    ? path.join(homeDir, 'Library', 'Application Support', 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb')
    : path.join(appDataDir, 'Antigravity IDE', 'User', 'globalStorage', 'state.vscdb'));
  const googleAccountsPath = path.join(homeDir, '.gemini', 'google_accounts.json');
  const oauthCredsPath = path.join(homeDir, '.gemini', 'oauth_creds.json');
  const jetskiTokenPath = path.join(homeDir, '.gemini', 'jetski-standalone-oauth-token');
  const cliTokenPath = path.join(homeDir, '.gemini', 'antigravity-cli', 'antigravity-oauth-token');

  return {
    getPaths() {
      return { desktopDbPath, ideDbPath, googleAccountsPath, oauthCredsPath, jetskiTokenPath, cliTokenPath };
    },

    readWindowsSystemCredential() {
      if (process.platform !== 'win32') return null;
      const script = `${WIN_CREDMGR_PS_PREFIX}\n$v = [AgCredMan]::ReadUtf8('gemini:antigravity')\nif ($null -ne $v) { [Console]::Out.Write($v) }\n`;
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
        input: script,
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true
      });
      if (res.status !== 0 || !res.stdout) return null;
      try { return JSON.parse(res.stdout); } catch { return res.stdout; }
    },

    writeWindowsSystemCredential(payloadObj) {
      if (process.platform !== 'win32') return { ok: false, skipped: true };
      const jsonStr = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
      const b64 = Buffer.from(jsonStr, 'utf8').toString('base64');
      const script = `${WIN_CREDMGR_PS_PREFIX}\n$raw = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))\n$ok = [AgCredMan]::WriteUtf8('gemini:antigravity', 'antigravity', $raw)\nif (-not $ok) { exit 2 }\n`;
      const res = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
        input: script,
        encoding: 'utf8',
        timeout: 6000,
        windowsHide: true
      });
      return res.status === 0
        ? { ok: true }
        : { ok: false, error: (res.stderr || `CredWrite exit ${res.status}`).trim() };
    },

    readMacKeychainCredential() {
      if (process.platform !== 'darwin') return null;
      try {
        const out = execFileSync('/usr/bin/security', ['find-generic-password', '-s', 'gemini', '-a', 'antigravity', '-w'], {
          encoding: 'utf8',
          timeout: 4000
        }).trim();
        const raw = out.startsWith('go-keyring-base64:')
          ? Buffer.from(out.slice('go-keyring-base64:'.length), 'base64').toString('utf8')
          : out;
        try { return JSON.parse(raw); } catch { return raw; }
      } catch {
        return null;
      }
    },

    writeMacKeychainCredential(payloadObj) {
      if (process.platform !== 'darwin') return { ok: false, skipped: true };
      try {
        const jsonStr = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
        const encoded = `go-keyring-base64:${Buffer.from(jsonStr, 'utf8').toString('base64')}`;
        execFileSync('/usr/bin/security', ['add-generic-password', '-U', '-s', 'gemini', '-a', 'antigravity', '-w', encoded], {
          timeout: 5000
        });
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    },

    captureSnapshot() {
      const dbKeys = [
        'antigravityUnifiedStateSync.oauthToken',
        'antigravityUnifiedStateSync.userStatus',
        'antigravityOnboarding'
      ];
      return {
        capturedAtMs: Date.now(),
        platform: process.platform,
        winCred: this.readWindowsSystemCredential(),
        macCred: this.readMacKeychainCredential(),
        desktopDbRows: readStateDbItems(desktopDbPath, dbKeys),
        ideDbRows: readStateDbItems(ideDbPath, dbKeys),
        googleAccountsRaw: fs.existsSync(googleAccountsPath) ? fs.readFileSync(googleAccountsPath, 'utf8') : null,
        oauthCredsRaw: fs.existsSync(oauthCredsPath) ? fs.readFileSync(oauthCredsPath, 'utf8') : null,
        jetskiTokenRaw: fs.existsSync(jetskiTokenPath) ? fs.readFileSync(jetskiTokenPath, 'utf8') : null,
        cliTokenRaw: fs.existsSync(cliTokenPath) ? fs.readFileSync(cliTokenPath, 'utf8') : null
      };
    },

    applyCredential({ email, name, accessToken, refreshToken, expiresAt, idToken }) {
      const expiryMs = expiresAt ? Date.parse(expiresAt) : Date.now() + 3600000;
      const expirySeconds = Math.floor((Number.isFinite(expiryMs) ? expiryMs : Date.now() + 3600000) / 1000);
      const isoExpiry = new Date(expirySeconds * 1000).toISOString();

      let systemPayload = {
        token: {
          access_token: accessToken,
          token_type: 'Bearer',
          refresh_token: refreshToken,
          expiry: isoExpiry
        },
        auth_method: 'consumer',
        ...(email ? { id_token_email: email } : {}),
        ...(idToken ? { id_token: idToken } : {})
      };
      if (process.platform === 'win32' && idToken && Buffer.byteLength(JSON.stringify(systemPayload), 'utf8') > 2500) {
        systemPayload = {
          token: systemPayload.token,
          auth_method: 'consumer',
          ...(email ? { id_token_email: email } : {})
        };
      }

      const stepResults = {};
      if (process.platform === 'win32') {
        stepResults.osCred = this.writeWindowsSystemCredential(systemPayload);
        if (!stepResults.osCred.ok) return { ok: false, stage: 'windows_credmgr', ...stepResults };
      } else if (process.platform === 'darwin') {
        stepResults.osCred = this.writeMacKeychainCredential(systemPayload);
        if (!stepResults.osCred.ok) return { ok: false, stage: 'macos_keychain', ...stepResults };
      }

      const dbEntries = {
        'antigravityUnifiedStateSync.oauthToken': buildUnifiedOAuthTokenTopicBase64({ accessToken, refreshToken, expirySeconds, idToken }),
        'antigravityUnifiedStateSync.userStatus': buildUnifiedUserStatusTopicBase64({ email, name }),
        antigravityOnboarding: 'true'
      };
      if (fs.existsSync(desktopDbPath)) {
        stepResults.desktopDb = writeStateDbItems(desktopDbPath, dbEntries);
        if (!stepResults.desktopDb.ok) return { ok: false, stage: 'desktop_state_db', ...stepResults };
      }
      if (fs.existsSync(ideDbPath)) {
        stepResults.ideDb = writeStateDbItems(ideDbPath, dbEntries);
      }

      try {
        ensureDir(path.dirname(googleAccountsPath));
        const prevGa = readJsonSafe(googleAccountsPath, { active: '', old: [] }) || { active: '', old: [] };
        const oldList = Array.isArray(prevGa.old) ? prevGa.old.filter(Boolean) : [];
        if (prevGa.active && prevGa.active.toLowerCase() !== email.toLowerCase() && !oldList.includes(prevGa.active)) {
          oldList.push(prevGa.active);
        }
        atomicWriteJson(googleAccountsPath, { active: email, old: oldList });

        atomicWriteJson(oauthCredsPath, {
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: 'Bearer',
          expiry_date: expirySeconds * 1000,
          scope: ANTIGRAVITY_OAUTH_SCOPES.join(' '),
          ...(idToken ? { id_token: idToken } : {})
        });

        if (fs.existsSync(path.dirname(cliTokenPath))) {
          fs.writeFileSync(cliTokenPath, JSON.stringify(systemPayload, null, 2), 'utf8');
        }
        if (fs.existsSync(jetskiTokenPath)) {
          fs.writeFileSync(jetskiTokenPath, JSON.stringify(systemPayload, null, 2), 'utf8');
        }
        stepResults.cliFiles = { ok: true };
      } catch (e) {
        return { ok: false, stage: 'cli_files', error: e.message, ...stepResults };
      }

      return { ok: true, stepResults };
    },

    restoreSnapshot(snap) {
      if (!snap || typeof snap !== 'object') return { ok: false, error: '无有效回滚快照' };
      try {
        if (process.platform === 'win32' && snap.winCred) this.writeWindowsSystemCredential(snap.winCred);
        else if (process.platform === 'darwin' && snap.macCred) this.writeMacKeychainCredential(snap.macCred);
        if (fs.existsSync(desktopDbPath) && snap.desktopDbRows) writeStateDbItems(desktopDbPath, snap.desktopDbRows);
        if (fs.existsSync(ideDbPath) && snap.ideDbRows) writeStateDbItems(ideDbPath, snap.ideDbRows);
        const restoreFile = (p, raw, requireParent = false) => {
          if (raw !== null && (!requireParent || fs.existsSync(path.dirname(p)))) {
            fs.writeFileSync(p, raw, 'utf8');
          } else if (raw === null && fs.existsSync(p)) {
            try { fs.unlinkSync(p); } catch {}
          }
        };
        restoreFile(googleAccountsPath, snap.googleAccountsRaw);
        restoreFile(oauthCredsPath, snap.oauthCredsRaw);
        restoreFile(jetskiTokenPath, snap.jetskiTokenRaw, true);
        restoreFile(cliTokenPath, snap.cliTokenRaw, true);
        return { ok: true };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
  };
}

// =========================================================================
// Google OAuth2 & CloudCode 配额查询客户端
// =========================================================================

async function fetchJsonWithProxy(urlStr, opts = {}, customFetch = null, proxyConfigOptions = {}) {
  const stage = opts.stage || 'http_request';
  const timeoutMs = Number(opts.timeoutMs) || 15000;
  let targetHost = '';
  try { targetHost = new URL(urlStr).hostname; } catch {}

  if (typeof customFetch === 'function') {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startMs = Date.now();
    try {
      const res = await customFetch(urlStr, {
        method: opts.method || 'GET',
        headers: opts.headers || {},
        body: opts.body,
        signal: controller.signal
      });
      const text = await res.text();
      let json = null;
      try { json = text ? JSON.parse(text) : null; } catch {}
      return {
        ok: res.ok,
        status: res.status,
        text,
        json,
        diagnostics: {
          stage,
          targetHost,
          proxySource: 'custom_fetch',
          proxyProtocol: 'custom',
          proxyEndpoint: null,
          httpStatus: res.status,
          durationMs: Date.now() - startMs
        }
      };
    } catch (e) {
      const err = (e instanceof Error) ? e : new Error(String(e || '请求失败'));
      err.stage = err.stage || stage;
      err.targetHost = err.targetHost || targetHost;
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  return requestWithProxyTunnel(urlStr, {
    method: opts.method || 'GET',
    headers: opts.headers || {},
    body: opts.body,
    timeoutMs,
    stage,
    proxyConfigOptions
  });
}

function attachStageErrorMeta(err, stage, targetHost, httpStatus, diagnostics) {
  const targetErr = (err instanceof Error) ? err : new Error(String(err || '请求失败'));
  targetErr.stage = targetErr.stage || stage;
  targetErr.targetHost = targetErr.targetHost || targetHost || diagnostics?.targetHost || null;
  if (httpStatus != null && targetErr.httpStatus == null) targetErr.httpStatus = httpStatus;
  if (diagnostics && !targetErr.diagnostics) targetErr.diagnostics = diagnostics;
  return targetErr;
}

async function exchangeOAuthCode(code, redirectUri, customFetch = null, oauthConfig = null, proxyConfigOptions = {}) {
  const cfg = oauthConfig || resolveAntigravityOAuthConfig();
  if (!cfg?.clientId || !cfg?.clientSecret) {
    throw attachStageErrorMeta(
      new Error('未检测到可用 OAuth 客户端配置；可通过“导入当前”添加账号，或设置 AG_OAUTH_CLIENT_ID / AG_OAUTH_CLIENT_SECRET。'),
      'oauth_config',
      'oauth2.googleapis.com',
      null,
      null
    );
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code'
  });
  let res;
  try {
    res = await fetchJsonWithProxy(OAUTH_TOKEN_URL, {
      method: 'POST',
      stage: 'token_exchange',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    }, customFetch, proxyConfigOptions);
  } catch (e) {
    const diag = e?.diagnostics || {};
    const host = diag.targetHost || 'oauth2.googleapis.com';
    throw attachStageErrorMeta(
      new Error(`授权码换取 Token 失败 (${host}): ${sanitizeDiagnosticErrorText(e)}`),
      'token_exchange',
      host,
      null,
      diag
    );
  }
  if (!res.ok || !res.json?.access_token) {
    const detail = sanitizeDiagnosticErrorText(res.json?.error_description || res.json?.error || res.text || 'unknown');
    throw attachStageErrorMeta(
      new Error(`OAuth Token 交换失败 (HTTP ${res.status}): ${detail.slice(0, 160)}`),
      'token_exchange',
      res.diagnostics?.targetHost || 'oauth2.googleapis.com',
      res.status,
      res.diagnostics
    );
  }
  return { ...res.json, _diagnostics: res.diagnostics || null };
}

async function refreshOAuthAccessToken(refreshToken, customFetch = null, oauthConfig = null, proxyConfigOptions = {}) {
  const cfg = oauthConfig || resolveAntigravityOAuthConfig();
  if (!cfg?.clientId || !cfg?.clientSecret) {
    throw attachStageErrorMeta(
      new Error('未检测到可用 OAuth 客户端配置，无法刷新 Token。'),
      'token_refresh',
      'oauth2.googleapis.com',
      null,
      null
    );
  }
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });
  let res;
  try {
    res = await fetchJsonWithProxy(OAUTH_TOKEN_URL, {
      method: 'POST',
      stage: 'token_refresh',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    }, customFetch, proxyConfigOptions);
  } catch (e) {
    const diag = e?.diagnostics || {};
    throw attachStageErrorMeta(
      new Error(`刷新 Token 网络失败 (${diag.targetHost || 'oauth2.googleapis.com'}): ${sanitizeDiagnosticErrorText(e)}`),
      'token_refresh',
      diag.targetHost || 'oauth2.googleapis.com',
      null,
      diag
    );
  }
  if (!res.ok || !res.json?.access_token) {
    const errCode = String(res.json?.error || '').trim().toLowerCase();
    const errDesc = String(res.json?.error_description || '').trim().toLowerCase();
    const lower = String(res.text || '').toLowerCase();
    const isClientMismatch = errCode === 'invalid_client'
      || errCode === 'unauthorized_client'
      || errDesc.includes('client secret is invalid')
      || errDesc.includes('invalid client')
      || lower.includes('invalid_client')
      || (res.status === 401 && errCode !== 'invalid_grant' && !errDesc.includes('expired or revoked'));
    const isInvalidGrant = !isClientMismatch && (
      errCode === 'invalid_grant'
      || lower.includes('invalid_grant')
      || errDesc.includes('token has been expired or revoked')
      || errDesc.includes('bad_refresh_token')
    );
    const detail = sanitizeDiagnosticErrorText(res.json?.error_description || res.json?.error || res.text || 'unknown');
    const err = attachStageErrorMeta(
      new Error(`刷新 Token 失败 (HTTP ${res.status}): ${detail.slice(0, 160)}`),
      'token_refresh',
      res.diagnostics?.targetHost || 'oauth2.googleapis.com',
      res.status,
      res.diagnostics
    );
    err.oauthErrorCode = errCode || null;
    err.isClientMismatch = isClientMismatch;
    err.isAuthInvalid = isInvalidGrant;
    throw err;
  }
  return {
    accessToken: res.json.access_token,
    refreshToken: res.json.refresh_token || refreshToken,
    expiresAt: new Date(Date.now() + (Number(res.json.expires_in) || 3600) * 1000).toISOString(),
    idToken: res.json.id_token || '',
    oauthClientId: cfg.clientId,
    oauthClientKey: cfg.key || null
  };
}

async function fetchGoogleUserInfo(accessToken, customFetch = null, proxyConfigOptions = {}) {
  let res;
  try {
    res = await fetchJsonWithProxy(OAUTH_USERINFO_URL, {
      stage: 'userinfo_fetch',
      headers: { Authorization: `Bearer ${accessToken}` }
    }, customFetch, proxyConfigOptions);
  } catch (e) {
    const diag = e?.diagnostics || {};
    throw attachStageErrorMeta(
      new Error(`获取账号身份失败 (${diag.targetHost || 'www.googleapis.com'}): ${sanitizeDiagnosticErrorText(e)}`),
      'userinfo_fetch',
      diag.targetHost || 'www.googleapis.com',
      null,
      diag
    );
  }
  if (!res.ok || !res.json?.email) {
    throw attachStageErrorMeta(
      new Error(`获取 Google 用户信息失败 (HTTP ${res.status})`),
      'userinfo_fetch',
      res.diagnostics?.targetHost || 'www.googleapis.com',
      res.status,
      res.diagnostics
    );
  }
  return {
    email: normalizeEmail(res.json.email),
    name: String(res.json.name || res.json.given_name || res.json.email.split('@')[0] || '')
  };
}

async function fetchAccountQuotaViaCloudCode(accessToken, options = {}) {
  const customFetch = options.fetch || null;
  const proxyConfigOptions = options.proxyConfigOptions || {};
  const quotaStage = options.stage || 'quota_fetch';
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const ua = `antigravity/2.34.0 ${process.platform === 'win32' ? 'windows' : process.platform}/${process.arch === 'x64' ? 'amd64' : process.arch}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'User-Agent': ua,
    'Content-Type': 'application/json'
  };

  const initialBaseUrl = options.baseUrl || (options.useDaily === false ? CLOUDCODE_PROD_URL : CLOUDCODE_DAILY_URL);
  const allowFallback = !options.baseUrl && options.useDaily !== false && initialBaseUrl !== CLOUDCODE_PROD_URL;

  const tryRequest = async (baseUrl) => {
    let targetHost = 'cloudcode-pa.googleapis.com';
    try { targetHost = new URL(baseUrl).hostname; } catch {}
    let projectId = options.projectId || '';
    let tierId = null;
    try {
      const loadRes = await fetchJsonWithProxy(`${baseUrl}/v1internal:loadCodeAssist`, {
        method: 'POST',
        stage: quotaStage,
        headers,
        body: JSON.stringify({
          metadata: {
            ideName: 'antigravity',
            ideType: 'ANTIGRAVITY',
            pluginType: 'GEMINI',
            updateChannel: 'stable'
          },
          mode: 'FULL_ELIGIBILITY_CHECK',
          ...(projectId ? { cloudaicompanionProject: projectId } : {})
        })
      }, customFetch, proxyConfigOptions);
      if (loadRes.ok && loadRes.json) {
        if (typeof loadRes.json.cloudaicompanionProject === 'string' && loadRes.json.cloudaicompanionProject) {
          projectId = loadRes.json.cloudaicompanionProject;
        } else if (loadRes.json.cloudaicompanionProject?.id) {
          projectId = loadRes.json.cloudaicompanionProject.id;
        }
        tierId = loadRes.json.paidTier?.id || loadRes.json.currentTier?.id || null;
      } else if (loadRes.status === 401 || loadRes.status === 403) {
        const err = attachStageErrorMeta(new Error(`CloudCode 鉴权失效 (HTTP ${loadRes.status})`), quotaStage, targetHost, loadRes.status, loadRes.diagnostics);
        err.isAuthInvalid = true;
        throw err;
      }
    } catch (e) {
      if (e.isAuthInvalid) throw e;
    }

    const payload = projectId ? { project: projectId } : {};
    let availRes;
    let summaryRes;
    try {
      [availRes, summaryRes] = await Promise.all([
        fetchJsonWithProxy(`${baseUrl}/v1internal:fetchAvailableModels`, { method: 'POST', stage: quotaStage, headers, body: JSON.stringify(payload) }, customFetch, proxyConfigOptions),
        fetchJsonWithProxy(`${baseUrl}/v1internal:retrieveUserQuotaSummary`, { method: 'POST', stage: quotaStage, headers, body: JSON.stringify(payload) }, customFetch, proxyConfigOptions)
      ]);
    } catch (e) {
      const diag = e?.diagnostics || {};
      throw attachStageErrorMeta(
        new Error(`额度请求网络失败 (${diag.targetHost || targetHost}): ${sanitizeDiagnosticErrorText(e)}`),
        quotaStage,
        diag.targetHost || targetHost,
        null,
        diag
      );
    }

    if (!availRes.ok && !summaryRes.ok) {
      const st = availRes.status || summaryRes.status;
      const err = attachStageErrorMeta(new Error(`额度请求失败 (HTTP ${st})`), quotaStage, targetHost, st, availRes.diagnostics || summaryRes.diagnostics);
      if (st === 401 || st === 403) err.isAuthInvalid = true;
      throw err;
    }
    return { projectId, tierId, availRes, summaryRes };
  };

  let reqRes;
  try {
    reqRes = await tryRequest(initialBaseUrl);
  } catch (err) {
    if (err.isAuthInvalid || !allowFallback) throw err;
    reqRes = await tryRequest(CLOUDCODE_PROD_URL);
  }

  const { projectId, tierId, availRes, summaryRes } = reqRes;
  const modelsObj = availRes.json?.models && typeof availRes.json.models === 'object' ? availRes.json.models : {};
  const CORE_POOLS = new Set(['shared_gemini_main', 'shared_3p_pool', 'shared_gemini_argon', 'shared_gemini_carbon']);

  const clientModelConfigs = [];
  for (const [k, v] of Object.entries(modelsObj)) {
    if (!v || typeof v !== 'object' || v.isInternal === true) continue;
    const mKey = String(k || '').trim().toLowerCase();
    const mModel = String(v.model || '').trim().toLowerCase();
    if ((mKey.startsWith('chat_') && /^chat_\d+$/.test(mKey)) || (mModel.startsWith('chat_') && /^chat_\d+$/.test(mModel))) continue;
    if (mKey.startsWith('tab_') || mModel.startsWith('tab_')) continue;

    const cfg = {
      modelId: k,
      label: v.displayName || k,
      modelOrAlias: { model: v.model || k },
      quotaInfo: v.quotaInfo || null
    };
    if (!CORE_POOLS.has(getSharedQuotaGroupKey(cfg))) continue;
    clientModelConfigs.push(cfg);
  }

  const quotaSummaryData = summaryRes.json?.response || summaryRes.json || null;
  const userStatusCompat = {
    userStatus: {
      email: options.email || '',
      planStatus: tierId ? { planInfo: { planName: tierId } } : undefined,
      cascadeModelConfigData: { clientModelConfigs }
    }
  };
  const snapshot = buildModelQuotaSnapshot({
    userStatusRes: userStatusCompat,
    quotaSummaryRes: quotaSummaryData,
    cascadeModelConfigs: clientModelConfigs,
    nowMs
  });

  return {
    projectId: projectId || null,
    tierId,
    tierName: snapshot?.planTierName || snapshot?.planStatus?.tierName || tierId || null,
    snapshot,
    fetchedAtMs: nowMs
  };
}

// =========================================================================
// 核心账号管理器（兼容读取旧版 accounts_v1.json）
// =========================================================================

function createAccountsManager(options = {}) {
  const stateDir = options.stateDir || getStateDir();
  const homeDir = options.homeDir || os.homedir();
  const credStore = options.credentialStore || createDefaultSystemCredentialStore({
    homeDir,
    appDataDir: options.appDataDir,
    desktopDbPath: options.desktopDbPath,
    ideDbPath: options.ideDbPath
  });
  const customFetch = options.fetch || null;
  const restartLanguageServersFn = options.restartLanguageServers || restartLanguageServersAsync;
  const getHostUserStatusFn = options.getHostUserStatus || null;
  const oauthResolveOpts = {
    oauthClientId: options.oauthClientId,
    oauthClientSecret: options.oauthClientSecret,
    languageServerPath: options.languageServerPath
  };

  const storePath = path.join(stateDir, 'accounts_v1.json');
  const switchLockPath = path.join(stateDir, 'account_switch.lock');
  let inFlightSwitch = null;

  function isSwitchLockActive() {
    if (inFlightSwitch) return true;
    try {
      if (!fs.existsSync(switchLockPath)) return false;
      const existing = readJsonSafe(switchLockPath, null);
      return Boolean(existing && (Date.now() - Number(existing.acquiredAtMs || 0)) <= 25000);
    } catch {
      return false;
    }
  }

  function loadStore() {
    const raw = readJsonSafe(storePath, null);
    if (!raw || typeof raw !== 'object') {
      return {
        version: 1,
        activeAccountEmail: null,
        accounts: {},
        lastSwitchResult: null
      };
    }
    const loaded = {
      version: 1,
      activeAccountEmail: raw.activeAccountEmail || null,
      accounts: raw.accounts && typeof raw.accounts === 'object' ? raw.accounts : {},
      lastSwitchResult: raw.lastSwitchResult || raw.autoSwitchStatus?.lastResult || null
    };
    // 自动修复旧版因 OAuth Client 密钥错配误标的 authInvalid
    let healed = false;
    for (const acc of Object.values(loaded.accounts)) {
      if (!acc || !acc.authInvalid) continue;
      const errLower = String(acc.authError || '').toLowerCase();
      if (acc.credential?.refreshToken && (
        errLower.includes('client secret is invalid') ||
        errLower.includes('invalid_client') ||
        errLower.includes('unauthorized_client')
      )) {
        acc.authInvalid = false;
        acc.authError = null;
        healed = true;
      }
    }
    if (healed) {
      try { atomicWriteJson(storePath, loaded); } catch {}
    }
    return loaded;
  }

  function saveStore(store) {
    atomicWriteJson(storePath, store);
  }

  function acquireSimpleLock(lockPath, ttlMs = 25000) {
    ensureDir(path.dirname(lockPath));
    const lockToken = `${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const now = Date.now();
    try {
      if (fs.existsSync(lockPath)) {
        const existing = readJsonSafe(lockPath, null);
        if (!existing || (now - Number(existing.acquiredAtMs || 0)) > ttlMs) {
          try { fs.unlinkSync(lockPath); } catch {}
        }
      }
      const fd = fs.openSync(lockPath, 'wx');
      fs.writeSync(fd, JSON.stringify({ pid: process.pid, token: lockToken, acquiredAtMs: now }));
      fs.closeSync(fd);
      return {
        ok: true,
        release() {
          try {
            const cur = readJsonSafe(lockPath, null);
            if (!cur || cur.token === lockToken) fs.unlinkSync(lockPath);
          } catch {}
        }
      };
    } catch {
      return { ok: false, reason: 'locked_by_another_window' };
    }
  }

  function sanitizeAccountForView(rec, activeEmail) {
    if (!rec) return null;
    return {
      email: rec.email,
      maskedEmail: maskEmail(rec.email),
      accountScopeKey: rec.accountScopeKey || buildAccountScopeKey(rec.email),
      name: rec.name || rec.email.split('@')[0],
      source: rec.source || 'manual',
      isActive: Boolean(activeEmail && normalizeEmail(activeEmail) === normalizeEmail(rec.email)),
      hasRefreshToken: Boolean(rec.credential?.refreshToken),
      expiresAt: rec.credential?.expiresAt || null,
      authInvalid: Boolean(rec.authInvalid),
      authError: rec.authError || null,
      tierId: rec.tierId || null,
      tierName: rec.tierName || rec.quotaSnapshot?.planTierName || rec.quotaSnapshot?.planStatus?.tierName || null,
      quotaSnapshot: rec.quotaSnapshot || null,
      lastQuotaUpdatedAtMs: rec.lastQuotaUpdatedAtMs || null,
      lastQuotaError: rec.lastQuotaError || null,
      lastQuotaErrorMeta: rec.lastQuotaErrorMeta || null,
      addedAtMs: rec.addedAtMs || null,
      lastUsedAtMs: rec.lastUsedAtMs || null
    };
  }

  function upsertAccountRecord(store, data) {
    const email = normalizeEmail(data.email);
    if (!email) throw new Error('无效账号邮箱');
    const prev = store.accounts[email] || {};
    const next = {
      email,
      accountScopeKey: buildAccountScopeKey(email),
      name: data.name || prev.name || email.split('@')[0],
      source: data.source || prev.source || 'manual',
      credential: {
        accessToken: data.credential?.accessToken || prev.credential?.accessToken || '',
        refreshToken: data.credential?.refreshToken || prev.credential?.refreshToken || '',
        expiresAt: data.credential?.expiresAt || prev.credential?.expiresAt || null,
        idToken: data.credential?.idToken || prev.credential?.idToken || ''
      },
      projectId: data.projectId ?? prev.projectId ?? null,
      tierId: data.tierId ?? prev.tierId ?? null,
      tierName: data.tierName ?? prev.tierName ?? null,
      quotaSnapshot: data.quotaSnapshot !== undefined ? data.quotaSnapshot : (prev.quotaSnapshot || null),
      lastQuotaUpdatedAtMs: data.lastQuotaUpdatedAtMs ?? prev.lastQuotaUpdatedAtMs ?? null,
      lastQuotaError: data.lastQuotaError !== undefined ? data.lastQuotaError : (prev.lastQuotaError || null),
      lastQuotaErrorMeta: data.lastQuotaErrorMeta !== undefined ? data.lastQuotaErrorMeta : (prev.lastQuotaErrorMeta || null),
      authInvalid: data.authInvalid !== undefined ? Boolean(data.authInvalid) : Boolean(prev.authInvalid),
      authError: data.authError !== undefined ? data.authError : (prev.authError || null),
      oauthClientKey: data.oauthClientKey !== undefined ? (data.oauthClientKey || null) : (prev.oauthClientKey || null),
      oauthClientId: data.oauthClientId !== undefined ? (data.oauthClientId || null) : (prev.oauthClientId || null),
      addedAtMs: prev.addedAtMs || Date.now(),
      lastUsedAtMs: data.lastUsedAtMs ?? prev.lastUsedAtMs ?? null
    };
    store.accounts[email] = next;
    return next;
  }

  async function detectCurrentActiveAccount() {
    if (isSwitchLockActive()) {
      const lockedStore = loadStore();
      return { email: lockedStore.activeAccountEmail || null, switchInProgress: true };
    }
    let hostEmail = '';
    if (typeof getHostUserStatusFn === 'function') {
      try {
        const status = await getHostUserStatusFn();
        hostEmail = normalizeEmail(status?.email || status?.userStatus?.email || '');
      } catch {}
    }
    const paths = credStore.getPaths();
    let dbEmail = '';
    if (paths.desktopDbPath && fs.existsSync(paths.desktopDbPath)) {
      const items = readStateDbItems(paths.desktopDbPath, ['antigravityUnifiedStateSync.userStatus', 'antigravityUnifiedStateSync.oauthToken']);
      const u = parseUnifiedUserStatusTopicBase64(items['antigravityUnifiedStateSync.userStatus']);
      if (u?.email) dbEmail = u.email;
      else {
        const tok = parseUnifiedOAuthTokenTopicBase64(items['antigravityUnifiedStateSync.oauthToken']);
        if (tok?.idToken) dbEmail = decodeJwtEmail(tok.idToken);
      }
    }
    let gaEmail = '';
    const ga = readJsonSafe(paths.googleAccountsPath, null);
    if (ga?.active) gaEmail = normalizeEmail(ga.active);

    const resolved = hostEmail || dbEmail || gaEmail || null;
    if (resolved) {
      const store = loadStore();
      if (store.activeAccountEmail !== resolved) {
        store.activeAccountEmail = resolved;
        saveStore(store);
      }
    }
    return {
      email: resolved,
      sources: { hostEmail: hostEmail || null, dbEmail: dbEmail || null, cliEmail: gaEmail || null }
    };
  }

  async function importFromCurrentClient() {
    const paths = credStore.getPaths();
    const osCred = credStore.readWindowsSystemCredential() || credStore.readMacKeychainCredential() || null;
    const dbItems = fs.existsSync(paths.desktopDbPath)
      ? readStateDbItems(paths.desktopDbPath, ['antigravityUnifiedStateSync.oauthToken', 'antigravityUnifiedStateSync.userStatus'])
      : {};
    const dbTok = parseUnifiedOAuthTokenTopicBase64(dbItems['antigravityUnifiedStateSync.oauthToken']);
    const dbUser = parseUnifiedUserStatusTopicBase64(dbItems['antigravityUnifiedStateSync.userStatus']);
    const cliCreds = readJsonSafe(paths.oauthCredsPath, null);
    const ga = readJsonSafe(paths.googleAccountsPath, null);

    const accessToken = osCred?.token?.access_token || dbTok?.accessToken || cliCreds?.access_token || '';
    const refreshToken = osCred?.token?.refresh_token || dbTok?.refreshToken || cliCreds?.refresh_token || '';
    const idToken = osCred?.id_token || dbTok?.idToken || cliCreds?.id_token || '';
    const expiresAt = osCred?.token?.expiry
      || (dbTok?.expirySeconds ? new Date(dbTok.expirySeconds * 1000).toISOString() : null)
      || (cliCreds?.expiry_date ? new Date(cliCreds.expiry_date).toISOString() : null);

    if (!refreshToken && !accessToken) {
      return { ok: false, error: '当前本机未检测到可用 Antigravity 登录凭据' };
    }

    let email = dbUser?.email || decodeJwtEmail(idToken) || normalizeEmail(ga?.active || '');
    let name = dbUser?.name || '';
    if (!email && typeof getHostUserStatusFn === 'function') {
      try {
        const hs = await getHostUserStatusFn();
        email = normalizeEmail(hs?.email || hs?.userStatus?.email || '');
      } catch {}
    }
    if (!email && accessToken) {
      try {
        const info = await fetchGoogleUserInfo(accessToken, customFetch);
        email = info.email;
        name = name || info.name;
      } catch {}
    }
    if (!email) {
      return { ok: false, error: '已找到本地凭据但未能识别邮箱，请使用 Google OAuth 登录添加' };
    }

    const store = loadStore();
    upsertAccountRecord(store, {
      email,
      name,
      source: 'client_import',
      oauthClientKey: 'antigravity_default',
      credential: { accessToken, refreshToken, expiresAt, idToken },
      authInvalid: false,
      authError: null,
      lastUsedAtMs: Date.now()
    });
    store.activeAccountEmail = email;
    saveStore(store);
    return {
      ok: true,
      message: `已导入当前账号 ${email}`,
      account: sanitizeAccountForView(store.accounts[email], store.activeAccountEmail)
    };
  }

  function listAntigravityToolsAccounts() {
    const toolsIdxPath = path.join(homeDir, '.antigravity_tools', 'accounts.json');
    const data = readJsonSafe(toolsIdxPath, null);
    if (!data) return { ok: true, available: false, count: 0, accounts: [] };
    const items = (Array.isArray(data.accounts) ? data.accounts : [])
      .map(a => ({
        id: a.id || '',
        email: normalizeEmail(a.email || ''),
        name: a.name || '',
        disabled: Boolean(a.disabled)
      }))
      .filter(a => a.email);
    return { ok: true, available: true, count: items.length, accounts: items };
  }

  function importFromAntigravityTools(selectedEmails = null) {
    const toolsDir = path.join(homeDir, '.antigravity_tools');
    const idx = readJsonSafe(path.join(toolsDir, 'accounts.json'), null);
    if (!idx || !Array.isArray(idx.accounts)) {
      return { ok: false, error: '未发现 ~/.antigravity_tools/accounts.json' };
    }
    const filterSet = Array.isArray(selectedEmails) && selectedEmails.length
      ? new Set(selectedEmails.map(normalizeEmail).filter(Boolean))
      : null;

    const store = loadStore();
    const imported = [];
    for (const meta of idx.accounts) {
      const email = normalizeEmail(meta?.email || '');
      if (!email || (filterSet && !filterSet.has(email))) continue;
      const detail = readJsonSafe(path.join(toolsDir, 'accounts', `${meta.id}.json`), null);
      const tok = detail?.token || meta?.token || {};
      const refreshToken = tok.refresh_token || detail?.refresh_token || '';
      const accessToken = tok.access_token || detail?.access_token || '';
      const idToken = detail?.id_token || '';
      const expiresAt = tok.expiry || (tok.expiry_timestamp ? new Date(tok.expiry_timestamp * 1000).toISOString() : null);
      if (!refreshToken) continue;
      upsertAccountRecord(store, {
        email,
        name: meta.name || email.split('@')[0],
        source: 'antigravity_tools_import',
        oauthClientKey: tok.oauth_client_key || 'antigravity_enterprise',
        oauthClientId: tok.client_id || null,
        credential: { accessToken, refreshToken, expiresAt, idToken },
        authInvalid: false,
        authError: null
      });
      imported.push(email);
    }
    saveStore(store);
    return {
      ok: true,
      importedCount: imported.length,
      message: imported.length > 0 ? `已导入 ${imported.length} 个账号` : '未发现可导入的有效凭据',
      accounts: imported.map(e => sanitizeAccountForView(store.accounts[e], store.activeAccountEmail))
    };
  }

  async function startOAuthLogin({ openExternal = options.openExternal || null, timeoutMs = 120000 } = {}) {
    const stateStr = crypto.randomBytes(16).toString('hex');
    let server = null;
    let boundPort = 0;
    let curStage = 'oauth_callback_bind';

    const formatErr = (stage, err, extraHost = null) => {
      const diag = redactAccountDiagnosticEntry({
        action: 'oauth_login',
        stage: err?.stage || stage,
        targetHost: err?.targetHost || err?.diagnostics?.targetHost || extraHost,
        proxySource: err?.diagnostics?.proxySource,
        proxyProtocol: err?.diagnostics?.proxyProtocol,
        proxyEndpoint: err?.diagnostics?.proxyEndpoint,
        httpStatus: err?.httpStatus ?? err?.diagnostics?.httpStatus ?? null,
        errorCode: err?.diagnostics?.errorCode || err?.code || null,
        ok: false,
        message: err?.message || String(err)
      });
      return { ok: false, stage: diag.stage, error: diag.message, diagnostics: diag };
    };

    let code = '';
    try {
      code = await new Promise((resolve, reject) => {
        let port = CALLBACK_PORT_START;
        let tries = 0;
        let settled = false;
        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          try { server?.close(); } catch {}
          reject(attachStageErrorMeta(new Error('OAuth 授权超时，请重新点击登录后在浏览器完成授权'), curStage, '127.0.0.1', null, null));
        }, timeoutMs);

        const handleReq = (req, res) => {
          try {
            const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${boundPort}`);
            if (reqUrl.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
            const errParam = reqUrl.searchParams.get('error');
            const codeParam = reqUrl.searchParams.get('code');
            const stParam = reqUrl.searchParams.get('state');
            if (errParam) {
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end('<html><body style="font-family:system-ui;padding:32px"><h3>授权失败</h3><p>您可以关闭此标签页。</p></body></html>');
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                try { server?.close(); } catch {}
                reject(attachStageErrorMeta(new Error(`OAuth 拒绝或失败: ${errParam}`), 'loopback_callback', '127.0.0.1', 400, null));
              }
              return;
            }
            if (codeParam && stParam === stateStr) {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end('<html><body style="font-family:system-ui;padding:32px"><h3>授权成功</h3><p>正在返回 Antigravity，可关闭此标签页。</p><script>setTimeout(()=>window.close(),1200)</script></body></html>');
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                try { server?.close(); } catch {}
                resolve(codeParam);
              }
              return;
            }
            res.writeHead(400);
            res.end('Invalid callback');
          } catch {
            res.writeHead(500);
            res.end('Error');
          }
        };

        const tryNextPort = () => {
          if (tries >= CALLBACK_PORT_RANGE) {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(attachStageErrorMeta(new Error('无法绑定本地 OAuth 回调端口'), 'oauth_callback_bind', '127.0.0.1', null, null));
            }
            return;
          }
          const s = http.createServer(handleReq);
          s.on('error', err => {
            try { s.close(); } catch {}
            if (err.code === 'EADDRINUSE') {
              port++;
              tries++;
              tryNextPort();
            } else if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(attachStageErrorMeta(err, 'oauth_callback_bind', '127.0.0.1', null, null));
            }
          });
          s.listen(port, '127.0.0.1', () => {
            const oauthCfg = resolveAntigravityOAuthConfig(oauthResolveOpts);
            if (!oauthCfg?.clientId || !oauthCfg?.clientSecret) {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                try { s.close(); } catch {}
                reject(attachStageErrorMeta(
                  new Error('未检测到可用 OAuth 客户端配置；可通过“导入当前”添加账号，或设置 AG_OAUTH_CLIENT_ID / AG_OAUTH_CLIENT_SECRET。'),
                  'oauth_config',
                  null,
                  null,
                  null
                ));
              }
              return;
            }
            server = s;
            boundPort = port;
            curStage = 'loopback_callback';
            const redirectUri = `http://127.0.0.1:${boundPort}`;
            const params = new URLSearchParams({
              client_id: oauthCfg.clientId,
              redirect_uri: redirectUri,
              response_type: 'code',
              scope: ANTIGRAVITY_OAUTH_SCOPES.join(' '),
              access_type: 'offline',
              prompt: 'consent',
              state: stateStr
            });
            const authUrl = `${OAUTH_AUTH_URL}?${params.toString()}`;
            if (typeof openExternal === 'function') {
              Promise.resolve(openExternal(authUrl)).catch(() => {});
            } else {
              try {
                const { shell } = require('electron');
                shell?.openExternal?.(authUrl);
              } catch {}
            }
          });
        };
        tryNextPort();
      });
    } catch (e) {
      return formatErr(curStage, e, '127.0.0.1');
    }

    const redirectUri = `http://127.0.0.1:${boundPort}`;
    const loginOAuthCfg = resolveAntigravityOAuthConfig(oauthResolveOpts);
    let tokData;
    try {
      tokData = await exchangeOAuthCode(code, redirectUri, customFetch, loginOAuthCfg);
    } catch (e) {
      return formatErr('token_exchange', e, 'oauth2.googleapis.com');
    }

    let userInfo;
    try {
      userInfo = await fetchGoogleUserInfo(tokData.access_token, customFetch);
    } catch (e) {
      return formatErr('userinfo_fetch', e, 'www.googleapis.com');
    }

    let rec;
    try {
      const store = loadStore();
      rec = upsertAccountRecord(store, {
        email: userInfo.email,
        name: userInfo.name,
        source: 'oauth_login',
        oauthClientKey: loginOAuthCfg?.key || 'antigravity_default',
        oauthClientId: loginOAuthCfg?.clientId || null,
        credential: {
          accessToken: tokData.access_token,
          refreshToken: tokData.refresh_token || '',
          expiresAt: new Date(Date.now() + (Number(tokData.expires_in) || 3600) * 1000).toISOString(),
          idToken: tokData.id_token || ''
        },
        authInvalid: false,
        authError: null
      });
      saveStore(store);
    } catch (e) {
      return formatErr('credential_persist', e, 'local_store');
    }

    const quotaRes = await refreshAccountQuota(userInfo.email, { stage: 'initial_quota_fetch' });
    const freshStore = loadStore();
    const viewAccount = sanitizeAccountForView(freshStore.accounts[userInfo.email] || rec, freshStore.activeAccountEmail);
    if (!quotaRes.ok) {
      return {
        ok: true,
        quotaOk: false,
        message: `已添加 ${userInfo.email}（初始额度获取暂失败，可稍后刷新）`,
        quotaError: quotaRes.error,
        account: viewAccount
      };
    }
    return {
      ok: true,
      quotaOk: true,
      message: `已添加账号 ${userInfo.email}`,
      account: viewAccount
    };
  }

  function addAccountWithCredential({ email, name, accessToken, refreshToken, expiresAt, idToken, source = 'manual' }) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return { ok: false, error: '邮箱格式无效' };
    const store = loadStore();
    const rec = upsertAccountRecord(store, {
      email: cleanEmail,
      name,
      source,
      credential: { accessToken, refreshToken, expiresAt, idToken },
      authInvalid: false,
      authError: null
    });
    saveStore(store);
    return { ok: true, account: sanitizeAccountForView(rec, store.activeAccountEmail) };
  }

  function removeAccount(email) {
    const clean = normalizeEmail(email);
    if (!clean) return { ok: false, error: '无效邮箱' };
    const store = loadStore();
    if (!store.accounts[clean]) return { ok: false, error: '账号不存在' };
    const wasActive = store.activeAccountEmail === clean;
    delete store.accounts[clean];
    if (wasActive) store.activeAccountEmail = null;
    saveStore(store);
    return {
      ok: true,
      removedEmail: clean,
      wasActive,
      remainingCount: Object.keys(store.accounts).length,
      message: `已移除 ${clean}`
    };
  }

  async function ensureFreshTokenForAccount(email) {
    const clean = normalizeEmail(email);
    const store = loadStore();
    const rec = store.accounts[clean];
    if (!rec) throw new Error(`账号不存在: ${clean}`);
    const expiresAtMs = rec.credential?.expiresAt ? Date.parse(rec.credential.expiresAt) : 0;
    const isNearExpiry = !rec.credential?.accessToken || !Number.isFinite(expiresAtMs) || (expiresAtMs - Date.now() < 5 * 60 * 1000);
    if (!isNearExpiry) return rec.credential;
    if (!rec.credential?.refreshToken) {
      throw Object.assign(new Error('缺少 refresh_token，请重新登录授权'), { isAuthInvalid: true });
    }
    const candidates = resolveAllAntigravityOAuthConfigs({
      ...oauthResolveOpts,
      oauthClientKey: rec.oauthClientKey || (rec.source === 'antigravity_tools_import' ? 'antigravity_enterprise' : ''),
      preferredClientId: rec.oauthClientId || ''
    });
    const configsToTry = candidates.length ? candidates : [null];
    let lastErr = null;
    for (let i = 0; i < configsToTry.length; i++) {
      try {
        const refreshed = await refreshOAuthAccessToken(rec.credential.refreshToken, customFetch, configsToTry[i]);
        const nextStore = loadStore();
        if (nextStore.accounts[clean]) {
          nextStore.accounts[clean].credential = { ...nextStore.accounts[clean].credential, ...refreshed };
          if (refreshed.oauthClientId) nextStore.accounts[clean].oauthClientId = refreshed.oauthClientId;
          if (refreshed.oauthClientKey) nextStore.accounts[clean].oauthClientKey = refreshed.oauthClientKey;
          nextStore.accounts[clean].authInvalid = false;
          nextStore.accounts[clean].authError = null;
          saveStore(nextStore);
        }
        return refreshed;
      } catch (e) {
        lastErr = e;
        if (i + 1 < configsToTry.length && (e.isClientMismatch || e.isAuthInvalid)) continue;
        break;
      }
    }
    if (lastErr?.isAuthInvalid) {
      const nextStore = loadStore();
      if (nextStore.accounts[clean]) {
        nextStore.accounts[clean].authInvalid = true;
        nextStore.accounts[clean].authError = lastErr.message;
        saveStore(nextStore);
      }
    }
    throw lastErr;
  }

  async function refreshAccountQuota(email, opts = {}) {
    const clean = normalizeEmail(email);
    const store = loadStore();
    const rec = store.accounts[clean];
    if (!rec) return { ok: false, error: '账号不存在' };

    const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
    try {
      const quotaData = opts.mockQuotaSnapshot
        ? { projectId: rec.projectId, tierId: rec.tierId, tierName: rec.tierName, snapshot: opts.mockQuotaSnapshot, fetchedAtMs: nowMs }
        : await fetchAccountQuotaViaCloudCode((await ensureFreshTokenForAccount(clean)).accessToken, {
            email: clean,
            projectId: rec.projectId,
            fetch: customFetch,
            stage: opts.stage || 'quota_fetch',
            nowMs
          });

      const freshStore = loadStore();
      const targetRec = freshStore.accounts[clean];
      if (!targetRec) return { ok: false, error: '账号已被移除' };

      targetRec.projectId = quotaData.projectId ?? targetRec.projectId;
      targetRec.tierId = quotaData.tierId ?? targetRec.tierId;
      targetRec.tierName = quotaData.tierName || quotaData.snapshot?.planTierName || targetRec.tierName || null;
      targetRec.quotaSnapshot = quotaData.snapshot;
      targetRec.lastQuotaUpdatedAtMs = quotaData.fetchedAtMs || nowMs;
      targetRec.lastQuotaError = null;
      targetRec.lastQuotaErrorMeta = null;
      targetRec.authInvalid = false;
      targetRec.authError = null;
      saveStore(freshStore);
      return { ok: true, account: sanitizeAccountForView(targetRec, freshStore.activeAccountEmail) };
    } catch (e) {
      const freshStore = loadStore();
      const diag = redactAccountDiagnosticEntry({
        action: 'refresh_quota',
        stage: e.stage || 'quota_fetch',
        targetHost: e.targetHost || 'cloudcode-pa.googleapis.com',
        httpStatus: e.httpStatus ?? e.diagnostics?.httpStatus ?? null,
        errorCode: e.code || e.diagnostics?.errorCode || null,
        ok: false,
        message: e.message || String(e)
      });
      if (freshStore.accounts[clean]) {
        freshStore.accounts[clean].lastQuotaError = diag.message;
        freshStore.accounts[clean].lastQuotaErrorMeta = diag;
        if (e.isAuthInvalid) {
          freshStore.accounts[clean].authInvalid = true;
          freshStore.accounts[clean].authError = diag.message;
        }
        saveStore(freshStore);
      }
      return {
        ok: false,
        error: diag.message,
        stage: diag.stage,
        httpStatus: diag.httpStatus,
        authInvalid: Boolean(e.isAuthInvalid),
        isClientMismatch: Boolean(e.isClientMismatch)
      };
    }
  }

  function syncActiveHostQuotaSnapshot(hostQuotaResult, hostEmail, opts = {}) {
    if (isSwitchLockActive()) return null;
    const clean = normalizeEmail(hostEmail);
    if (!clean || !hostQuotaResult?.snapshot) return null;
    const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : (hostQuotaResult.fetchedAtMs || Date.now());
    const store = loadStore();
    let rec = store.accounts[clean];
    if (!rec) {
      rec = upsertAccountRecord(store, { email: clean, source: 'client_auto_detected', credential: {} });
    }
    rec.quotaSnapshot = hostQuotaResult.snapshot;
    rec.lastQuotaUpdatedAtMs = nowMs;
    rec.lastQuotaError = hostQuotaResult.error || null;
    if (!hostQuotaResult.error) rec.lastQuotaErrorMeta = null;
    const tierName = hostQuotaResult.planStatus?.tierName || hostQuotaResult.snapshot?.planTierName || null;
    if (tierName) rec.tierName = tierName;
    if (hostQuotaResult.planStatus?.tierId) rec.tierId = hostQuotaResult.planStatus.tierId;
    rec.lastUsedAtMs = nowMs;
    store.activeAccountEmail = clean;
    saveStore(store);
    return sanitizeAccountForView(rec, store.activeAccountEmail);
  }

  async function switchActiveAccount(targetEmail, opts = {}) {
    const cleanTarget = normalizeEmail(targetEmail);
    if (!cleanTarget) return { ok: false, error: '目标账号邮箱无效' };
    if (inFlightSwitch) return { ok: false, error: '已有切号任务正在执行，请稍候', busy: true };

    const execSwitch = async () => {
      const store = loadStore();
      const targetRec = store.accounts[cleanTarget];
      if (!targetRec) return { ok: false, error: `未找到账号 ${cleanTarget}` };
      if (!targetRec.credential?.refreshToken) {
        return { ok: false, error: `${cleanTarget} 缺少 refresh_token，请先点“导入当前”或重新 OAuth 登录` };
      }
      if (targetRec.authInvalid) {
        return { ok: false, error: `${cleanTarget} 授权已失效，请重新登录授权`, authInvalid: true };
      }

      const lock = acquireSimpleLock(switchLockPath, 25000);
      if (!lock.ok) {
        return { ok: false, error: '另一个 Antigravity 窗口正在切号，请稍后重试', locked: true };
      }

      let preSnap = null;
      const preActiveEmail = store.activeAccountEmail || null;

      const recordFailure = (errMsg, rolledBack, verifiedEmail = '') => {
        const failStore = loadStore();
        failStore.activeAccountEmail = (verifiedEmail && verifiedEmail !== cleanTarget && failStore.accounts[verifiedEmail])
          ? verifiedEmail
          : preActiveEmail;
        failStore.lastSwitchResult = {
          ok: false,
          fromEmail: preActiveEmail,
          toEmail: cleanTarget,
          atMs: Date.now(),
          rolledBack: Boolean(rolledBack),
          error: errMsg
        };
        saveStore(failStore);
        return failStore;
      };

      try {
        const freshCred = (opts.skipTokenRefresh && targetRec.credential?.accessToken)
          ? targetRec.credential
          : await ensureFreshTokenForAccount(cleanTarget);

        preSnap = credStore.captureSnapshot();

        const writeRes = credStore.applyCredential({
          email: cleanTarget,
          name: targetRec.name,
          accessToken: freshCred.accessToken,
          refreshToken: freshCred.refreshToken,
          expiresAt: freshCred.expiresAt,
          idToken: freshCred.idToken
        });
        if (!writeRes.ok) {
          const rb = credStore.restoreSnapshot(preSnap);
          const rolledBack = Boolean(rb?.ok !== false);
          const errMsg = `写入客户端凭据失败 (${writeRes.stage}): ${writeRes.error || '未知错误'}${rolledBack ? '，已自动回滚' : ''}`;
          recordFailure(errMsg, rolledBack);
          return { ok: false, error: errMsg, rolledBack };
        }

        let lsRestarted = false;
        if (opts.restartLanguageServer !== false) {
          const lsRes = await Promise.resolve(restartLanguageServersFn());
          lsRestarted = Boolean(lsRes && lsRes.ok !== false);
        }

        let verifiedEmail = '';
        let verifiedEffective = false;
        if (typeof getHostUserStatusFn === 'function') {
          if (lsRestarted) await new Promise(r => setTimeout(r, 350));
          const verifyTimeout = Number(opts.verifyTimeoutMs) || DEFAULT_SWITCH_VERIFY_TIMEOUT_MS;
          const deadline = Date.now() + verifyTimeout;
          while (Date.now() <= deadline) {
            try {
              const hs = await getHostUserStatusFn({ force: true });
              verifiedEmail = normalizeEmail(hs?.email || hs?.userStatus?.email || '');
              if (verifiedEmail === cleanTarget) {
                verifiedEffective = true;
                break;
              }
            } catch {}
            if (Date.now() + 500 > deadline) break;
            await new Promise(r => setTimeout(r, 450));
          }
        } else if (opts.assumeVerifiedInDryRun) {
          verifiedEmail = cleanTarget;
          verifiedEffective = true;
        }

        const nextStore = loadStore();
        const nowMs = Number.isFinite(Number(opts.nowMs)) ? Number(opts.nowMs) : Date.now();
        if (verifiedEffective) {
          nextStore.activeAccountEmail = cleanTarget;
          if (nextStore.accounts[cleanTarget]) nextStore.accounts[cleanTarget].lastUsedAtMs = nowMs;
          const message = `已切换至 ${cleanTarget}`;
          nextStore.lastSwitchResult = {
            ok: true,
            fromEmail: preActiveEmail,
            toEmail: cleanTarget,
            atMs: nowMs,
            rolledBack: false,
            message
          };
          saveStore(nextStore);
          return { ok: true, email: cleanTarget, lsRestarted, verifiedEffective: true, message };
        }

        let rolledBack = false;
        if (opts.rollbackOnVerifyMismatch !== false && preSnap) {
          try {
            const rb = credStore.restoreSnapshot(preSnap);
            rolledBack = Boolean(rb?.ok !== false);
          } catch {}
        }
        const failErrMsg = `切换校验超时，宿主暂未切换至 ${cleanTarget}${verifiedEmail ? `（当前仍为 ${verifiedEmail}）` : ''}${rolledBack ? '，已自动回滚原凭据' : ''}。建议重启客户端后重试。`;
        const savedFail = recordFailure(failErrMsg, rolledBack, verifiedEmail);
        return {
          ok: false,
          verifiedEffective: false,
          rolledBack,
          lsRestarted,
          observedEmail: verifiedEmail || null,
          activeAccountEmail: savedFail.activeAccountEmail || null,
          error: failErrMsg
        };
      } catch (e) {
        let rolledBack = false;
        if (preSnap) {
          try {
            const rb = credStore.restoreSnapshot(preSnap);
            rolledBack = Boolean(rb?.ok !== false);
          } catch {}
        }
        const errMsg = e.message || String(e);
        recordFailure(errMsg, rolledBack);
        return { ok: false, error: errMsg, rolledBack, authInvalid: Boolean(e.isAuthInvalid) };
      } finally {
        lock.release();
      }
    };

    inFlightSwitch = execSwitch().finally(() => { inFlightSwitch = null; });
    return inFlightSwitch;
  }

  function getOverviewState() {
    const store = loadStore();
    const list = Object.values(store.accounts || {}).map(rec => sanitizeAccountForView(rec, store.activeAccountEmail));
    list.sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0) || String(a.email).localeCompare(String(b.email)));
    return {
      ok: true,
      activeAccountEmail: store.activeAccountEmail || null,
      switchInProgress: isSwitchLockActive(),
      accounts: list,
      lastSwitchResult: store.lastSwitchResult || null
    };
  }

  return {
    getPaths: () => ({ storePath, switchLockPath }),
    loadStore,
    saveStore,
    getOverviewState,
    detectCurrentActiveAccount,
    importFromCurrentClient,
    listAntigravityToolsAccounts,
    importFromAntigravityTools,
    startOAuthLogin,
    addAccountWithCredential,
    removeAccount,
    refreshAccountQuota,
    syncActiveHostQuotaSnapshot,
    switchActiveAccount,
    isSwitchInFlight: isSwitchLockActive
  };
}

// =========================================================================
// 免 CDP 宿主语言服务发现与本地额度直读
// =========================================================================

function defaultIsPidAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch (e) {
    return e?.code === 'EPERM';
  }
}

function discoverDaemonHubOrigins(opts = {}) {
  const daemonDir = opts.daemonDir || path.join(opts.homeDir || os.homedir(), '.gemini', 'antigravity', 'daemon');
  const isPidAlive = typeof opts.isPidAlive === 'function' ? opts.isPidAlive : defaultIsPidAlive;
  const out = [];
  try {
    if (!fs.existsSync(daemonDir)) return out;
    for (const name of fs.readdirSync(daemonDir)) {
      if (!/^hub_.*\.json$/i.test(name)) continue;
      const filePath = path.join(daemonDir, name);
      try {
        const st = fs.statSync(filePath);
        const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        const pid = Number(raw?.pid);
        const httpsPort = Number(raw?.httpsPort);
        const csrfToken = typeof raw?.csrfToken === 'string' ? raw.csrfToken.trim() : '';
        if (!Number.isInteger(httpsPort) || httpsPort < 1 || httpsPort > 65535 || !csrfToken || !isPidAlive(pid)) continue;
        out.push({
          origin: `https://127.0.0.1:${httpsPort}`,
          httpsPort,
          csrfToken,
          pid,
          filePath,
          mtimeMs: Number(st.mtimeMs) || 0
        });
      } catch {}
    }
  } catch {}
  out.sort((a, b) => (b.mtimeMs - a.mtimeMs) || (b.httpsPort - a.httpsPort));
  return out;
}

function requestLocalLsRpc(origin, csrfToken, method, body = {}, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    try {
      const targetUrl = new URL(`/exa.language_server_pb.LanguageServerService/${method}`, origin);
      const client = targetUrl.protocol === 'https:' ? https : http;
      const bodyStr = JSON.stringify(body || {});
      const req = client.request(
        targetUrl,
        {
          agent: false,
          rejectUnauthorized: false,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': String(Buffer.byteLength(bodyStr)),
            'Connect-Protocol-Version': '1',
            ...(csrfToken ? { 'x-codeium-csrf-token': csrfToken } : {})
          }
        },
        (res) => {
          const chunks = [];
          res.on('data', c => chunks.push(c));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            if ((res.statusCode || 0) >= 400) return reject(new Error(`${method} HTTP ${res.statusCode}`));
            try { resolve(JSON.parse(raw || '{}')); } catch (err) { reject(err); }
          });
        }
      );
      req.setTimeout(Number(timeoutMs) || 4000, () => req.destroy(new Error(`${method} 请求超时`)));
      req.on('error', reject);
      req.end(bodyStr);
    } catch (e) {
      reject(e);
    }
  });
}

async function requestGetUserStatusDirect(origin, csrfToken, timeoutMs = 4000) {
  const parsed = await requestLocalLsRpc(origin, csrfToken, 'GetUserStatus', {}, timeoutMs);
  return { email: parsed?.userStatus?.email || '', userStatus: parsed?.userStatus || null };
}

/**
 * 直接从本机运行的 Antigravity Language Server 拉取当前登录账号的额度快照
 */
async function fetchActiveHostQuotaSnapshot(options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const localApi = options.localApi || require('./local-api');
  const connectOpts = options.origin ? { origin: options.origin } : {};
  const api = await localApi.connect(connectOpts);
  const [uRes, qRes] = await Promise.allSettled([
    api.call('GetUserStatus', {}),
    api.call('RetrieveUserQuotaSummary', {})
  ]);
  const userStatusRes = uRes.status === 'fulfilled' ? uRes.value : null;
  const quotaSummaryRes = qRes.status === 'fulfilled' ? qRes.value : null;
  if (!userStatusRes && !quotaSummaryRes) {
    throw (uRes.reason || qRes.reason || new Error('宿主未返回额度数据'));
  }
  const planStatus = userStatusRes ? parseUserPlanStatus(userStatusRes) : null;
  const snapshot = buildModelQuotaSnapshot({
    userStatusRes,
    quotaSummaryRes,
    planStatus,
    nowMs
  });
  return {
    ok: true,
    email: normalizeEmail(planStatus?.email || userStatusRes?.userStatus?.email || ''),
    planStatus,
    snapshot,
    fetchedAtMs: nowMs
  };
}

let sharedAccountsMgr = null;
let sharedMgrStateDir = null;
const sharedMgrRuntime = {
  currentOrigin: '',
  getLiveOrigins: null,
  localApi: null,
  daemonDir: undefined,
  homeDir: undefined,
  isPidAlive: undefined,
  directRequestFn: null
};

function getSharedAccountsManager(opts = {}) {
  const applyRuntimeOpts = (target, src) => {
    if (src.origin && typeof src.origin === 'string') target.currentOrigin = src.origin.trim();
    if (typeof src.getLiveOrigins === 'function') target.getLiveOrigins = src.getLiveOrigins;
    if (src.localApi) target.localApi = src.localApi;
    if (src.daemonDir !== undefined) target.daemonDir = src.daemonDir;
    if (src.homeDir !== undefined) target.homeDir = src.homeDir;
    if (typeof src.isPidAlive === 'function') target.isPidAlive = src.isPidAlive;
    if (typeof src.directRequestFn === 'function') target.directRequestFn = src.directRequestFn;
  };

  const stateDirDiffers = Boolean(opts.stateDir && opts.stateDir !== sharedMgrStateDir);
  if (!sharedAccountsMgr || opts.forceNew || stateDirDiffers) {
    if (!opts.forceNew && opts.stateDir) sharedMgrStateDir = opts.stateDir;
    const localRuntime = opts.forceNew
      ? { currentOrigin: '', getLiveOrigins: null, localApi: null, daemonDir: undefined, homeDir: undefined, isPidAlive: undefined, directRequestFn: null }
      : sharedMgrRuntime;
    applyRuntimeOpts(localRuntime, opts);

    const mgr = createAccountsManager({
      ...opts,
      getHostUserStatus: opts.getHostUserStatus || (async (callOpts = {}) => {
        const localApi = localRuntime.localApi || require('./local-api');
        const directFn = localRuntime.directRequestFn || requestGetUserStatusDirect;
        const candidates = [];
        const seen = new Set();
        const pushCandidate = (origin, csrfToken = '') => {
          if (!origin || typeof origin !== 'string') return;
          const clean = origin.trim();
          if (!clean) return;
          const key = `${clean}|${csrfToken ? 'tok' : 'notok'}`;
          if (seen.has(key)) return;
          seen.add(key);
          candidates.push({ origin: clean, csrfToken });
        };

        let liveOrigins = [];
        if (typeof localRuntime.getLiveOrigins === 'function') {
          try {
            const rawLive = localRuntime.getLiveOrigins();
            if (Array.isArray(rawLive)) liveOrigins = rawLive;
          } catch {}
        }
        const hubBackups = discoverDaemonHubOrigins({
          daemonDir: localRuntime.daemonDir,
          homeDir: localRuntime.homeDir,
          isPidAlive: localRuntime.isPidAlive
        });

        if (callOpts?.force) {
          for (const lo of liveOrigins) pushCandidate(lo);
          if (localRuntime.currentOrigin) pushCandidate(localRuntime.currentOrigin);
          for (const hub of hubBackups) pushCandidate(hub.origin, hub.csrfToken);
        } else {
          if (localRuntime.currentOrigin) pushCandidate(localRuntime.currentOrigin);
          for (const lo of liveOrigins) pushCandidate(lo);
          for (const hub of hubBackups) pushCandidate(hub.origin, hub.csrfToken);
        }

        for (const cand of candidates) {
          try {
            if (cand.csrfToken) {
              try {
                const res = await directFn(cand.origin, cand.csrfToken);
                localRuntime.currentOrigin = cand.origin;
                return res;
              } catch {}
            }
            if (typeof localApi?.connect === 'function') {
              const api = await localApi.connect({ origin: cand.origin });
              if (api?.origin) localRuntime.currentOrigin = api.origin;
              const u = await api.call('GetUserStatus', {});
              return { email: u?.userStatus?.email || '', userStatus: u?.userStatus || null };
            }
          } catch {}
        }
        return null;
      })
    });
    if (!opts.forceNew) sharedAccountsMgr = mgr;
    return mgr;
  }
  applyRuntimeOpts(sharedMgrRuntime, opts);
  return sharedAccountsMgr;
}

async function dispatchAccountsAction(mgr, payload = {}) {
  const act = String(payload?.action || '').trim();
  if (!mgr) return { ok: false, error: '账号管理器尚未初始化' };
  switch (act) {
    case 'overview':
      return mgr.getOverviewState();
    case 'detect_active':
      return { ok: true, active: await mgr.detectCurrentActiveAccount(), overview: mgr.getOverviewState() };
    case 'import_current':
      return { ...(await mgr.importFromCurrentClient()), overview: mgr.getOverviewState() };
    case 'preview_tools':
      return mgr.listAntigravityToolsAccounts();
    case 'import_tools':
      return { ...mgr.importFromAntigravityTools(payload.emails || null), overview: mgr.getOverviewState() };
    case 'oauth_login':
      return { ...(await mgr.startOAuthLogin()), overview: mgr.getOverviewState() };
    case 'remove':
      return { ...mgr.removeAccount(payload.email), overview: mgr.getOverviewState() };
    case 'refresh_quota': {
      const targetEmail = payload.email ? normalizeEmail(payload.email) : '';
      if (targetEmail) {
        const res = await mgr.refreshAccountQuota(targetEmail);
        return {
          ...res,
          ...(res.ok ? { message: `已刷新 ${targetEmail} 额度` } : {}),
          overview: mgr.getOverviewState()
        };
      }
      const st = mgr.getOverviewState();
      const results = [];
      let successCount = 0;
      let failCount = 0;
      let firstError = '';
      for (const acc of st.accounts) {
        if (!acc.hasRefreshToken) continue;
        const r = await mgr.refreshAccountQuota(acc.email);
        results.push({ email: acc.email, ...r });
        if (r.ok) successCount++;
        else {
          failCount++;
          if (!firstError) firstError = r.error || '刷新失败';
        }
      }
      if (failCount > 0) {
        return {
          ok: false,
          partialOk: successCount > 0,
          successCount,
          failCount,
          error: `额度刷新部分或全部失败（成功 ${successCount} / 失败 ${failCount}）：${firstError}`,
          results,
          overview: mgr.getOverviewState()
        };
      }
      return {
        ok: true,
        successCount,
        failCount: 0,
        message: successCount > 0 ? `已刷新 ${successCount} 个账号额度` : '当前无可刷新账号',
        results,
        overview: mgr.getOverviewState()
      };
    }
    case 'switch':
      return {
        ...(await mgr.switchActiveAccount(payload.email, {
          ...(payload.verifyTimeoutMs != null ? { verifyTimeoutMs: payload.verifyTimeoutMs } : {})
        })),
        overview: mgr.getOverviewState()
      };
    default:
      return { ok: false, error: `未知账号操作: ${act}` };
  }
}

module.exports = {
  OFFICIAL_OAUTH_CLIENT_PAIRS,
  ANTIGRAVITY_OAUTH_SCOPES,
  CLOUDCODE_DAILY_URL,
  CLOUDCODE_PROD_URL,
  DEFAULT_SWITCH_VERIFY_TIMEOUT_MS,
  detectLanguageServerBinary,
  restartLanguageServersAsync,
  resolveAntigravityOAuthConfig,
  resolveAllAntigravityOAuthConfigs,
  discoverDaemonHubOrigins,
  requestGetUserStatusDirect,
  fetchActiveHostQuotaSnapshot,
  normalizeEmail,
  buildAccountScopeKey,
  maskEmail,
  redactAccountDiagnosticEntry,
  buildUnifiedOAuthTokenTopicBase64,
  parseUnifiedOAuthTokenTopicBase64,
  buildUnifiedUserStatusTopicBase64,
  parseUnifiedUserStatusTopicBase64,
  createDefaultSystemCredentialStore,
  createAccountsManager,
  getSharedAccountsManager,
  dispatchAccountsAction,
  fetchAccountQuotaViaCloudCode
};
