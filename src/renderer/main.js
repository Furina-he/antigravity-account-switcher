(function () {
  'use strict';

  const SWITCHER_VERSION = '__VERSION__';
  if (typeof location !== 'undefined') {
    if ((location.protocol !== 'https:' && location.protocol !== 'http:') || location.hostname !== '127.0.0.1') {
      return;
    }
  }

  // 清理旧实例（含旧版 antigravity-context-viewer 0.8.x 遗留的顶栏容器与全局样式）
  try { globalThis.__AGAccountSwitcher?.dispose?.(); } catch {}
  try { globalThis.__AGContextMeter?.dispose?.(); } catch {}
  try {
    document.querySelectorAll('#ag-account-switcher, #ag-context-meter, #ag-wco-spacer, #ag-topbar-host-fix').forEach(n => {
      try { n.remove(); } catch {}
    });
  } catch {}

  const CORE_POOL_LABELS = {
    shared_gemini_main: 'Hydrogen',
    shared_3p_pool: 'Claude / 3P',
    shared_gemini_argon: 'Argon',
    shared_gemini_carbon: 'Carbon'
  };

  const host = document.createElement('div');
  host.id = 'ag-account-switcher';
  host.setAttribute('data-dock', 'floating');
  host.setAttribute('data-theme', 'dark');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>__STYLE__</style>__TEMPLATE__`;

  const $ = id => shadow.getElementById(id);

  const state = {
    disposed: false,
    open: false,
    settingsOpen: false,
    busy: false,
    refreshing: false,
    overview: null,
    toolsPreview: null,
    modules: null,
    feedback: '',
    feedbackTone: 'info',
    settingsNote: '',
    settingsTone: '',
    removeTarget: null,
    lastHostSyncAt: 0
  };

  // ===== 后端通信（优先 Electron IPC，其次 live-host 回环桥接） =====
  function getLiveBridge() {
    const live = globalThis.__AGContextMeterLive;
    return live && live.port && live.token ? live : null;
  }

  async function postLive(route, body = {}) {
    const live = getLiveBridge();
    if (!live) throw new Error('本地桥接不可用');
    const res = await fetch(`http://127.0.0.1:${live.port}${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AG-Context-Token': live.token
      },
      body: JSON.stringify({ origin: location.origin, ...(body || {}) })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function hasIpc(method) {
    return typeof globalThis.contextMeterAPI?.[method] === 'function';
  }

  async function callApi(ipcMethod, liveRoute, liveBody = {}, ipcArgs = []) {
    const live = getLiveBridge();
    const bootVer = globalThis.__AGContextMeterBootBackend?.backendVersion || null;
    const preferLive = Boolean(live && live.version === SWITCHER_VERSION && bootVer !== SWITCHER_VERSION);

    if (preferLive) {
      try { return await postLive(liveRoute, liveBody); } catch {}
    }
    if (hasIpc(ipcMethod)) {
      return globalThis.contextMeterAPI[ipcMethod](...ipcArgs);
    }
    if (live) {
      return postLive(liveRoute, liveBody);
    }
    return { ok: false, error: '未连接到插件后台，请重启 Antigravity 后重试。' };
  }

  // ===== 主题跟随（纯只读探测，不修改宿主样式） =====
  function parseLuminance(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const s = colorStr.trim();
    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const h = hex[1].length === 3 ? hex[1].split('').map(c => c + c).join('') : hex[1];
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }
    const rgb = s.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)/i);
    if (rgb) {
      return (0.299 * Number(rgb[1]) + 0.587 * Number(rgb[2]) + 0.114 * Number(rgb[3])) / 255;
    }
    return null;
  }

  function detectTheme() {
    try {
      const body = document.body;
      const docEl = document.documentElement;
      if (body?.classList?.contains('light') || body?.classList?.contains('theme-light') || docEl?.classList?.contains('light')) return 'light';
      if (body?.classList?.contains('dark') || body?.classList?.contains('theme-dark') || docEl?.classList?.contains('dark')) return 'dark';
      if (docEl?.style?.colorScheme === 'light') return 'light';
      if (docEl?.style?.colorScheme === 'dark') return 'dark';
      if (typeof getComputedStyle === 'function' && (body || docEl)) {
        const cs = getComputedStyle(body || docEl);
        const lum = parseLuminance(cs.getPropertyValue('--background') || cs.backgroundColor);
        if (lum !== null) return lum > 0.55 ? 'light' : 'dark';
      }
      if (typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches) return 'light';
    } catch {}
    return 'dark';
  }

  function syncTheme() {
    if (state.disposed) return;
    host.setAttribute('data-theme', detectTheme());
  }

  // ===== 左下角账号区挂载（绝不改动顶栏、绝不改动原生节点样式/事件） =====
  function findSidebarBottomAnchor() {
    try {
      const navs = Array.from(document.querySelectorAll('div[role="navigation"], aside, nav'));
      const nav = navs.find(el => {
        if (!el || el === host || host.contains(el)) return false;
        const r = el.getBoundingClientRect?.();
        return r && r.width >= 40 && r.width <= 460 && r.height >= 160 && r.left <= 24;
      });
      if (!nav) return null;

      const navRect = nav.getBoundingClientRect();
      const bottomZoneTop = navRect.bottom - 180;

      // 1. 优先匹配左下角原生的账号/个人资料/设置按钮
      const exactBtns = Array.from(nav.querySelectorAll(
        'button[data-testid*="account"], button[data-testid*="profile"], button[data-testid*="user"], button[data-testid="settings-button"], a[data-testid*="account"]'
      )).filter(b => {
        if (b.closest?.('#ag-account-switcher')) return false;
        const r = b.getBoundingClientRect?.();
        return r && r.height > 0 && r.bottom >= bottomZoneTop;
      });
      if (exactBtns.length > 0) {
        // 选最靠上方的一个作为插入基准（紧贴账号/设置区）
        exactBtns.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        const refBtn = exactBtns[0];
        if (refBtn.parentElement && refBtn.parentElement !== nav) {
          return { nav, parent: refBtn.parentElement, before: refBtn, width: navRect.width };
        }
        return { nav, parent: nav, before: refBtn, width: navRect.width };
      }

      // 2. 次优：按底部按钮可见文本匹配（邮箱 / Account / 账户 / Settings / 设置）
      const activeEmail = (state.overview?.activeAccountEmail || '').toLowerCase();
      const bottomBtns = Array.from(nav.querySelectorAll('button, a, [role="button"]')).filter(b => {
        if (b.closest?.('#ag-account-switcher')) return false;
        const r = b.getBoundingClientRect?.();
        if (!r || r.height <= 0 || r.bottom < bottomZoneTop) return false;
        const txt = (b.textContent || '').trim().toLowerCase();
        const aria = (b.getAttribute?.('aria-label') || '').trim().toLowerCase();
        const combined = `${txt} ${aria}`;
        if (activeEmail && combined.includes(activeEmail)) return true;
        if (/@[a-z0-9.-]+\.[a-z]{2,}/i.test(txt)) return true;
        return /\b(account|profile|settings)\b|账户|账号|设置/.test(combined);
      });
      if (bottomBtns.length > 0) {
        bottomBtns.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
        const refBtn = bottomBtns[0];
        return { nav, parent: refBtn.parentElement || nav, before: refBtn, width: navRect.width };
      }

      // 3. 兜底：侧边栏最底部的直接子容器
      const lastChild = nav.lastElementChild;
      if (lastChild && lastChild !== host && lastChild.tagName === 'DIV') {
        const lr = lastChild.getBoundingClientRect?.();
        if (lr && lr.bottom >= navRect.bottom - 24 && lr.height <= 180) {
          return { nav, parent: lastChild, before: lastChild.firstElementChild || null, width: navRect.width };
        }
      }
      return { nav, parent: nav, before: null, width: navRect.width };
    } catch {
      return null;
    }
  }

  let observedNav = null;
  let navResizeObserver = null;

  function ensureDocked() {
    if (state.disposed) return;
    const anchor = findSidebarBottomAnchor();
    if (anchor && anchor.parent) {
      if (host.parentElement !== anchor.parent) {
        if (anchor.before && anchor.before.parentElement === anchor.parent) {
          anchor.parent.insertBefore(host, anchor.before);
        } else {
          anchor.parent.appendChild(host);
        }
      }
      host.setAttribute('data-dock', 'sidebar');
      host.setAttribute('data-compact', anchor.width < 116 ? 'true' : 'false');
      if (typeof ResizeObserver === 'function' && anchor.nav && anchor.nav !== observedNav) {
        observedNav = anchor.nav;
        try {
          if (!navResizeObserver) navResizeObserver = new ResizeObserver(() => scheduleDock());
          navResizeObserver.disconnect();
          navResizeObserver.observe(anchor.nav);
        } catch {}
      }
    } else {
      const fallback = document.body || document.documentElement;
      if (fallback && host.parentElement !== fallback) {
        fallback.appendChild(host);
      }
      host.setAttribute('data-dock', 'floating');
      host.setAttribute('data-compact', 'false');
      if (navResizeObserver && observedNav) {
        observedNav = null;
        try { navResizeObserver.disconnect(); } catch {}
      }
    }
    if (state.open) positionPopover();
  }

  function positionPopover() {
    const pop = $('sw-popover');
    const trig = $('sw-trigger');
    if (!pop || pop.hidden || !trig?.getBoundingClientRect) return;
    const tr = trig.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const popW = Math.min(348, vw - 24);
    const isCompact = host.getAttribute('data-compact') === 'true';

    let left = isCompact ? tr.right + 8 : tr.left;
    left = Math.max(12, Math.min(vw - popW - 12, Math.round(left)));

    const bottom = isCompact
      ? Math.max(12, Math.round(vh - tr.bottom))
      : Math.max(12, Math.round(vh - tr.top + 8));

    pop.style.left = `${left}px`;
    pop.style.bottom = `${bottom}px`;
    pop.style.top = 'auto';
    pop.style.maxHeight = `${Math.max(220, vh - bottom - 16)}px`;
  }

  // ===== 额度格式化 =====
  function getVisiblePools(acc) {
    const raw = Array.isArray(acc?.quotaSnapshot?.pools) ? acc.quotaSnapshot.pools : [];
    const out = [];
    for (const p of raw) {
      if (!p || !CORE_POOL_LABELS[p.poolKey]) continue;
      if (p.poolKey === 'shared_gemini_carbon') {
        if (p.noPermission) continue;
        const hasVal = (Array.isArray(p.buckets) && p.buckets.some(b => b && b.remainingFraction != null && Number.isFinite(Number(b.remainingFraction))))
          || (p.remainingFraction != null && Number.isFinite(Number(p.remainingFraction)));
        if (!hasVal) continue;
      }
      out.push(p);
    }
    return out;
  }

  function formatBucketPct(b) {
    if (!b) return '—';
    if (b.percentText && b.percentText !== '未知') return b.percentText;
    if (b.remainingFraction != null && Number.isFinite(Number(b.remainingFraction))) {
      return `${Math.round(Number(b.remainingFraction) * 100)}%`;
    }
    return '—';
  }

  function formatPoolSummary(pool) {
    if (pool.noPermission) return { text: '无权限', frac: null, level: 'muted', tip: pool.unavailabilityReason || '当前套餐无权限' };
    const buckets = Array.isArray(pool.buckets) ? pool.buckets.filter(Boolean) : [];
    const b5h = buckets.find(b => b.windowKey === '5h' || b.windowShort === '5h') || null;
    const b7d = buckets.find(b => b.windowKey === 'weekly' || b.windowShort === '7d') || null;

    let text;
    if (b5h && b7d) text = `5h ${formatBucketPct(b5h)} · 7d ${formatBucketPct(b7d)}`;
    else if (b5h) text = `5h ${formatBucketPct(b5h)}`;
    else if (b7d) text = `7d ${formatBucketPct(b7d)}`;
    else if (buckets.length === 1 && buckets[0].windowShort) text = `${buckets[0].windowShort} ${formatBucketPct(buckets[0])}`;
    else text = pool.percentText && pool.percentText !== '未知' ? pool.percentText : '—';

    const frac = pool.remainingFraction != null && Number.isFinite(Number(pool.remainingFraction))
      ? Math.max(0, Math.min(1, Number(pool.remainingFraction)))
      : null;
    const level = frac === null ? 'muted' : (frac === 0 ? 'empty' : (frac <= 0.2 ? 'low' : 'ok'));

    const tipParts = [CORE_POOL_LABELS[pool.poolKey] || pool.title];
    for (const b of buckets) {
      const label = b.windowLabel || b.windowShort || '主限额';
      const reset = b.countdownText ? `（${b.countdownText}后重置 ${b.resetTimeText || ''}）` : '';
      tipParts.push(`${label}: ${formatBucketPct(b)}${reset}`);
    }
    return { text, frac, level, tip: tipParts.join('\n') };
  }

  function getInitial(acc, fallbackEmail) {
    const src = (acc?.name || acc?.email || fallbackEmail || 'A').trim();
    return (src[0] || 'A').toUpperCase();
  }

  // ===== 渲染 =====
  function renderTrigger() {
    const ov = state.overview;
    const accts = Array.isArray(ov?.accounts) ? ov.accounts : [];
    const active = accts.find(a => a.isActive) || null;
    const activeEmail = active?.email || ov?.activeAccountEmail || '';

    const nameEl = $('sw-trigger-name');
    const subEl = $('sw-trigger-sub');
    const initEl = $('sw-trigger-initial');
    const dotEl = $('sw-trigger-dot');
    const trig = $('sw-trigger');

    if (initEl) initEl.textContent = getInitial(active, activeEmail);

    if (activeEmail) {
      const localPart = activeEmail.split('@')[0] || activeEmail;
      if (nameEl) nameEl.textContent = active?.name && active.name !== activeEmail ? active.name : localPart;
      const pools = active ? getVisiblePools(active) : [];
      const mainPool = pools.find(p => p.poolKey === 'shared_gemini_main') || pools[0] || null;
      let dotLevel = 'normal';
      if (active?.authInvalid) {
        dotLevel = 'danger';
        if (subEl) subEl.textContent = '授权已失效';
      } else if (mainPool && mainPool.remainingFraction != null) {
        const pct = Math.round(Number(mainPool.remainingFraction) * 100);
        const tag = mainPool.primaryBucket?.windowShort ? `${mainPool.primaryBucket.windowShort} ` : '';
        if (subEl) subEl.textContent = `${tag}余 ${pct}%${accts.length > 1 ? ` · ${accts.length} 账号` : ''}`;
        if (pct === 0) dotLevel = 'danger';
        else if (pct <= 20) dotLevel = 'warn';
      } else if (subEl) {
        subEl.textContent = accts.length > 1 ? `${accts.length} 个账号` : activeEmail;
      }
      if (dotEl) dotEl.setAttribute('data-level', dotLevel);
      if (trig) trig.title = `${activeEmail} — 点击切换账号与查看额度`;
    } else {
      if (nameEl) nameEl.textContent = '切换账号';
      if (subEl) subEl.textContent = accts.length ? `${accts.length} 个已保存` : '';
      if (dotEl) dotEl.setAttribute('data-level', 'normal');
      if (trig) trig.title = '切换账号与查看额度';
    }
  }

  function renderSettings() {
    const drawer = $('sw-settings');
    const btn = $('sw-btn-settings');
    if (drawer) drawer.hidden = !state.settingsOpen;
    if (btn) btn.setAttribute('aria-pressed', state.settingsOpen ? 'true' : 'false');
    if (!state.settingsOpen) return;

    const mod = state.modules;
    const cfg = mod?.data?.modules || {};
    const runtime = mod?.runtime || {};

    const chkZh = $('sw-chk-chinese');
    const chkProxy = $('sw-chk-proxy');
    const inpProxy = $('sw-inp-proxy');
    if (chkZh) chkZh.checked = Boolean(cfg.chinese?.enabled);
    if (chkProxy) chkProxy.checked = Boolean(cfg.proxy?.enabled);
    if (inpProxy && shadow.activeElement !== inpProxy && cfg.proxy?.proxyUrl) {
      inpProxy.value = cfg.proxy.proxyUrl;
    }

    const noteEl = $('sw-settings-note');
    if (noteEl) {
      noteEl.hidden = !state.settingsNote;
      noteEl.textContent = state.settingsNote;
      noteEl.className = `settings-note${state.settingsTone === 'ok' ? ' is-ok' : (state.settingsTone === 'err' ? ' is-err' : '')}`;
    }

    const needsRestart = Boolean(runtime.chineseNeedsRestart || runtime.proxyNeedsRestart);
    const restartRow = $('sw-restart-row');
    const restartBtn = $('sw-btn-restart');
    if (restartRow) restartRow.hidden = !needsRestart;
    if (restartBtn) restartBtn.hidden = !hasIpc('restartHost');
  }

  function renderModal() {
    const overlay = $('sw-modal');
    const body = $('sw-modal-body');
    const confirmBtn = $('sw-modal-confirm');
    const cancelBtn = $('sw-modal-cancel');
    if (!overlay) return;
    if (!state.removeTarget) {
      overlay.hidden = true;
      return;
    }
    overlay.hidden = false;
    const { email, isActive } = state.removeTarget;
    if (body) {
      body.textContent = isActive
        ? `确定从切换器移除当前账号 ${email}？仅删除插件保存的凭据副本，不会退出客户端当前登录态。`
        : `确定从切换器移除账号 ${email}？移除后需重新登录或导入才能切换回该账号。`;
    }
    if (confirmBtn) confirmBtn.disabled = state.busy;
    if (cancelBtn) cancelBtn.disabled = state.busy;
  }

  function renderList() {
    const ov = state.overview || { accounts: [] };
    const accts = Array.isArray(ov.accounts) ? ov.accounts : [];

    const countEl = $('sw-count');
    if (countEl) countEl.textContent = String(accts.length);

    const toolsBtn = $('sw-btn-import-tools');
    if (toolsBtn) {
      toolsBtn.hidden = !(state.toolsPreview?.available && (state.toolsPreview.count || 0) > 0);
      toolsBtn.disabled = state.busy;
    }
    const oauthBtn = $('sw-btn-oauth');
    const importBtn = $('sw-btn-import-cur');
    const refreshBtn = $('sw-btn-refresh');
    const refreshIcon = $('sw-refresh-icon');
    if (oauthBtn) oauthBtn.disabled = state.busy;
    if (importBtn) importBtn.disabled = state.busy;
    if (refreshBtn) refreshBtn.disabled = state.busy || state.refreshing;
    if (refreshIcon) refreshIcon.classList.toggle('is-spinning', state.refreshing);

    // 反馈横幅（支持展示上次切号失败/回滚的持久化记录）
    const fbEl = $('sw-feedback');
    let fbText = state.feedback;
    let fbTone = state.feedbackTone;
    const lr = ov.lastSwitchResult;
    if (!fbText && !state.busy && lr?.ok === false && lr.error) {
      fbText = lr.error;
      fbTone = 'error';
    }
    if (fbEl) {
      fbEl.hidden = !fbText;
      fbEl.textContent = fbText || '';
      fbEl.className = `feedback${fbTone === 'success' ? ' is-success' : (fbTone === 'error' ? ' is-error' : '')}`;
    }

    const listEl = $('sw-list');
    if (!listEl) return;
    const prevScroll = listEl.scrollTop || 0;
    listEl.replaceChildren();

    if (!accts.length) {
      const emp = document.createElement('div');
      emp.className = 'empty-state';
      emp.textContent = '暂无已保存账号。点击「导入当前」保存正在使用的账号，或点击「+ 添加账号」登录其他 Google 账号。';
      listEl.appendChild(emp);
      return;
    }

    for (const acc of accts) {
      const card = document.createElement('div');
      card.className = `acct-card${acc.isActive ? ' is-active' : ''}`;

      const top = document.createElement('div');
      top.className = 'acct-top';

      const idWrap = document.createElement('div');
      idWrap.className = 'acct-id';

      const av = document.createElement('span');
      av.className = 'avatar avatar-sm';
      av.textContent = getInitial(acc, acc.email);
      idWrap.appendChild(av);

      const textWrap = document.createElement('div');
      textWrap.className = 'acct-text';

      const emailRow = document.createElement('div');
      emailRow.className = 'acct-email-row';
      const emailSpan = document.createElement('span');
      emailSpan.className = 'acct-email';
      emailSpan.textContent = acc.email;
      emailSpan.title = acc.email;
      emailRow.appendChild(emailSpan);

      if (acc.tierName && acc.tierName !== '未知') {
        const tier = document.createElement('span');
        tier.className = 'tier-tag';
        tier.textContent = acc.tierName.replace(/^Google AI\s+/i, '');
        emailRow.appendChild(tier);
      }
      textWrap.appendChild(emailRow);
      idWrap.appendChild(textWrap);
      top.appendChild(idWrap);

      const actions = document.createElement('div');
      actions.className = 'acct-actions';

      if (acc.hasRefreshToken) {
        const oneRef = document.createElement('button');
        oneRef.className = 'icon-btn';
        oneRef.type = 'button';
        oneRef.title = '刷新该账号额度';
        oneRef.disabled = state.busy || state.refreshing;
        oneRef.innerHTML = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.67"/><path d="M13.5 2.75v2.75h-2.75"/></svg>';
        oneRef.addEventListener('click', () => void runAction('refresh_quota', { email: acc.email }, `正在刷新 ${acc.email}…`));
        actions.appendChild(oneRef);
      }

      if (acc.isActive) {
        const pill = document.createElement('span');
        pill.className = 'active-pill';
        pill.textContent = '当前';
        actions.appendChild(pill);
      } else if (acc.authInvalid) {
        const pill = document.createElement('span');
        pill.className = 'warn-pill';
        pill.textContent = '需重登';
        pill.title = acc.authError || '授权已失效，请重新添加登录';
        actions.appendChild(pill);
      } else {
        const swBtn = document.createElement('button');
        swBtn.className = 'btn btn-sm';
        swBtn.type = 'button';
        swBtn.textContent = '切换';
        swBtn.disabled = state.busy || !acc.hasRefreshToken;
        if (!acc.hasRefreshToken) swBtn.title = '缺少 refresh_token，请先登录添加或导入';
        swBtn.addEventListener('click', () => void runAction('switch', { email: acc.email }, `正在切换至 ${acc.email} 并校验…`));
        actions.appendChild(swBtn);
      }

      const rmBtn = document.createElement('button');
      rmBtn.className = 'icon-btn is-danger';
      rmBtn.type = 'button';
      rmBtn.title = '移除账号';
      rmBtn.disabled = state.busy;
      rmBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
      rmBtn.addEventListener('click', () => {
        state.removeTarget = { email: acc.email, isActive: Boolean(acc.isActive) };
        renderModal();
      });
      actions.appendChild(rmBtn);

      top.appendChild(actions);
      card.appendChild(top);

      // 额度进度网格
      const pools = getVisiblePools(acc);
      if (pools.length > 0) {
        const grid = document.createElement('div');
        grid.className = 'quota-grid';
        for (const p of pools) {
          const info = formatPoolSummary(p);
          const item = document.createElement('div');
          item.className = 'pool-item';
          item.title = info.tip;

          const head = document.createElement('div');
          head.className = 'pool-head';
          const pn = document.createElement('span');
          pn.className = 'pool-name';
          pn.textContent = CORE_POOL_LABELS[p.poolKey];
          const pv = document.createElement('span');
          pv.className = `pool-val${info.level === 'low' ? ' is-low' : (info.level === 'empty' ? ' is-empty' : '')}`;
          pv.textContent = info.text;
          head.appendChild(pn);
          head.appendChild(pv);
          item.appendChild(head);

          const bar = document.createElement('div');
          bar.className = 'pool-bar';
          const fill = document.createElement('div');
          fill.className = `pool-bar-fill${info.level === 'ok' ? ' is-ok' : (info.level === 'low' ? ' is-low' : (info.level === 'empty' ? ' is-empty' : ''))}`;
          fill.style.width = info.frac === null ? '0%' : `${Math.max(info.frac > 0 ? 3 : 0, Math.round(info.frac * 100))}%`;
          bar.appendChild(fill);
          item.appendChild(bar);
          grid.appendChild(item);
        }
        card.appendChild(grid);
      }

      if (acc.lastQuotaError) {
        const err = document.createElement('div');
        err.className = 'acct-err';
        err.textContent = `额度获取失败：${acc.lastQuotaError}`;
        card.appendChild(err);
      }

      const foot = document.createElement('div');
      foot.className = 'acct-foot';
      const timeStr = acc.lastQuotaUpdatedAtMs
        ? `更新于 ${new Date(acc.lastQuotaUpdatedAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
        : (pools.length ? '' : '尚未查询额度');
      const leftFoot = document.createElement('span');
      leftFoot.textContent = timeStr;
      const rightFoot = document.createElement('span');
      if (!acc.hasRefreshToken) {
        rightFoot.textContent = '仅已检测 · 请点导入当前';
      } else {
        const resetPool = pools.find(p => p.countdownText && p.remainingFraction != null && p.remainingFraction <= 0.2);
        if (resetPool) rightFoot.textContent = `${CORE_POOL_LABELS[resetPool.poolKey]} ${resetPool.countdownText}重置`;
      }
      foot.appendChild(leftFoot);
      foot.appendChild(rightFoot);
      if (leftFoot.textContent || rightFoot.textContent) card.appendChild(foot);

      listEl.appendChild(card);
    }

    if (prevScroll > 0) listEl.scrollTop = prevScroll;
  }

  function render() {
    if (state.disposed) return;
    renderTrigger();
    if (state.open) {
      renderSettings();
      renderList();
      renderModal();
    }
  }

  // ===== 数据加载与动作 =====
  async function loadOverview({ syncLocalQuota = false } = {}) {
    if (state.disposed) return;
    try {
      const ov = await callApi('getAccountsOverview', '/accounts-overview');
      if (ov?.ok) state.overview = ov;

      if (!state.toolsPreview) {
        const tp = await callApi('accountsAction', '/accounts-action', { action: 'preview_tools' }, [{ action: 'preview_tools' }]).catch(() => null);
        if (tp?.ok) state.toolsPreview = tp;
      }

      render();

      const now = Date.now();
      if (syncLocalQuota && now - state.lastHostSyncAt > 15000) {
        state.lastHostSyncAt = now;
        const qRes = await callApi('getQuota', '/quota').catch(() => null);
        if (qRes?.ok && qRes.overview) {
          state.overview = qRes.overview;
          render();
        }
      }
    } catch {}
  }

  async function loadModules() {
    try {
      const res = await callApi('getModulesStatus', '/modules-status');
      if (res?.ok) {
        state.modules = res;
        renderSettings();
      }
    } catch {}
  }

  async function refreshAllQuotas() {
    if (state.busy || state.refreshing) return;
    state.refreshing = true;
    state.feedback = '正在刷新全部账号额度…';
    state.feedbackTone = 'info';
    render();
    try {
      // 先同步当前活跃账号的本地 LS 实时额度
      const localRes = await callApi('getQuota', '/quota').catch(() => null);
      if (localRes?.ok && localRes.overview) state.overview = localRes.overview;

      const remoteRes = await callApi('accountsAction', '/accounts-action', { action: 'refresh_quota' }, [{ action: 'refresh_quota' }]);
      if (remoteRes?.overview) state.overview = remoteRes.overview;
      if (remoteRes?.ok) {
        state.feedback = remoteRes.message || '额度已刷新';
        state.feedbackTone = 'success';
      } else {
        state.feedback = remoteRes?.error || '部分账号额度刷新失败';
        state.feedbackTone = 'error';
      }
    } catch (e) {
      state.feedback = e.message || '刷新失败';
      state.feedbackTone = 'error';
    } finally {
      state.refreshing = false;
      render();
    }
  }

  async function runAction(action, payload = {}, busyText = '正在处理…') {
    if (state.busy) return null;
    state.busy = true;
    state.feedback = busyText;
    state.feedbackTone = 'info';
    render();
    try {
      const body = { action, ...payload };
      const res = await callApi('accountsAction', '/accounts-action', body, [body]);
      if (res?.overview) state.overview = res.overview;
      if (res?.ok) {
        state.feedback = res.message || '操作完成';
        state.feedbackTone = res.quotaOk === false ? 'info' : 'success';
        if (action === 'switch' || action === 'import_current') {
          state.lastHostSyncAt = 0;
          const q = await callApi('getQuota', '/quota').catch(() => null);
          if (q?.ok && q.overview) state.overview = q.overview;
        }
      } else {
        state.feedback = res?.error || '操作失败';
        state.feedbackTone = 'error';
      }
      return res;
    } catch (e) {
      state.feedback = e.message || '操作失败';
      state.feedbackTone = 'error';
      return { ok: false, error: e.message };
    } finally {
      state.busy = false;
      render();
    }
  }

  function setOpen(next) {
    state.open = Boolean(next);
    const pop = $('sw-popover');
    const trig = $('sw-trigger');
    if (pop) pop.hidden = !state.open;
    if (trig) trig.setAttribute('aria-expanded', state.open ? 'true' : 'false');
    if (state.open) {
      syncTheme();
      render();
      positionPopover();
      void loadOverview({ syncLocalQuota: true });
      if (state.settingsOpen) void loadModules();
    } else {
      state.removeTarget = null;
      renderModal();
    }
  }

  // ===== 事件绑定 =====
  $('sw-trigger')?.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!state.open);
  });
  $('sw-btn-close')?.addEventListener('click', () => setOpen(false));
  $('sw-btn-refresh')?.addEventListener('click', () => void refreshAllQuotas());
  $('sw-btn-settings')?.addEventListener('click', () => {
    state.settingsOpen = !state.settingsOpen;
    state.settingsNote = '';
    renderSettings();
    positionPopover();
    if (state.settingsOpen) void loadModules();
  });
  $('sw-btn-oauth')?.addEventListener('click', () => void runAction('oauth_login', {}, '请在浏览器中完成 Google 登录授权…'));
  $('sw-btn-import-cur')?.addEventListener('click', () => void runAction('import_current', {}, '正在导入当前登录账号…'));
  $('sw-btn-import-tools')?.addEventListener('click', () => void runAction('import_tools', {}, '正在从 Antigravity Tools 导入…'));

  $('sw-chk-chinese')?.addEventListener('change', async (e) => {
    const enabled = Boolean(e.target.checked);
    const res = await callApi('toggleModule', '/toggle-module', { name: 'chinese', enable: enabled, opts: { language: enabled ? 'zh-CN' : 'en' } }, ['chinese', enabled, { language: enabled ? 'zh-CN' : 'en' }]);
    if (res?.data) state.modules = res;
    state.settingsNote = res?.ok ? (res.message || '已保存') : (res?.error || '保存失败');
    state.settingsTone = res?.ok ? 'ok' : 'err';
    renderSettings();
    positionPopover();
  });

  async function saveProxySetting(enableOverride = null) {
    const chk = $('sw-chk-proxy');
    const inp = $('sw-inp-proxy');
    const enabled = enableOverride !== null ? enableOverride : Boolean(chk?.checked);
    const proxyUrl = String(inp?.value || '').trim();
    const res = await callApi('toggleModule', '/toggle-module', { name: 'proxy', enable: enabled, opts: { proxyUrl } }, ['proxy', enabled, { proxyUrl }]);
    if (res?.data) state.modules = res;
    state.settingsNote = res?.ok ? (res.message || '已保存') : (res?.error || '保存失败');
    state.settingsTone = res?.ok ? 'ok' : 'err';
    renderSettings();
    positionPopover();
  }

  $('sw-chk-proxy')?.addEventListener('change', (e) => void saveProxySetting(Boolean(e.target.checked)));
  $('sw-btn-proxy-save')?.addEventListener('click', () => void saveProxySetting());
  $('sw-btn-proxy-test')?.addEventListener('click', async () => {
    const url = String($('sw-inp-proxy')?.value || '').trim();
    state.settingsNote = '正在检测代理连通性…';
    state.settingsTone = '';
    renderSettings();
    const res = await callApi('testProxy', '/test-proxy', { proxyUrl: url }, [url]);
    const r = res?.data;
    if (res?.ok && r?.internetReachable) {
      state.settingsNote = '代理可达，外网连通正常';
      state.settingsTone = 'ok';
    } else {
      state.settingsNote = r?.error || res?.error || '代理连通测试失败';
      state.settingsTone = 'err';
    }
    renderSettings();
  });

  $('sw-btn-restart')?.addEventListener('click', () => {
    void callApi('restartHost', '/restart-host');
  });

  $('sw-modal-cancel')?.addEventListener('click', () => {
    state.removeTarget = null;
    renderModal();
  });
  $('sw-modal-confirm')?.addEventListener('click', async () => {
    if (!state.removeTarget || state.busy) return;
    const email = state.removeTarget.email;
    const res = await runAction('remove', { email }, `正在移除 ${email}…`);
    if (res?.ok) state.removeTarget = null;
    renderModal();
  });
  $('sw-modal')?.addEventListener('click', (e) => {
    if (e.target === $('sw-modal') && !state.busy) {
      state.removeTarget = null;
      renderModal();
    }
  });

  const onOutsideClick = (e) => {
    if (!state.open) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.includes(host) || host.contains(e.target)) return;
    setOpen(false);
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Escape' || !state.open) return;
    if (state.removeTarget) {
      if (!state.busy) { state.removeTarget = null; renderModal(); }
      return;
    }
    setOpen(false);
  };

  let dockRaf = 0;
  let dockUsedRaf = false;
  const scheduleDock = () => {
    if (state.disposed || dockRaf) return;
    const run = () => { dockRaf = 0; ensureDocked(); };
    if (typeof requestAnimationFrame === 'function') {
      dockUsedRaf = true;
      dockRaf = requestAnimationFrame(run);
    } else {
      dockUsedRaf = false;
      dockRaf = setTimeout(run, 16);
    }
  };
  const onResize = () => scheduleDock();

  document.addEventListener('click', onOutsideClick);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', onResize);

  let domObserver = null;
  let themeObserver = null;
  if (typeof MutationObserver === 'function') {
    domObserver = new MutationObserver(() => {
      if (!host.isConnected || host.getAttribute('data-dock') === 'floating') {
        scheduleDock();
      }
    });
    if (document.body) {
      domObserver.observe(document.body, { childList: true, subtree: true });
    }
    themeObserver = new MutationObserver(() => syncTheme());
    if (document.documentElement) {
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    }
    if (document.body) {
      themeObserver.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    }
  }

  function dispose() {
    if (state.disposed) return;
    state.disposed = true;
    try {
      if (dockRaf) {
        if (dockUsedRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(dockRaf);
        else clearTimeout(dockRaf);
        dockRaf = 0;
      }
    } catch {}
    try { navResizeObserver?.disconnect(); } catch {}
    observedNav = null;
    try { domObserver?.disconnect(); } catch {}
    try { themeObserver?.disconnect(); } catch {}
    document.removeEventListener('click', onOutsideClick);
    document.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    try { host.remove(); } catch {}
    if (globalThis.__AGAccountSwitcher?.host === host) delete globalThis.__AGAccountSwitcher;
    if (globalThis.__AGContextMeter?.host === host) delete globalThis.__AGContextMeter;
  }

  const publicApi = {
    version: SWITCHER_VERSION,
    host,
    shadow,
    ensureDocked,
    setOpen,
    render,
    refreshOverview: (opts) => loadOverview(opts),
    setOverviewForTest: (ov) => { state.overview = ov; render(); },
    getStateForTest: () => ({
      open: state.open,
      settingsOpen: state.settingsOpen,
      dock: host.getAttribute('data-dock'),
      compact: host.getAttribute('data-compact'),
      theme: host.getAttribute('data-theme'),
      accountCount: state.overview?.accounts?.length || 0,
      triggerName: $('sw-trigger-name')?.textContent || '',
      triggerSub: $('sw-trigger-sub')?.textContent || ''
    }),
    getBackendInfo: () => {
      const live = getLiveBridge();
      const boot = globalThis.__AGContextMeterBootBackend;
      if (live && live.version === SWITCHER_VERSION && boot?.backendVersion !== SWITCHER_VERSION) {
        return { source: 'live-host', version: live.version };
      }
      if (boot) return { source: boot.backendSource || 'electron-ipc', version: boot.backendVersion || null };
      if (live) return { source: 'live-host', version: live.version || null };
      return null;
    },
    dispose
  };

  globalThis.__AGAccountSwitcher = publicApi;
  globalThis.__AGContextMeter = { version: SWITCHER_VERSION, host, dispose };

  syncTheme();
  ensureDocked();
  render();
  void loadOverview({ syncLocalQuota: true });
})();
