  /**
   * 插件内置一体化官方账号切号与原生登录指引浮层：完全跟随插件深浅色与宿主强调色，替代 Windows 原生白框对话框。
   * 严格遵循 01 批红线：不写入凭据、不自动倒计时强杀重启、普通按住仅轻微变深不变形。
   */
  function createAccountSwitchOverlayController() {
    let ovHost = null;
    let ovShadow = null;
    let cardEl = null;
    let progressFillEl = null;
    let iconEl = null;
    let titleEl = null;
    let subEl = null;
    let actionsEl = null;
    let openNativeBtnEl = null;
    let verifyBtnEl = null;
    let retryBtnEl = null;
    let laterBtnEl = null;
    let dismissTimer = null;
    let stateObj = {
      visible: false,
      phase: 'idle',
      email: '',
      fromEmail: '',
      title: '',
      detail: '',
      canOpenNative: false,
      canVerify: false,
      canRetry: false,
      canCancel: false,
      canRestartLater: false
    };

    function clearTimers() {
      if (dismissTimer) { clearTimeout(dismissTimer); dismissTimer = null; }
    }

    function ensureDom() {
      if (ovHost && ovShadow && cardEl) return true;
      if (typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function') return false;
      try {
        const container = document.createElement('div');
        container.id = 'ag-account-switch-overlay-host';
        container.setAttribute?.('data-ag-switch-overlay', 'true');
        if (container.style) {
          container.style.cssText = 'position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;display:flex!important;align-items:flex-start!important;justify-content:center!important;padding-top:52px!important;';
        }
        const sRoot = typeof container.attachShadow === 'function' ? container.attachShadow({ mode: 'open' }) : container;
        const stEl = document.createElement('style');
        stEl.textContent = [
          ':host{--ov-bg:#1c1d22;--ov-border:rgba(255,255,255,0.12);--ov-fg:#f4f4f5;--ov-muted:rgba(244,244,245,0.66);--ov-btn-bg:rgba(255,255,255,0.08);--ov-btn-hover:rgba(255,255,255,0.14);--ov-btn-active:rgba(255,255,255,0.19);--ov-shadow:0 18px 46px rgba(0,0,0,0.42),0 2px 10px rgba(0,0,0,0.22);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}',
          ':host([data-theme="light"]),:host([data-panel-tone="light"]){--ov-bg:rgba(255,255,255,0.96);--ov-border:rgba(15,23,42,0.10);--ov-fg:#18181b;--ov-muted:#52525b;--ov-btn-bg:rgba(15,23,42,0.05);--ov-btn-hover:rgba(15,23,42,0.10);--ov-btn-active:rgba(15,23,42,0.16);--ov-shadow:0 18px 44px rgba(15,23,42,0.14),0 2px 10px rgba(15,23,42,0.06);}',
          '.ag-sw-card{position:relative;overflow:hidden;pointer-events:auto;min-width:320px;max-width:520px;padding:13px 16px 14px;border-radius:14px;background:var(--ov-bg);border:1px solid var(--ov-border);box-shadow:var(--ov-shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);display:flex;align-items:flex-start;gap:12px;color:var(--ov-fg);opacity:0;transform:translateY(-8px);transition:opacity 180ms ease,transform 200ms cubic-bezier(0.22,1,0.36,1);}',
          '.ag-sw-card.is-open{opacity:1;transform:translateY(0);}',
          '.ag-sw-card[hidden]{display:none!important;}',
          '.ag-sw-bar{position:absolute;left:0;right:0;top:0;height:2.5px;background:color-mix(in srgb,var(--ag-host-accent-border,var(--ag-host-accent,#3274f6)) 18%,transparent);overflow:hidden;}',
          '.ag-sw-bar-fill{height:100%;width:0%;background:var(--ag-host-accent-border,var(--ag-host-accent,#3274f6));transition:width 220ms ease;}',
          '.ag-sw-card.is-indeterminate .ag-sw-bar-fill{width:42%;animation:agSwSlide 1.1s ease-in-out infinite;}',
          '.ag-sw-icon{width:28px;height:28px;border-radius:50%;flex:0 0 28px;margin-top:1px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--ag-host-accent,#3274f6) 14%,transparent);border:1px solid color-mix(in srgb,var(--ag-host-accent-border,var(--ag-host-accent,#3274f6)) 34%,transparent);color:var(--ag-host-accent-text,var(--ag-host-accent,#3274f6));font-size:13px;font-weight:700;}',
          '.ag-sw-card.is-error .ag-sw-icon{background:rgba(239,68,68,0.14);border-color:rgba(239,68,68,0.36);color:#ef4444;}',
          '.ag-sw-card.is-done .ag-sw-icon{background:rgba(34,197,94,0.14);border-color:rgba(34,197,94,0.34);color:#22c55e;}',
          '.ag-sw-spin{width:14px;height:14px;border-radius:50%;border:2px solid currentColor;border-top-color:transparent;animation:agSwSpin 0.72s linear infinite;display:block;}',
          '.ag-sw-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:4px;}',
          '.ag-sw-title{font-size:13px;font-weight:600;line-height:1.35;color:var(--ov-fg);}',
          '.ag-sw-sub{font-size:11.5px;line-height:1.42;color:var(--ov-muted);word-break:break-word;}',
          '.ag-sw-actions{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px;}',
          '.ag-sw-actions[hidden]{display:none!important;}',
          '.ag-sw-btn{flex:0 0 auto;height:27px;padding:0 11px;border-radius:999px;border:1px solid var(--ov-border);background:var(--ov-btn-bg);color:var(--ov-fg);font-size:11.5px;font-weight:500;cursor:pointer;transition:background-color 140ms ease,border-color 140ms ease;}',
          '.ag-sw-btn:hover{background:var(--ov-btn-hover);}',
          '.ag-sw-btn:active{background:var(--ov-btn-active);}',
          '.ag-sw-btn.is-primary{background:var(--ag-host-accent,#3274f6);border-color:var(--ag-host-accent-border,var(--ag-host-accent,#3274f6));color:var(--ag-host-accent-fg,#ffffff);}',
          '.ag-sw-btn.is-primary:hover{filter:brightness(0.94);}',
          '.ag-sw-btn.is-primary:active{filter:brightness(0.86);}',
          '.ag-sw-btn[hidden]{display:none!important;}',
          '@keyframes agSwSpin{to{transform:rotate(360deg);}}',
          '@keyframes agSwSlide{0%{transform:translateX(-110%);}100%{transform:translateX(260%);}}'
        ].join('\n');
        const card = document.createElement('div');
        card.id = 'ag-account-switch-overlay-card';
        card.className = 'ag-sw-card';
        card.setAttribute?.('role', 'status');
        card.setAttribute?.('aria-live', 'polite');
        card.hidden = true;

        const bar = document.createElement('div');
        bar.className = 'ag-sw-bar';
        const fill = document.createElement('div');
        fill.className = 'ag-sw-bar-fill';
        bar.appendChild(fill);

        const icon = document.createElement('div');
        icon.className = 'ag-sw-icon';

        const body = document.createElement('div');
        body.className = 'ag-sw-body';
        const title = document.createElement('div');
        title.className = 'ag-sw-title';
        const sub = document.createElement('div');
        sub.className = 'ag-sw-sub';
        const actions = document.createElement('div');
        actions.className = 'ag-sw-actions';
        actions.hidden = true;

        const openNativeBtn = document.createElement('button');
        openNativeBtn.id = 'ag-account-switch-open-native';
        openNativeBtn.type = 'button';
        openNativeBtn.className = 'ag-sw-btn is-primary';
        openNativeBtn.hidden = true;

        const verifyBtn = document.createElement('button');
        verifyBtn.id = 'ag-account-switch-verify';
        verifyBtn.type = 'button';
        verifyBtn.className = 'ag-sw-btn';
        verifyBtn.hidden = true;

        const retryBtn = document.createElement('button');
        retryBtn.id = 'ag-account-switch-retry';
        retryBtn.type = 'button';
        retryBtn.className = 'ag-sw-btn is-primary';
        retryBtn.hidden = true;

        const laterBtn = document.createElement('button');
        laterBtn.id = 'ag-account-switch-cancel';
        laterBtn.type = 'button';
        laterBtn.className = 'ag-sw-btn';
        laterBtn.hidden = true;

        actions.appendChild(openNativeBtn);
        actions.appendChild(verifyBtn);
        actions.appendChild(retryBtn);
        actions.appendChild(laterBtn);

        body.appendChild(title);
        body.appendChild(sub);
        body.appendChild(actions);

        card.appendChild(bar);
        card.appendChild(icon);
        card.appendChild(body);

        sRoot.appendChild(stEl);
        sRoot.appendChild(card);
        document.body.appendChild(container);

        ovHost = container;
        ovShadow = sRoot;
        cardEl = card;
        progressFillEl = fill;
        iconEl = icon;
        titleEl = title;
        subEl = sub;
        actionsEl = actions;
        openNativeBtnEl = openNativeBtn;
        verifyBtnEl = verifyBtn;
        retryBtnEl = retryBtn;
        laterBtnEl = laterBtn;
        syncHostSettingsThemeAttrs(ovHost);
        return true;
      } catch {
        return false;
      }
    }

    function setIconState(kind) {
      if (!iconEl) return;
      if (kind === 'spin') {
        iconEl.textContent = '';
        const sp = document.createElement('span');
        sp.className = 'ag-sw-spin';
        iconEl.appendChild(sp);
      } else if (kind === 'ok') {
        iconEl.textContent = '✓';
      } else if (kind === 'err') {
        iconEl.textContent = '!';
      } else {
        iconEl.textContent = 'i';
      }
    }

    function show(opts = {}) {
      clearTimers();
      const canOpenNative = Boolean(opts.canOpenNative && typeof opts.onOpenNative === 'function');
      const canVerify = Boolean(opts.canVerify && typeof opts.onVerify === 'function');
      const canRetry = Boolean(typeof opts.onRetry === 'function');
      const canCancel = Boolean((opts.canCancel || opts.canRestartLater) && typeof (opts.onCancel || opts.onRestartLater) === 'function');
      stateObj = {
        visible: true,
        phase: opts.phase || 'switching',
        email: String(opts.email || ''),
        fromEmail: String(opts.fromEmail || ''),
        title: String(opts.title || t('accountsPage.switchOverlayTitle')),
        detail: String(opts.detail || ''),
        canOpenNative,
        canVerify,
        canRetry,
        canCancel,
        canRestartLater: false
      };
      if (!ensureDom()) return;
      syncHostSettingsThemeAttrs(ovHost);
      cardEl.hidden = false;
      cardEl.classList.remove('is-indeterminate', 'is-error', 'is-done');
      if (stateObj.phase === 'switching') {
        cardEl.classList.add('is-indeterminate');
        setIconState('spin');
        if (progressFillEl) progressFillEl.style.width = '42%';
      } else if (stateObj.phase === 'native_guide' || stateObj.phase === 'native_login') {
        setIconState('info');
        if (progressFillEl) progressFillEl.style.width = '50%';
      } else if (stateObj.phase === 'error') {
        cardEl.classList.add('is-error');
        setIconState('err');
        if (progressFillEl) progressFillEl.style.width = '100%';
      } else {
        cardEl.classList.add('is-done');
        setIconState('ok');
        if (progressFillEl) progressFillEl.style.width = '100%';
      }
      if (titleEl) titleEl.textContent = stateObj.title;
      if (subEl) subEl.textContent = stateObj.detail;
      if (openNativeBtnEl) {
        openNativeBtnEl.textContent = opts.openNativeLabel || t('accountsPage.switchOverlayOpenSettings');
        openNativeBtnEl.hidden = !canOpenNative;
        openNativeBtnEl.onclick = canOpenNative ? (ev) => { ev?.stopPropagation?.(); opts.onOpenNative(); } : null;
      }
      if (verifyBtnEl) {
        verifyBtnEl.textContent = opts.verifyLabel || t('accountsPage.switchOverlayVerify');
        verifyBtnEl.hidden = !canVerify;
        verifyBtnEl.onclick = canVerify ? (ev) => { ev?.stopPropagation?.(); opts.onVerify(); } : null;
      }
      if (retryBtnEl) {
        retryBtnEl.textContent = opts.retryLabel || t('quota.retry');
        retryBtnEl.hidden = !canRetry;
        retryBtnEl.onclick = canRetry ? (ev) => { ev?.stopPropagation?.(); opts.onRetry(); } : null;
      }
      if (laterBtnEl) {
        const cancelCb = opts.onCancel || opts.onRestartLater;
        laterBtnEl.textContent = opts.cancelLabel || t('accountsPage.switchOverlayCancel');
        laterBtnEl.hidden = !canCancel;
        laterBtnEl.onclick = canCancel ? (ev) => { ev?.stopPropagation?.(); cancelCb(); } : null;
      }
      if (actionsEl) actionsEl.hidden = !(canOpenNative || canVerify || canRetry || canCancel);
      cardEl.classList.add('is-open');
      if (opts.autoDismissMs && opts.autoDismissMs > 0) {
        dismissTimer = setTimeout(() => hide(), opts.autoDismissMs);
      }
    }

    function hide() {
      clearTimers();
      stateObj = {
        ...stateObj,
        visible: false,
        phase: 'idle',
        canOpenNative: false,
        canVerify: false,
        canRetry: false,
        canCancel: false,
        canRestartLater: false
      };
      if (cardEl) {
        cardEl.classList.remove('is-open', 'is-indeterminate', 'is-error', 'is-done');
        cardEl.hidden = true;
      }
      if (actionsEl) actionsEl.hidden = true;
      for (const b of [openNativeBtnEl, verifyBtnEl, retryBtnEl, laterBtnEl]) {
        if (b) { b.hidden = true; b.onclick = null; }
      }
    }

    function dispose() {
      clearTimers();
      try { ovHost?.remove?.(); } catch { }
      ovHost = null;
      ovShadow = null;
      cardEl = null;
      progressFillEl = null;
      iconEl = null;
      titleEl = null;
      subEl = null;
      actionsEl = null;
      openNativeBtnEl = null;
      verifyBtnEl = null;
      retryBtnEl = null;
      laterBtnEl = null;
    }

    return {
      show,
      hide,
      dispose,
      getHostElement: () => ovHost,
      getShadowRoot: () => ovShadow,
      getState: () => ({ ...stateObj })
    };
  }
