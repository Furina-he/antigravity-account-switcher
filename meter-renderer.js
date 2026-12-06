(function () {
  'use strict';

  const SWITCHER_VERSION = '1.0.0';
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
  shadow.innerHTML = `<style>:host {
  all: initial;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
  font-size: 12px;
  line-height: 1.4;
  -webkit-app-region: no-drag;
  user-select: none;
  box-sizing: border-box;
  display: block;

  /* 优先继承 Antigravity 宿主 CSS 变量，未定义时回退深色中性值 */
  --sw-bg: var(--popover, var(--background, #1a1a1d));
  --sw-card: var(--card, rgba(255, 255, 255, 0.03));
  --sw-card-active: rgba(255, 255, 255, 0.055);
  --sw-hover: var(--secondary, rgba(255, 255, 255, 0.07));
  --sw-active-bg: rgba(255, 255, 255, 0.11);
  --sw-border: var(--border, rgba(255, 255, 255, 0.10));
  --sw-border-strong: rgba(255, 255, 255, 0.18);
  --sw-fg: var(--sidebar-foreground, var(--foreground, #ececef));
  --sw-fg-secondary: #c4c4cc;
  --sw-muted: var(--muted-foreground, #8b8b96);
  --sw-shadow: 0 12px 36px rgba(0, 0, 0, 0.48), 0 2px 10px rgba(0, 0, 0, 0.28);

  --sw-accent: #e4e4e7;
  --sw-accent-fg: #141416;
  --sw-good: #22c55e;
  --sw-good-bg: rgba(34, 197, 94, 0.14);
  --sw-good-fg: #4ade80;
  --sw-warn: #f59e0b;
  --sw-warn-bg: rgba(245, 158, 11, 0.14);
  --sw-warn-fg: #fbbf24;
  --sw-danger: #ef4444;
  --sw-danger-bg: rgba(239, 68, 68, 0.14);
  --sw-danger-fg: #f87171;
  --sw-track: rgba(255, 255, 255, 0.10);
  --sw-bar-ok: #a1a1aa;
  --sw-avatar-bg: rgba(255, 255, 255, 0.11);
  --sw-input-bg: rgba(0, 0, 0, 0.24);
}

:host([data-theme="light"]) {
  --sw-bg: var(--popover, var(--background, #ffffff));
  --sw-card: rgba(0, 0, 0, 0.025);
  --sw-card-active: rgba(0, 0, 0, 0.048);
  --sw-hover: var(--secondary, rgba(0, 0, 0, 0.055));
  --sw-active-bg: rgba(0, 0, 0, 0.09);
  --sw-border: var(--border, rgba(0, 0, 0, 0.09));
  --sw-border-strong: rgba(0, 0, 0, 0.18);
  --sw-fg: var(--sidebar-foreground, var(--foreground, #18181b));
  --sw-fg-secondary: #3f3f46;
  --sw-muted: var(--muted-foreground, #71717a);
  --sw-shadow: 0 12px 32px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.06);

  --sw-accent: #18181b;
  --sw-accent-fg: #fafafa;
  --sw-good: #16a34a;
  --sw-good-bg: rgba(22, 163, 74, 0.11);
  --sw-good-fg: #15803d;
  --sw-warn: #d97706;
  --sw-warn-bg: rgba(217, 119, 6, 0.12);
  --sw-warn-fg: #b45309;
  --sw-danger: #dc2626;
  --sw-danger-bg: rgba(220, 38, 38, 0.10);
  --sw-danger-fg: #b91c1c;
  --sw-track: rgba(0, 0, 0, 0.09);
  --sw-bar-ok: #52525b;
  --sw-avatar-bg: rgba(0, 0, 0, 0.08);
  --sw-input-bg: rgba(0, 0, 0, 0.04);
}

:host([data-dock="sidebar"]) {
  width: 100%;
  margin: 2px 0;
}

:host([data-dock="floating"]) {
  position: fixed;
  left: 10px;
  bottom: 10px;
  z-index: 9999;
  width: auto;
}

*, *::before, *::after {
  box-sizing: border-box;
}

button, input {
  font-family: inherit;
  font-size: inherit;
  color: inherit;
}

/* ===== 左下角原生风格触发行 ===== */
.trigger-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 5px 8px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: var(--sw-fg);
  cursor: pointer;
  text-align: left;
  transition: background-color 120ms ease, border-color 120ms ease;
  outline: none;
}

.trigger-btn:hover {
  background: var(--sw-hover);
}

.trigger-btn[aria-expanded="true"] {
  background: var(--sw-active-bg);
}

.trigger-btn:focus-visible {
  border-color: var(--sw-border-strong);
}

:host([data-dock="floating"]) .trigger-btn {
  width: auto;
  max-width: 210px;
  background: var(--sw-bg);
  border-color: var(--sw-border);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  padding: 5px 9px 5px 6px;
  border-radius: 999px;
  min-height: 32px;
}

:host([data-dock="floating"]) .trigger-btn:hover {
  border-color: var(--sw-border-strong);
}

:host([data-compact="true"]) .trigger-btn {
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  margin: 0 auto;
  justify-content: center;
  border-radius: 8px;
}

:host([data-compact="true"]) .trigger-meta,
:host([data-compact="true"]) .trigger-chevron {
  display: none;
}

.avatar {
  position: relative;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: var(--sw-avatar-bg);
  color: var(--sw-fg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  flex-shrink: 0;
  letter-spacing: -0.02em;
}

.avatar-sm {
  width: 22px;
  height: 22px;
  font-size: 10.5px;
}

.status-dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  border: 1.5px solid var(--sw-bg);
  background: var(--sw-good);
}

.status-dot[data-level="normal"] {
  display: none;
}

.status-dot[data-level="warn"] {
  background: var(--sw-warn);
}

.status-dot[data-level="danger"] {
  background: var(--sw-danger);
}

.trigger-meta {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.trigger-name {
  font-size: 12px;
  font-weight: 500;
  color: var(--sw-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.25;
}

.trigger-sub {
  font-size: 10.5px;
  color: var(--sw-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.2;
}

.trigger-sub:empty {
  display: none;
}

.trigger-chevron {
  color: var(--sw-muted);
  flex-shrink: 0;
  transition: transform 140ms ease;
  opacity: 0.8;
}

.trigger-btn[aria-expanded="true"] .trigger-chevron {
  transform: rotate(180deg);
}

/* ===== 弹出式账号与额度面板 ===== */
.popover {
  position: fixed;
  z-index: 2147483000;
  width: 348px;
  max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px);
  background: var(--sw-bg);
  color: var(--sw-fg);
  border: 1px solid var(--sw-border);
  border-radius: 12px;
  box-shadow: var(--sw-shadow);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: swPopIn 130ms cubic-bezier(0.16, 1, 0.3, 1);
}

.popover[hidden] {
  display: none !important;
}

@keyframes swPopIn {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.pop-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--sw-border);
  gap: 8px;
}

.pop-title-group {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pop-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--sw-fg);
  letter-spacing: -0.01em;
}

.count-pill {
  font-size: 10.5px;
  padding: 0 5px;
  height: 16px;
  line-height: 16px;
  border-radius: 999px;
  background: var(--sw-hover);
  color: var(--sw-muted);
  font-variant-numeric: tabular-nums;
}

.pop-header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.icon-btn {
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--sw-muted);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background-color 110ms ease, color 110ms ease;
  padding: 0;
}

.icon-btn:hover:not(:disabled) {
  background: var(--sw-hover);
  color: var(--sw-fg);
}

.icon-btn[aria-pressed="true"] {
  background: var(--sw-active-bg);
  color: var(--sw-fg);
}

.icon-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.icon-btn.is-danger:hover:not(:disabled) {
  background: var(--sw-danger-bg);
  color: var(--sw-danger-fg);
}

.is-spinning {
  animation: swSpin 750ms linear infinite;
}

@keyframes swSpin {
  to { transform: rotate(360deg); }
}

/* ===== 折叠式精简设置区（仅汉化与免 TUN 代理） ===== */
.settings-drawer {
  padding: 10px 12px;
  border-bottom: 1px solid var(--sw-border);
  background: var(--sw-card);
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.settings-drawer[hidden] {
  display: none !important;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.setting-label-wrap {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.setting-title {
  font-size: 12px;
  font-weight: 500;
  color: var(--sw-fg);
}

.setting-desc {
  font-size: 10.5px;
  color: var(--sw-muted);
}

.switch-toggle {
  position: relative;
  display: inline-flex;
  width: 32px;
  height: 18px;
  flex-shrink: 0;
  cursor: pointer;
}

.switch-toggle input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.switch-track {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--sw-track);
  border: 1px solid var(--sw-border);
  transition: background-color 140ms ease, border-color 140ms ease;
  position: relative;
}

.switch-track::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: var(--sw-fg);
  opacity: 0.78;
  transition: transform 140ms ease, opacity 140ms ease, background-color 140ms ease;
}

.switch-toggle input:checked + .switch-track {
  background: var(--sw-good);
  border-color: transparent;
}

.switch-toggle input:checked + .switch-track::after {
  transform: translateX(14px);
  background: #ffffff;
  opacity: 1;
}

.proxy-input-row {
  display: flex;
  align-items: center;
  gap: 5px;
}

.proxy-input {
  flex: 1;
  min-width: 0;
  height: 27px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--sw-border);
  background: var(--sw-input-bg);
  color: var(--sw-fg);
  font-size: 11.5px;
  outline: none;
}

.proxy-input:focus {
  border-color: var(--sw-border-strong);
}

.settings-note {
  font-size: 11px;
  color: var(--sw-muted);
  line-height: 1.35;
}

.settings-note.is-ok { color: var(--sw-good-fg); }
.settings-note.is-err { color: var(--sw-danger-fg); }
.settings-note[hidden] { display: none !important; }

.restart-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 4px;
  border-top: 1px dashed var(--sw-border);
}

.restart-row[hidden] {
  display: none !important;
}

/* ===== 操作栏与按钮 ===== */
.action-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px 6px;
}

.btn {
  height: 27px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--sw-border);
  background: transparent;
  color: var(--sw-fg);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  white-space: nowrap;
  transition: background-color 110ms ease, border-color 110ms ease, opacity 110ms ease;
}

.btn:hover:not(:disabled) {
  background: var(--sw-hover);
  border-color: var(--sw-border-strong);
}

.btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--sw-accent);
  color: var(--sw-accent-fg);
  border-color: transparent;
}

.btn-primary:hover:not(:disabled) {
  background: var(--sw-accent);
  opacity: 0.9;
  border-color: transparent;
}

.btn-sm {
  height: 23px;
  padding: 0 8px;
  font-size: 11px;
  border-radius: 6px;
}

.btn-danger {
  background: var(--sw-danger);
  color: #ffffff;
  border-color: transparent;
}

.btn-danger:hover:not(:disabled) {
  background: var(--sw-danger);
  opacity: 0.9;
}

.btn[hidden] {
  display: none !important;
}

/* ===== 反馈横幅 ===== */
.feedback {
  margin: 4px 12px 2px;
  padding: 6px 9px;
  border-radius: 7px;
  font-size: 11px;
  line-height: 1.38;
  background: var(--sw-hover);
  color: var(--sw-fg-secondary);
  border: 1px solid var(--sw-border);
  word-break: break-word;
}

.feedback.is-success {
  background: var(--sw-good-bg);
  color: var(--sw-good-fg);
  border-color: transparent;
}

.feedback.is-error {
  background: var(--sw-danger-bg);
  color: var(--sw-danger-fg);
  border-color: transparent;
}

.feedback[hidden] {
  display: none !important;
}

/* ===== 账号列表 ===== */
.acct-list {
  padding: 6px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  overflow-y: auto;
  max-height: 390px;
}

.acct-list::-webkit-scrollbar {
  width: 5px;
}

.acct-list::-webkit-scrollbar-thumb {
  background: var(--sw-border-strong);
  border-radius: 999px;
}

.empty-state {
  padding: 20px 12px;
  text-align: center;
  color: var(--sw-muted);
  font-size: 11.5px;
  line-height: 1.5;
  border: 1px dashed var(--sw-border);
  border-radius: 9px;
}

.acct-card {
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid var(--sw-border);
  background: var(--sw-card);
  display: flex;
  flex-direction: column;
  gap: 7px;
  transition: border-color 120ms ease, background-color 120ms ease;
}

.acct-card:hover {
  border-color: var(--sw-border-strong);
}

.acct-card.is-active {
  background: var(--sw-card-active);
  border-color: var(--sw-border-strong);
}

.acct-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.acct-id {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.acct-text {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.acct-email-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.acct-email {
  font-size: 12px;
  font-weight: 500;
  color: var(--sw-fg);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tier-tag {
  font-size: 9.5px;
  font-weight: 600;
  padding: 0 5px;
  height: 15px;
  line-height: 15px;
  border-radius: 4px;
  background: var(--sw-hover);
  color: var(--sw-muted);
  flex-shrink: 0;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.acct-actions {
  display: flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
}

.active-pill {
  font-size: 10.5px;
  font-weight: 500;
  padding: 0 7px;
  height: 21px;
  line-height: 21px;
  border-radius: 999px;
  background: var(--sw-good-bg);
  color: var(--sw-good-fg);
}

.warn-pill {
  font-size: 10px;
  font-weight: 500;
  padding: 0 6px;
  height: 19px;
  line-height: 19px;
  border-radius: 999px;
  background: var(--sw-danger-bg);
  color: var(--sw-danger-fg);
}

/* ===== 额度微型进度网格 ===== */
.quota-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px 10px;
}

.pool-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.pool-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  font-size: 10.5px;
}

.pool-name {
  color: var(--sw-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pool-val {
  color: var(--sw-fg-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  font-size: 10px;
}

.pool-val.is-low { color: var(--sw-warn-fg); }
.pool-val.is-empty { color: var(--sw-danger-fg); }

.pool-bar {
  width: 100%;
  height: 3px;
  border-radius: 999px;
  background: var(--sw-track);
  overflow: hidden;
}

.pool-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: var(--sw-bar-ok);
  transition: width 180ms ease;
}

.pool-bar-fill.is-ok { background: var(--sw-good); opacity: 0.75; }
.pool-bar-fill.is-low { background: var(--sw-warn); }
.pool-bar-fill.is-empty { background: var(--sw-danger); }

.acct-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  color: var(--sw-muted);
}

.acct-err {
  font-size: 10.5px;
  color: var(--sw-danger-fg);
  line-height: 1.3;
  word-break: break-word;
}

/* ===== 移除确认弹窗 ===== */
.modal-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.52);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 10;
}

.modal-overlay[hidden] {
  display: none !important;
}

.modal-card {
  width: 100%;
  max-width: 280px;
  background: var(--sw-bg);
  border: 1px solid var(--sw-border-strong);
  border-radius: 10px;
  padding: 14px;
  box-shadow: var(--sw-shadow);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.modal-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--sw-fg);
}

.modal-body {
  font-size: 11.5px;
  color: var(--sw-muted);
  line-height: 1.45;
  word-break: break-word;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}</style><button id="sw-trigger" class="trigger-btn" type="button" aria-expanded="false" aria-haspopup="dialog" title="切换账号与查看额度">
  <span class="avatar" id="sw-trigger-avatar">
    <span id="sw-trigger-initial">A</span>
    <span class="status-dot" id="sw-trigger-dot" data-level="normal"></span>
  </span>
  <span class="trigger-meta">
    <span class="trigger-name" id="sw-trigger-name">账号</span>
    <span class="trigger-sub" id="sw-trigger-sub"></span>
  </span>
  <svg class="trigger-chevron" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4.5 9.5L8 6l3.5 3.5" />
  </svg>
</button>

<section id="sw-popover" class="popover" hidden role="dialog" aria-label="账号切换与剩余额度">
  <header class="pop-header">
    <div class="pop-title-group">
      <span class="pop-title">账号与额度</span>
      <span id="sw-count" class="count-pill">0</span>
    </div>
    <div class="pop-header-actions">
      <button id="sw-btn-refresh" class="icon-btn" type="button" title="刷新全部账号额度" aria-label="刷新全部账号额度">
        <svg id="sw-refresh-icon" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.67" />
          <path d="M13.5 2.75v2.75h-2.75" />
        </svg>
      </button>
      <button id="sw-btn-settings" class="icon-btn" type="button" aria-pressed="false" title="汉化与代理设置" aria-label="汉化与代理设置">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="8" cy="8" r="2.2" />
          <path d="M8 1.8v1.4M8 12.8v1.4M3.6 3.6l1 1M11.4 11.4l1 1M1.8 8h1.4M12.8 8h1.4M3.6 12.4l1-1M11.4 4.6l1-1" />
        </svg>
      </button>
      <button id="sw-btn-close" class="icon-btn" type="button" title="关闭" aria-label="关闭">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
        </svg>
      </button>
    </div>
  </header>

  <div id="sw-settings" class="settings-drawer" hidden>
    <div class="setting-row">
      <div class="setting-label-wrap">
        <span class="setting-title">界面汉化</span>
        <span class="setting-desc" id="sw-zh-desc">简体中文界面翻译（重启生效）</span>
      </div>
      <label class="switch-toggle">
        <input id="sw-chk-chinese" type="checkbox" />
        <span class="switch-track"></span>
      </label>
    </div>

    <div class="setting-row">
      <div class="setting-label-wrap">
        <span class="setting-title">免 TUN 本地代理</span>
        <span class="setting-desc" id="sw-proxy-desc">支持 HTTP / SOCKS5（重启生效）</span>
      </div>
      <label class="switch-toggle">
        <input id="sw-chk-proxy" type="checkbox" />
        <span class="switch-track"></span>
      </label>
    </div>

    <div class="proxy-input-row">
      <input id="sw-inp-proxy" class="proxy-input" type="text" placeholder="http://127.0.0.1:7897" spellcheck="false" autocomplete="off" />
      <button id="sw-btn-proxy-save" class="btn btn-sm" type="button">保存</button>
      <button id="sw-btn-proxy-test" class="btn btn-sm" type="button">测试</button>
    </div>

    <div id="sw-settings-note" class="settings-note" hidden></div>

    <div id="sw-restart-row" class="restart-row" hidden>
      <span class="setting-desc">设置已保存，需重启客户端生效</span>
      <button id="sw-btn-restart" class="btn btn-sm btn-primary" type="button">立即重启</button>
    </div>
  </div>

  <div class="action-bar">
    <button id="sw-btn-oauth" class="btn btn-primary" type="button">+ 添加账号</button>
    <button id="sw-btn-import-cur" class="btn" type="button">导入当前</button>
    <button id="sw-btn-import-tools" class="btn" type="button" hidden>导入 Tools</button>
  </div>

  <div id="sw-feedback" class="feedback" hidden role="status" aria-live="polite"></div>
  <div id="sw-list" class="acct-list"></div>

  <div id="sw-modal" class="modal-overlay" hidden role="alertdialog" aria-modal="true" aria-labelledby="sw-modal-title">
    <div class="modal-card">
      <div id="sw-modal-title" class="modal-title">移除账号</div>
      <div id="sw-modal-body" class="modal-body"></div>
      <div class="modal-actions">
        <button id="sw-modal-cancel" class="btn btn-sm" type="button">取消</button>
        <button id="sw-modal-confirm" class="btn btn-sm btn-danger" type="button">确认移除</button>
      </div>
    </div>
  </div>
</section>`;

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
