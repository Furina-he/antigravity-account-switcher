'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

process.env.AG_METER_TEST_MODE = '1';

const rootDir = path.resolve(__dirname, '..');
const { builtinAsar } = require('../asar-engine');
const {
  getModelPoolKey,
  getSharedQuotaGroupKey,
  parseQuotaFraction,
  parseUserPlanStatus,
  buildModelQuotaSnapshot
} = require('../meter-core');
const {
  buildUnifiedOAuthTokenTopicBase64,
  parseUnifiedOAuthTokenTopicBase64,
  buildUnifiedUserStatusTopicBase64,
  parseUnifiedUserStatusTopicBase64,
  createAccountsManager,
  dispatchAccountsAction
} = require('../meter-accounts');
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
} = require('../modular-installer');
const {
  loadModulesConfig,
  saveModulesConfig,
  inspectDiskModules,
  invalidateDiskModulesCache
} = require('../modules-config');
const { install, RUNTIME_ADDITIONS, LEGACY_FILES_TO_REMOVE } = require('../install');
const { restore } = require('../restore');
const { registerMeterIpcHandlers } = require('../meter-main');
const {
  isAllowedDownloadUrl,
  readGitHeadSha,
  extractZipBufferToDir,
  getMaintenanceStatus,
  prepareStandaloneRestoreRunner,
  scheduleDeferredMaintenance
} = require('../meter-maintenance');
const { requestWithProxyTunnel } = require('../meter-proxy');
const {
  WINDOWS_TASK_NAME,
  MACOS_AGENT_LABEL,
  buildWindowsSilentVbs,
  buildWindowsTaskXml,
  buildMacOsLaunchAgentPlist,
  getGuardPaths,
  getGuardStatus,
  enableAutoGuard,
  disableAutoGuard,
  runGuardOnce,
  runPostQuitWatch,
  relaunchFreshUpdatedHostIfNeeded,
  spawnPostQuitGuardWatcher
} = require('../meter-guard');
const { parseCliArgs } = require('../cli');
const { createLiveRequestHandler } = require('../live-host');

function makeTempDir(prefix = 'ag-switcher-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function shaBuf(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function makeCleanHostUtils(loaderKind = 'v234') {
  const loadLine = loaderKind === 'legacy'
    ? '    void win.loadURL(url);'
    : '    void loadHubWindowUrl(win, url, { skipBootstrapMint: true });';
  return [
    '"use strict";',
    'const constants_1 = { WINDOW_ORIGIN: "https://127.0.0.1" };',
    'function setupNodeWrapper(env) {',
    '    return env;',
    '}',
    'function createWindow(url, storageManager, options) {',
    '    const opts = {',
    "        titleBarStyle: 'hidden',",
    '        width: 1200',
    '    };',
    '    const win = { loadURL() {}, opts };',
    loadLine,
    '    return win;',
    '}',
    'function focusExisting(wins, port) {',
    '    if (wins.length) { wins[0].focus(); return; }',
    '    createWindow(`${constants_1.WINDOW_ORIGIN}:${port}/`);',
    '}',
    'module.exports = { setupNodeWrapper, createWindow, focusExisting };',
    ''
  ].join('\n');
}

function makeCleanHostPreload() {
  return [
    '"use strict";',
    'const electron_1 = require("electron");',
    'electron_1.contextBridge.exposeInMainWorld("hostAPI", { ping: () => "pong" });',
    ''
  ].join('\n');
}

async function createMockHostAsar(dir, opts = {}) {
  const src = path.join(dir, 'asar-src');
  fs.mkdirSync(path.join(src, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name: 'antigravity', version: opts.version || '2.34.1' }, null, 2));
  fs.writeFileSync(path.join(src, 'dist', 'utils.js'), opts.utils || makeCleanHostUtils(opts.loaderKind));
  fs.writeFileSync(path.join(src, 'dist', 'preload.js'), opts.preload || makeCleanHostPreload());
  fs.writeFileSync(path.join(src, 'dist', 'untouched.js'), 'exports.ok = 42;\n');
  if (opts.extraFiles) {
    for (const [rel, content] of Object.entries(opts.extraFiles)) {
      const p = path.join(src, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content);
    }
  }
  const asarPath = path.join(dir, 'app.asar');
  await builtinAsar.createPackage(src, asarPath);
  return asarPath;
}

describe('meter-core quota & plan parsing', () => {
  it('maps models to core shared quota groups', () => {
    assert.equal(getModelPoolKey('Gemini 4 Neon (XHigh)'), 'gemini-4-neon');
    assert.equal(getSharedQuotaGroupKey('Gemini 4 Hydrogen (High)'), 'shared_gemini_main');
    assert.equal(getSharedQuotaGroupKey('Gemini 3.8 Flash'), 'shared_gemini_main');
    assert.equal(getSharedQuotaGroupKey('Claude Opus 5.5'), 'shared_3p_pool');
    assert.equal(getSharedQuotaGroupKey('Gemini 4 Argon'), 'shared_gemini_argon');
    assert.equal(getSharedQuotaGroupKey('Gemini 4 Carbon'), 'shared_gemini_carbon');
  });

  it('parses fractions and proto3 zero-with-resetTime accurately', () => {
    assert.equal(parseQuotaFraction({ remainingFraction: 0.42 }).fraction, 0.42);
    assert.equal(parseQuotaFraction({ remainingFraction: 0 }).isExhausted, true);
    const protoZero = parseQuotaFraction({ resetTime: '2026-12-07T00:00:00Z' }, { schemaKind: 'codeium_quota_info' });
    assert.equal(protoZero.fraction, 0);
    assert.equal(protoZero.isExhausted, true);
    const unknownBucket = parseQuotaFraction({ resetTime: '2026-12-07T00:00:00Z' }, { schemaKind: 'quota_summary_bucket' });
    assert.equal(unknownBucket.fraction, null);
  });

  it('builds multi-pool snapshot with tighter primary bucket and filters non-core models', () => {
    const nowMs = Date.parse('2026-12-06T12:00:00Z');
    const snap = buildModelQuotaSnapshot({
      nowMs,
      userStatusRes: {
        userStatus: {
          email: 'alice@example.com',
          userTier: { id: 'g1-pro-tier', name: 'Google AI Pro' },
          cascadeModelConfigData: {
            clientModelConfigs: [
              { modelId: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)', quotaInfo: { remainingFraction: 0.6 } },
              { modelId: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', quotaInfo: { remainingFraction: 0.15 } },
              { modelId: 'gemini-4-carbon', label: 'Gemini 4 Carbon', allowedTiers: ['g1-ultra-tier'] },
              { modelId: 'chat_1234', label: 'Internal Chat', quotaInfo: { remainingFraction: 0.5 } },
              { modelId: 'tab_autocomplete', label: 'Tab Model', quotaInfo: { remainingFraction: 0.5 } }
            ]
          }
        }
      },
      quotaSummaryRes: {
        groups: [
          {
            groupId: 'gemini-main',
            displayName: 'Gemini 4 Hydrogen / Flash',
            buckets: [
              { bucketId: 'b-5h', window: '5h', remainingFraction: 0.2, resetTime: '2026-12-06T15:00:00Z' },
              { bucketId: 'b-7d', window: 'weekly', remainingFraction: 0.75, resetTime: '2026-12-10T12:00:00Z' }
            ]
          }
        ]
      }
    });

    assert.equal(snap.planTierName, 'Google AI Pro');
    assert.equal(snap.pools.length, 3);
    const main = snap.pools.find(p => p.poolKey === 'shared_gemini_main');
    assert.equal(main.remainingFraction, 0.2);
    assert.equal(main.primaryBucket.windowShort, '5h');
    assert.equal(main.status, 'low');
    const carbon = snap.pools.find(p => p.poolKey === 'shared_gemini_carbon');
    assert.equal(carbon.noPermission, true);
    assert.equal(parseUserPlanStatus({ userTier: { name: 'Google AI Ultra 5x' } }).tierKey, 'ultra');
  });
});

describe('meter-accounts CRUD, legacy migration, switch & rollback', () => {
  it('round-trips unified state sync protobuf topics', () => {
    const tokB64 = buildUnifiedOAuthTokenTopicBase64({
      accessToken: 'ya29.test-access',
      refreshToken: '1//test-refresh',
      expirySeconds: 1800000000,
      idToken: 'id.jwt.token'
    });
    const parsedTok = parseUnifiedOAuthTokenTopicBase64(tokB64);
    assert.equal(parsedTok.accessToken, 'ya29.test-access');
    assert.equal(parsedTok.refreshToken, '1//test-refresh');
    assert.equal(parsedTok.expirySeconds, 1800000000);
    assert.equal(parsedTok.idToken, 'id.jwt.token');

    const userB64 = buildUnifiedUserStatusTopicBase64({ email: 'Bob@Example.com', name: 'Bob' });
    const parsedUser = parseUnifiedUserStatusTopicBase64(userB64);
    assert.equal(parsedUser.email, 'bob@example.com');
    assert.equal(parsedUser.name, 'Bob');
  });

  it('loads legacy 0.8.x accounts_v1.json, heals false invalid_client, and hides raw tokens in overview', () => {
    const dir = makeTempDir();
    try {
      const legacy = {
        version: 1,
        activeAccountEmail: 'a@example.com',
        accounts: {
          'a@example.com': {
            email: 'a@example.com',
            name: 'Alice',
            credential: { accessToken: 'secret-access', refreshToken: 'secret-refresh', expiresAt: '2099-01-01T00:00:00Z' },
            authInvalid: true,
            authError: 'HTTP 401: The provided client secret is invalid'
          }
        },
        autoSwitch: { enabled: true, thresholdPct: 15 },
        autoSwitchStatus: { lastResult: { ok: false, error: 'old failure', rolledBack: true } },
        keepalive: { enabled: false },
        quotaIntervals: [{ id: 'old' }]
      };
      fs.writeFileSync(path.join(dir, 'accounts_v1.json'), JSON.stringify(legacy, null, 2));
      const mgr = createAccountsManager({ stateDir: dir, homeDir: dir });
      const ov = mgr.getOverviewState();
      assert.equal(ov.accounts.length, 1);
      assert.equal(ov.accounts[0].email, 'a@example.com');
      assert.equal(ov.accounts[0].authInvalid, false);
      assert.equal(ov.accounts[0].hasRefreshToken, true);
      assert.equal(ov.accounts[0].credential, undefined);
      assert.equal(ov.autoSwitchStatus?.lastResult?.error, 'old failure');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('switches accounts with verification and rolls back on verification mismatch', async () => {
    const dir = makeTempDir();
    try {
      let currentCred = { email: 'a@example.com', token: 'tok-a' };
      let lsRestartCount = 0;
      let observedHostEmail = 'a@example.com';

      const mockCredStore = {
        getPaths: () => ({ desktopDbPath: '', googleAccountsPath: '', oauthCredsPath: '' }),
        readWindowsSystemCredential: () => ({
          id_token_email: currentCred.email,
          token: { access_token: currentCred.token, refresh_token: 'ref-a', expiry: '2099-01-01T00:00:00Z' }
        }),
        readMacKeychainCredential: () => null,
        readLinuxSecretCredential: () => null,
        captureSnapshot: () => ({ ...currentCred }),
        applyCredential: ({ email, accessToken }) => {
          currentCred = { email, token: accessToken };
          return { ok: true };
        },
        restoreSnapshot: (snap) => {
          currentCred = { ...snap };
          return { ok: true };
        }
      };

      const mgr = createAccountsManager({
        stateDir: dir,
        homeDir: dir,
        credentialStore: mockCredStore,
        restartLanguageServers: async () => { lsRestartCount++; return { ok: true, killed: ['language_server.exe'] }; },
        getHostUserStatus: async () => ({ email: observedHostEmail })
      });

      mgr.addAccountWithCredential({ email: 'a@example.com', accessToken: 'tok-a', refreshToken: 'ref-a', expiresAt: '2099-01-01T00:00:00Z' });
      mgr.addAccountWithCredential({ email: 'b@example.com', accessToken: 'tok-b', refreshToken: 'ref-b', expiresAt: '2099-01-01T00:00:00Z' });
      const st = mgr.loadStore();
      st.activeAccountEmail = 'a@example.com';
      mgr.saveStore(st);

      // 1. Mismatch -> auto rollback
      const failRes = await mgr.switchActiveAccount('b@example.com', { verifyTimeoutMs: 120 });
      assert.equal(failRes.ok, false);
      assert.equal(failRes.rolledBack, true);
      assert.equal(currentCred.email, 'a@example.com');
      assert.equal(mgr.getOverviewState().activeAccountEmail, 'a@example.com');

      // 2. Host returns new email -> verified success, and pre-switch local quota snapshot is recorded for outgoing account
      observedHostEmail = 'b@example.com';
      const okRes = await dispatchAccountsAction(mgr, { action: 'switch', email: 'b@example.com', verifyTimeoutMs: 600 }, {
        fetchActiveHostSnapshot: async () => ({
          ok: true,
          email: 'a@example.com',
          fetchedAtMs: Date.now(),
          snapshot: {
            pools: [{
              poolKey: 'shared_gemini_main',
              title: 'Gemini',
              remainingFraction: 0.25,
              percentText: '25%',
              buckets: [
                { windowKey: '5h', windowShort: '5h', remainingFraction: 0.25, percentText: '25%' },
                { windowKey: 'weekly', windowShort: '7d', remainingFraction: 0.72, percentText: '72%' }
              ]
            }]
          }
        })
      });
      assert.equal(okRes.ok, true);
      assert.equal(okRes.verifiedEffective, true);
      assert.equal(currentCred.email, 'b@example.com');
      assert.equal(okRes.overview.activeAccountEmail, 'b@example.com');
      const outgoingAcc = okRes.overview.accounts.find(a => a.email === 'a@example.com');
      assert.equal(outgoingAcc?.quotaSnapshot?.pools?.[0]?.remainingFraction, 0.25, 'outgoing account quota must be saved before switching away');
      assert.equal(lsRestartCount, 2);

      // 2b. Pre-switch snapshot fetch error never blocks switching back
      observedHostEmail = 'a@example.com';
      const backRes = await dispatchAccountsAction(mgr, { action: 'switch', email: 'a@example.com', verifyTimeoutMs: 600 }, {
        fetchActiveHostSnapshot: async () => { throw new Error('local host unreachable'); }
      });
      assert.equal(backRes.ok, true);
      assert.equal(backRes.verifiedEffective, true);
      assert.equal(currentCred.email, 'a@example.com');

      // 2c. Toggle hiddenInQuickSwitch preserves credentials & persists in accounts_v1.json
      const hideRes = await dispatchAccountsAction(mgr, { action: 'set_quick_switch_hidden', email: 'b@example.com', hidden: true });
      assert.equal(hideRes.ok, true);
      assert.equal(hideRes.hiddenInQuickSwitch, true);
      assert.equal(hideRes.overview.accounts.find(a => a.email === 'b@example.com')?.hiddenInQuickSwitch, true);
      assert.equal(hideRes.overview.accounts.find(a => a.email === 'b@example.com')?.hasRefreshToken, true);
      const showRes = await dispatchAccountsAction(mgr, { action: 'set_quick_switch_hidden', email: 'b@example.com', hidden: false });
      assert.equal(showRes.ok, true);
      assert.equal(showRes.overview.accounts.find(a => a.email === 'b@example.com')?.hiddenInQuickSwitch, false);

      // 2d. import_current opportunistically records active host local quota snapshot
      const impRes = await dispatchAccountsAction(mgr, { action: 'import_current' }, {
        fetchActiveHostSnapshot: async () => ({
          ok: true,
          email: 'a@example.com',
          fetchedAtMs: Date.now(),
          snapshot: {
            pools: [{
              poolKey: 'shared_gemini_main',
              title: 'Gemini',
              remainingFraction: 0.91,
              percentText: '91%',
              buckets: [
                { windowKey: '5h', windowShort: '5h', remainingFraction: 0.91, percentText: '91%' }
              ]
            }]
          }
        })
      });
      assert.equal(impRes.ok, true);
      assert.equal(impRes.overview.accounts.find(a => a.email === 'a@example.com')?.quotaSnapshot?.pools?.[0]?.remainingFraction, 0.91);

      // 3. Remove account
      const rmRes = await dispatchAccountsAction(mgr, { action: 'remove', email: 'b@example.com' });
      assert.equal(rmRes.ok, true);
      assert.equal(rmRes.overview.accounts.length, 1);

      // 4. Removed legacy actions are rejected
      const badAct = await dispatchAccountsAction(mgr, { action: 'update_auto_switch' });
      assert.equal(badAct.ok, false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes quota via CloudCode API with fallback and updates tierName', async () => {
    const dir = makeTempDir();
    try {
      const mockFetch = async (url) => {
        if (url.startsWith('https://daily-cloudcode-pa.googleapis.com/')) {
          return { ok: false, status: 503, text: async () => 'unavailable' };
        }
        if (url.includes(':loadCodeAssist')) {
          return { ok: true, status: 200, text: async () => JSON.stringify({ cloudaicompanionProject: 'proj-1', paidTier: { id: 'g1-pro-tier' } }) };
        }
        if (url.includes(':fetchAvailableModels')) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
              models: {
                'gemini-4-hydrogen': { displayName: 'Gemini 4 Hydrogen', quotaInfo: { remainingFraction: 0.85 } }
              }
            })
          };
        }
        if (url.includes(':retrieveUserQuotaSummary')) {
          return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
              groups: [{ groupId: 'g-main', displayName: 'Hydrogen', buckets: [{ window: '5h', remainingFraction: 0.85 }] }]
            })
          };
        }
        return { ok: false, status: 404, text: async () => 'not found' };
      };

      const mgr = createAccountsManager({ stateDir: dir, homeDir: dir, fetch: mockFetch });
      mgr.addAccountWithCredential({ email: 'c@example.com', accessToken: 'tok-c', refreshToken: 'ref-c', expiresAt: '2099-01-01T00:00:00Z' });
      // Default fail-closed: backup account direct Google API query requires explicit opt-in
      const blocked = await mgr.refreshAccountQuota('c@example.com');
      assert.equal(blocked.ok, false);
      const res = await mgr.refreshAccountQuota('c@example.com', { directBackupAccountQuotaQueryEnabled: true });
      assert.equal(res.ok, true);
      assert.match(String(res.account.tierName || ''), /pro/i);
      assert.equal(res.account.quotaSnapshot.pools[0].percentText, '85%');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports accounts from ~/.antigravity_tools/accounts.json and re-imports previously removed accounts on explicit Tools import', async () => {
    const dir = makeTempDir();
    try {
      const toolsDir = path.join(dir, '.antigravity_tools', 'accounts');
      fs.mkdirSync(toolsDir, { recursive: true });
      fs.writeFileSync(path.join(dir, '.antigravity_tools', 'accounts.json'), JSON.stringify({
        accounts: [
          { id: 'u1', email: 'tools1@example.com', name: 'Tools User 1' },
          { id: 'u2', email: 'tools2@example.com', name: 'Tools User 2' }
        ]
      }));
      fs.writeFileSync(path.join(toolsDir, 'u1.json'), JSON.stringify({
        token: { refresh_token: '1//tools-ref-1', access_token: 'ya29.tools-1' }
      }));
      fs.writeFileSync(path.join(toolsDir, 'u2.json'), JSON.stringify({
        token: { refresh_token: '1//tools-ref-2', access_token: 'ya29.tools-2' }
      }));

      const stateDir = path.join(dir, 'state');
      const mgr = createAccountsManager({ stateDir, homeDir: dir });
      const preview = mgr.listAntigravityToolsAccounts();
      assert.equal(preview.available, true);
      assert.equal(preview.count, 2);

      const imp1 = mgr.importFromAntigravityTools();
      assert.equal(imp1.ok, true);
      assert.equal(imp1.importedCount, 2);
      assert.equal(mgr.getOverviewState().accounts.length, 2);

      // Remove one account -> deletion tombstone prevents passive resurrection
      const rm = mgr.removeAccount('tools2@example.com');
      assert.equal(rm.ok, true);
      assert.equal(mgr.getOverviewState().accounts.length, 1);
      assert.equal(
        mgr.syncActiveHostQuotaSnapshot({ snapshot: { pools: [] }, fetchedAtMs: Date.now() }, 'tools2@example.com'),
        null
      );
      assert.equal(mgr.getOverviewState().accounts.length, 1);

      // Explicit UI 「导入 Tools」 action (no emails filter) must clear tombstone and restore the removed account
      const imp2 = await dispatchAccountsAction(mgr, { action: 'import_tools' });
      assert.equal(imp2.ok, true);
      assert.equal(imp2.importedCount, 2);
      assert.equal(imp2.overview.accounts.length, 2);
      assert.deepEqual(
        imp2.overview.accounts.map(a => a.email).sort(),
        ['tools1@example.com', 'tools2@example.com']
      );

      // Verify restored account persists across fresh manager reload
      const mgrReload = createAccountsManager({ stateDir, homeDir: dir });
      assert.equal(mgrReload.getOverviewState().accounts.length, 2);

      // Verify dismiss_error clears stale lastQuotaError
      const rawSt = mgrReload.loadStore();
      rawSt.accounts['tools1@example.com'].lastQuotaError = 'HTTP 503';
      mgrReload.saveStore(rawSt);
      assert.equal(mgrReload.getOverviewState().accounts.find(a => a.email === 'tools1@example.com').lastQuotaError, 'HTTP 503');
      const dismissed = await dispatchAccountsAction(mgrReload, { action: 'dismiss_error', email: 'tools1@example.com' });
      assert.equal(dismissed.ok, true);
      assert.equal(dismissed.overview.accounts.find(a => a.email === 'tools1@example.com').lastQuotaError, null);

      // Re-importing Tools to add a new account must NEVER wipe existing authInvalid / suspended / lastQuotaError
      // on older accounts with unchanged refresh tokens, AND must honor Tools' disabled/invalid_grant & validation_blocked flags
      const stBeforeNew = mgrReload.loadStore();
      stBeforeNew.accounts['tools1@example.com'].authInvalid = true;
      stBeforeNew.accounts['tools1@example.com'].authError = '本地已检测到凭据失效';
      stBeforeNew.accounts['tools1@example.com'].lastQuotaError = 'HTTP 403';
      stBeforeNew.accounts['tools2@example.com'].hiddenInQuickSwitch = true;
      mgrReload.saveStore(stBeforeNew);

      fs.writeFileSync(path.join(dir, '.antigravity_tools', 'accounts.json'), JSON.stringify({
        accounts: [
          { id: 'u1', email: 'tools1@example.com', name: 'Tools User 1' },
          { id: 'u2', email: 'tools2@example.com', name: 'Tools User 2', disabled: true, disabled_reason: 'invalid_grant: Refresh failed' },
          { id: 'u3', email: 'tools3@example.com', name: 'New Healthy User' },
          { id: 'u4', email: 'tools4@example.com', name: 'Blocked User', validation_blocked: true }
        ]
      }));
      fs.writeFileSync(path.join(toolsDir, 'u2.json'), JSON.stringify({
        disabled: true,
        disabled_reason: 'invalid_grant: Refresh failed for all OAuth clients',
        token: { refresh_token: '1//tools-ref-2', access_token: 'ya29.tools-2' }
      }));
      fs.writeFileSync(path.join(toolsDir, 'u3.json'), JSON.stringify({
        token: { refresh_token: '1//tools-ref-3', access_token: 'ya29.tools-3' }
      }));
      fs.writeFileSync(path.join(toolsDir, 'u4.json'), JSON.stringify({
        validation_blocked: true,
        token: { refresh_token: '1//tools-ref-4', access_token: 'ya29.tools-4' }
      }));

      const imp3 = await dispatchAccountsAction(mgrReload, { action: 'import_tools' });
      assert.equal(imp3.ok, true);
      const acc1 = imp3.overview.accounts.find(a => a.email === 'tools1@example.com');
      const acc2 = imp3.overview.accounts.find(a => a.email === 'tools2@example.com');
      const acc3 = imp3.overview.accounts.find(a => a.email === 'tools3@example.com');
      const acc4 = imp3.overview.accounts.find(a => a.email === 'tools4@example.com');
      assert.equal(acc1.authInvalid, true, 'unchanged token must preserve local authInvalid flag');
      assert.equal(acc1.authError, '本地已检测到凭据失效');
      assert.equal(acc1.lastQuotaError, 'HTTP 403', 're-import without newer snapshot must not wipe lastQuotaError');
      assert.equal(acc2.authInvalid, true, 'Tools disabled+invalid_grant must mark authInvalid');
      assert.equal(acc2.hiddenInQuickSwitch, true, 'manual hiddenInQuickSwitch must be preserved');
      assert.match(String(acc2.authError || ''), /invalid_grant/);
      assert.equal(acc3.authInvalid, false, 'brand-new healthy account imports as valid');
      assert.equal(acc4.suspended, true, 'Tools validation_blocked must mark suspended');

      // When user genuinely re-logs in Tools with a NEW refresh_token & disabled=false, authInvalid clears cleanly
      fs.writeFileSync(path.join(toolsDir, 'u1.json'), JSON.stringify({
        disabled: false,
        token: { refresh_token: '1//tools-ref-1-reauthed', access_token: 'ya29.tools-1-new' }
      }));
      const imp4 = await dispatchAccountsAction(mgrReload, { action: 'import_tools' });
      assert.equal(imp4.overview.accounts.find(a => a.email === 'tools1@example.com').authInvalid, false);
      assert.equal(imp4.overview.accounts.find(a => a.email === 'tools2@example.com').authInvalid, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('modular-installer & ASAR install/upgrade/restore round-trip', () => {
  it('generates zero unwanted host mutations in utils/preload and strips legacy 0.8.x hooks', () => {
    const meterUtils = generateMeterUtilsCode();
    assert.equal(meterUtils.menuBarOption, undefined);
    assert.equal(meterUtils.storageFallback, undefined);

    const preloadInject = generateMeterPreloadCode();
    assert.equal(preloadInject.includes('__JETSKI_LS_CLIENT_DECORATOR__'), false);
    assert.equal(preloadInject.includes('sendUserCascadeMessage'), false);
    assert.equal(preloadInject.includes('getAccountsOverview'), true);
    assert.equal(preloadInject.includes('launchCli'), false);
    assert.equal(preloadInject.includes('applyContextUnlock'), false);

    const legacyUtils = [
      generateProxyUtilsCode({ enabled: false }),
      '"use strict";',
      'try { require("./meter-main").ensureProxyEnvironment(process.env); } catch {}',
      'const constants_1 = { WINDOW_ORIGIN: "https://127.0.0.1" };',
      'function setupNodeWrapper(env) {',
      '    try { require("./meter-main").ensureProxyEnvironment(env); } catch {}',
      '    return env;',
      '}',
      'function createWindow(url, storageManager, options) {',
      '    if (storageManager) globalThis.__agDefaultStorageManager = storageManager; else if (globalThis.__agDefaultStorageManager) storageManager = globalThis.__agDefaultStorageManager;',
      '    const opts = {',
      "        titleBarStyle: 'hidden',",
      '        autoHideMenuBar: true,',
      '        width: 1200',
      '    };',
      TAGS.METER_UTILS_START,
      '    require("./meter-main").installContextMeter(win);',
      TAGS.METER_UTILS_END,
      '    void loadHubWindowUrl(win, url);',
      '}',
      'function focusExisting(wins, port) {',
      '    wins[0].focus();',
      '        try { require("./meter-main").installContextMeter(wins[0]); require("./meter-main").ensureMeterInjected(wins[0], { force: true }); } catch {}',
      '    const _mWin = createWindow(`${constants_1.WINDOW_ORIGIN}:${port}/`);',
      '        try { require("./meter-main").installContextMeter(_mWin); require("./meter-main").ensureMeterInjected(_mWin, { force: true }); } catch {}',
      '}'
    ].join('\n');

    const cleaned = cleanUtilsSource(legacyUtils);
    assert.equal(verifyCleanStructure(cleaned), true);
    assert.equal(cleaned.includes('autoHideMenuBar'), false);
    assert.equal(cleaned.includes('__agDefaultStorageManager'), false);
    assert.equal(cleaned.includes('installContextMeter'), false);
    assert.equal(cleaned.includes('Proxy NoTun'), false);
    assert.equal(cleaned.includes('ensureProxyEnvironment'), false);

    const legacyPreload = makeCleanHostPreload()
      + `\n${TAGS.METER_PRELOAD_START}\nwindow.__JETSKI_LS_CLIENT_DECORATOR__ = () => {};\n${TAGS.METER_PRELOAD_END}\n`
      + generateChinesePreloadCode('{"exact":{}}', 'function createI18nEngine(){}');
    const cleanedPreload = cleanPreloadSource(legacyPreload);
    assert.equal(validateSyntax(cleanedPreload, 'dist/preload.js'), true);
    assert.equal(cleanedPreload.includes('__JETSKI_LS_CLIENT_DECORATOR__'), false);
    assert.equal(cleanedPreload.includes('__AGY_I18N_DATA__'), false);
    assert.equal(cleanedPreload.includes('hostAPI'), true);

    // Also verifies legacy win.loadURL anchor compatibility
    const injectedLegacy = injectWindowLoadHook(makeCleanHostUtils('legacy'), meterUtils.windowLoadHook);
    assert.equal(injectedLegacy.includes('installContextMeter(win)'), true);
  });

  it('installs cleanly, restores exact original SHA-256, and upgrades/removes legacy 0.8.x files in-place', async () => {
    const dir = makeTempDir();
    const prevStateEnv = process.env.AG_METER_STATE_DIR;
    process.env.AG_METER_STATE_DIR = path.join(dir, 'state');
    invalidateDiskModulesCache();
    try {
      const asarPath = await createMockHostAsar(dir);
      const origSha = shaBuf(fs.readFileSync(asarPath));

      const manifest = await install({ path: asarPath, skipHotInject: true });
      assert.equal(manifest.originalFilesVerified, 2); // package.json + dist/untouched.js
      const disk = inspectDiskModules(asarPath, { forceRefresh: true });
      assert.equal(disk.meterReady, true);
      assert.equal(disk.chineseReady, true);
      assert.equal(disk.proxyReady, true);

      const patchedUtils = builtinAsar.extractFile(asarPath, 'dist/utils.js').toString('utf8');
      const patchedPreload = builtinAsar.extractFile(asarPath, 'dist/preload.js').toString('utf8');
      assert.equal(patchedUtils.includes('autoHideMenuBar'), false);
      assert.equal(patchedUtils.includes('__agDefaultStorageManager'), false);
      assert.equal(patchedPreload.includes('__JETSKI_LS_CLIENT_DECORATOR__'), false);
      assert.equal(patchedPreload.includes('brand-title-changed'), false);

      const entries = new Set(builtinAsar.listPackage(asarPath).map(e => e.replace(/\\/g, '/')));
      for (const f of RUNTIME_ADDITIONS) {
        assert.equal(entries.has(`/dist/${f}`), true, `missing /dist/${f}`);
      }
      for (const old of LEGACY_FILES_TO_REMOVE) {
        assert.equal(entries.has(`/dist/${old}`), false, `unexpected legacy /dist/${old}`);
      }

      // Restore exact original backup
      const resRestore = await restore({ path: asarPath });
      assert.equal(resRestore.inPlaceCleaned, false);
      assert.equal(shaBuf(fs.readFileSync(asarPath)), origSha);

      // Re-install over simulated legacy 0.8.10 patched ASAR and verify legacy files are deleted
      const legacyDir = makeTempDir();
      try {
        const legacyAsar = await createMockHostAsar(legacyDir, {
          utils: makeCleanHostUtils('v234')
            .replace("titleBarStyle: 'hidden',", "titleBarStyle: 'hidden',\n        autoHideMenuBar: true,")
            .replace('    void loadHubWindowUrl', `${TAGS.METER_UTILS_START}\n    require("./meter-main").installContextMeter(win);\n${TAGS.METER_UTILS_END}\n    void loadHubWindowUrl`),
          extraFiles: {
            'dist/meter-enhance.js': '// old',
            'dist/meter-context-unlock.js': '// old',
            'dist/meter-cli-launcher.js': '// old',
            'dist/meter-cli-monitor.js': '// old',
            'dist/attachment_scan.py': '# old'
          }
        });
        await install({ path: legacyAsar, force: true, skipHotInject: true });
        const upgEntries = new Set(builtinAsar.listPackage(legacyAsar).map(e => e.replace(/\\/g, '/')));
        assert.equal(upgEntries.has('/dist/meter-enhance.js'), false);
        assert.equal(upgEntries.has('/dist/meter-context-unlock.js'), false);
        assert.equal(upgEntries.has('/dist/meter-cli-monitor.js'), false);
        assert.equal(upgEntries.has('/dist/attachment_scan.py'), false);
        const upgUtils = builtinAsar.extractFile(legacyAsar, 'dist/utils.js').toString('utf8');
        assert.equal(upgUtils.includes('autoHideMenuBar'), false);

        // In-place surgical restore removes all plugin files and hooks
        const inPlaceRes = await restore({ path: legacyAsar, inPlace: true });
        assert.equal(inPlaceRes.inPlaceCleaned, true);
        const cleanEntries = new Set(builtinAsar.listPackage(legacyAsar).map(e => e.replace(/\\/g, '/')));
        assert.equal(cleanEntries.has('/dist/meter-main.js'), false);
        assert.equal(cleanEntries.has('/dist/meter-accounts.js'), false);
        assert.equal(cleanEntries.has('/dist/i18n/zh-CN.json'), false);
        assert.equal(cleanEntries.has('/dist/untouched.js'), true);
      } finally {
        fs.rmSync(legacyDir, { recursive: true, force: true });
      }
    } finally {
      if (prevStateEnv === undefined) delete process.env.AG_METER_STATE_DIR;
      else process.env.AG_METER_STATE_DIR = prevStateEnv;
      invalidateDiskModulesCache();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('modules-config, IPC security, i18n runtime, CLI, and renderer constraints', () => {
  it('loads legacy modules.json cleanly without brandTitle or enhance corruption', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, 'modules.json'), JSON.stringify({
        schemaVersion: '0.8.8',
        modules: {
          meter: { enabled: true },
          chinese: { enabled: true, language: 'zh-CN', brandTitle: 'translated' },
          proxy: { enabled: true, proxyUrl: 'http://127.0.0.1:7897' },
          enhance: { promptTier: 3, chineseTitle: true }
        }
      }));
      const cfg = loadModulesConfig({ stateDir: dir });
      assert.equal(cfg.__configCorrupted, undefined);
      assert.equal(cfg.modules.chinese.enabled, true);
      assert.equal(cfg.modules.chinese.brandTitle, undefined);
      assert.equal(cfg.modules.proxy.enabled, true);
      saveModulesConfig(cfg, { stateDir: dir });
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces loopback-only mainFrame sender on meter-main IPC handlers and keeps zero tray/menubar hacks', async () => {
    const mainSrc = fs.readFileSync(path.join(rootDir, 'meter-main.js'), 'utf8');
    assert.equal(mainSrc.includes('autoHideMenuBar'), false);
    assert.equal(mainSrc.includes('setMenuBarVisibility'), false);
    assert.equal(mainSrc.includes('setTitleBarOverlay'), false);
    assert.equal(mainSrc.includes("win.on('close'"), false);
    assert.equal(mainSrc.includes('win.on?.(\'close\''), false);

    const handlers = new Map();
    const syncListeners = new Map();
    registerMeterIpcHandlers({
      handle: (ch, fn) => handlers.set(ch, fn),
      on: (ch, fn) => syncListeners.set(ch, fn)
    });
    assert.deepEqual(Array.from(handlers.keys()).sort(), [
      'context-meter:accounts-action',
      'context-meter:accounts-overview',
      'context-meter:get-quota',
      'context-meter:maintenance-action',
      'context-meter:maintenance-status',
      'context-meter:modules-status',
      'context-meter:open-external',
      'context-meter:restart-host',
      'context-meter:runtime-info',
      'context-meter:test-proxy',
      'context-meter:toggle-module'
    ]);

    const badExt = await handlers.get('context-meter:open-external')(
      { senderFrame: { url: 'https://127.0.0.1:43210/' } },
      'https://evil.example/phish'
    );
    assert.equal(badExt.ok, false);
    const badFileExt = await handlers.get('context-meter:open-external')(
      { senderFrame: { url: 'https://127.0.0.1:43210/' } },
      'file:///C:/Windows/win.ini'
    );
    assert.equal(badFileExt.ok, false);

    await assert.rejects(
      () => handlers.get('context-meter:runtime-info')({ senderFrame: { url: 'https://evil.example/' } }),
      /仅允许本机主聊天窗口/
    );
    const okInfo = await handlers.get('context-meter:runtime-info')({ senderFrame: { url: 'https://127.0.0.1:43210/' } });
    assert.equal(okInfo.ok, true);
    assert.equal(okInfo.backendVersion, '1.0.0');

    // live-host rejects unauthorized requests
    const reqHandler = createLiveRequestHandler({ api: { origin: 'https://127.0.0.1:43210' }, secret: 'abc' });
    let code = 0;
    await reqHandler({ headers: { origin: 'https://evil.example' }, method: 'POST', url: '/runtime-info' }, {
      setHeader() {},
      writeHead(c) { code = c; },
      end() {}
    });
    assert.equal(code, 403);
  });

  it('i18n-runtime translates UI text only without hijacking brand title or document.title', () => {
    const rtSrc = fs.readFileSync(path.join(rootDir, 'i18n', 'i18n-runtime.js'), 'utf8');
    assert.equal(rtSrc.includes('applyBrandTitleToText'), false);
    assert.equal(rtSrc.includes('Object.defineProperty(doc'), false);
    assert.equal(rtSrc.includes('ag-account-switcher'), true);
    const { createI18nEngine } = require('../i18n/i18n-runtime');
    const engine = createI18nEngine({ exact: { Settings: '设置', 'Sign Out': '退出登录' }, patterns: [] });
    assert.equal(engine.translate('Settings'), '设置');
    assert.equal(engine.translate('Antigravity'), null);
    assert.equal(engine.translate('Google Antigravity'), null);
  });

  it('CLI parses kept commands and rejects removed context-viewer commands', () => {
    assert.equal(parseCliArgs(['install']).cmd, 'install');
    assert.equal(parseCliArgs(['update', '--local']).cmd, 'update');
    assert.equal(parseCliArgs(['restore', '--in-place']).cmd, 'restore');
    assert.equal(parseCliArgs(['accounts', '--json']).cmd, 'accounts');
    assert.equal(parseCliArgs(['proxy:set', 'http://127.0.0.1:7897']).posArg, 'http://127.0.0.1:7897');
    assert.equal(parseCliArgs(['chinese:enable']).cmd, 'chinese:enable');
    assert.equal(parseCliArgs(['guard:status', '--json']).cmd, 'guard:status');
    assert.equal(parseCliArgs(['guard:enable']).cmd, 'guard:enable');
    assert.equal(parseCliArgs(['guard:disable']).cmd, 'guard:disable');
    assert.equal(parseCliArgs(['guard:check', '--json']).cmd, 'guard:check');
    for (const removed of ['unlock', 'enhance', 'usage', 'launch-cli', 'monitor', 'watch']) {
      const r = parseCliArgs([removed]);
      assert.equal(r.exitCode, 1, `expected ${removed} to be rejected`);
      assert.equal(r.showHelp, true);
    }
  });

  it('built meter-renderer.js preserves v0.9.9 bottom-left capsule & Settings Accounts tab only', async () => {
    const bundle = fs.readFileSync(path.join(rootDir, 'meter-renderer.js'), 'utf8');
    assert.equal(validateSyntax(bundle, 'meter-renderer.js'), true);
    for (const forbidden of [
      'window.fetch =',
      'XMLHttpRequest',
      'history.pushState',
      'history.replaceState',
      '@container/titlebar',
      'setTitleBarOverlay',
      '__JETSKI_LS_CLIENT_DECORATOR__'
    ]) {
      assert.equal(bundle.includes(forbidden), false, `renderer must not contain ${forbidden}`);
    }

    function makeStyleObj() {
      const map = new Map();
      const prio = new Map();
      const target = {
        setProperty(k, v, p = '') { map.set(k, String(v)); prio.set(k, String(p || '')); target[k] = String(v); },
        getPropertyValue(k) { return map.get(k) || target[k] || ''; },
        getPropertyPriority(k) { return prio.get(k) || ''; },
        removeProperty(k) { map.delete(k); prio.delete(k); delete target[k]; }
      };
      return new Proxy(target, {
        set(obj, prop, val) {
          if (prop === 'cssText') {
            obj.cssText = String(val || '');
            return true;
          }
          obj[prop] = val;
          if (typeof prop === 'string') map.set(prop, String(val ?? ''));
          return true;
        }
      });
    }

    function matchesSimpleSelector(el, rawSel) {
      const sel = String(rawSel || '').trim();
      if (!sel || !el || el.nodeType !== 1) return false;
      if (sel.includes(',')) return sel.split(',').some(part => matchesSimpleSelector(el, part));
      if (sel.includes(' ')) {
        const parts = sel.split(/\s+/).filter(Boolean);
        if (!matchesSimpleSelector(el, parts[parts.length - 1])) return false;
        let p = el.parentElement;
        let idx = parts.length - 2;
        while (p && idx >= 0) {
          if (matchesSimpleSelector(p, parts[idx])) idx -= 1;
          p = p.parentElement;
        }
        return idx < 0;
      }
      let rest = sel;
      const tagM = rest.match(/^([a-zA-Z][a-zA-Z0-9-]*)/);
      if (tagM) {
        if (el.tagName !== tagM[1].toUpperCase()) return false;
        rest = rest.slice(tagM[0].length);
      }
      for (const idM of rest.matchAll(/#([a-zA-Z0-9_-]+)/g)) {
        if (el.id !== idM[1]) return false;
      }
      for (const clsM of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
        const clsList = String(el.className || '').split(/\s+/).filter(Boolean);
        if (!clsList.includes(clsM[1]) && !el.classList.contains(clsM[1])) return false;
      }
      for (const attrM of rest.matchAll(/\[([^\]=*~^$|]+)(?:([*~^$|]?)=["']?([^"'\]]*)["']?(?:\s+i)?)?\]/g)) {
        const [, k, op, v] = attrM;
        const actual = el.getAttribute(k);
        if (actual === null) return false;
        if (op === '' && v !== undefined && actual.toLowerCase() !== v.toLowerCase()) return false;
        if (op === '*' && !actual.toLowerCase().includes(v.toLowerCase())) return false;
      }
      return true;
    }

    function parseSimpleIdsInto(parent, html) {
      parent.children = [];
      const text = String(html || '');
      parent._rawHtml = text;
      const tagRe = /<([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)>/g;
      let m;
      while ((m = tagRe.exec(text))) {
        const tag = m[1];
        const attrs = m[2] || '';
        const idM = attrs.match(/\bid="([^"]+)"/);
        const clsM = attrs.match(/\bclass="([^"]+)"/);
        const actM = attrs.match(/\bdata-ag-ac-action="([^"]+)"/);
        if (idM || actM) {
          const child = new MockEl(tag, idM ? idM[1] : '');
          if (clsM) child.className = clsM[1];
          for (const am of attrs.matchAll(/\b(data-[a-z0-9-]+|role|type|aria-[a-z0-9-]+)="([^"]*)"/gi)) {
            child.setAttribute(am[1], am[2]);
          }
          if (/\bhidden(?:\s|$|\/)/.test(attrs)) child.hidden = true;
          parent.appendChild(child);
        }
      }
    }

    class MockEl {
      constructor(tag, id = '') {
        this.nodeType = 1;
        this.tagName = String(tag).toUpperCase();
        this.id = id;
        this.attrs = new Map();
        if (id) this.attrs.set('id', id);
        this.children = [];
        this.parentElement = null;
        this.style = makeStyleObj();
        this.dataset = {};
        this.hidden = false;
        this.textContent = '';
        this.title = '';
        this.value = '';
        this.checked = false;
        this.disabled = false;
        this.tabIndex = 0;
        this.scrollTop = 0;
        this.className = '';
        this._rawHtml = '';
        this.classList = {
          _s: new Set(),
          add: (...cs) => cs.forEach(c => { if (c) this.classList._s.add(c); }),
          remove: (...cs) => cs.forEach(c => this.classList._s.delete(c)),
          contains: c => this.classList._s.has(c) || String(this.className || '').split(/\s+/).includes(c),
          toggle: (c, f) => {
            const on = f === undefined ? !this.classList._s.has(c) : Boolean(f);
            if (on) this.classList._s.add(c);
            else this.classList._s.delete(c);
            return on;
          }
        };
        this._listeners = new Map();
        this._rect = { left: 0, top: 0, right: 240, bottom: 40, width: 240, height: 40 };
        this.shadowRoot = null;
        this.ownerDocument = doc;
      }
      get childNodes() { return this.children; }
      get isConnected() {
        let cur = this;
        while (cur) { if (cur === doc.body || cur === doc.head || cur === doc.documentElement) return true; cur = cur.parentElement; }
        return false;
      }
      get firstChild() { return this.children[0] || null; }
      get firstElementChild() { return this.children[0] || null; }
      get lastElementChild() { return this.children[this.children.length - 1] || null; }
      get nextElementSibling() {
        if (!this.parentElement) return null;
        const i = this.parentElement.children.indexOf(this);
        return i >= 0 ? (this.parentElement.children[i + 1] || null) : null;
      }
      set innerHTML(html) { parseSimpleIdsInto(this, html); }
      get innerHTML() { return this._rawHtml; }
      setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'id') this.id = String(v); if (k === 'class') this.className = String(v); }
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
      hasAttribute(k) { return this.attrs.has(k) || (k === 'hidden' && this.hidden); }
      removeAttribute(k) { this.attrs.delete(k); if (k === 'hidden') this.hidden = false; }
      appendChild(ch) {
        if (!ch) return ch;
        if (ch.parentElement && ch.parentElement.removeChild) ch.parentElement.removeChild(ch);
        ch.parentElement = this;
        this.children.push(ch);
        return ch;
      }
      insertBefore(ch, ref) {
        if (ch.parentElement && ch.parentElement.removeChild) ch.parentElement.removeChild(ch);
        ch.parentElement = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, ch);
        else this.children.push(ch);
        return ch;
      }
      after(node) {
        if (!this.parentElement) return;
        const idx = this.parentElement.children.indexOf(this);
        const next = idx >= 0 ? (this.parentElement.children[idx + 1] || null) : null;
        this.parentElement.insertBefore(node, next);
      }
      removeChild(ch) {
        const idx = this.children.indexOf(ch);
        if (idx >= 0) this.children.splice(idx, 1);
        ch.parentElement = null;
      }
      remove() { if (this.parentElement && this.parentElement.removeChild) this.parentElement.removeChild(this); }
      contains(node) {
        let cur = node;
        while (cur) { if (cur === this) return true; cur = cur.parentElement; }
        return false;
      }
      closest(sel) {
        let cur = this;
        while (cur) {
          if (matchesSimpleSelector(cur, sel)) return cur;
          cur = cur.parentElement;
        }
        return null;
      }
      getBoundingClientRect() { return this._rect; }
      focus() {}
      click() {
        for (const fn of (this._listeners.get('click') || [])) {
          fn({ target: this, currentTarget: this, preventDefault() {}, stopPropagation() {} });
        }
      }
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      }
      removeEventListener(type, fn) {
        const arr = this._listeners.get(type);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      }
      getElementById(id) {
        for (const ch of this.children) {
          if (ch.id === id) return ch;
          const hit = ch.getElementById?.(id);
          if (hit) return hit;
        }
        return null;
      }
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children) {
            if (matchesSimpleSelector(ch, sel)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      }
      attachShadow() {
        const root = new MockEl('#shadow-root');
        root.nodeType = 11;
        root.host = this;
        root.activeElement = null;
        this.shadowRoot = root;
        return root;
      }
    }

    const doc = {
      nodeType: 9,
      readyState: 'complete',
      body: null,
      head: null,
      documentElement: null,
      createElement: tag => new MockEl(tag),
      createElementNS: (_ns, tag) => new MockEl(tag),
      createTextNode: txt => ({ nodeType: 3, textContent: String(txt || ''), parentElement: null }),
      getElementById: id => doc.body.getElementById(id) || doc.head.getElementById(id) || null,
      querySelector: sel => doc.body.querySelector(sel) || doc.head.querySelector(sel) || null,
      querySelectorAll: sel => [...doc.head.querySelectorAll(sel), ...doc.body.querySelectorAll(sel)],
      addEventListener() {},
      removeEventListener() {}
    };
    doc.documentElement = new MockEl('html');
    doc.head = new MockEl('head');
    doc.body = new MockEl('body');
    doc.documentElement.appendChild(doc.head);
    doc.documentElement.appendChild(doc.body);

    // Seed stale legacy elements to verify cleanup
    const legacyOldSwitcher = new MockEl('div', 'ag-account-switcher');
    const legacyMeter = new MockEl('div', 'ag-context-meter');
    const legacyStyle = new MockEl('style', 'ag-topbar-host-fix');
    doc.body.appendChild(legacyOldSwitcher);
    doc.body.appendChild(legacyMeter);
    doc.head.appendChild(legacyStyle);

    // Build mock bottom-left sidebar with native settings-button
    const nav = new MockEl('div');
    nav.setAttribute('role', 'navigation');
    nav._rect = { left: 0, top: 0, right: 240, bottom: 800, width: 240, height: 800 };
    const footer = new MockEl('div');
    footer._rect = { left: 0, top: 720, right: 240, bottom: 800, width: 240, height: 80 };
    const settingsBtn = new MockEl('button');
    settingsBtn.setAttribute('data-testid', 'settings-button');
    settingsBtn.textContent = 'Settings';
    settingsBtn._rect = { left: 8, top: 756, right: 232, bottom: 792, width: 224, height: 36 };
    footer.appendChild(settingsBtn);
    nav.appendChild(footer);
    doc.body.appendChild(nav);

    // Build mock native Antigravity Settings modal with stale legacy extra tabs
    const modal = new MockEl('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.className = 'settings-modal-container';
    modal._rect = { left: 100, top: 60, right: 1120, bottom: 740, width: 1020, height: 680 };
    const splitRow = new MockEl('div');
    splitRow._rect = { left: 100, top: 60, right: 1120, bottom: 740, width: 1020, height: 680 };
    const modalSidebar = new MockEl('div');
    modalSidebar._rect = { left: 100, top: 60, right: 320, bottom: 740, width: 220, height: 680 };
    const navList = new MockEl('div');
    for (const label of ['General', 'Appearance', 'Browser', 'Account', 'Models']) {
      const b = new MockEl('button');
      b.textContent = label;
      b.setAttribute('role', 'tab');
      b.setAttribute('data-testid', `settings-nav-${label.toLowerCase()}`);
      b._rect = { left: 108, top: 100, right: 312, bottom: 132, width: 204, height: 32 };
      navList.appendChild(b);
    }
    // Stale legacy Context Meter / Compact / Glow nav tabs
    for (const staleNavId of ['ag-cm-host-settings-nav', 'ag-cm-host-settings-compact-nav', 'ag-cm-host-settings-glow-nav']) {
      navList.appendChild(new MockEl('button', staleNavId));
    }
    modalSidebar.appendChild(navList);
    const contentPane = new MockEl('div');
    contentPane.id = 'native-settings-content';
    contentPane._rect = { left: 320, top: 60, right: 1120, bottom: 740, width: 800, height: 680 };
    const nativePaneChild = new MockEl('div', 'native-general-pane');
    nativePaneChild.textContent = 'General settings';
    contentPane.appendChild(nativePaneChild);
    splitRow.appendChild(modalSidebar);
    splitRow.appendChild(contentPane);
    modal.appendChild(splitRow);
    doc.body.appendChild(modal);

    let getQuotaCalls = 0;
    const pastResetIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const futureResetIso = new Date(Date.now() + 2 * 24 * 3600 * 1000).toISOString();
    const win = {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener() {},
      removeEventListener() {},
      getComputedStyle: () => ({
        display: 'block',
        visibility: 'visible',
        backgroundColor: 'rgb(24, 24, 27)',
        color: 'rgb(244, 244, 246)',
        fontFamily: 'system-ui',
        fontSize: '13px',
        fontWeight: '400',
        lineHeight: '20px',
        letterSpacing: '0px',
        opacity: '1',
        paddingLeft: '12px',
        getPropertyValue: () => ''
      }),
      contextMeterAPI: {
        getAccountsOverview: async () => ({
          ok: true,
          activeAccountEmail: 'user@example.com',
          accounts: [{
            accountId: 'a1',
            email: 'user@example.com',
            maskedEmail: 'u***@example.com',
            name: 'Alice',
            isActive: true,
            hasRefreshToken: true,
            tierName: 'Google AI Pro',
            planLabel: 'Pro',
            quotaSnapshot: {
              pools: [{
                poolKey: 'shared_gemini_main',
                title: 'Gemini',
                remainingFraction: 0.65,
                buckets: [
                  { windowKey: '5h', windowShort: '5h', remainingFraction: 0.65, percentText: '65%' },
                  { windowKey: 'weekly', windowShort: '7d', remainingFraction: 0.88, percentText: '88%' }
                ]
              }]
            }
          }, {
            accountId: 'a2',
            email: 'ready@example.com',
            maskedEmail: 'r***@example.com',
            name: 'Bob',
            isActive: false,
            hasRefreshToken: true,
            tierName: 'Google AI Pro',
            planLabel: 'Pro',
            quotaSnapshot: {
              pools: [{
                poolKey: 'shared_gemini_main',
                title: 'Gemini',
                remainingFraction: 0,
                buckets: [
                  { windowKey: '5h', windowShort: '5h', remainingFraction: 0, percentText: '0%', resetTimeIso: pastResetIso },
                  { windowKey: 'weekly', windowShort: '7d', remainingFraction: 0.72, percentText: '72%', resetTimeIso: futureResetIso }
                ]
              }]
            }
          }, {
            accountId: 'a3',
            email: 'paused@example.com',
            maskedEmail: 'p***@example.com',
            name: 'Paused',
            isActive: false,
            hasRefreshToken: true,
            hiddenInQuickSwitch: true
          }, {
            accountId: 'a4',
            email: 'banned@example.com',
            maskedEmail: 'b***@example.com',
            name: 'Banned',
            isActive: false,
            hasRefreshToken: true,
            suspended: true
          }, {
            accountId: 'a5',
            email: 'expired@example.com',
            maskedEmail: 'e***@example.com',
            name: 'Expired',
            isActive: false,
            hasRefreshToken: true,
            authInvalid: true
          }]
        }),
        accountsAction: async () => ({ ok: true, available: false, count: 0, accounts: [] }),
        getQuota: async () => { getQuotaCalls += 1; return { ok: false }; },
        getModulesStatus: async () => ({ ok: true, data: { modules: { meter: { enabled: true, directBackupAccountQuotaQueryEnabled: false }, chinese: { enabled: true, language: 'zh-CN' }, proxy: { enabled: false, proxyUrl: 'http://127.0.0.1:7890' } } }, runtime: {} }),
        getMaintenanceStatus: async () => ({
          ok: true,
          currentVersion: '1.0.0',
          updateAvailable: false,
          guard: { enabled: false, registered: false, supported: true, intervalMinutes: 10, status: 'disabled', recoverCount: 0 }
        }),
        maintenanceAction: async () => ({ ok: true })
      }
    };
    const sandbox = {
      location: { protocol: 'https:', hostname: '127.0.0.1', origin: 'https://127.0.0.1:43210' },
      navigator: { language: 'zh-CN' },
      document: doc,
      window: win,
      getComputedStyle: win.getComputedStyle,
      setTimeout,
      clearTimeout,
      requestAnimationFrame: fn => setTimeout(fn, 0),
      cancelAnimationFrame: id => clearTimeout(id),
      Date, Math, Array, Set, Map, WeakSet, WeakMap, Object, Number, String, Boolean, RegExp, JSON, Promise, URL, console,
      contextMeterAPI: win.contextMeterAPI
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(bundle, sandbox);

    // 1. Stale legacy elements removed
    assert.equal(legacyOldSwitcher.parentElement, null);
    assert.equal(legacyMeter.parentElement, null);
    assert.equal(legacyStyle.parentElement, null);

    const api = win.__agAccountSwitcher;
    assert.ok(api, 'window.__agAccountSwitcher must exist');

    // 2. Bottom-left v0.9.9 account capsule mounted & converged native settings button
    const saHost = doc.getElementById('ag-sidebar-account-host');
    const popHost = doc.getElementById('ag-sidebar-account-popover-host');
    const quotaHost = doc.getElementById('ag-sidebar-quota-portal-host');
    assert.ok(saHost && saHost.shadowRoot, 'sidebar account capsule host must mount with Shadow DOM');
    assert.ok(popHost && popHost.shadowRoot, 'sidebar popover portal must mount with Shadow DOM');
    assert.ok(quotaHost && quotaHost.shadowRoot, 'sidebar quota portal must mount with Shadow DOM');
    assert.equal(footer.children[0], saHost);
    assert.equal(footer.children[1], settingsBtn);
    assert.equal(settingsBtn.getAttribute('data-ag-orig-settings-hidden'), 'true');
    assert.equal(settingsBtn.hidden, true);
    assert.equal(popHost.shadowRoot.getElementById('ag-sa-act-profile'), null, 'removed profile home entry must not exist');
    assert.ok(popHost.shadowRoot.getElementById('ag-sa-act-accounts'), 'open accounts page entry must exist');
    assert.ok(popHost.shadowRoot.getElementById('ag-sa-act-settings'), 'converged native settings entry must exist');

    // Wait for initial overview hydration & verify quick-switcher renders BOTH 5h & weekly progress bars
    // AND completely hides manually paused / suspended / authInvalid accounts from quick-switcher
    await new Promise(r => setTimeout(r, 20));
    api.sidebarAccountCtrl.render(true);
    const popList = popHost.shadowRoot.getElementById('ag-sa-list');
    const quickOpts = popList.querySelectorAll('.sa-opt');
    assert.equal(quickOpts.length, 2, 'quick-switcher must only show active + healthy usable backup accounts');
    assert.equal(popHost.shadowRoot.getElementById('ag-sa-pop-count').textContent, '2');
    assert.deepEqual(
      quickOpts.map(el => el.getAttribute('data-account-email')),
      ['user@example.com', 'ready@example.com']
    );
    const win5h = popList.querySelector('[data-quota-win="5h"]');
    const win7d = popList.querySelector('[data-quota-win="weekly"]');
    assert.ok(win5h, 'quick-switcher item must display 5h quota bar');
    assert.ok(win7d, 'quick-switcher item must display weekly (7d) quota bar');
    assert.equal(win5h.querySelector('.sa-opt-fill').style.width, '65%');
    assert.equal(win7d.querySelector('.sa-opt-fill').style.width, '88%');
    // Verify backup account whose 5h resetTimeIso has passed auto-recognizes as ≈已重置 (100% ok) in quick-switcher
    const backupOpt = quickOpts[1];
    const backup5h = backupOpt.querySelector('[data-quota-win="5h"]');
    const backup7d = backupOpt.querySelector('[data-quota-win="weekly"]');
    assert.equal(backup5h.getAttribute('data-assumed-reset'), 'true', 'expired backup 5h window must mark assumed reset');
    assert.equal(backup5h.querySelector('.sa-opt-fill').style.width, '100%');
    assert.equal(backup5h.querySelector('.sa-opt-qtext').textContent, '≈已重置');
    assert.equal(backup7d.getAttribute('data-assumed-reset'), null);
    assert.equal(backup7d.querySelector('.sa-opt-fill').style.width, '72%');
    // Verify opening quick-switcher triggers on-demand local quota sync when stale
    const callsBeforeOpen = getQuotaCalls;
    saHost.shadowRoot.getElementById('ag-sa-trigger').click();
    await new Promise(r => setTimeout(r, 15));
    assert.ok(getQuotaCalls > callsBeforeOpen, 'opening quick-switcher should trigger on-demand local host quota sync');
    const barCssMatch = bundle.match(/\.sa-opt-bar\s*\{[^}]*\}/);
    const fillCssMatch = bundle.match(/\.sa-opt-fill\s*\{[^}]*\}/);
    assert.ok(barCssMatch && barCssMatch[0].includes('display: block'), '.sa-opt-bar must be display:block so bar renders');
    assert.ok(fillCssMatch && fillCssMatch[0].includes('display: block'), '.sa-opt-fill must be display:block so fill renders');

    // 3. Settings modal mounts ONLY 「账号与额度」 tab & purges the 3 extra tabs
    api.hostSettingsCtrl.syncModalMount();
    const hsState = api.hostSettingsCtrl.getStateForTest();
    assert.equal(hsState.accountsNavMounted, true);
    assert.equal(hsState.accountsNavCountInDoc, 1);
    assert.equal(hsState.navCountInDoc, 0, 'Context Meter tab must NOT be mounted');
    assert.equal(hsState.compactNavCountInDoc, 0, 'Compaction Progress tab must NOT be mounted');
    assert.equal(hsState.glowNavCountInDoc, 0, 'Composer Glow tab must NOT be mounted');
    assert.equal(doc.getElementById('ag-cm-host-settings-nav'), null);
    assert.equal(doc.getElementById('ag-cm-host-settings-compact-nav'), null);
    assert.equal(doc.getElementById('ag-cm-host-settings-glow-nav'), null);

    // Open 「账号与额度」 tab & inspect Shadow DOM contents
    const openRes = api.openAccountsPage({ autoOpenHost: false });
    assert.equal(openRes.ok, true);
    const acRoot = api.hostSettingsCtrl.getAccountsPageRoot();
    assert.ok(acRoot.getElementById('ag-ac-root'));
    const settingsRows = acRoot.getElementById('ag-ac-rows').querySelectorAll('.ag-ac-item');
    assert.equal(settingsRows.length, 5, 'Settings page must still display all accounts including hidden/unavailable ones');
    assert.ok(acRoot.getElementById('ag-ac-rows').querySelector('.ag-ac-item.is-hidden-quick'), 'paused account row should be marked in Settings');
    assert.ok(acRoot.getElementById('ag-ac-rows').querySelector('[data-ac-op="toggleQuickHide"]'), 'Settings rows must provide hide/show toggle button');
    assert.ok(acRoot.getElementById('ag-ac-hero-card'));
    assert.ok(acRoot.getElementById('ag-ac-feedback-close'), 'top feedback bar must have dismiss button');
    assert.ok(acRoot.getElementById('ag-ac-row-directBackupAccountQuotaQueryEnabled'));
    assert.ok(acRoot.getElementById('ag-ac-sec-prefs'), 'collapsed maintenance/chinese/proxy prefs section must exist');
    assert.ok(acRoot.getElementById('ag-ac-btn-check-update'), 'one-click check update button must exist');
    assert.ok(acRoot.getElementById('ag-ac-btn-apply-update'), 'one-click apply update button must exist');
    assert.ok(acRoot.getElementById('ag-ac-sw-guard'), 'opt-in auto-recovery guard switch must exist');
    assert.ok(acRoot.getElementById('ag-ac-btn-guard-check'), 'guard check button must exist');
    assert.ok(acRoot.getElementById('ag-ac-guard-pill'), 'guard status pill must exist');
    assert.ok(acRoot.getElementById('ag-ac-btn-uninstall-plugin'), 'one-click uninstall button must exist');
    assert.ok(acRoot.getElementById('ag-ac-uninstall-confirm'), 'uninstall confirm modal must exist');
    const modalCardRule = bundle.match(/\.ag-ac-modal-card\s*\{[^}]*\}/);
    assert.ok(modalCardRule && modalCardRule[0].includes('background: var(--ag-ns-dd-menu-bg'), 'modal card must use opaque --ag-ns-dd-menu-bg surface');
    assert.equal(acRoot.getElementById('ag-ac-row-perTurnQuotaStatsEnabled'), null, 'per-turn quota stats must be removed');
    assert.equal(acRoot.getElementById('ag-ns-sec-accounts'), null, 'auto-switch rules accordion must be removed');
    assert.equal(acRoot.getElementById('ag-ac-sec-compare'), null, 'quota comparison ledger must be removed');

    // 4. Clean disposal restores native settings button and removes all plugin DOM
    api.dispose();
    assert.equal(doc.getElementById('ag-sidebar-account-host'), null);
    assert.equal(doc.getElementById('ag-sidebar-account-popover-host'), null);
    assert.equal(doc.getElementById('ag-sidebar-quota-portal-host'), null);
    assert.equal(doc.getElementById('ag-cm-host-settings-accounts-nav'), null);
    assert.equal(doc.getElementById('ag-cm-host-accounts-page'), null);
    assert.equal(settingsBtn.hidden, false);
    assert.equal(settingsBtn.getAttribute('data-ag-orig-settings-hidden'), null);
    assert.equal(win.__agAccountSwitcher, undefined);
  });

  it('meter-maintenance validates download hosts, extracts ZIP safely, and schedules update/uninstall workers', async () => {
    assert.equal(isAllowedDownloadUrl('https://codeload.github.com/Furina-he/antigravity-account-switcher/zip/refs/heads/main'), true);
    assert.equal(isAllowedDownloadUrl('https://api.github.com/repos/Furina-he/antigravity-account-switcher/commits/main'), true);
    assert.equal(isAllowedDownloadUrl('http://codeload.github.com/foo'), false);
    assert.equal(isAllowedDownloadUrl('https://evil.example/payload.zip'), false);

    // Build minimal valid STORE ZIP buffer to test pure-Node ZIP extraction & zip-slip rejection
    function makeStoreZip(entries) {
      const localParts = [];
      const cdParts = [];
      let offset = 0;
      for (const { name, content } of entries) {
        const nameBuf = Buffer.from(name, 'utf8');
        const dataBuf = Buffer.from(content, 'utf8');
        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(20, 4);
        lh.writeUInt16LE(0, 8); // STORE
        lh.writeUInt32LE(dataBuf.length, 18);
        lh.writeUInt32LE(dataBuf.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        localParts.push(lh, nameBuf, dataBuf);

        const cd = Buffer.alloc(46);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(0, 10);
        cd.writeUInt32LE(dataBuf.length, 20);
        cd.writeUInt32LE(dataBuf.length, 24);
        cd.writeUInt16LE(nameBuf.length, 28);
        cd.writeUInt32LE(offset, 42);
        cdParts.push(cd, nameBuf);
        offset += lh.length + nameBuf.length + dataBuf.length;
      }
      const cdBuf = Buffer.concat(cdParts);
      const eocd = Buffer.alloc(22);
      eocd.writeUInt32LE(0x06054b50, 0);
      eocd.writeUInt16LE(entries.length, 8);
      eocd.writeUInt16LE(entries.length, 10);
      eocd.writeUInt32LE(cdBuf.length, 12);
      eocd.writeUInt32LE(offset, 16);
      return Buffer.concat([...localParts, cdBuf, eocd]);
    }

    const dir = makeTempDir();
    try {
      const outDir = path.join(dir, 'unzipped');
      const okZip = makeStoreZip([
        { name: 'repo-main/hello.txt', content: 'world' },
        { name: 'repo-main/sub/nested.js', content: 'module.exports = 1;' }
      ]);
      const ex = extractZipBufferToDir(okZip, outDir);
      assert.equal(ex.ok, true);
      assert.equal(ex.extractedCount, 2);
      assert.equal(fs.readFileSync(path.join(outDir, 'hello.txt'), 'utf8'), 'world');
      assert.equal(fs.readFileSync(path.join(outDir, 'sub', 'nested.js'), 'utf8'), 'module.exports = 1;');

      const slipZip = makeStoreZip([{ name: 'repo-main/../../escape.txt', content: 'bad' }]);
      assert.throws(() => extractZipBufferToDir(slipZip, path.join(dir, 'slip')), /不安全路径/);

      // Standalone restore runner & dry-run deferred worker scheduling
      const stateDir = path.join(dir, 'state');
      const fakeAsar = path.join(dir, 'app.asar');
      fs.writeFileSync(fakeAsar, 'stub');
      fs.mkdirSync(stateDir, { recursive: true });
      fs.writeFileSync(path.join(stateDir, 'installation.json'), JSON.stringify({
        installerDir: rootDir,
        installed: fakeAsar,
        meterVersion: '1.0.0'
      }));

      const st = await getMaintenanceStatus({ stateDir, currentDir: rootDir, asarPath: fakeAsar, checkRemote: false });
      assert.equal(st.ok, true);
      assert.equal(st.localValid, true);
      assert.equal(st.localUpdateAvailable, false);

      // Local git HEAD SHA is auto-resolved when installed matches local source -> no false remote update
      const localSha = readGitHeadSha(rootDir);
      assert.match(String(localSha || ''), /^[0-9a-f]{40}$/);
      assert.equal(st.installedCommitSha, localSha);
      const stRemoteSame = await getMaintenanceStatus({
        stateDir,
        currentDir: rootDir,
        asarPath: fakeAsar,
        checkRemote: true,
        fetchBuffer: async () => ({
          statusCode: 200,
          body: Buffer.from(JSON.stringify({ sha: localSha, commit: { message: 'latest commit' } }), 'utf8'),
          headers: {}
        })
      });
      assert.equal(stRemoteSame.remoteError, null);
      assert.equal(stRemoteSame.remote?.sha, localSha);
      assert.equal(stRemoteSame.remoteUpdateAvailable, false);
      assert.equal(stRemoteSame.updateAvailable, false);

      // Verify requestWithProxyTunnel returns exact raw binary Buffer in res.body (no UTF-8 corruption)
      const http = require('node:http');
      const rawBytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe, 0x00, 0x80, 0x99]);
      const srv = http.createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(rawBytes);
      });
      await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
      try {
        const port = srv.address().port;
        const binRes = await requestWithProxyTunnel(`http://127.0.0.1:${port}/archive.zip`, {
          method: 'GET',
          binary: true,
          useProxy: false
        });
        assert.equal(binRes.ok, true);
        assert.equal(binRes.statusCode, 200);
        assert.equal(Buffer.isBuffer(binRes.body), true);
        assert.deepEqual(binRes.body, rawBytes);
      } finally {
        await new Promise(resolve => srv.close(resolve));
      }

      const runner = prepareStandaloneRestoreRunner(stateDir, rootDir);
      assert.equal(runner.ok, true);
      assert.equal(fs.existsSync(path.join(runner.runnerDir, 'restore.js')), true);

      const schedUninst = scheduleDeferredMaintenance({
        mode: 'uninstall',
        stateDir,
        currentDir: rootDir,
        asarPath: fakeAsar,
        dryRun: true
      });
      assert.equal(schedUninst.ok, true);
      assert.equal(fs.existsSync(schedUninst.workerScript), true);
      const workerCode = fs.readFileSync(schedUninst.workerScript, 'utf8');
      assert.equal(validateSyntax(workerCode, 'pending-maintenance.js'), true);
      assert.equal(workerCode.includes("CFG.mode === 'uninstall'"), true);
      assert.equal(workerCode.includes('disableAutoGuard'), true);
      assert.equal(workerCode.includes('refreshGuardRuntimeIfEnabled'), true);
      assert.equal(fs.existsSync(path.join(runner.runnerDir, 'meter-guard.js')), true);
      assert.equal(fs.existsSync(path.join(runner.runnerDir, 'meter-maintenance.js')), true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('meter-guard registers opt-in schedule, recovers after simulated desktop update, and auto-disables on restore', async () => {
    const vbs = buildWindowsSilentVbs('C:\\Program Files\\nodejs\\node.exe', 'C:\\Users\\测试\\guard-runner.js', 'C:\\Users\\测试\\state');
    assert.equal(vbs.includes('shell.Run'), true);
    assert.equal(vbs.includes(', 0, False'), true);
    assert.equal(vbs.includes('AG_METER_STATE_DIR'), true);

    const taskXml = buildWindowsTaskXml('C:\\Windows\\System32\\wscript.exe', 'C:\\Users\\测试\\guard-launch.vbs');
    assert.equal(taskXml.includes('<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>'), true);
    assert.equal(taskXml.includes('<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>'), true);
    assert.equal(taskXml.includes('<StartWhenAvailable>true</StartWhenAvailable>'), true);
    assert.equal(taskXml.includes('<Interval>PT10M</Interval>'), true);

    const plist = buildMacOsLaunchAgentPlist('/usr/local/bin/node', '/Users/test/guard-runner.js', '/Users/test/state');
    assert.equal(plist.includes(MACOS_AGENT_LABEL), true);
    assert.equal(plist.includes('<integer>600</integer>'), true);

    const dir = makeTempDir();
    const prevStateEnv = process.env.AG_METER_STATE_DIR;
    process.env.AG_METER_STATE_DIR = path.join(dir, 'state');
    invalidateDiskModulesCache();

    let mockTaskRegistered = false;
    const mockCalls = [];
    const mockExec = (cmd, args) => {
      mockCalls.push({ cmd, args });
      if (cmd === 'schtasks.exe' && args[0] === '/Create') {
        assert.equal(args.includes(WINDOWS_TASK_NAME), true);
        mockTaskRegistered = true;
        return { status: 0, stdout: 'SUCCESS', stderr: '' };
      }
      if (cmd === 'schtasks.exe' && args[0] === '/Query') {
        return { status: mockTaskRegistered ? 0 : 1, stdout: '', stderr: '' };
      }
      if (cmd === 'schtasks.exe' && args[0] === '/Delete') {
        mockTaskRegistered = false;
        return { status: 0, stdout: 'SUCCESS', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    };

    try {
      const stateDir = process.env.AG_METER_STATE_DIR;
      const asarPath = await createMockHostAsar(dir, { utils: makeCleanHostUtils('v234') });
      const cleanCopy = path.join(dir, 'official-update-v235.asar');
      fs.copyFileSync(asarPath, cleanCopy);

      // 1. Fresh install automatically enables guard by default (zero manual toggle required)
      await install({ path: asarPath, skipHotInject: true, guardOptions: { platform: 'win32', execFn: mockExec } });
      const initSt = getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec });
      assert.equal(initSt.enabled, true, 'fresh install should auto-enable lightweight guard by default');
      assert.equal(initSt.registered, true);
      assert.equal(initSt.diskPatched, true);
      assert.equal(mockTaskRegistered, true);

      // 1b. Explicit user disable is respected across subsequent installs
      const userDis = disableAutoGuard({ stateDir, platform: 'win32', execFn: mockExec });
      assert.equal(userDis.ok, true);
      assert.equal(mockTaskRegistered, false);
      await install({ path: asarPath, skipHotInject: true, guardOptions: { platform: 'win32', execFn: mockExec } });
      const afterReinstallSt = getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec });
      assert.equal(afterReinstallSt.enabled, false, 'explicitly disabled guard must stay off on subsequent installs');
      assert.equal(mockTaskRegistered, false);

      // 2. Re-enable guard -> syncs runtime snapshot & registers mock scheduled task
      const enRes = enableAutoGuard({
        stateDir,
        asarPath,
        sourceDir: rootDir,
        platform: 'win32',
        execFn: mockExec
      });
      assert.equal(enRes.ok, true);
      assert.equal(enRes.enabled, true);
      assert.equal(enRes.registered, true);
      assert.equal(mockTaskRegistered, true);

      const gPaths = getGuardPaths(stateDir);
      assert.equal(fs.existsSync(path.join(gPaths.runtimeDir, 'install.js')), true);
      assert.equal(fs.existsSync(path.join(gPaths.runtimeDir, 'meter-guard.js')), true);
      assert.equal(fs.existsSync(gPaths.runnerScript), true);
      assert.equal(fs.existsSync(gPaths.vbsLauncher), true);
      const vbsRaw = fs.readFileSync(gPaths.vbsLauncher);
      assert.equal(vbsRaw[0], 0xFF, 'Windows VBS launcher should start with UTF-16 LE BOM for non-ASCII usernames');
      assert.equal(vbsRaw[1], 0xFE);

      // 2b. will-quit watcher spawns detached --post-quit runner when enabled
      const spawned = [];
      const spawnRes = spawnPostQuitGuardWatcher({
        stateDir,
        spawnFn: (bin, args) => { spawned.push({ bin, args }); return { pid: 99999, unref() {} }; }
      });
      assert.equal(spawnRes.ok, true);
      assert.equal(spawnRes.spawned, true);
      assert.equal(spawned.length, 1);
      assert.equal(spawned[0].args.includes('--post-quit'), true);

      // 3. Fast path on healthy patched ASAR
      const healthyRes = await runGuardOnce({ stateDir, asarPath, stabilityMs: 0, waitOnLockMs: 0 });
      assert.equal(healthyRes.ok, true);
      assert.equal(healthyRes.action, 'healthy');

      // 4. Simulate official Antigravity update overwriting app.asar -> caught by runPostQuitWatch immediately
      fs.copyFileSync(cleanCopy, asarPath);
      invalidateDiskModulesCache();
      assert.equal(inspectDiskModules(asarPath).meterReady, false);

      const recRes = await runPostQuitWatch({
        stateDir,
        asarPath,
        watchWindowMs: 100,
        checkIntervalMs: 10,
        stabilityMs: 0,
        waitOnLockMs: 0
      });
      assert.equal(recRes.ok, true);
      assert.equal(recRes.action, 'recovered');
      invalidateDiskModulesCache();
      assert.equal(inspectDiskModules(asarPath).meterReady, true);

      const afterRec = getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec });
      assert.equal(afterRec.recoverCount, 1);
      assert.equal(afterRec.status, 'recovered');
      const instInfo = JSON.parse(fs.readFileSync(path.join(stateDir, 'installation.json'), 'utf8'));
      assert.equal(path.resolve(instInfo.installerDir), path.resolve(rootDir), 'auto-recovery must preserve original installerDir');

      // 4b. Simulate real Windows NSIS update gap: old app.asar is DELETED first, then recreated clean ~80ms later,
      //     AND NSIS launches a fresh unpatched Antigravity.exe -> post-quit watch recovers and gracefully relaunches once
      fs.unlinkSync(asarPath);
      invalidateDiskModulesCache();
      let mockRunningProcs = [];
      const gracefulClosedPids = [];
      const relaunchedExes = [];
      const fakeExe = path.join(dir, 'Antigravity.exe');
      fs.writeFileSync(fakeExe, 'stub');
      const nsisWatchPromise = runPostQuitWatch({
        stateDir,
        asarPath,
        exePath: fakeExe,
        watchWindowMs: 2500,
        checkIntervalMs: 25,
        stabilityMs: 20,
        waitOnLockMs: 500,
        closeWaitMs: 300,
        closePollMs: 15,
        relaunchDelayMs: 10,
        queryProcessesFn: () => mockRunningProcs,
        gracefulCloseFn: (pids) => {
          gracefulClosedPids.push(...pids);
          mockRunningProcs = [];
          return true;
        },
        spawnFn: (exe) => {
          relaunchedExes.push(exe);
          return { pid: 54321, unref() {} };
        }
      });
      await new Promise(r => setTimeout(r, 80));
      fs.copyFileSync(cleanCopy, asarPath);
      mockRunningProcs = [{ pid: 7777, startedAtMs: Date.now() }];
      const nsisRecRes = await nsisWatchPromise;
      assert.equal(nsisRecRes.ok, true, 'post-quit watcher must wait through NSIS delete-before-extract gap');
      assert.equal(nsisRecRes.action, 'recovered');
      assert.equal(nsisRecRes.relaunch?.relaunched, true, 'freshly launched updated host should be gracefully relaunched once');
      assert.deepEqual(gracefulClosedPids, [7777]);
      assert.deepEqual(relaunchedExes, [fakeExe]);
      invalidateDiskModulesCache();
      assert.equal(inspectDiskModules(asarPath).meterReady, true);
      assert.equal(getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec }).recoverCount, 2);

      // 4c. Safety gate: NEVER close or relaunch an older running work session, nor launch when host is not running
      let oldClosed = false;
      const oldSessionRes = await relaunchFreshUpdatedHostIfNeeded({
        stateDir,
        asarPath,
        exePath: fakeExe,
        watchStartedAtMs: Date.now(),
        queryProcessesFn: () => [{ pid: 8888, startedAtMs: Date.now() - 10 * 60 * 1000 }],
        gracefulCloseFn: () => { oldClosed = true; return true; },
        spawnFn: () => { throw new Error('must not spawn for old session'); }
      });
      assert.equal(oldSessionRes.attempted, false);
      assert.equal(oldSessionRes.reason, 'host_not_fresh');
      assert.equal(oldClosed, false);

      const notRunningRes = await relaunchFreshUpdatedHostIfNeeded({
        stateDir,
        asarPath,
        exePath: fakeExe,
        watchStartedAtMs: Date.now(),
        queryProcessesFn: () => [],
        spawnFn: () => { throw new Error('must not spawn when host is not running'); }
      });
      assert.equal(notRunningRes.attempted, false);
      assert.equal(notRunningRes.reason, 'host_not_running');

      const timeoutRes = await relaunchFreshUpdatedHostIfNeeded({
        stateDir,
        asarPath,
        exePath: fakeExe,
        watchStartedAtMs: Date.now(),
        closeWaitMs: 40,
        closePollMs: 15,
        queryProcessesFn: () => [{ pid: 9999, startedAtMs: Date.now() }],
        gracefulCloseFn: () => true,
        spawnFn: () => { throw new Error('must not relaunch if graceful close timed out'); }
      });
      assert.equal(timeoutRes.attempted, true);
      assert.equal(timeoutRes.relaunched, false);
      assert.equal(timeoutRes.reason, 'graceful_close_timeout');

      // 5. Uninstall via restore() automatically disables & unregisters guard BEFORE restoring
      const restoreRes = await restore({
        path: asarPath,
        guardOptions: { platform: 'win32', execFn: mockExec }
      });
      assert.equal(restoreRes.restored, asarPath);
      assert.equal(mockTaskRegistered, false, 'restore() must unregister OS scheduled task');
      assert.equal(mockCalls.some(c => c.cmd === 'schtasks.exe' && c.args[0] === '/Delete'), true);
      const afterRestore = getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec });
      assert.equal(afterRestore.enabled, false);
      assert.equal(afterRestore.registered, false);

      // 6. Subsequent guard check skips cleanly and never reinstalls after uninstall
      const skipRes = await runGuardOnce({ stateDir, asarPath, stabilityMs: 0, waitOnLockMs: 0 });
      assert.equal(skipRes.ok, true);
      assert.equal(skipRes.action, 'skipped_disabled');
      invalidateDiskModulesCache();
      assert.equal(inspectDiskModules(asarPath).meterReady, false);

      // 7. Reinstalling after uninstall auto-enables guard again (uninstall clears explicitlyDisabled)
      await install({ path: asarPath, skipHotInject: true, guardOptions: { platform: 'win32', execFn: mockExec } });
      assert.equal(getGuardStatus({ stateDir, asarPath, platform: 'win32', execFn: mockExec }).enabled, true);

      // 8. Manual disableAutoGuard is idempotent
      const disRes = disableAutoGuard({ stateDir, platform: 'win32', execFn: mockExec });
      assert.equal(disRes.ok, true);
      assert.equal(disRes.enabled, false);
    } finally {
      if (prevStateEnv === undefined) delete process.env.AG_METER_STATE_DIR;
      else process.env.AG_METER_STATE_DIR = prevStateEnv;
      invalidateDiskModulesCache();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
