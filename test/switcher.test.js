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

    assert.equal(snap.planTierName, 'Pro');
    assert.equal(snap.pools.length, 3);
    const main = snap.pools.find(p => p.poolKey === 'shared_gemini_main');
    assert.equal(main.remainingFraction, 0.2);
    assert.equal(main.primaryBucket.windowShort, '5h');
    assert.equal(main.status, 'low');
    const carbon = snap.pools.find(p => p.poolKey === 'shared_gemini_carbon');
    assert.equal(carbon.noPermission, true);
    assert.equal(parseUserPlanStatus({ userTier: { name: 'Google AI Ultra 5x' } }).tierName, 'Ultra 5x');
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
      assert.equal(ov.lastSwitchResult.error, 'old failure');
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
        getPaths: () => ({ desktopDbPath: '', googleAccountsPath: '' }),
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

      // 2. Host returns new email -> verified success
      observedHostEmail = 'b@example.com';
      const okRes = await dispatchAccountsAction(mgr, { action: 'switch', email: 'b@example.com', verifyTimeoutMs: 600 });
      assert.equal(okRes.ok, true);
      assert.equal(okRes.verifiedEffective, true);
      assert.equal(currentCred.email, 'b@example.com');
      assert.equal(okRes.overview.activeAccountEmail, 'b@example.com');
      assert.equal(lsRestartCount, 2);

      // 3. Remove account
      const rmRes = await dispatchAccountsAction(mgr, { action: 'remove', email: 'a@example.com' });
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
        if (url.includes('daily-cloudcode-pa')) {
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
      const res = await mgr.refreshAccountQuota('c@example.com');
      assert.equal(res.ok, true);
      assert.equal(res.account.tierName, 'Pro');
      assert.equal(res.account.quotaSnapshot.pools[0].percentText, '85%');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('imports accounts from ~/.antigravity_tools/accounts.json without touching source files', () => {
    const dir = makeTempDir();
    try {
      const toolsDir = path.join(dir, '.antigravity_tools', 'accounts');
      fs.mkdirSync(toolsDir, { recursive: true });
      fs.writeFileSync(path.join(dir, '.antigravity_tools', 'accounts.json'), JSON.stringify({
        accounts: [{ id: 'u1', email: 'tools@example.com', name: 'Tools User' }]
      }));
      fs.writeFileSync(path.join(toolsDir, 'u1.json'), JSON.stringify({
        token: { refresh_token: '1//tools-ref', access_token: 'ya29.tools' }
      }));

      const mgr = createAccountsManager({ stateDir: path.join(dir, 'state'), homeDir: dir });
      const preview = mgr.listAntigravityToolsAccounts();
      assert.equal(preview.available, true);
      assert.equal(preview.count, 1);
      const imp = mgr.importFromAntigravityTools();
      assert.equal(imp.ok, true);
      assert.equal(imp.importedCount, 1);
      assert.equal(mgr.getOverviewState().accounts[0].email, 'tools@example.com');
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
      'context-meter:modules-status',
      'context-meter:restart-host',
      'context-meter:runtime-info',
      'context-meter:test-proxy',
      'context-meter:toggle-module'
    ]);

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
    assert.equal(parseCliArgs(['restore', '--in-place']).cmd, 'restore');
    assert.equal(parseCliArgs(['accounts', '--json']).cmd, 'accounts');
    assert.equal(parseCliArgs(['proxy:set', 'http://127.0.0.1:7897']).posArg, 'http://127.0.0.1:7897');
    assert.equal(parseCliArgs(['chinese:enable']).cmd, 'chinese:enable');
    for (const removed of ['unlock', 'enhance', 'usage', 'launch-cli', 'monitor', 'watch']) {
      const r = parseCliArgs([removed]);
      assert.equal(r.exitCode, 1, `expected ${removed} to be rejected`);
      assert.equal(r.showHelp, true);
    }
  });

  it('built meter-renderer.js has zero host-hijacking patterns and anchors cleanly in bottom-left sidebar', () => {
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

    // Minimal DOM simulation verifying bottom-left sidebar anchor, compact mode, floating fallback, & legacy cleanup
    class MockEl {
      constructor(tag, id = '') {
        this.tagName = String(tag).toUpperCase();
        this.id = id;
        this.attrs = new Map();
        this.children = [];
        this.parentElement = null;
        this.style = {};
        this.hidden = false;
        this.textContent = '';
        this.title = '';
        this.value = '';
        this.checked = false;
        this.disabled = false;
        this.className = '';
        this.classList = {
          _s: new Set(),
          contains: c => this.classList._s.has(c),
          toggle: (c, f) => (f ? this.classList._s.add(c) : this.classList._s.delete(c))
        };
        this._listeners = new Map();
        this._rect = { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
        this.shadowRoot = null;
      }
      get isConnected() {
        let cur = this;
        while (cur) { if (cur === doc.body) return true; cur = cur.parentElement; }
        return false;
      }
      get firstElementChild() { return this.children[0] || null; }
      get lastElementChild() { return this.children[this.children.length - 1] || null; }
      setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'id') this.id = String(v); }
      getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
      appendChild(ch) {
        if (ch.parentElement) ch.parentElement.removeChild(ch);
        ch.parentElement = this;
        this.children.push(ch);
        return ch;
      }
      insertBefore(ch, ref) {
        if (ch.parentElement) ch.parentElement.removeChild(ch);
        ch.parentElement = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, ch);
        else this.children.push(ch);
        return ch;
      }
      removeChild(ch) {
        const idx = this.children.indexOf(ch);
        if (idx >= 0) this.children.splice(idx, 1);
        ch.parentElement = null;
      }
      remove() { if (this.parentElement) this.parentElement.removeChild(this); }
      replaceChildren(...items) {
        this.children.forEach(c => { c.parentElement = null; });
        this.children = [];
        items.forEach(c => this.appendChild(c));
      }
      contains(node) {
        let cur = node;
        while (cur) { if (cur === this) return true; cur = cur.parentElement; }
        return false;
      }
      closest(sel) {
        let cur = this;
        while (cur) {
          if (sel === '#ag-account-switcher' && cur.id === 'ag-account-switcher') return cur;
          cur = cur.parentElement;
        }
        return null;
      }
      getBoundingClientRect() { return this._rect; }
      addEventListener(type, fn) {
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push(fn);
      }
      removeEventListener() {}
      attachShadow() {
        const byId = new Map();
        const root = {
          activeElement: null,
          set innerHTML(html) {
            const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
            for (const id of ids) byId.set(id, new MockEl('div', id));
          },
          getElementById: id => byId.get(id) || null
        };
        this.shadowRoot = root;
        return root;
      }
      querySelectorAll(sel) {
        const out = [];
        const walk = (n) => {
          for (const ch of n.children) {
            if (sel.includes('settings-button') && ch.getAttribute('data-testid') === 'settings-button') out.push(ch);
            if (sel.includes('role="navigation"') && ch.getAttribute('role') === 'navigation') out.push(ch);
            if (sel.includes('#ag-context-meter') && ['ag-account-switcher', 'ag-context-meter', 'ag-wco-spacer', 'ag-topbar-host-fix'].includes(ch.id)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      }
    }

    const body = new MockEl('body');
    const legacyMeter = new MockEl('div', 'ag-context-meter');
    const legacyStyle = new MockEl('style', 'ag-topbar-host-fix');
    body.appendChild(legacyMeter);
    body.appendChild(legacyStyle);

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
    body.appendChild(nav);

    const doc = {
      body,
      documentElement: new MockEl('html'),
      createElement: tag => new MockEl(tag),
      querySelectorAll: sel => body.querySelectorAll(sel),
      addEventListener() {},
      removeEventListener() {}
    };

    const sandbox = {
      location: { protocol: 'https:', hostname: '127.0.0.1', origin: 'https://127.0.0.1:43210' },
      document: doc,
      window: { innerWidth: 1280, innerHeight: 800, addEventListener() {}, removeEventListener() {} },
      setTimeout,
      clearTimeout,
      Date,
      Math,
      Array,
      Set,
      Map,
      Number,
      String,
      Boolean,
      JSON,
      Promise,
      console,
      contextMeterAPI: {
        getAccountsOverview: async () => ({ ok: true, activeAccountEmail: 'user@example.com', accounts: [] }),
        accountsAction: async () => ({ ok: true, available: false, count: 0, accounts: [] }),
        getQuota: async () => ({ ok: false })
      }
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(bundle, sandbox);

    // Legacy elements removed
    assert.equal(legacyMeter.parentElement, null);
    assert.equal(legacyStyle.parentElement, null);

    const api = sandbox.__AGAccountSwitcher;
    assert.ok(api);
    assert.equal(footer.children[0], api.host);
    assert.equal(footer.children[1], settingsBtn);
    assert.equal(settingsBtn.textContent, 'Settings');
    assert.equal(api.getStateForTest().dock, 'sidebar');
    assert.equal(api.getStateForTest().compact, 'false');

    // Collapsed sidebar switches to compact avatar mode
    nav._rect = { left: 0, top: 0, right: 64, bottom: 800, width: 64, height: 800 };
    api.ensureDocked();
    assert.equal(api.getStateForTest().dock, 'sidebar');
    assert.equal(api.getStateForTest().compact, 'true');

    // Hidden sidebar falls back to bottom-left floating button
    nav._rect = { left: 0, top: 0, right: 0, bottom: 800, width: 0, height: 800 };
    api.ensureDocked();
    assert.equal(api.getStateForTest().dock, 'floating');

    // Render accounts with Carbon hidden on noPermission
    api.setOpen(true);
    api.setOverviewForTest({
      ok: true,
      activeAccountEmail: 'user@example.com',
      accounts: [{
        email: 'user@example.com',
        name: 'Alice',
        isActive: true,
        hasRefreshToken: true,
        tierName: 'Pro',
        lastQuotaUpdatedAtMs: Date.now(),
        quotaSnapshot: {
          pools: [
            { poolKey: 'shared_gemini_main', remainingFraction: 0.72, percentText: '72%', primaryBucket: { windowShort: '5h' }, buckets: [{ windowKey: '5h', windowShort: '5h', remainingFraction: 0.72, percentText: '72%' }] },
            { poolKey: 'shared_gemini_carbon', noPermission: true, remainingFraction: null }
          ]
        }
      }]
    });
    assert.equal(api.getStateForTest().triggerName, 'Alice');
    assert.equal(api.getStateForTest().triggerSub, '5h 余 72%');
    const listEl = api.shadow.getElementById('sw-list');
    assert.equal(listEl.children.length, 1);
    const quotaGrid = listEl.children[0].children[1];
    assert.equal(quotaGrid.children.length, 1); // Carbon hidden!

    api.dispose();
    assert.equal(api.host.parentElement, null);
    assert.equal(sandbox.__AGAccountSwitcher, undefined);
  });
});
