/**
 * Antigravity Account Switcher — 渲染进程主入口 (src/renderer/main.js)
 *
 * 仅保留两处原版 v0.9.9 核心 UI 体验：
 * 1. 左下角当前账号胶囊（ag-sidebar-account-host / popover / quota-portal，收敛原生设置按钮）
 * 2. 原生设置弹窗同级「账号与额度」独立页（ag-cm-host-settings-accounts-nav / ag-cm-host-accounts-page）
 *
 * 零顶栏注入、零其他设置页标签、零 fetch/XHR/history 劫持、零高频轮询。
 */

const METER_RENDERER_VERSION = (typeof __AG_SWITCHER_VERSION__ === 'string' && __AG_SWITCHER_VERSION__)
  ? __AG_SWITCHER_VERSION__
  : '1.0.0';

const HIDE_EMAIL_STORAGE_KEY = 'ag_account_hide_email_v1';
const SUPPORT_URL_DEFAULT = 'https://antigravity.google/support';

// 若为热重载注入，先安全销毁旧实例并清理旧版残留节点
try {
  if (typeof window !== 'undefined' && typeof window.__agAccountSwitcherDispose === 'function') {
    window.__agAccountSwitcherDispose();
  }
} catch { }
try {
  if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    for (const staleId of [
      'ag-account-switcher',
      'ag-context-meter',
      'ag-context-meter-radial-host',
      'ag-topbar-host-fix',
      'ag-wco-spacer',
      'ag-cm-host-settings-nav',
      'ag-cm-host-settings-compact-nav',
      'ag-cm-host-settings-glow-nav',
      'ag-cm-host-settings-page',
      'ag-cm-host-compact-progress-page',
      'ag-cm-host-composer-glow-page'
    ]) {
      try { document.getElementById(staleId)?.remove?.(); } catch { }
    }
  }
} catch { }

currentPanelLanguage = detectInitialPanelLanguage();

// =========================================================================
// 主题与宿主强调色实时同步（WCAG AA 对比度保护）
// =========================================================================
function setAttrIfChanged(el, attr, val) {
  if (!el || typeof el.setAttribute !== 'function') return;
  const s = String(val);
  if (el.getAttribute(attr) !== s) el.setAttribute(attr, s);
}

function removeAttrIfPresent(el, attr) {
  if (!el || typeof el.removeAttribute !== 'function') return;
  if (typeof el.hasAttribute !== 'function' || el.hasAttribute(attr)) {
    el.removeAttribute(attr);
  }
}

function setStylePropIfChanged(el, prop, val) {
  if (!el || !el.style || typeof el.style.setProperty !== 'function') return;
  const s = String(val || '').trim();
  const cur = typeof el.style.getPropertyValue === 'function' ? el.style.getPropertyValue(prop).trim() : '';
  if (!s) {
    if (cur && typeof el.style.removeProperty === 'function') el.style.removeProperty(prop);
    return;
  }
  if (cur !== s) el.style.setProperty(prop, s);
}

function normalizeHex(raw) {
  const s = String(raw || '').trim();
  const m6 = s.match(/^#([0-9a-f]{6})$/i);
  if (m6) return '#' + m6[1].toLowerCase();
  const m3 = s.match(/^#([0-9a-f]{3})$/i);
  if (m3) {
    return '#' + m3[1].split('').map((c) => c + c).join('').toLowerCase();
  }
  const mRgb = s.match(/^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})/i);
  if (mRgb) {
    const toHex = (n) => Math.max(0, Math.min(255, Number(n) || 0)).toString(16).padStart(2, '0');
    return `#${toHex(mRgb[1])}${toHex(mRgb[2])}${toHex(mRgb[3])}`;
  }
  return '';
}

function resolveCssColorToHex(expr) {
  const direct = normalizeHex(expr);
  if (direct) return direct;
  try {
    if (typeof document === 'undefined' || !document.createElement || typeof getComputedStyle !== 'function') return '';
    const probe = document.createElement('span');
    probe.style.cssText = 'position:fixed;left:-9999px;top:-9999px;visibility:hidden;pointer-events:none;';
    probe.style.color = expr;
    (document.body || document.documentElement)?.appendChild?.(probe);
    const resolved = getComputedStyle(probe)?.color || '';
    probe.remove?.();
    return normalizeHex(resolved);
  } catch {
    return '';
  }
}

function parseRgbFromHex(hex) {
  const h = normalizeHex(hex) || '#3274f6';
  return [
    parseInt(h.slice(1, 3), 16),
    parseInt(h.slice(3, 5), 16),
    parseInt(h.slice(5, 7), 16)
  ];
}

function interpolateHex(hexA, hexB, ratio) {
  const tVal = Math.max(0, Math.min(1, Number(ratio) || 0));
  const [r1, g1, b1] = parseRgbFromHex(hexA);
  const [r2, g2, b2] = parseRgbFromHex(hexB);
  const mix = (a, b) => Math.round(a + (b - a) * tVal).toString(16).padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

function computeSrgbRelativeLuminance(hex) {
  const [r, g, b] = parseRgbFromHex(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function computeContrastRatio(hexA, hexB) {
  const la = computeSrgbRelativeLuminance(hexA);
  const lb = computeSrgbRelativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function computeAccentContrastTokens(accentHex, activeTheme = 'dark') {
  const safeAccent = normalizeHex(accentHex) || '#3274f6';
  const isLight = activeTheme === 'light';
  const lum = computeSrgbRelativeLuminance(safeAccent);
  const whiteContrast = computeContrastRatio(safeAccent, '#ffffff');
  const darkContrast = computeContrastRatio(safeAccent, '#111114');
  const fg = whiteContrast >= 4.5 || whiteContrast >= darkContrast ? '#ffffff' : '#111114';
  const knob = lum > 0.68 ? '#18181b' : '#ffffff';

  let border = safeAccent;
  if (isLight && lum > 0.76) border = interpolateHex(safeAccent, '#18181b', 0.24);
  else if (!isLight && lum < 0.14) border = interpolateHex(safeAccent, '#ffffff', 0.28);

  let textColor = safeAccent;
  const surfaceBg = isLight ? '#ffffff' : '#181818';
  const targetMix = isLight ? '#111114' : '#ffffff';
  if (computeContrastRatio(textColor, surfaceBg) < 4.5) {
    for (let step = 1; step <= 10; step += 1) {
      const candidate = interpolateHex(safeAccent, targetMix, step * 0.1);
      textColor = candidate;
      if (computeContrastRatio(candidate, surfaceBg) >= 4.5) break;
    }
  }
  return { accent: safeAccent, fg, border, knob, text: textColor };
}

function resolveHostThemeMode() {
  try {
    if (typeof document !== 'undefined') {
      const rootEl = document.documentElement;
      const bodyEl = document.body;
      const attr = String(
        rootEl?.getAttribute?.('data-theme')
        || bodyEl?.getAttribute?.('data-theme')
        || ''
      ).trim().toLowerCase();
      if (attr === 'light' || attr === 'dark') return attr;
      if (rootEl?.classList?.contains?.('light') || bodyEl?.classList?.contains?.('light')) return 'light';
      if (rootEl?.classList?.contains?.('dark') || bodyEl?.classList?.contains?.('dark')) return 'dark';
      if (typeof getComputedStyle === 'function' && bodyEl) {
        const bgHex = normalizeHex(getComputedStyle(bodyEl)?.backgroundColor || '');
        if (bgHex) {
          return computeSrgbRelativeLuminance(bgHex) > 0.45 ? 'light' : 'dark';
        }
      }
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
  } catch { }
  return 'dark';
}

function resolveHostAccentColor() {
  const isValidHex = (h) => Boolean(h && /^#[0-9a-f]{6}$/i.test(h));
  const isNeutral = (h) => !isValidHex(h) || h === '#000000' || h === '#ffffff';
  try {
    if (typeof document !== 'undefined') {
      const inlinePrimary = document.documentElement?.style?.getPropertyValue?.('--primary')
        || document.body?.style?.getPropertyValue?.('--primary')
        || '';
      const inlineHex = resolveCssColorToHex(inlinePrimary);
      if (isValidHex(inlineHex)) return inlineHex;
      if (typeof getComputedStyle === 'function') {
        const styles = [
          document.documentElement ? getComputedStyle(document.documentElement) : null,
          document.body ? getComputedStyle(document.body) : null
        ].filter(Boolean);
        for (const st of styles) {
          for (const vn of ['--primary', '--color-primary']) {
            const hex = resolveCssColorToHex(st.getPropertyValue(vn));
            if (isValidHex(hex)) return hex;
          }
        }
        for (const st of styles) {
          for (const vn of ['--accent', '--color-accent', '--vscode-button-background', '--vscode-focusBorder', '--ring']) {
            const hex = resolveCssColorToHex(st.getPropertyValue(vn));
            if (!isNeutral(hex)) return hex;
          }
        }
      }
    }
  } catch { }
  return '#3274f6';
}

let cachedThemeVars = { theme: 'dark', tokens: computeAccentContrastTokens('#3274f6', 'dark'), hostBg: '' };
let sidebarAccountCtrl = null;
let hostSettingsCtrl = null;
let accountSwitchOverlayCtrl = null;

function refreshCachedThemeVars() {
  const theme = resolveHostThemeMode();
  const accent = resolveHostAccentColor();
  const tokens = computeAccentContrastTokens(accent, theme);
  let hostBg = '';
  try {
    if (typeof document !== 'undefined' && document.body && typeof getComputedStyle === 'function') {
      hostBg = normalizeHex(getComputedStyle(document.body)?.backgroundColor || '');
    }
  } catch { }
  cachedThemeVars = { theme, tokens, hostBg };
  return cachedThemeVars;
}

function syncHostSettingsThemeAttrs(targetNode = null) {
  const info = refreshCachedThemeVars();
  const targets = targetNode
    ? [targetNode]
    : [
        hostSettingsCtrl?.getAccountsPageHost?.(),
        sidebarAccountCtrl?.getHostElement?.(),
        accountSwitchOverlayCtrl?.getHostElement?.()
      ].filter(Boolean);
  if (!targets.length) return;
  const toneAttr = info.theme === 'light' ? 'light' : '';
  for (const target of targets) {
    try {
      setAttrIfChanged(target, 'data-theme', info.theme);
      if (toneAttr) setAttrIfChanged(target, 'data-panel-tone', toneAttr);
      else removeAttrIfPresent(target, 'data-panel-tone');
      setStylePropIfChanged(target, '--ag-host-bg', info.hostBg);
      setStylePropIfChanged(target, '--ag-host-accent', info.tokens.accent);
      setStylePropIfChanged(target, '--ag-accent', info.tokens.accent);
      setStylePropIfChanged(target, '--ag-host-accent-fg', info.tokens.fg);
      setStylePropIfChanged(target, '--ag-host-accent-border', info.tokens.border);
      setStylePropIfChanged(target, '--ag-host-accent-knob', info.tokens.knob);
      setStylePropIfChanged(target, '--ag-host-accent-text', info.tokens.text);
    } catch { }
  }
}

// =========================================================================
// IPC / Live-HTTP 双向桥接（不篡改任何原生全局 API）
// =========================================================================
function getLiveBridgeConfig() {
  try {
    const b = (typeof window !== 'undefined' && window.__AG_METER_LIVE_BRIDGE__) || null;
    if (b && typeof b.url === 'string' && b.url && typeof b.token === 'string' && b.token) {
      return b;
    }
  } catch { }
  return null;
}

async function callLiveBridge(endpoint, body = {}) {
  const b = getLiveBridgeConfig();
  if (!b || typeof fetch !== 'function') {
    throw new Error('后端桥接未就绪');
  }
  const resp = await fetch(`${b.url.replace(/\/+$/, '')}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-AG-Live-Token': b.token
    },
    body: JSON.stringify(body || {})
  });
  return resp.json();
}

const api = {
  async getAccountsOverview() {
    if (typeof window?.contextMeterAPI?.getAccountsOverview === 'function') {
      return window.contextMeterAPI.getAccountsOverview();
    }
    return callLiveBridge('/accounts-overview', {});
  },
  async accountsAction(payload) {
    if (typeof window?.contextMeterAPI?.accountsAction === 'function') {
      return window.contextMeterAPI.accountsAction(payload || {});
    }
    return callLiveBridge('/accounts-action', payload || {});
  },
  async getQuota(opts) {
    if (typeof window?.contextMeterAPI?.getQuota === 'function') {
      return window.contextMeterAPI.getQuota(opts);
    }
    return callLiveBridge('/quota', opts || {});
  },
  async getModulesStatus() {
    if (typeof window?.contextMeterAPI?.getModulesStatus === 'function') {
      return window.contextMeterAPI.getModulesStatus();
    }
    return callLiveBridge('/modules-status', {});
  },
  async toggleModule(name, enable, opts) {
    if (typeof window?.contextMeterAPI?.toggleModule === 'function') {
      return window.contextMeterAPI.toggleModule(name, enable, opts || {});
    }
    return callLiveBridge('/toggle-module', { name, enable, opts: opts || {} });
  },
  async testProxy(proxyUrl) {
    if (typeof window?.contextMeterAPI?.testProxy === 'function') {
      return window.contextMeterAPI.testProxy(proxyUrl);
    }
    return callLiveBridge('/test-proxy', { proxyUrl });
  },
  async restartHost() {
    if (typeof window?.contextMeterAPI?.restartHost === 'function') {
      return window.contextMeterAPI.restartHost();
    }
    return { ok: true, supported: false };
  },
  async getMaintenanceStatus(opts) {
    if (typeof window?.contextMeterAPI?.getMaintenanceStatus === 'function') {
      return window.contextMeterAPI.getMaintenanceStatus(opts || {});
    }
    return callLiveBridge('/maintenance-status', opts || {});
  },
  async maintenanceAction(payload) {
    if (typeof window?.contextMeterAPI?.maintenanceAction === 'function') {
      return window.contextMeterAPI.maintenanceAction(payload || {});
    }
    return callLiveBridge('/maintenance-action', payload || {});
  },
  openExternal(url) {
    const clean = String(url || '').trim();
    if (!clean) return;
    if (typeof window?.contextMeterAPI?.openExternal === 'function') {
      void window.contextMeterAPI.openExternal(clean);
      return;
    }
    try { window.open?.(clean, '_blank', 'noopener,noreferrer'); } catch { }
  }
};

// =========================================================================
// 渲染状态管理
// =========================================================================
let disposed = false;
let hideAccountEmail = false;
try {
  if (typeof localStorage !== 'undefined') {
    hideAccountEmail = localStorage.getItem(HIDE_EMAIL_STORAGE_KEY) === '1';
  }
} catch { }

const accountsUiState = {
  overview: { accounts: [], activeAccountEmail: null },
  toolsPreview: null,
  busy: false,
  feedback: '',
  feedbackTone: 'idle'
};

const quotaState = {
  snapshot: null,
  planStatus: null,
  error: null
};

const modulesState = {
  directBackupAccountQuotaQueryEnabled: false,
  chineseEnabled: false,
  chineseNeedsRestart: false,
  proxyEnabled: false,
  proxyUrl: 'http://127.0.0.1:7890',
  proxyNeedsRestart: false,
  proxyInputDirty: false,
  proxyTesting: false,
  proxyStatusText: '',
  saving: false
};

const maintenanceState = {
  busy: false,
  guardBusy: false,
  currentVersion: METER_RENDERER_VERSION,
  localUpdateAvailable: false,
  remoteUpdateAvailable: false,
  updateAvailable: false,
  installedCommitSha: null,
  remote: null,
  statusText: '',
  lastMaintenance: null,
  guard: {
    enabled: false,
    registered: false,
    supported: true,
    nodeBinAvailable: true,
    intervalMinutes: 10,
    status: 'disabled',
    diskPatched: null,
    lastCheckAt: null,
    lastRecoveredAt: null,
    lastError: null,
    recoverCount: 0
  }
};

const refreshingAccountEmails = new Set();
let accountSwitchRestartTriggered = false;
let pendingDirectPersistPromise = null;
let nsHostToastText = '';
let nsHostToastTimer = null;
let feedbackAutoClearTimer = null;
let lastHostQuotaSyncAtMs = 0;
let hostQuotaSyncInFlight = null;
let bootSyncRetryTimers = [];
let onWindowFocusSync = null;
let onDocVisibilitySync = null;

function setAccountFeedback(text, tone = 'idle', autoDismissMs = 5500) {
  if (feedbackAutoClearTimer) {
    clearTimeout(feedbackAutoClearTimer);
    feedbackAutoClearTimer = null;
  }
  const clean = String(text || '').trim();
  accountsUiState.feedback = clean;
  accountsUiState.feedbackTone = clean ? tone : 'idle';
  if (clean && Number(autoDismissMs) > 0) {
    feedbackAutoClearTimer = setTimeout(() => {
      feedbackAutoClearTimer = null;
      if (accountsUiState.feedback === clean) {
        accountsUiState.feedback = '';
        accountsUiState.feedbackTone = 'idle';
        renderAllUi();
      }
    }, Number(autoDismissMs));
  }
  renderAllUi();
}

function showNativeSettingsToast(msg) {
  const clean = String(msg || '').trim();
  if (!clean) return;
  nsHostToastText = clean;
  if (nsHostToastTimer) clearTimeout(nsHostToastTimer);
  nsHostToastTimer = setTimeout(() => {
    nsHostToastText = '';
  }, 3100);
  if (hostSettingsCtrl?.isHostPageSelected?.()) {
    hostSettingsCtrl.renderPage?.();
  } else {
    showFeedbackToast(clean, { durationMs: 3000 });
  }
}

function renderAllUi(forceSidebar = false) {
  if (disposed) return;
  try { sidebarAccountCtrl?.render?.(forceSidebar); } catch { }
  try { hostSettingsCtrl?.renderPage?.(); } catch { }
}

function toggleHideAccountEmail(forceVal = null) {
  hideAccountEmail = typeof forceVal === 'boolean' ? forceVal : !hideAccountEmail;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HIDE_EMAIL_STORAGE_KEY, hideAccountEmail ? '1' : '0');
    }
  } catch { }
  renderAllUi(true);
}

function applyModulesResponse(res) {
  if (!res || !res.data || !res.data.modules) return;
  const mods = res.data.modules;
  const rt = res.runtime || {};
  modulesState.directBackupAccountQuotaQueryEnabled = mods.meter?.directBackupAccountQuotaQueryEnabled === true;
  modulesState.chineseEnabled = Boolean(mods.chinese?.enabled && String(mods.chinese?.language || '').toLowerCase() !== 'en');
  modulesState.chineseNeedsRestart = Boolean(rt.chineseNeedsRestart);
  modulesState.proxyEnabled = Boolean(mods.proxy?.enabled);
  if (!modulesState.proxyInputDirty && typeof mods.proxy?.proxyUrl === 'string' && mods.proxy.proxyUrl.trim()) {
    modulesState.proxyUrl = mods.proxy.proxyUrl.trim();
  }
  modulesState.proxyNeedsRestart = Boolean(rt.proxyNeedsRestart);
}

async function refreshModulesStatus() {
  try {
    const res = await api.getModulesStatus();
    if (res?.ok) {
      applyModulesResponse(res);
      renderAllUi();
    }
    return res;
  } catch {
    return null;
  }
}

function syncActiveQuotaSnapshotFromOverview(overview, refreshedEmail = '') {
  const accts = Array.isArray(overview?.accounts) ? overview.accounts : [];
  const norm = String(refreshedEmail || '').trim().toLowerCase();
  const target = (norm ? accts.find((a) => a && String(a.email || '').trim().toLowerCase() === norm) : null)
    || accts.find((a) => a && a.isActive)
    || null;
  if (target?.quotaSnapshot && Array.isArray(target.quotaSnapshot.pools) && target.quotaSnapshot.pools.length > 0) {
    quotaState.snapshot = target.quotaSnapshot;
    quotaState.error = null;
  }
}

async function refreshAccountsOverview({ silent = false } = {}) {
  try {
    const ov = await api.getAccountsOverview();
    if (ov && Array.isArray(ov.accounts)) {
      accountsUiState.overview = ov;
      if (!quotaState.snapshot) syncActiveQuotaSnapshotFromOverview(ov);
      renderAllUi();
      return ov;
    }
    if (!silent && ov?.error) {
      setAccountFeedback(translateBackendText(ov.error), 'error');
    }
  } catch (e) {
    if (!silent) {
      setAccountFeedback(translateBackendText(e?.message || t('accounts.actionFail')), 'error');
    }
  }
  return accountsUiState.overview;
}

async function previewAntigravityTools() {
  try {
    const res = await api.accountsAction({ action: 'preview_tools' });
    if (res && typeof res === 'object') {
      accountsUiState.toolsPreview = res;
      hostSettingsCtrl?.renderPage?.();
    }
  } catch { }
}

function hasExpiredActiveResetWindow(snapshot, nowMs = Date.now()) {
  const pools = Array.isArray(snapshot?.pools) ? snapshot.pools : [];
  if (!pools.length) return false;
  const fetchedAtMs = Number(snapshot?.fetchedAtMs || 0);
  for (const pool of pools) {
    if (!pool || pool.noPermission) continue;
    const buckets = Array.isArray(pool.buckets) ? pool.buckets : [];
    for (const b of buckets) {
      if (!b || b.isIncompleteSource) continue;
      const rawReset = (b.resetAtMs !== null && b.resetAtMs !== undefined && b.resetAtMs !== '') ? Number(b.resetAtMs) : NaN;
      const resetIso = b.resetTimeIso || b.resetTime || null;
      const resetAtMs = (Number.isFinite(rawReset) && rawReset > 0)
        ? rawReset
        : (resetIso ? Date.parse(resetIso) : NaN);
      if (Number.isFinite(resetAtMs) && resetAtMs > 0 && resetAtMs <= nowMs) {
        const bFetched = Number(b.fetchedAtMs || fetchedAtMs || 0);
        if (!bFetched || bFetched < resetAtMs) return true;
      }
    }
  }
  return false;
}

async function syncQuotaFromHost(force = false, opts = {}) {
  if (hostQuotaSyncInFlight && !force) return hostQuotaSyncInFlight;
  const run = (async () => {
    try {
      const res = await api.getQuota({ force: Boolean(force), manual: Boolean(opts.manual) });
      if (res?.ok) {
        if (res.data?.snapshot) {
          quotaState.snapshot = res.data.snapshot;
          quotaState.planStatus = res.data.planStatus || res.data.snapshot.planStatus || null;
          quotaState.error = null;
          lastHostQuotaSyncAtMs = Date.now();
        }
        if (res.overview && Array.isArray(res.overview.accounts)) {
          accountsUiState.overview = res.overview;
        }
        renderAllUi();
        return res;
      }
      quotaState.error = res?.error || t('accounts.actionFail');
      return res;
    } catch (e) {
      quotaState.error = e?.message || t('accounts.actionFail');
      return { ok: false, error: quotaState.error };
    } finally {
      if (hostQuotaSyncInFlight === run) hostQuotaSyncInFlight = null;
    }
  })();
  hostQuotaSyncInFlight = run;
  return run;
}

function syncQuotaFromHostIfStale({ minIntervalMs = 20000, force = false } = {}) {
  if (disposed || accountsUiState.busy) return Promise.resolve(null);
  const nowMs = Date.now();
  const accts = Array.isArray(accountsUiState.overview?.accounts) ? accountsUiState.overview.accounts : [];
  const activeAcc = accts.find((a) => a && a.isActive) || null;
  const currentSnap = quotaState.snapshot || activeAcc?.quotaSnapshot || null;
  const hasPools = Boolean(currentSnap && Array.isArray(currentSnap.pools) && currentSnap.pools.length > 0);
  const crossedReset = hasPools && hasExpiredActiveResetWindow(currentSnap, nowMs);
  const isStale = !lastHostQuotaSyncAtMs || (nowMs - lastHostQuotaSyncAtMs) >= minIntervalMs;
  if (!force && hasPools && !crossedReset && !isStale) {
    return Promise.resolve(null);
  }
  return syncQuotaFromHost(Boolean(force || crossedReset), { manual: false });
}

async function performAccountAction(action, extra = {}) {
  const isRefreshOnly = action === 'refresh_quota'
    || action === 'verify_account'
    || action === 'oauth_cancel'
    || action === 'preview_tools'
    || action === 'set_quick_switch_hidden'
    || action === 'dismiss_error';
  if (!isRefreshOnly) {
    accountsUiState.busy = true;
    renderAllUi();
  }
  try {
    const out = await api.accountsAction({ action, ...(extra || {}) });
    if (out?.overview && Array.isArray(out.overview.accounts)) {
      accountsUiState.overview = out.overview;
    }
    return out;
  } catch (e) {
    return { ok: false, error: e?.message || t('accounts.actionFail') };
  } finally {
    if (!isRefreshOnly) {
      accountsUiState.busy = false;
    }
    renderAllUi();
  }
}

async function setDirectGoogleApiEnabled(nextVal, { persist = true } = {}) {
  const prev = modulesState.directBackupAccountQuotaQueryEnabled;
  modulesState.directBackupAccountQuotaQueryEnabled = Boolean(nextVal);
  renderAllUi();
  if (!persist) return { ok: true };
  const p = api.toggleModule('meter', Boolean(nextVal), {
    key: 'directBackupAccountQuotaQueryEnabled',
    directBackupAccountQuotaQueryEnabled: Boolean(nextVal)
  }).then((res) => {
    if (res?.ok) {
      applyModulesResponse(res);
    } else {
      modulesState.directBackupAccountQuotaQueryEnabled = prev;
    }
    renderAllUi();
    return res;
  }).catch((err) => {
    modulesState.directBackupAccountQuotaQueryEnabled = prev;
    renderAllUi();
    return { ok: false, error: err?.message || t('msg.unknownErr') };
  }).finally(() => {
    if (pendingDirectPersistPromise === p) pendingDirectPersistPromise = null;
  });
  pendingDirectPersistPromise = p;
  return p;
}

// =========================================================================
// 核心交互闭环（与 v0.9.9 保持一致）
// =========================================================================
function openPluginAccountsTab(opts = {}) {
  if (hostSettingsCtrl && typeof hostSettingsCtrl.openHostAccountsPage === 'function') {
    const res = hostSettingsCtrl.openHostAccountsPage({
      autoOpenHost: opts.autoOpenHost !== false,
      onResolved: () => {
        void refreshAccountsOverview({ silent: true });
        void refreshModulesStatus();
        void refreshMaintenanceStatus({ checkRemote: false });
        void previewAntigravityTools();
        void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
      }
    });
    if (res?.ok || res?.pending) {
      void refreshAccountsOverview({ silent: true });
      void refreshModulesStatus();
      void refreshMaintenanceStatus({ checkRemote: false });
      void previewAntigravityTools();
      void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
      return res;
    }
  }
  return { ok: false };
}

function openNativeHostAccountSettings() {
  try {
    hostSettingsCtrl?.deactivateHostPage?.();
    if (!hostSettingsCtrl?.isHostModalOpen?.()) {
      const btn = document.querySelector?.('[data-testid="settings-button"]');
      if (btn && typeof btn.click === 'function') {
        const wasHidden = Boolean(btn.hidden);
        try { if (wasHidden) btn.hidden = false; btn.click(); } finally { if (wasHidden) btn.hidden = true; }
      }
    }
  } catch { }
}

async function triggerSmoothAccountSwitch(targetEmail) {
  const cleanEmail = String(targetEmail || '').trim();
  if (!cleanEmail) return { ok: false, error: t('accounts.actionFail') };
  if (accountsUiState.busy || accountSwitchRestartTriggered) {
    const busyMsg = t('sidebarAccount.busyBlocked');
    showNativeSettingsToast(busyMsg);
    return { ok: false, busy: true, error: busyMsg };
  }

  const ov = accountsUiState.overview || { accounts: [] };
  const accts = Array.isArray(ov.accounts) ? ov.accounts : [];
  const activeAcc = accts.find((a) => a && a.isActive) || null;
  const matchedAcc = accts.find((a) => a && String(a.email || '').trim().toLowerCase() === cleanEmail.toLowerCase()) || null;
  const fromLabel = activeAcc
    ? (hideAccountEmail ? (activeAcc.maskedEmail || activeAcc.email) : activeAcc.email)
    : t('sidebarAccount.unsigned');
  const displayLabel = hideAccountEmail ? (matchedAcc?.maskedEmail || cleanEmail) : cleanEmail;

  accountSwitchOverlayCtrl?.show?.({
    phase: 'switching',
    email: cleanEmail,
    fromEmail: activeAcc?.email || '',
    title: t('accountsPage.switchOverlayTitle'),
    detail: `${fromLabel} → ${displayLabel}`
  });

  const out = await performAccountAction('switch', {
    email: cleanEmail,
    deferRestart: true
  });

  if (out && out.ok === true && out.verifiedEffective === true && !out.restartPending) {
    const doneMsg = translateBackendText(out.message || t('accountsPage.switchOverlayDone'));
    accountSwitchOverlayCtrl?.show?.({
      phase: 'done',
      email: cleanEmail,
      fromEmail: activeAcc?.email || '',
      title: t('accountsPage.switchOverlayDone'),
      detail: displayLabel,
      autoDismissMs: 1400
    });
    showNativeSettingsToast(doneMsg);
    void syncQuotaFromHost(true, { manual: false });
    return { ...out, overlayMode: 'verified_switched' };
  }

  if (out?.cancelled) {
    accountSwitchOverlayCtrl?.hide?.();
    return out;
  }

  if ((out?.pendingRestart || out?.restartPending) && !out?.officialManualSwitchRequired && !out?.nativeSignOutGuidance) {
    const pendingMsg = translateBackendText(out.message || out.error || t('accountsPage.switchOverlayRestarting'));
    const canRestartNow = Boolean(out?.canAutoRestart && typeof window?.contextMeterAPI?.restartHost === 'function');
    if (canRestartNow) {
      if (accountSwitchRestartTriggered) {
        return { ...out, restartTriggered: false, duplicateRestartBlocked: true, overlayMode: 'restarting' };
      }
      accountSwitchRestartTriggered = true;
      accountSwitchOverlayCtrl?.show?.({
        phase: 'restarting',
        email: cleanEmail,
        fromEmail: activeAcc?.email || '',
        title: t('accountsPage.switchOverlayRestarting'),
        detail: `${fromLabel} → ${displayLabel}`
      });
      showNativeSettingsToast(pendingMsg);
      try {
        const restartRes = await api.restartHost();
        if (restartRes && (restartRes.ok === false || restartRes.supported === false)) {
          accountSwitchRestartTriggered = false;
          const restartErr = translateBackendText(restartRes.error || t('accountsPage.switchOverlayManual'));
          accountSwitchOverlayCtrl?.show?.({
            phase: 'error',
            email: cleanEmail,
            fromEmail: activeAcc?.email || '',
            title: t('accounts.actionFail'),
            detail: restartErr,
            canCancel: true,
            onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
            autoDismissMs: 4200
          });
          showNativeSettingsToast(restartErr);
          return { ...out, ok: false, restartTriggered: false, error: restartErr, overlayMode: 'restart_failed' };
        }
        return { ...out, restartTriggered: true, overlayMode: 'restarting' };
      } catch (err) {
        accountSwitchRestartTriggered = false;
        const restartErr = translateBackendText(err?.message || t('accounts.actionFail'));
        accountSwitchOverlayCtrl?.show?.({
          phase: 'error',
          email: cleanEmail,
          fromEmail: activeAcc?.email || '',
          title: t('accounts.actionFail'),
          detail: restartErr,
          canCancel: true,
          onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
          autoDismissMs: 4200
        });
        showNativeSettingsToast(restartErr);
        return { ...out, ok: false, restartTriggered: false, error: restartErr, overlayMode: 'restart_failed' };
      }
    }
    accountSwitchOverlayCtrl?.show?.({
      phase: 'manual',
      email: cleanEmail,
      fromEmail: activeAcc?.email || '',
      title: t('accountsPage.switchOverlayDone'),
      detail: pendingMsg,
      canCancel: true,
      cancelLabel: currentPanelLanguage === 'en' ? 'OK' : '知道了',
      onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
      autoDismissMs: 4200
    });
    showNativeSettingsToast(pendingMsg);
    return { ...out, restartTriggered: false, overlayMode: 'pending_manual_restart' };
  }

  if (out?.officialManualSwitchRequired || out?.nativeSignOutGuidance) {
    const guideDetail = t('accountsPage.switchOverlayNativeGuideDetail', { from: fromLabel, to: displayLabel });
    const runVerifyActive = () => {
      void (async () => {
        const det = await performAccountAction('detect_active');
        const latestActive = String(det?.overview?.activeAccountEmail || det?.active?.email || '').trim();
        if (latestActive && latestActive.toLowerCase() === cleanEmail.toLowerCase()) {
          const verifiedMsg = t('accountsPage.nativeLoginVerified', { account: displayLabel });
          accountSwitchOverlayCtrl?.show?.({
            phase: 'done',
            email: cleanEmail,
            fromEmail: activeAcc?.email || '',
            title: t('accountsPage.switchOverlayDone'),
            detail: verifiedMsg,
            autoDismissMs: 2200
          });
          showNativeSettingsToast(verifiedMsg);
          void syncQuotaFromHost(true, { manual: false });
        } else {
          const stillMsg = t('accountsPage.switchOverlayStillOriginal', { current: latestActive || fromLabel });
          showNativeSettingsToast(stillMsg);
          accountSwitchOverlayCtrl?.show?.({
            phase: 'native_guide',
            email: cleanEmail,
            fromEmail: latestActive || activeAcc?.email || '',
            title: t('accountsPage.switchOverlayNativeGuideTitle'),
            detail: stillMsg,
            canOpenNative: true,
            onOpenNative: () => openNativeHostAccountSettings(),
            canVerify: true,
            onVerify: runVerifyActive,
            canCancel: true,
            onCancel: () => accountSwitchOverlayCtrl?.hide?.()
          });
        }
      })();
    };
    accountSwitchOverlayCtrl?.show?.({
      phase: 'native_guide',
      email: cleanEmail,
      fromEmail: activeAcc?.email || '',
      title: t('accountsPage.switchOverlayNativeGuideTitle'),
      detail: guideDetail,
      canOpenNative: true,
      onOpenNative: () => openNativeHostAccountSettings(),
      canVerify: true,
      onVerify: runVerifyActive,
      canCancel: true,
      onCancel: () => accountSwitchOverlayCtrl?.hide?.()
    });
    showNativeSettingsToast(t('accountsPage.switchOverlayManual'));
    return { ...(out || {}), ok: false, officialManualSwitchRequired: true };
  }

  const errMsg = translateBackendText(out?.error || out?.message || t('accounts.actionFail'));
  setAccountFeedback(errMsg, 'error');
  accountSwitchOverlayCtrl?.show?.({
    phase: 'error',
    email: cleanEmail,
    fromEmail: activeAcc?.email || '',
    title: t('accounts.actionFail'),
    detail: errMsg,
    canCancel: true,
    onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
    onRetry: () => { void triggerSmoothAccountSwitch(cleanEmail); },
    autoDismissMs: 5000
  });
  showNativeSettingsToast(errMsg);
  renderAllUi();
  return out || { ok: false, error: errMsg };
}

async function refreshAccountQuotaWithMotion(emailArg, opts = {}) {
  const ov = accountsUiState.overview || { accounts: [] };
  const accts = Array.isArray(ov.accounts) ? ov.accounts : [];
  const activeAcc = accts.find((a) => a && a.isActive) || null;
  const resolvedEmail = String(emailArg || activeAcc?.email || '').trim();
  const normEmail = resolvedEmail.toLowerCase();
  const targetAcc = accts.find((a) => a && String(a.email || '').trim().toLowerCase() === normEmail) || activeAcc || null;
  const isActive = Boolean(opts.isActive || targetAcc?.isActive || (activeAcc && String(activeAcc.email || '').trim().toLowerCase() === normEmail));
  const hasRefreshToken = Boolean(opts.hasRefreshToken ?? targetAcc?.hasRefreshToken);

  if (normEmail && refreshingAccountEmails.has(normEmail)) {
    return { ok: false, busy: true };
  }
  if (normEmail) refreshingAccountEmails.add(normEmail);

  if (resolvedEmail && hostSettingsCtrl?.beginAccountsRefreshMotion) {
    hostSettingsCtrl.beginAccountsRefreshMotion(resolvedEmail);
  }

  let ok = false;
  let feedbackMsg = '';
  let errorMsg = '';

  try {
    if (resolvedEmail && (hasRefreshToken || !isActive)) {
      const out = await performAccountAction('refresh_quota', { email: resolvedEmail, force: true, manual: true });
      if (out && out.ok === true) {
        ok = true;
        feedbackMsg = t('accountsPage.refreshDone');
        if (isActive) {
          syncActiveQuotaSnapshotFromOverview(out.overview || accountsUiState.overview, resolvedEmail);
        }
      } else {
        const errStr = String(out?.error || out?.message || '');
        if (isActive && /缺少可刷新凭据|missing.*refresh|refresh_token|未登录/i.test(errStr)) {
          await syncQuotaFromHost(true, { manual: true });
          ok = !quotaState.error;
          feedbackMsg = ok ? t('accountsPage.refreshDone') : '';
          errorMsg = ok ? '' : String(quotaState.error || t('accounts.actionFail'));
        } else {
          ok = false;
          errorMsg = translateBackendText(errStr || t('accounts.actionFail'));
        }
      }
    } else {
      await syncQuotaFromHost(true, { manual: true });
      ok = !quotaState.error;
      feedbackMsg = ok ? t('accountsPage.refreshDone') : '';
      errorMsg = ok ? '' : String(quotaState.error || t('accounts.actionFail'));
    }
  } catch (err) {
    ok = false;
    errorMsg = translateBackendText(err?.message || t('accounts.actionFail'));
  } finally {
    if (normEmail) refreshingAccountEmails.delete(normEmail);
    if (ok) {
      setAccountFeedback(feedbackMsg || t('accountsPage.refreshDone'), 'success', 4000);
    } else if (errorMsg) {
      setAccountFeedback(errorMsg, 'error', 6000);
    }
    if (resolvedEmail && hostSettingsCtrl?.completeAccountsRefreshMotion) {
      hostSettingsCtrl.completeAccountsRefreshMotion(resolvedEmail, {
        ok,
        data: buildHostAccountsPageSnapshot()
      });
    }
    sidebarAccountCtrl?.render?.();
    if (!opts.suppressToast) {
      if (ok) showNativeSettingsToast(feedbackMsg || t('accountsPage.refreshDone'));
      else if (errorMsg) showNativeSettingsToast(errorMsg);
    }
  }
  return { ok, message: feedbackMsg, error: errorMsg };
}

async function removeAccountDirect(targetEmail) {
  if (!targetEmail || accountsUiState.busy) return { ok: false, busy: Boolean(accountsUiState.busy) };
  const out = await performAccountAction('remove', { email: targetEmail });
  if (out && out.ok) {
    const okText = t('accounts.removeSuccess', { email: targetEmail });
    setAccountFeedback(okText, 'success', 4000);
    renderAllUi(true);
    showNativeSettingsToast(okText);
    return out;
  }
  const errDetail = translateBackendText(out?.error || t('accounts.actionFail'));
  setAccountFeedback(errDetail, 'error', 6000);
  showNativeSettingsToast(errDetail);
  return out || { ok: false, error: errDetail };
}

function openTopLayerDirectApiModal({ mode = 'direct_confirm', onConfirm = null, onImportCurrent = null, onCancel = null } = {}) {
  try {
    const existing = document.getElementById('ag-direct-api-guard-modal');
    if (existing) existing.remove();
    const isLight = cachedThemeVars.theme === 'light';
    const backdrop = document.createElement('div');
    backdrop.id = 'ag-direct-api-guard-modal';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('data-ag-no-drag-surface', 'true');
    backdrop.style.cssText = 'position:fixed;inset:0;z-index:2147483640;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,0.52);-webkit-app-region:no-drag;app-region:no-drag;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei UI","Segoe UI",system-ui,sans-serif;';
    const card = document.createElement('div');
    const cardBg = isLight ? '#ffffff' : '#1e1e22';
    const cardFg = isLight ? '#141416' : '#f4f4f6';
    const cardBd = isLight ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.14)';
    card.style.cssText = `width:min(460px,100%);border-radius:14px;border:1px solid ${cardBd};background:${cardBg};color:${cardFg};padding:20px;box-shadow:0 20px 48px rgba(0,0,0,${isLight ? '0.18' : '0.48'});display:flex;flex-direction:column;gap:12px;-webkit-app-region:no-drag;`;
    const titleEl = document.createElement('h3');
    titleEl.style.cssText = 'margin:0;font-size:14px;font-weight:600;line-height:1.45;';
    const bodyEl = document.createElement('p');
    bodyEl.style.cssText = `margin:0;font-size:12.5px;line-height:1.6;color:${isLight ? '#52525b' : '#a1a1aa'};`;
    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:4px;';
    const cleanup = () => {
      try { document.removeEventListener('keydown', onKey, true); } catch { }
      try { backdrop.remove(); } catch { }
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault?.();
        ev.stopPropagation?.();
        cleanup();
        try { onCancel?.(); } catch { }
      }
    };
    const mkBtn = (label, variant, handler) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      const accent = cachedThemeVars.tokens?.accent || '#3274f6';
      const accentFg = cachedThemeVars.tokens?.fg || '#ffffff';
      const bg = variant === 'primary'
        ? accent
        : (variant === 'danger'
          ? (isLight ? 'rgba(220,38,38,0.10)' : 'rgba(239,68,68,0.18)')
          : (isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'));
      const fg = variant === 'primary'
        ? accentFg
        : (variant === 'danger' ? (isLight ? '#b91c1c' : '#fca5a5') : cardFg);
      const bd = variant === 'danger' ? '1px solid rgba(239,68,68,0.42)' : `1px solid ${cardBd}`;
      b.style.cssText = `height:32px;padding:0 13px;border-radius:8px;border:${bd};background:${bg};color:${fg};font-size:12px;font-weight:500;cursor:pointer;-webkit-app-region:no-drag;transition:transform 90ms ease,filter 120ms ease;`;
      b.addEventListener('click', () => {
        cleanup();
        try { handler?.(); } catch { }
      });
      return b;
    };
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        cleanup();
        try { onCancel?.(); } catch { }
      }
    });
    document.addEventListener('keydown', onKey, true);

    if (mode === 'add_account_blocked') {
      titleEl.textContent = t('accounts.addBlockedTitle');
      bodyEl.textContent = t('accounts.addBlockedBody');
      actions.appendChild(mkBtn(t('accounts.addBlockedCancelBtn'), 'neutral', onCancel));
      actions.appendChild(mkBtn(t('accounts.addBlockedEnableBtn'), 'neutral', () => {
        openTopLayerDirectApiModal({ mode: 'direct_confirm', onConfirm, onCancel });
      }));
      actions.appendChild(mkBtn(t('accounts.addBlockedImportBtn'), 'primary', onImportCurrent));
    } else {
      titleEl.textContent = t('ns.directBackupQuota.confirmTitle');
      bodyEl.textContent = t('ns.directBackupQuota.confirmBody');
      actions.appendChild(mkBtn(t('ns.directBackupQuota.confirmCancel'), 'neutral', onCancel));
      actions.appendChild(mkBtn(t('ns.directBackupQuota.confirmOk'), 'danger', onConfirm));
    }
    card.appendChild(titleEl);
    card.appendChild(bodyEl);
    card.appendChild(actions);
    backdrop.appendChild(card);
    (document.body || document.documentElement).appendChild(backdrop);
    return backdrop;
  } catch {
    return null;
  }
}

async function triggerOAuthAddAccount(opts = {}) {
  const showSaveErr = (persistRes, retryFn) => {
    const reason = translateBackendText(persistRes?.error || t('msg.unknownErr'));
    const errMsg = t('prefs.saveError', { reason });
    accountSwitchOverlayCtrl?.show?.({
      phase: 'error',
      title: t('accountsPage.btnAddAccount'),
      detail: errMsg,
      canCancel: true,
      onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
      onRetry: retryFn,
      autoDismissMs: 0
    });
    showNativeSettingsToast(errMsg);
    return { ok: false, saveFailed: true, error: errMsg };
  };
  const enableDirectAndStart = async () => {
    const persistRes = await setDirectGoogleApiEnabled(true, { persist: true });
    if (!persistRes || persistRes.ok !== true) {
      return showSaveErr(persistRes, () => { void enableDirectAndStart(); });
    }
    return triggerOAuthAddAccount({ ...opts, afterDirectConfirm: true });
  };
  if (!modulesState.directBackupAccountQuotaQueryEnabled && !opts.afterDirectConfirm) {
    openTopLayerDirectApiModal({
      mode: 'add_account_blocked',
      onImportCurrent: () => {
        void (async () => {
          const out = await performAccountAction('import_current');
          if (out?.ok) {
            if (out.overview) syncActiveQuotaSnapshotFromOverview(out.overview, out.account?.email);
            void syncQuotaFromHostIfStale({ minIntervalMs: 5000 });
          }
          showNativeSettingsToast(out?.ok
            ? translateBackendText(out.message || t('accounts.actionDone'))
            : translateBackendText(out?.error || t('accounts.actionFail')));
        })();
      },
      onConfirm: () => { void enableDirectAndStart(); }
    });
    return { ok: false, blockedByPolicy: true, reason: 'direct_query_disabled' };
  }
  if (accountsUiState.busy) {
    const busyMsg = t('sidebarAccount.busyBlocked');
    showNativeSettingsToast(busyMsg);
    return { ok: false, busy: true, error: busyMsg };
  }
  if (pendingDirectPersistPromise) {
    const pendingRes = await pendingDirectPersistPromise;
    if (!pendingRes || pendingRes.ok !== true) {
      return showSaveErr(pendingRes, () => { void enableDirectAndStart(); });
    }
  }
  accountSwitchOverlayCtrl?.show?.({
    phase: 'switching',
    title: t('accountsPage.btnAddAccount'),
    detail: t('sidebarAccount.loginWaiting'),
    canCancel: true,
    onCancel: () => {
      void performAccountAction('oauth_cancel');
      accountSwitchOverlayCtrl?.hide?.();
    }
  });
  const out = await performAccountAction('oauth_login');
  if (out?.cancelled) {
    accountSwitchOverlayCtrl?.hide?.();
    showNativeSettingsToast(t('sidebarAccount.loginCancelled'));
    return out;
  }
  if (out?.ok) {
    const doneMsg = translateBackendText(out.message || t('accounts.actionDone'));
    accountSwitchOverlayCtrl?.show?.({
      phase: 'done',
      email: out.account?.email || '',
      title: t('accountsPage.btnAddAccount'),
      detail: doneMsg,
      autoDismissMs: 2000
    });
    showNativeSettingsToast(doneMsg);
    void refreshAccountsOverview({ silent: true });
    return out;
  }
  const errMsg = translateBackendText(out?.error || t('accounts.actionFail'));
  accountSwitchOverlayCtrl?.show?.({
    phase: 'error',
    title: t('accountsPage.btnAddAccount'),
    detail: errMsg,
    canCancel: true,
    onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
    onRetry: () => { void triggerOAuthAddAccount(opts); },
    autoDismissMs: 6000
  });
  showNativeSettingsToast(errMsg);
  return out;
}

// =========================================================================
// 客户端汉化 & 免 TUN 代理操作
// =========================================================================
async function refreshMaintenanceStatus({ checkRemote = false } = {}) {
  try {
    const res = await api.getMaintenanceStatus({ checkRemote: Boolean(checkRemote) });
    if (res?.ok) {
      maintenanceState.currentVersion = res.currentVersion || METER_RENDERER_VERSION;
      maintenanceState.localUpdateAvailable = Boolean(res.localUpdateAvailable);
      maintenanceState.remoteUpdateAvailable = Boolean(res.remoteUpdateAvailable);
      maintenanceState.updateAvailable = Boolean(res.updateAvailable);
      maintenanceState.installedCommitSha = res.installedCommitSha || null;
      maintenanceState.remote = res.remote || null;
      maintenanceState.lastMaintenance = res.lastMaintenance || null;
      if (res.guard && typeof res.guard === 'object') {
        maintenanceState.guard = { ...maintenanceState.guard, ...res.guard };
      }
      if (res.localUpdateAvailable) {
        maintenanceState.statusText = currentPanelLanguage === 'en'
          ? 'Local source has newer changes — click to update & relaunch automatically.'
          : '检测到本地源码有新改动，点击「应用本地更新并重启」即可自动更新并重启客户端。';
      } else if (res.remoteUpdateAvailable && res.remote?.shortSha) {
        const msg = res.remote.message ? ` · ${res.remote.message}` : '';
        maintenanceState.statusText = currentPanelLanguage === 'en'
          ? `New GitHub commit ${res.remote.shortSha}${msg}`
          : `发现 GitHub 最新提交 ${res.remote.shortSha}${msg}`;
      } else if (checkRemote && res.remoteError) {
        maintenanceState.statusText = currentPanelLanguage === 'en'
          ? `Check failed: ${res.remoteError}`
          : `检查更新失败：${res.remoteError}`;
      } else if (checkRemote && res.remote?.shortSha) {
        maintenanceState.statusText = currentPanelLanguage === 'en'
          ? `Up to date (${res.remote.shortSha})`
          : `当前已是最新版本 (${res.remote.shortSha})`;
      } else if (res.lastMaintenance && !res.lastMaintenance.pending && res.lastMaintenance.message) {
        maintenanceState.statusText = res.lastMaintenance.message;
      }
      renderAllUi();
    }
    return res;
  } catch (e) {
    if (checkRemote) {
      maintenanceState.statusText = translateBackendText(e?.message || '检查更新失败');
      renderAllUi();
    }
    return null;
  }
}

async function handleCheckUpdate() {
  if (maintenanceState.busy) return;
  maintenanceState.busy = true;
  maintenanceState.statusText = currentPanelLanguage === 'en' ? 'Checking GitHub updates...' : '正在检查本地与 GitHub 更新…';
  renderAllUi();
  try {
    const res = await refreshMaintenanceStatus({ checkRemote: true });
    if (res?.remoteError) {
      showNativeSettingsToast(maintenanceState.statusText);
    } else if (res?.updateAvailable) {
      showNativeSettingsToast(maintenanceState.statusText);
    } else if (res?.ok) {
      showNativeSettingsToast(maintenanceState.statusText || (currentPanelLanguage === 'en' ? 'Up to date' : '当前已是最新版本'));
    }
  } finally {
    maintenanceState.busy = false;
    renderAllUi();
  }
}

async function handleApplyUpdate() {
  if (maintenanceState.busy) return;
  maintenanceState.busy = true;
  const act = maintenanceState.localUpdateAvailable ? 'update_local' : 'update_auto';
  maintenanceState.statusText = maintenanceState.localUpdateAvailable
    ? (currentPanelLanguage === 'en' ? 'Applying local update...' : '正在准备本地更新并安排自动重启…')
    : (currentPanelLanguage === 'en' ? 'Downloading latest update from GitHub...' : '正在从 GitHub 下载最新更新…');
  renderAllUi();
  accountSwitchOverlayCtrl?.show?.({
    phase: 'switching',
    title: t('accountsPage.updateTitle'),
    detail: maintenanceState.statusText
  });
  try {
    const res = await api.maintenanceAction({ action: act });
    if (res?.ok) {
      const msg = translateBackendText(res.message || '已安排自动更新，客户端即将关闭并重启');
      maintenanceState.statusText = msg;
      accountSwitchOverlayCtrl?.show?.({
        phase: 'restarting',
        title: t('accountsPage.updateTitle'),
        detail: msg
      });
      showNativeSettingsToast(msg);
    } else {
      const errMsg = translateBackendText(res?.error || '一键更新失败');
      maintenanceState.statusText = errMsg;
      accountSwitchOverlayCtrl?.show?.({
        phase: 'error',
        title: t('accountsPage.updateTitle'),
        detail: errMsg,
        canCancel: true,
        onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
        autoDismissMs: 5000
      });
      showNativeSettingsToast(errMsg);
    }
  } catch (e) {
    const errMsg = translateBackendText(e?.message || '一键更新失败');
    maintenanceState.statusText = errMsg;
    accountSwitchOverlayCtrl?.hide?.();
    showNativeSettingsToast(errMsg);
  } finally {
    maintenanceState.busy = false;
    renderAllUi();
  }
}

async function handleUninstallPlugin() {
  if (maintenanceState.busy) return;
  maintenanceState.busy = true;
  maintenanceState.statusText = currentPanelLanguage === 'en' ? 'Scheduling clean uninstall...' : '正在安排卸载还原并重启原版 Antigravity…';
  renderAllUi();
  accountSwitchOverlayCtrl?.show?.({
    phase: 'restarting',
    title: t('accountsPage.uninstallTitle'),
    detail: maintenanceState.statusText
  });
  try {
    const res = await api.maintenanceAction({ action: 'uninstall' });
    if (res?.ok) {
      const msg = translateBackendText(res.message || '已安排卸载还原，Antigravity 即将重启');
      maintenanceState.statusText = msg;
      showNativeSettingsToast(msg);
    } else {
      const errMsg = translateBackendText(res?.error || '一键卸载失败');
      maintenanceState.statusText = errMsg;
      accountSwitchOverlayCtrl?.show?.({
        phase: 'error',
        title: t('accountsPage.uninstallTitle'),
        detail: errMsg,
        canCancel: true,
        onCancel: () => accountSwitchOverlayCtrl?.hide?.(),
        autoDismissMs: 5000
      });
      showNativeSettingsToast(errMsg);
    }
  } catch (e) {
    const errMsg = translateBackendText(e?.message || '一键卸载失败');
    maintenanceState.statusText = errMsg;
    accountSwitchOverlayCtrl?.hide?.();
    showNativeSettingsToast(errMsg);
  } finally {
    maintenanceState.busy = false;
    renderAllUi();
  }
}

async function handleToggleGuard(nextEnable) {
  if (maintenanceState.guardBusy || maintenanceState.busy) return;
  maintenanceState.guardBusy = true;
  renderAllUi();
  try {
    const res = await api.maintenanceAction({ action: nextEnable ? 'guard_enable' : 'guard_disable' });
    if (res?.guard && typeof res.guard === 'object') {
      maintenanceState.guard = { ...maintenanceState.guard, ...res.guard };
    }
    if (res?.ok) {
      showNativeSettingsToast(translateBackendText(res.message || (nextEnable ? t('accountsPage.guardStateOn') : t('accountsPage.guardStateOff'))));
    } else {
      showNativeSettingsToast(translateBackendText(res?.error || t('msg.saveFail')));
    }
  } catch (e) {
    showNativeSettingsToast(translateBackendText(e?.message || t('msg.saveFail')));
  } finally {
    maintenanceState.guardBusy = false;
    renderAllUi();
  }
}

async function handleCheckGuard() {
  if (maintenanceState.guardBusy || maintenanceState.busy) return;
  maintenanceState.guardBusy = true;
  renderAllUi();
  try {
    const res = await api.maintenanceAction({ action: 'guard_check' });
    if (res?.guard && typeof res.guard === 'object') {
      maintenanceState.guard = { ...maintenanceState.guard, ...res.guard };
    }
    showNativeSettingsToast(translateBackendText(res?.message || res?.error || t('accounts.actionDone')));
  } catch (e) {
    showNativeSettingsToast(translateBackendText(e?.message || t('accounts.actionFail')));
  } finally {
    maintenanceState.guardBusy = false;
    renderAllUi();
  }
}

async function handleToggleChinese(nextEnable) {
  modulesState.saving = true;
  renderAllUi();
  try {
    const res = await api.toggleModule('chinese', Boolean(nextEnable), {
      language: nextEnable ? 'zh-CN' : 'en'
    });
    if (res?.ok) {
      applyModulesResponse(res);
      showNativeSettingsToast(translateBackendText(res.message || t('prefs.saved')));
    } else {
      showNativeSettingsToast(translateBackendText(res?.error || t('msg.saveFail')));
    }
  } catch (e) {
    showNativeSettingsToast(translateBackendText(e?.message || t('msg.saveFail')));
  } finally {
    modulesState.saving = false;
    renderAllUi();
  }
}

async function handleToggleOrSaveProxy(nextEnable, proxyUrlArg) {
  const cleanUrl = String(proxyUrlArg ?? modulesState.proxyUrl ?? '').trim();
  modulesState.saving = true;
  renderAllUi();
  try {
    const res = await api.toggleModule('proxy', Boolean(nextEnable), {
      ...(cleanUrl ? { proxyUrl: cleanUrl } : {})
    });
    if (res?.ok) {
      modulesState.proxyInputDirty = false;
      applyModulesResponse(res);
      modulesState.proxyStatusText = res.restartRequired
        ? translateBackendText(res.message || '已保存代理设置，重启客户端后生效')
        : t('prefs.saved');
      showNativeSettingsToast(modulesState.proxyStatusText);
    } else {
      const errText = translateBackendText(res?.error || t('msg.saveFail'));
      modulesState.proxyStatusText = errText;
      showNativeSettingsToast(errText);
    }
  } catch (e) {
    const errText = translateBackendText(e?.message || t('msg.saveFail'));
    modulesState.proxyStatusText = errText;
    showNativeSettingsToast(errText);
  } finally {
    modulesState.saving = false;
    renderAllUi();
  }
}

async function handleTestProxy(proxyUrlArg) {
  const cleanUrl = String(proxyUrlArg ?? modulesState.proxyUrl ?? '').trim();
  if (!cleanUrl) {
    showNativeSettingsToast(t('accountsPage.proxyUrlDesc'));
    return;
  }
  modulesState.proxyTesting = true;
  modulesState.proxyStatusText = currentPanelLanguage === 'en' ? 'Testing proxy...' : '正在测试代理连通性…';
  renderAllUi();
  try {
    const resp = await api.testProxy(cleanUrl);
    const data = resp?.data || resp || {};
    if (resp?.ok && data.ok !== false && data.reachable !== false) {
      const lat = Number.isFinite(Number(data.latencyMs)) ? ` (${Math.round(Number(data.latencyMs))} ms)` : '';
      modulesState.proxyStatusText = `${t('settings.proxy.resReachable') || '代理可达'}${lat}`;
    } else {
      modulesState.proxyStatusText = translateBackendText(data.error || resp?.error || '代理测试失败');
    }
    showNativeSettingsToast(modulesState.proxyStatusText);
  } catch (e) {
    modulesState.proxyStatusText = translateBackendText(e?.message || '代理测试失败');
    showNativeSettingsToast(modulesState.proxyStatusText);
  } finally {
    modulesState.proxyTesting = false;
    renderAllUi();
  }
}

// =========================================================================
// 「账号与额度」设置页快照构建
// =========================================================================
function buildHostAccountsPageSnapshot() {
  const ov = accountsUiState.overview || { accounts: [] };
  const accts = Array.isArray(ov.accounts) ? ov.accounts : [];
  const activeAcc = accts.find((a) => a && a.isActive) || null;
  const toolsAvail = Boolean(accountsUiState.toolsPreview?.available && Number(accountsUiState.toolsPreview?.count || 0) > 0);
  const toolsCount = toolsAvail ? Number(accountsUiState.toolsPreview.count || 0) : 0;

  const prefParts = [];
  if (maintenanceState.guard?.enabled) prefParts.push(currentPanelLanguage === 'en' ? 'Auto-Recover' : '自动恢复');
  if (modulesState.chineseEnabled) prefParts.push(currentPanelLanguage === 'en' ? 'ZH' : '中文');
  if (modulesState.proxyEnabled) prefParts.push(currentPanelLanguage === 'en' ? 'Proxy' : '代理已开');

  const g = maintenanceState.guard || {};
  const gEnabled = Boolean(g.enabled);
  const gInterval = Number(g.intervalMinutes || 10);
  const gCount = Number(g.recoverCount || 0);
  let guardPillText = gEnabled ? t('accountsPage.guardStateOn') : t('accountsPage.guardStateOff');
  let guardPillClass = gEnabled ? 'is-accent' : 'is-idle';
  let guardDescText = t('accountsPage.guardDesc');
  if (gEnabled) {
    if (g.status === 'waiting_exit') {
      guardPillText = t('accountsPage.guardStateWaiting');
      guardPillClass = 'is-warn';
      guardDescText = currentPanelLanguage === 'en'
        ? 'Desktop update detected — will auto-recover silently once Antigravity exits.'
        : '检测到客户端已更新，将在 Antigravity 完全退出后自动静默恢复插件补丁。';
    } else if (g.status === 'error' && g.lastError) {
      guardPillText = currentPanelLanguage === 'en' ? 'Error' : '异常';
      guardPillClass = 'is-danger';
      guardDescText = String(g.lastError);
    } else {
      guardDescText = currentPanelLanguage === 'en'
        ? `Watching every ${gInterval} min with zero idle RAM${gCount > 0 ? ` · Recovered ${gCount}×` : ''}. Auto-disabled on uninstall.`
        : `已开启（每 ${gInterval} 分钟静默检测，无常驻内存${gCount > 0 ? ` · 已自动恢复 ${gCount} 次` : ''}；卸载插件时自动注销）`;
    }
  } else if (g.supported === false) {
    guardDescText = currentPanelLanguage === 'en'
      ? 'Auto-schedule is supported on Windows & macOS; run `node cli.js guard:check` via cron on Linux.'
      : '自动定时守护支持 Windows 与 macOS；Linux 可通过 cron 运行 node cli.js guard:check。';
  }

  return {
    lang: currentPanelLanguage || 'zh-CN',
    nowMs: Date.now(),
    autoQuotaRefreshEnabled: true,
    directBackupAccountQuotaQueryEnabled: Boolean(modulesState.directBackupAccountQuotaQueryEnabled),
    accounts: accts,
    activeAccount: activeAcc,
    busy: Boolean(accountsUiState.busy),
    hideEmail: Boolean(hideAccountEmail),
    toolsAvailable: toolsAvail,
    toolsCount,
    feedbackText: accountsUiState.feedback || '',
    feedbackTone: accountsUiState.feedbackTone || 'idle',
    maintenance: {
      busy: maintenanceState.busy,
      currentVersion: maintenanceState.currentVersion,
      localUpdateAvailable: maintenanceState.localUpdateAvailable,
      remoteUpdateAvailable: maintenanceState.remoteUpdateAvailable,
      updateAvailable: maintenanceState.updateAvailable,
      badgeText: maintenanceState.localUpdateAvailable
        ? (currentPanelLanguage === 'en' ? 'Local update' : '本地有更新')
        : (maintenanceState.remoteUpdateAvailable && maintenanceState.remote?.shortSha
          ? `${maintenanceState.remote.shortSha}`
          : `v${maintenanceState.currentVersion}${maintenanceState.installedCommitSha ? ` · ${maintenanceState.installedCommitSha.slice(0, 7)}` : ''}`),
      summaryUpdateBadge: currentPanelLanguage === 'en' ? 'Update available' : '有更新',
      statusText: maintenanceState.statusText || t('accountsPage.updateDesc'),
      applyBtnLabel: maintenanceState.localUpdateAvailable
        ? t('accountsPage.updateApplyLocalBtn')
        : t('accountsPage.updateApplyBtn'),
      guard: {
        enabled: gEnabled,
        busy: Boolean(maintenanceState.guardBusy),
        supported: g.supported !== false,
        pillText: guardPillText,
        pillClass: guardPillClass,
        descText: guardDescText
      }
    },
    clientPrefs: {
      chineseEnabled: modulesState.chineseEnabled,
      chineseNeedsRestart: modulesState.chineseNeedsRestart,
      proxyEnabled: modulesState.proxyEnabled,
      proxyUrl: modulesState.proxyUrl,
      proxyNeedsRestart: modulesState.proxyNeedsRestart,
      proxyInputDirty: modulesState.proxyInputDirty,
      proxyTesting: modulesState.proxyTesting,
      proxyStatusText: modulesState.proxyStatusText,
      saving: modulesState.saving,
      summaryBadge: prefParts.join(' · '),
      pendingRestartLabel: t('accountsPage.pendingRestartBadge')
    },
    labels: {
      activeUse: t('accountsPage.activeUse'),
      autoOffClickRefresh: t('quota.autoOffClickRefresh'),
      backupLastRecordTag: t('accounts.backupLastRecordTag'),
      backupAssumedReset: t('accounts.backupAssumedReset'),
      backupRefreshNeedDirect: t('accounts.backupRefreshNeedDirect'),
      planUnknown: t('accountsPage.planUnknown'),
      unknown: t('accountsPage.quotaUnknown'),
      filterAll: t('accountsPage.filterAll'),
      sortHighQuota: t('accountsPage.sortHighQuota'),
      sortHighQuotaOn: t('accountsPage.sortHighQuotaOn'),
      sortHighQuotaOff: t('accountsPage.sortHighQuotaOff'),
      hideEmail: t('accountsPage.hideEmail'),
      showEmail: t('accountsPage.showEmail'),
      emptyAccounts: t('accounts.empty'),
      noMatches: t('accountsPage.noMatches'),
      expand: t('accountsPage.expand'),
      collapse: t('accountsPage.collapse'),
      switchBtn: t('accounts.switchBtn'),
      refreshBtn: t('session.ov.refresh'),
      removeBtn: t('accounts.removeBtn'),
      verifyBtn: t('accountsPage.verifyBtn'),
      supportBtn: t('accountsPage.supportBtn'),
      statusSuspended: t('accountsPage.statusSuspended'),
      statusReauth: t('accounts.reauthRequired'),
      quickHiddenTag: t('accountsPage.quickHiddenTag'),
      hideFromQuickBtn: t('accountsPage.hideFromQuickBtn'),
      showInQuickBtn: t('accountsPage.showInQuickBtn'),
      quotaUnsynced: t('accountsPage.quotaUnsynced'),
      quotaUnknown: t('accountsPage.quotaUnknown'),
      quotaFailed: t('accountsPage.quotaFailed'),
      updatedAt: t('accountsPage.updatedAt'),
      pageSummary: t('accountsPage.pageSummary'),
      currentTag: t('models.list.currentTag'),
      importToolsBtn: t('accountsPage.btnImportTools'),
      poolGemini5h: t('accountsPage.poolGemini5h'),
      poolGeminiWeekly: t('accountsPage.poolGeminiWeekly'),
      poolClaude5h: t('accountsPage.poolClaude5h'),
      poolClaudeWeekly: t('accountsPage.poolClaudeWeekly'),
      poolArgonWeekly: t('accountsPage.poolArgonWeekly'),
      poolCarbonWeekly: t('accountsPage.poolCarbonWeekly'),
      quotaIncompleteLabel: t('accountsPage.quotaIncompleteLabel'),
      weeklyShort: t('accountsPage.weeklyShort'),
      confirmSwitchBody: t('accountsPage.confirmSwitchBody'),
      confirmRemoveBody: t('accountsPage.confirmRemoveBody'),
      confirmRemoveActiveBody: t('accountsPage.confirmRemoveActiveBody'),
      confirmRemoveBtn: t('accountsPage.confirmRemoveBtn'),
      confirmSwitchBtn: t('accountsPage.confirmSwitchBtn'),
      cancelBtn: t('accountsPage.cancelBtn'),
      revealEmailHint: t('accountsPage.revealEmailHint'),
      emailCopied: t('accountsPage.emailCopied'),
      noRefreshCredHint: t('accountsPage.noRefreshCredHint'),
      alreadyActive: t('sidebarAccount.alreadyActive'),
      busyBlocked: t('sidebarAccount.busyBlocked'),
      suspendedSwitchBlocked: t('sidebarAccount.suspendedSwitchBlocked')
    },
    toastMessage: nsHostToastText || ''
  };
}

// =========================================================================
// 初始化控制器与主题监听
// =========================================================================
accountSwitchOverlayCtrl = createAccountSwitchOverlayController();

hostSettingsCtrl = createHostSettingsController({
  t,
  getSnapshot: () => ({
    lang: currentPanelLanguage || 'zh-CN',
    rendererVersion: METER_RENDERER_VERSION
  }),
  getAccountsPageSnapshot: () => buildHostAccountsPageSnapshot(),
  refreshSingleAccountForAll: (accOrEmail, opts) => {
    const email = typeof accOrEmail === 'string' ? accOrEmail : String(accOrEmail?.email || '').trim();
    const isActive = typeof accOrEmail === 'object' && accOrEmail ? Boolean(accOrEmail.isActive) : Boolean(opts?.isActive);
    const hasRefreshToken = typeof accOrEmail === 'object' && accOrEmail ? accOrEmail.hasRefreshToken : opts?.hasRefreshToken;
    return refreshAccountQuotaWithMotion(email, { ...(opts || {}), isActive, hasRefreshToken, suppressToast: true });
  },
  refreshAllThrottleMs: 260,
  onHostModalVisibilityChange: (isOpen) => {
    if (!isOpen) {
      setAccountFeedback('', 'idle', 0);
      return;
    }
    syncHostSettingsThemeAttrs();
    setAccountFeedback('', 'idle', 0);
    void refreshAccountsOverview({ silent: true });
    void refreshModulesStatus();
    void refreshMaintenanceStatus({ checkRemote: false });
    void previewAntigravityTools();
    void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
  },
  onNativeSettingChange: (key, value, meta) => {
    if (key === 'directBackupAccountQuotaQueryEnabled') {
      void setDirectGoogleApiEnabled(Boolean(value), { persist: true }).then((res) => {
        showNativeSettingsToast(res?.ok
          ? t('prefs.saved')
          : translateBackendText(res?.error || t('msg.saveFail')));
      });
    } else if (key === 'chineseEnabled') {
      void handleToggleChinese(Boolean(value));
    } else if (key === 'guardEnabled') {
      void handleToggleGuard(Boolean(value));
    } else if (key === 'proxyEnabled') {
      void handleToggleOrSaveProxy(Boolean(value), meta?.proxyUrl);
    } else if (key === 'proxyUrl') {
      modulesState.proxyInputDirty = true;
      modulesState.proxyUrl = String(value || '');
    }
  },
  onAccountsPageAction: (actionName, payload) => {
    if (actionName === 'dismissFeedback') {
      setAccountFeedback('', 'idle', 0);
    } else if (actionName === 'dismissAccountError' && payload?.email) {
      void performAccountAction('dismiss_error', { email: payload.email });
    } else if (actionName === 'toggleQuickHide' && payload?.email) {
      void performAccountAction('set_quick_switch_hidden', {
        email: payload.email,
        hidden: Boolean(payload.hidden)
      }).then((out) => {
        if (out?.ok) {
          showNativeSettingsToast(translateBackendText(out.message || t('accounts.actionDone')));
        } else if (out?.error) {
          showNativeSettingsToast(translateBackendText(out.error));
        }
        renderAllUi(true);
      });
    } else if (actionName === 'toggleHideEmail') {
      toggleHideAccountEmail();
    } else if (actionName === 'refreshCurrent') {
      void refreshAccountQuotaWithMotion(null, { isActive: true });
    } else if (actionName === 'importCurrent') {
      const acRoot = hostSettingsCtrl?.getAccountsPageRoot?.();
      const impBtn = acRoot?.getElementById?.('ag-ac-btn-import-current') || acRoot?.querySelector?.('#ag-ac-btn-import-current') || null;
      void runWithFeedback(impBtn, async () => {
        const out = await performAccountAction('import_current');
        if (out?.ok) {
          if (out.overview) syncActiveQuotaSnapshotFromOverview(out.overview, out.account?.email);
          void syncQuotaFromHostIfStale({ minIntervalMs: 5000 });
        }
        return out;
      }, {
        loadingText: currentPanelLanguage === 'en' ? 'Importing...' : '导入中…',
        successText: (out) => translateBackendText(out?.message || t('accounts.actionDone')),
        errorPrefix: currentPanelLanguage === 'en' ? 'Import failed' : '导入失败',
        showToast: (msg) => showNativeSettingsToast(msg)
      });
    } else if (actionName === 'importTools') {
      const acRoot = hostSettingsCtrl?.getAccountsPageRoot?.();
      const btn = acRoot?.getElementById?.('ag-ac-btn-import-tools') || acRoot?.querySelector?.('[data-ag-ac-action="importTools"]') || null;
      void runWithFeedback(btn, () => performAccountAction('import_tools'), {
        loadingText: currentPanelLanguage === 'en' ? 'Importing...' : '导入中…',
        successText: (out) => translateBackendText(out?.message || t('accounts.actionDone')),
        errorPrefix: currentPanelLanguage === 'en' ? 'Import failed' : '导入失败',
        showToast: (msg) => showNativeSettingsToast(msg)
      });
    } else if (actionName === 'addAccount') {
      void triggerOAuthAddAccount({ source: 'accountsPage' });
    } else if (actionName === 'refreshAccount' && payload?.email) {
      void refreshAccountQuotaWithMotion(payload.email, {
        isActive: Boolean(payload.isActive),
        hasRefreshToken: payload.hasRefreshToken
      });
    } else if (actionName === 'verifyAccount' && payload?.email) {
      void (async () => {
        hostSettingsCtrl?.beginAccountsRefreshMotion?.(payload.email);
        const out = await performAccountAction('verify_account', { email: payload.email });
        hostSettingsCtrl?.completeAccountsRefreshMotion?.(payload.email, {
          ok: Boolean(out?.ok),
          data: buildHostAccountsPageSnapshot()
        });
        showNativeSettingsToast(out?.ok
          ? translateBackendText(out.message || t('accounts.actionDone'))
          : translateBackendText(out?.error || t('accounts.actionFail')));
      })();
    } else if (actionName === 'switchAccount' && payload?.email) {
      void triggerSmoothAccountSwitch(payload.email);
    } else if ((actionName === 'removeAccountConfirm' || actionName === 'removeAccount') && (payload?.email || payload?.account?.email)) {
      void removeAccountDirect(payload.email || payload.account?.email);
    } else if (actionName === 'openSupport') {
      api.openExternal(payload?.url || SUPPORT_URL_DEFAULT);
    } else if (actionName === 'testProxy') {
      void handleTestProxy(payload?.proxyUrl);
    } else if (actionName === 'applyProxy') {
      void handleToggleOrSaveProxy(modulesState.proxyEnabled || true, payload?.proxyUrl);
    } else if (actionName === 'checkGuard') {
      void handleCheckGuard();
    } else if (actionName === 'checkUpdate') {
      void handleCheckUpdate();
    } else if (actionName === 'applyUpdate') {
      void handleApplyUpdate();
    } else if (actionName === 'uninstallPlugin') {
      void handleUninstallPlugin();
    } else if (actionName === 'restartHost') {
      void api.restartHost().then((res) => {
        if (res && res.supported === false) {
          showNativeSettingsToast(t('client.restart.hostNotSupported'));
        }
      });
    }
  },
  applyStaticTranslations: (root) => applyStaticPanelTranslations(root),
  syncThemeTarget: (targetNode) => syncHostSettingsThemeAttrs(targetNode),
  onHostPageActivated: ({ section } = {}) => {
    syncHostSettingsThemeAttrs();
    void refreshAccountsOverview({ silent: true });
    void refreshModulesStatus();
    void refreshMaintenanceStatus({ checkRemote: false });
    void previewAntigravityTools();
    void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
    if (section) hostSettingsCtrl?.scrollToSection?.(section);
  }
});

sidebarAccountCtrl = createSidebarAccountController({
  t,
  getState: () => {
    const ov = accountsUiState.overview || { accounts: [] };
    const accts = Array.isArray(ov.accounts) ? ov.accounts : [];
    const activeAcc = accts.find((a) => a && a.isActive) || null;
    return {
      accounts: accts,
      activeAccount: activeAcc,
      quotaView: quotaState.snapshot || activeAcc?.quotaSnapshot || null,
      lang: currentPanelLanguage || 'zh-CN',
      busy: Boolean(accountsUiState.busy),
      hideEmail: Boolean(hideAccountEmail),
      feedback: accountsUiState.feedback || '',
      feedbackTone: accountsUiState.feedbackTone || 'idle'
    };
  },
  syncThemeTarget: (targetNode) => syncHostSettingsThemeAttrs(targetNode),
  onSwitchAccount: (email) => triggerSmoothAccountSwitch(email),
  onRefreshActive: () => refreshAccountQuotaWithMotion(null, { isActive: true, fromSidebar: true }),
  onAddAccount: () => triggerOAuthAddAccount({ source: 'sidebar' }),
  onOpenAccountsPage: () => openPluginAccountsTab(),
  onOpenQuotaBoard: () => openPluginAccountsTab(),
  onOpenSupportUrl: (url) => api.openExternal(url || SUPPORT_URL_DEFAULT),
  onMenuOpen: () => {
    syncHostSettingsThemeAttrs();
    void refreshAccountsOverview({ silent: true });
    void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
  },
  onQuotaCardOpen: () => {
    syncHostSettingsThemeAttrs();
    void syncQuotaFromHostIfStale({ minIntervalMs: 15000 });
  }
});

// 监听宿主明暗主题与强调色变更
let themeObserver = null;
let themeMediaQuery = null;
const onThemeMediaChange = () => {
  if (disposed) return;
  syncHostSettingsThemeAttrs();
  sidebarAccountCtrl?.syncTheme?.();
  hostSettingsCtrl?.syncThemeToPageHost?.();
};

function startThemeWatch() {
  try {
    if (typeof MutationObserver === 'function' && typeof document !== 'undefined') {
      themeObserver = new MutationObserver(() => {
        if (disposed) return;
        syncHostSettingsThemeAttrs();
        sidebarAccountCtrl?.syncTheme?.();
        hostSettingsCtrl?.syncThemeToPageHost?.();
      });
      if (document.documentElement) {
        themeObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-theme', 'class', 'style']
        });
      }
      if (document.body) {
        themeObserver.observe(document.body, {
          attributes: true,
          attributeFilter: ['data-theme', 'class', 'style']
        });
      }
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      themeMediaQuery = window.matchMedia('(prefers-color-scheme: light)');
      if (typeof themeMediaQuery.addEventListener === 'function') {
        themeMediaQuery.addEventListener('change', onThemeMediaChange);
      }
    }
  } catch { }
}

function clearBootSyncRetryTimers() {
  for (const tid of bootSyncRetryTimers) {
    try { clearTimeout(tid); } catch { }
  }
  bootSyncRetryTimers = [];
}

function scheduleBootQuotaSyncWithRetry() {
  clearBootSyncRetryTimers();
  const attempt = async (retryIdx) => {
    if (disposed) return;
    const res = await syncQuotaFromHost(false, { manual: false });
    const hasLivePools = Boolean(res?.ok && Array.isArray(res?.data?.snapshot?.pools) && res.data.snapshot.pools.length > 0);
    if (hasLivePools || disposed) {
      clearBootSyncRetryTimers();
      return;
    }
    // 刚启动或刚切号重启时本机 Language Server 可能尚未就绪，有限退避重试 2 次（不常驻轮询）
    const delays = [2500, 6000];
    if (retryIdx < delays.length) {
      const tid = setTimeout(() => { void attempt(retryIdx + 1); }, delays[retryIdx]);
      bootSyncRetryTimers.push(tid);
    }
  };
  void attempt(0);
}

function startForegroundSyncListeners() {
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      onWindowFocusSync = () => {
        if (disposed) return;
        void syncQuotaFromHostIfStale({ minIntervalMs: 60000 });
      };
      window.addEventListener('focus', onWindowFocusSync);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      onDocVisibilitySync = () => {
        if (disposed || document.visibilityState !== 'visible') return;
        renderAllUi();
        void syncQuotaFromHostIfStale({ minIntervalMs: 60000 });
      };
      document.addEventListener('visibilitychange', onDocVisibilitySync);
    }
  } catch { }
}

function boot() {
  if (disposed) return;
  syncHostSettingsThemeAttrs();
  startThemeWatch();
  startForegroundSyncListeners();
  sidebarAccountCtrl.start({ watchDom: true });
  hostSettingsCtrl.start({ watchDom: true });
  // 启动/切号重启后拉取初始状态与当前宿主额度；若宿主刚启动尚未就绪则有限重试 2 次，无常驻高频轮询
  void Promise.allSettled([
    refreshModulesStatus(),
    refreshAccountsOverview({ silent: true }),
    previewAntigravityTools()
  ]).then(() => {
    if (!disposed) {
      renderAllUi(true);
      scheduleBootQuotaSyncWithRetry();
    }
  });
}

function disposeAll() {
  if (disposed) return;
  disposed = true;
  clearBootSyncRetryTimers();
  if (nsHostToastTimer) { clearTimeout(nsHostToastTimer); nsHostToastTimer = null; }
  if (feedbackAutoClearTimer) { clearTimeout(feedbackAutoClearTimer); feedbackAutoClearTimer = null; }
  try {
    if (onWindowFocusSync && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('focus', onWindowFocusSync);
    }
  } catch { }
  onWindowFocusSync = null;
  try {
    if (onDocVisibilitySync && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onDocVisibilitySync);
    }
  } catch { }
  onDocVisibilitySync = null;
  try { themeObserver?.disconnect?.(); } catch { }
  themeObserver = null;
  try {
    if (themeMediaQuery && typeof themeMediaQuery.removeEventListener === 'function') {
      themeMediaQuery.removeEventListener('change', onThemeMediaChange);
    }
  } catch { }
  themeMediaQuery = null;
  try { sidebarAccountCtrl?.dispose?.(); } catch { }
  try { hostSettingsCtrl?.dispose?.(); } catch { }
  try { accountSwitchOverlayCtrl?.dispose?.(); } catch { }
  try { document.getElementById('ag-direct-api-guard-modal')?.remove?.(); } catch { }
  try { document.getElementById(GLOBAL_TOAST_ID)?.remove?.(); } catch { }
  try { document.getElementById(AG_UI_FEEDBACK_STYLE_ID)?.remove?.(); } catch { }
  if (typeof window !== 'undefined') {
    if (window.__agAccountSwitcherDispose === disposeAll) {
      delete window.__agAccountSwitcherDispose;
    }
    if (window.__agAccountSwitcher?.dispose === disposeAll) {
      delete window.__agAccountSwitcher;
    }
  }
}

if (typeof window !== 'undefined') {
  window.__agAccountSwitcherDispose = disposeAll;
  window.__agAccountSwitcher = {
    version: METER_RENDERER_VERSION,
    sidebarAccountCtrl,
    hostSettingsCtrl,
    accountSwitchOverlayCtrl,
    openAccountsPage: openPluginAccountsTab,
    refreshOverview: () => refreshAccountsOverview({ silent: true }),
    refreshQuota: (force) => syncQuotaFromHost(force, { manual: true }),
    dispose: disposeAll
  };
}

if (typeof document !== 'undefined' && document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
