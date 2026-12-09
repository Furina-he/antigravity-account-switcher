/**
 * 宿主原生设置弹窗同级「账号与额度」独立页 UI 模块（Shadow DOM 安全）
 * 同步自 antigravity-context-viewer v0.9.9，保留原版视觉排版与退零再充能动效，
 * 剔除 Context Meter 主设置页、压缩进度页、输入框流光页、每轮额度统计、自动切号与账本对照。
 */
const {
  buildNativeSettingsPageCss,
  buildHostAccountsPageHtml,
  initHostAccountsPage,
  renderHostAccountsPage,
  beginAccountQuotaRefreshMotion,
  completeAccountQuotaRefreshMotion,
  buildAccountQuotaBarsSpec,
  formatHumanPoolTitle
} = (function () {
  'use strict';

  function byId(root, id) {
    if (!root || !id) return null;
    if (typeof root.getElementById === 'function') {
      const hit = root.getElementById(id);
      if (hit) return hit;
    }
    if (typeof root.querySelector === 'function') {
      return root.querySelector('#' + id);
    }
    return null;
  }

  function showToast(root, message) {
    var toastEl = byId(root, 'ag-ac-toast') || byId(root, 'ag-ns-toast');
    if (!toastEl || !message) return;
    toastEl.textContent = String(message);
    toastEl.classList?.remove?.('is-leaving');
    toastEl.hidden = false;
    if (toastEl._agNsTimer) clearTimeout(toastEl._agNsTimer);
    if (toastEl._agNsLeaveTimer) clearTimeout(toastEl._agNsLeaveTimer);
    toastEl._agNsLeaveTimer = setTimeout(function () {
      toastEl.classList?.add?.('is-leaving');
    }, 2800);
    toastEl._agNsTimer = setTimeout(function () {
      toastEl.hidden = true;
      toastEl.classList?.remove?.('is-leaving');
    }, 3000);
  }

  function buildNativeSettingsPageCss() {
    return `
/* =========================================================
 * Context Meter / 压缩进度 / 账号与额度 原生融合样式
 * 对齐宿主 Settings max-w-2xl mx-auto p-6，透明画布卡片与动态 Accent
 * ========================================================= */
:host {
  display: block !important;
  position: relative;
  box-sizing: border-box !important;
  width: 100% !important;
  height: 100% !important;
  max-height: 100% !important;
  min-width: 0 !important;
  min-height: 0 !important;
  margin: 0 !important;
  padding: 0 !important;
  overflow-y: auto !important;
  overflow-x: hidden !important;
  scrollbar-gutter: stable;
  background: transparent;
  color: var(--foreground, #ececef);
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  -webkit-font-smoothing: antialiased;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

:host * {
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

:host([hidden]) {
  display: none !important;
}

:host,
:host([data-theme="dark"]),
:host([data-panel-tone="dark"]) {
  --ag-ns-bg-content: var(--background, #181818);
  --ag-ns-bg-card: transparent;
  --ag-ns-bg-card-subtle: rgba(255, 255, 255, 0.02);
  --ag-ns-bg-inset: rgba(255, 255, 255, 0.035);
  --ag-ns-bg-seg-track: var(--secondary, rgba(255, 255, 255, 0.06));
  --ag-ns-bg-seg-active: var(--card, rgba(255, 255, 255, 0.14));
  --ag-ns-bg-btn: var(--secondary, rgba(255, 255, 255, 0.07));
  --ag-ns-bg-btn-hover: rgba(255, 255, 255, 0.12);
  --ag-ns-bg-input: var(--input, rgba(255, 255, 255, 0.04));
  --ag-ns-switch-off: rgba(255, 255, 255, 0.22);
  --ag-ns-switch-off-border: rgba(255, 255, 255, 0.14);
  --ag-ns-switch-knob: #FFFFFF;
  --ag-ns-border-card: var(--border, #262626);
  --ag-ns-border-divider: var(--border, rgba(255, 255, 255, 0.08));
  --ag-ns-border-control: var(--border, rgba(255, 255, 255, 0.14));
  --ag-ns-text-primary: var(--foreground, #F4F4F4);
  --ag-ns-text-secondary: var(--secondary-foreground, #D4D4D4);
  --ag-ns-text-muted: var(--muted-foreground, #8E8E8E);
  --ag-ns-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --ag-ns-accent: var(--ag-host-accent, var(--primary, #3274f6));
  --ag-ns-accent-fg: var(--ag-host-accent-fg, #ffffff);
  --ag-ns-accent-border: var(--ag-host-accent-border, var(--ag-ns-accent));
  --ag-ns-accent-knob: var(--ag-host-accent-knob, #ffffff);
  --ag-ns-accent-text: var(--ag-host-accent-text, var(--ag-ns-accent));
  --ag-ns-accent-soft: var(--ag-ns-accent-text);
  --ag-ns-accent-ring: color-mix(in srgb, var(--ag-ns-accent-border) 28%, transparent);
  --ag-ns-accent-selected-bg: color-mix(in srgb, var(--ag-ns-accent) 16%, transparent);
  --ag-ns-dd-menu-bg: #1e1e22;
  --ag-ns-dd-menu-border: rgba(255, 255, 255, 0.14);
  --ag-ns-dd-menu-shadow: 0 16px 40px rgba(0, 0, 0, 0.62), 0 4px 12px rgba(0, 0, 0, 0.38);
  --ag-ns-dd-item-hover: rgba(255, 255, 255, 0.08);
  --ag-ns-cand-checked-bg: color-mix(in srgb, var(--ag-ns-accent) 15%, transparent);
  --ag-ns-cand-checked-border: color-mix(in srgb, var(--ag-ns-accent) 48%, transparent);
  --ag-ns-ultra-bg: #f4f4f6;
  --ag-ns-ultra-text: #141416;
  --ag-ns-danger: #EF4444;
  --ag-ns-ok: #10B981;
  --ag-ns-warn: #F59E0B;
}

:host([data-theme="light"]),
:host([data-panel-tone="light"]) {
  --ag-ns-bg-content: var(--background, #FFFFFF);
  --ag-ns-bg-card: transparent;
  --ag-ns-bg-card-subtle: rgba(0, 0, 0, 0.015);
  --ag-ns-bg-inset: rgba(0, 0, 0, 0.03);
  --ag-ns-bg-seg-track: var(--secondary, #EFEFEF);
  --ag-ns-bg-seg-active: var(--background, #FFFFFF);
  --ag-ns-bg-btn: var(--background, #FFFFFF);
  --ag-ns-bg-btn-hover: var(--muted, #F3F3F5);
  --ag-ns-bg-input: var(--background, #FFFFFF);
  --ag-ns-switch-off: #C7C7CC;
  --ag-ns-switch-off-border: #AEAEB2;
  --ag-ns-switch-knob: #FFFFFF;
  --ag-ns-border-card: var(--border, #E5E5E8);
  --ag-ns-border-divider: var(--border, #ECECF0);
  --ag-ns-border-control: var(--border, #D4D4DA);
  --ag-ns-text-primary: var(--foreground, #141416);
  --ag-ns-text-secondary: var(--secondary-foreground, #303036);
  --ag-ns-text-muted: var(--muted-foreground, #6A6A72);
  --ag-ns-seg-shadow: 0 1px 2px rgba(0, 0, 0, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.04);
  --ag-ns-accent: var(--ag-host-accent, var(--primary, #3274f6));
  --ag-ns-accent-fg: var(--ag-host-accent-fg, #ffffff);
  --ag-ns-accent-border: var(--ag-host-accent-border, var(--ag-ns-accent));
  --ag-ns-accent-knob: var(--ag-host-accent-knob, #ffffff);
  --ag-ns-accent-text: var(--ag-host-accent-text, var(--ag-ns-accent));
  --ag-ns-accent-soft: var(--ag-ns-accent-text);
  --ag-ns-accent-ring: color-mix(in srgb, var(--ag-ns-accent-border) 24%, transparent);
  --ag-ns-accent-selected-bg: color-mix(in srgb, var(--ag-ns-accent) 12%, transparent);
  --ag-ns-dd-menu-bg: #FFFFFF;
  --ag-ns-dd-menu-border: rgba(0, 0, 0, 0.12);
  --ag-ns-dd-menu-shadow: 0 12px 32px rgba(0, 0, 0, 0.14), 0 2px 8px rgba(0, 0, 0, 0.08);
  --ag-ns-dd-item-hover: rgba(0, 0, 0, 0.05);
  --ag-ns-cand-checked-bg: color-mix(in srgb, var(--ag-ns-accent) 10%, transparent);
  --ag-ns-cand-checked-border: color-mix(in srgb, var(--ag-ns-accent) 44%, transparent);
  --ag-ns-ultra-bg: #18181b;
  --ag-ns-ultra-text: #ffffff;
  --ag-ns-danger: #DC2626;
  --ag-ns-ok: #059669;
  --ag-ns-warn: #D97706;
}

:host::-webkit-scrollbar { width: 8px; }
:host::-webkit-scrollbar-track { background: transparent; }
:host::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.28);
  border-radius: 999px;
  border: 2px solid transparent;
  background-clip: padding-box;
}
:host::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.45);
  border: 2px solid transparent;
  background-clip: padding-box;
}

.ag-ns-page,
.ag-ns-page *,
.ag-ns-page *::before,
.ag-ns-page *::after {
  box-sizing: border-box;
}

/* 对齐宿主原生 Settings Browser 页：max-w-2xl (672px) 居中 + 24px 内边距 */
.ag-ns-page {
  position: relative;
  width: 100%;
  max-width: 672px;
  margin: 0 auto;
  padding: 24px 24px 56px;
  color: var(--ag-ns-text-primary);
  background: transparent;
  font-family: inherit;
}

.ag-ns-page.is-accounts-wide {
  max-width: 960px;
}
svg[hidden] {
  display: none !important;
}

.ag-ns-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin: 0 0 20px;
}

.ag-ns-title-wrap {
  min-width: 0;
  flex: 1 1 260px;
}

.ag-ns-title {
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.015em;
  color: var(--ag-ns-text-primary);
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.ag-ns-subtitle {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ag-ns-text-muted);
}

.ag-ns-header-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.ag-ns-group {
  position: relative;
  margin: 0 0 20px;
}

.ag-ns-group.is-dropdown-open {
  z-index: 60;
}

.ag-ns-group-title {
  margin: 0 0 8px 2px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ag-ns-text-muted);
}

.ag-ns-card {
  position: relative;
  border-radius: 12px;
  border: 1px solid var(--ag-ns-border-card);
  background: var(--ag-ns-bg-card);
  overflow: visible;
}

.ag-ns-card.is-dropdown-open {
  z-index: 60;
}

.ag-ns-row:first-child {
  border-top: none;
  border-top-left-radius: 11px;
  border-top-right-radius: 11px;
}

.ag-ns-row:last-child,
.ag-ns-collapse-body:last-child {
  border-bottom-left-radius: 11px;
  border-bottom-right-radius: 11px;
}

.ag-ns-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
  border-top: 1px solid var(--ag-ns-border-divider);
  transition: background-color 120ms ease;
}

.ag-ns-row.is-switch-row {
  cursor: pointer;
}

.ag-ns-row.is-switch-row:hover {
  background: var(--ag-ns-bg-card-subtle);
}

.ag-ns-row.is-switch-row[data-switch-disabled="true"] {
  cursor: default;
}

.ag-ns-row.is-switch-row[data-switch-disabled="true"]:hover {
  background: transparent;
}

.ag-ns-row.is-switch-row[data-switch-disabled="true"] .ag-ns-row-title {
  opacity: 0.68;
}

.ag-ns-row-stack {
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}

.ag-ns-row-text {
  min-width: 0;
  flex: 1 1 auto;
}

.ag-ns-row-title {
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.38;
  color: var(--ag-ns-text-primary);
}

.ag-ns-row-desc {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--ag-ns-text-muted);
  word-break: break-word;
}

.ag-ns-row-desc.is-error { color: var(--ag-ns-danger); }
.ag-ns-row-desc.is-ok { color: var(--ag-ns-ok); }

.ag-ns-control {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ag-ns-control-nowrap {
  flex-wrap: nowrap;
}

.ag-ns-control-pair {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ag-ns-icon {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  display: block;
}

.ag-ns-chevron {
  width: 13px;
  height: 13px;
  flex: 0 0 auto;
  display: block;
  transition: transform 140ms ease;
}

.ag-ns-btn[aria-expanded="true"] .ag-ns-chevron {
  transform: rotate(180deg);
}

/* 胶囊分段选择器（对齐宿主原生胶囊形态） */
.ag-ns-seg {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  padding: 2px;
  gap: 2px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-seg-track);
}

.ag-ns-seg-indicator {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 999px;
  background: var(--ag-ns-bg-seg-active);
  box-shadow: var(--ag-ns-seg-shadow);
  pointer-events: none;
  z-index: 0;
  will-change: transform, width, height;
  transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1), width 160ms cubic-bezier(0.23, 1, 0.32, 1), height 160ms cubic-bezier(0.23, 1, 0.32, 1), opacity 140ms ease;
}

.ag-ns-theme-orb { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; margin-right: 8px; padding: 0; border-radius: 999px; border: 1px solid var(--ag-ns-line, rgba(127,127,127,.35)); background: transparent; color: inherit; cursor: pointer; overflow: visible; }
.ag-ns-theme-orb:focus-visible { outline: 2px solid var(--ag-ns-accent, #7849d1); outline-offset: 2px; }
.ag-ns-theme-orb svg { position: absolute; transition: transform 320ms cubic-bezier(.22,1,.36,1), opacity 220ms ease; }
.ag-ns-theme-orb[data-theme-state="light"] .ag-ns-theme-orb-moon { opacity: 0; transform: rotate(-70deg) scale(.4); }
.ag-ns-theme-orb[data-theme-state="dark"] .ag-ns-theme-orb-sun { opacity: 0; transform: rotate(70deg) scale(.4); }
.ag-ns-theme-particles { position: absolute; inset: 0; pointer-events: none; }
.ag-ns-theme-particles i { position: absolute; left: 50%; top: 50%; width: 3px; height: 3px; margin: -1.5px 0 0 -1.5px; border-radius: 50%; background: currentColor; opacity: 0; animation: agNsThemeParticle 520ms cubic-bezier(.22,1,.36,1) forwards; }
@keyframes agNsThemeParticle { 0% { opacity: .95; transform: translate(0,0) scale(1); } 100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(.2); } }
@media (prefers-reduced-motion: reduce) { .ag-ns-theme-orb svg { transition: none; } .ag-ns-theme-particles i { animation: none; display: none; } }
.ag-ns-seg-btn {
  position: relative;
  z-index: 1;
  border: none;
  background: transparent;
  color: var(--ag-ns-text-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  padding: 6px 11px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 140ms ease, background-color 140ms ease;
}

.ag-ns-seg-btn:hover { color: var(--ag-ns-text-primary); }

.ag-ns-seg-btn.is-active {
  background: var(--ag-ns-bg-seg-active);
  color: var(--ag-ns-text-primary);
  box-shadow: var(--ag-ns-seg-shadow);
}

.ag-ns-seg.has-slider .ag-ns-seg-btn.is-active {
  background: transparent;
  box-shadow: none;
}

/* #127 统一布尔开关控件：轨道 40x22、滑块 18px、热区至少 40x24、零右侧暗边/缺口、宿主 Accent 与完整交互态 */
.ag-ns-switch-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 40px;
  min-height: 24px;
}

/* 稳态下置空即隐藏，杜绝冗余已开启/已关闭文字与布局空位 */
.ag-ns-switch-state {
  font-size: 11.5px;
  color: var(--ag-ns-text-muted);
  white-space: nowrap;
}
.ag-ns-switch-state:empty,
.ag-ns-switch-state[hidden] {
  display: none !important;
}
.ag-ns-switch-state[data-tone="busy"] { color: var(--ag-ns-accent); }
.ag-ns-switch-state[data-tone="error"] { color: var(--ag-ns-danger); }
.ag-ns-switch-state[data-tone="warn"] { color: var(--ag-ns-warn); }

.ag-ns-switch {
  position: relative;
  display: inline-block;
  width: 40px;
  height: 22px;
  border-radius: 999px;
  border: 0;
  box-shadow: inset 0 0 0 1px var(--ag-ns-switch-off-border);
  background: var(--ag-ns-switch-off);
  padding: 0;
  margin: 0;
  cursor: pointer;
  flex: 0 0 auto;
  vertical-align: middle;
  transition: background-color 160ms ease, box-shadow 160ms ease, opacity 140ms ease, filter 140ms ease;
}

/* 扩展交互热区至 44x28（>= 40x24），保持视觉轨道 40x22 利落精致 */
.ag-ns-switch::before {
  content: "";
  position: absolute;
  inset: -3px -2px;
  border-radius: 999px;
}

.ag-ns-switch::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: var(--ag-ns-switch-knob);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  transform: translateX(0);
  transition: transform 160ms cubic-bezier(0.22, 1.2, 0.36, 1), width 120ms ease, background-color 140ms ease;
}

.ag-ns-switch:hover:not(:disabled):not([aria-busy="true"]) {
  filter: brightness(1.06);
}

.ag-ns-switch:active:not(:disabled):not([aria-busy="true"])::after {
  width: 20px;
}

.ag-ns-switch.is-on,
.ag-ns-switch[aria-checked="true"] {
  background: var(--ag-ns-accent);
  box-shadow: none;
}

.ag-ns-switch.is-on::after,
.ag-ns-switch[aria-checked="true"]::after {
  transform: translateX(18px);
  background: var(--ag-ns-accent-knob);
}

.ag-ns-switch.is-on:active:not(:disabled):not([aria-busy="true"])::after,
.ag-ns-switch[aria-checked="true"]:active:not(:disabled):not([aria-busy="true"])::after {
  transform: translateX(16px);
}

.ag-ns-switch:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  filter: none;
}

.ag-ns-switch[aria-busy="true"] {
  opacity: 0.62;
  cursor: wait;
}

/* 中性胶囊按钮（仅明确提交使用动态 Accent） */
.ag-ns-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-btn);
  color: var(--ag-ns-text-primary);
  font-family: inherit;
  font-size: 12px;
  line-height: 1;
  outline: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  font-weight: 500;
  transition: background-color 130ms ease, border-color 130ms ease, filter 130ms ease;
}

.ag-ns-btn[hidden] { display: none !important; }
.ag-ac-eye-open[hidden],
.ag-ac-eye-closed[hidden] { display: none !important; }
.ag-ns-btn:hover { background: var(--ag-ns-bg-btn-hover); }

.ag-ns-btn.is-primary {
  background: color-mix(in srgb, var(--ag-ns-accent) 88%, #0f172a);
  border-color: var(--ag-ns-accent-border);
  color: #ffffff;
}
.ag-ns-btn.is-primary:hover { filter: brightness(0.96); }
.ag-ns-btn:active:not(:disabled) { transform: scale(0.97); }
.ag-ns-btn.is-toggle-on {
  border-color: var(--ag-ns-accent-border);
  background: color-mix(in srgb, var(--ag-ns-accent) 14%, var(--ag-ns-bg-btn));
  color: var(--ag-ns-accent-text);
}

.ag-ns-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.ag-ns-px-control {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.ag-ns-px-preview {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 8px;
  min-height: 36px;
  border-radius: 10px;
  background: var(--ag-ns-bg-seg, rgba(128,128,128,0.12));
  border: 1px solid var(--ag-ns-border-subtle, rgba(128,128,128,0.2));
}
.ag-ns-px-preview-slot {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 44px;
  padding: 2px 4px;
}
.ag-ns-px-preview-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ag-ns-text-secondary);
  line-height: 1;
}
.ag-ns-px-preview-val {
  display: inline-block;
  font-size: var(--ag-ns-cap-preview-px, 10px);
  line-height: 1;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--ag-ns-text-primary);
  transform: none;
}
.ag-ns-px-stepper {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 4px;
  border-radius: 8px;
  background: var(--ag-ns-bg-seg, rgba(128,128,128,0.12));
  border: 1px solid var(--ag-ns-border-subtle, rgba(128,128,128,0.2));
}
.ag-ns-px-step-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--ag-ns-text-primary);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.ag-ns-px-step-btn:hover:not(:disabled) { background: var(--ag-ns-bg-btn-hover, rgba(128,128,128,0.18)); }
.ag-ns-px-step-btn:disabled { opacity: 0.38; cursor: not-allowed; }
.ag-ns-px-input {
  width: 40px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--ag-ns-text-primary);
  font-size: 12.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: center;
  outline: none;
}
.ag-ns-px-input::-webkit-inner-spin-button,
.ag-ns-px-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.ag-ns-px-unit {
  font-size: 11.5px;
  color: var(--ag-ns-text-secondary);
  margin-right: 2px;
}

.ag-ns-btn-danger:hover {
  color: var(--ag-ns-danger);
  border-color: var(--ag-ns-danger);
}

.ag-ns-select,
.ag-ns-input {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-input);
  color: var(--ag-ns-text-primary);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1;
  outline: none;
}

.ag-ns-select {
  cursor: pointer;
  padding-right: 22px;
}
.ag-ns-select.is-enhanced { display: none !important; }

.ag-ns-dd-wrap {
  position: relative;
  display: inline-block;
  min-width: 148px;
  max-width: 100%;
  box-sizing: border-box;
}
.ag-ns-dd-wrap[data-dd-key="autoSwitchTarget"] { min-width: 210px; }
.ag-ns-dd-wrap[data-dd-key="autoSwitchMetric"] { min-width: 168px; }
.ag-ns-dd-wrap[data-dd-key="planTier"] { min-width: 176px; }
.ag-ns-dd-wrap[data-dd-key="billingRegion"] { min-width: 152px; }
.ag-ns-dd-wrap[data-dd-key="displayCurrency"] { min-width: 96px; }
.ag-ns-dd-wrap.is-open { z-index: 200; }

.ag-ns-dd-trigger {
  width: 100%;
  min-height: 30px;
  padding: 5px 10px 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-btn);
  color: var(--ag-ns-text-primary);
  font-family: inherit;
  font-size: 12.5px;
  line-height: 1.3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
}

.ag-ns-dd-trigger:hover { background: var(--ag-ns-bg-btn-hover); }

.ag-ns-dd-trigger:focus-visible,
.ag-ns-dd-wrap.is-open .ag-ns-dd-trigger {
  border-color: var(--ag-ns-accent);
  box-shadow: 0 0 0 2px var(--ag-ns-accent-ring);
  background: var(--ag-ns-bg-btn);
}

.ag-ns-dd-label {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
  color: var(--ag-ns-text-primary);
}

.ag-ns-dd-arrow {
  width: 12px;
  height: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  color: var(--ag-ns-text-muted);
  transition: transform 160ms ease, color 140ms ease;
}
.ag-ns-dd-wrap.is-open .ag-ns-dd-arrow {
  transform: rotate(180deg);
  color: var(--ag-ns-text-primary);
}

.ag-ns-dd-menu {
  display: none;
  position: absolute;
  top: calc(100% + 5px);
  left: 0;
  min-width: 100%;
  max-width: min(320px, calc(100vw - 48px));
  max-height: 260px;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--ag-ns-dd-menu-bg);
  border: 1px solid var(--ag-ns-dd-menu-border);
  border-radius: 10px;
  box-shadow: var(--ag-ns-dd-menu-shadow);
  padding: 4px;
  z-index: 210;
  opacity: 0;
  transform: translateY(-4px) scale(0.98);
  transform-origin: top center;
  pointer-events: none;
  transition: opacity 140ms ease, transform 140ms ease;
}
.ag-ns-dd-wrap.align-right .ag-ns-dd-menu { left: auto; right: 0; }
.ag-ns-dd-wrap.open-up .ag-ns-dd-menu { top: auto; bottom: calc(100% + 5px); transform-origin: bottom center; transform: translateY(4px) scale(0.98); }
.ag-ns-dd-wrap.is-open .ag-ns-dd-menu { display: block; opacity: 1; transform: none; pointer-events: auto; }
.ag-ns-dd-menu::-webkit-scrollbar { width: 5px; }
.ag-ns-dd-menu::-webkit-scrollbar-thumb { background: rgba(128, 128, 128, 0.32); border-radius: 999px; }

.ag-ns-dd-search-wrap {
  position: sticky;
  top: -4px;
  margin: -4px -4px 4px -4px;
  padding: 6px;
  background: var(--ag-ns-dd-menu-bg);
  border-bottom: 1px solid var(--ag-ns-border-divider);
  z-index: 2;
}
.ag-ns-dd-search-input {
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-input);
  color: var(--ag-ns-text-primary);
  font-family: inherit;
  font-size: 12px;
  outline: none;
}
.ag-ns-dd-search-input:focus { border-color: var(--ag-ns-accent); }

.ag-ns-dd-group {
  padding: 6px 9px 3px;
  margin-top: 3px;
  border-top: 1px solid var(--ag-ns-border-divider);
  font-size: 11px;
  font-weight: 600;
  color: var(--ag-ns-text-muted);
  user-select: none;
}
.ag-ns-dd-group:first-child { margin-top: 0; border-top: none; }

.ag-ns-dd-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 10px;
  border-radius: 6px;
  font-size: 12.5px;
  line-height: 1.35;
  color: var(--ag-ns-text-secondary);
  cursor: pointer;
  user-select: none;
  transition: background-color 110ms ease, color 110ms ease;
}
.ag-ns-dd-item:hover,
.ag-ns-dd-item.is-focus {
  background: var(--ag-ns-dd-item-hover);
  color: var(--ag-ns-text-primary);
}
.ag-ns-dd-item.is-selected {
  background: var(--ag-ns-accent-selected-bg);
  color: var(--ag-ns-accent);
  font-weight: 600;
}
.ag-ns-dd-item-text {
  flex: 1 1 auto;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ag-ns-dd-check {
  flex: 0 0 auto;
  width: 13px;
  height: 13px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ag-ns-accent);
  opacity: 0;
}
.ag-ns-dd-item.is-selected .ag-ns-dd-check { opacity: 1; }
.ag-ns-dd-empty { padding: 10px 8px; text-align: center; font-size: 12px; color: var(--ag-ns-text-muted); }

.ag-ns-input { width: 210px; }
.ag-ns-input-wide { width: 100%; max-width: 420px; flex: 1 1 220px; }
.ag-ns-input-sm { width: 82px; }
.ag-ns-input::placeholder { color: var(--ag-ns-text-muted); }

.ag-ns-input:focus,
.ag-ns-select:focus,
.ag-ns-btn:focus-visible,
.ag-ns-switch:focus-visible,
.ag-ns-seg-btn:focus-visible,
.ag-ns-color-swatch-btn:focus-visible {
  outline: 2px solid var(--ag-ns-accent);
  outline-offset: 2px;
}

.ag-ns-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-seg-track);
  color: var(--ag-ns-text-muted);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}
.ag-ns-pill[hidden] { display: none !important; }
.ag-ns-pill.is-accent,
.ag-ns-pill[data-stage="active"],
.ag-ns-pill[data-stage="latest"] {
  color: var(--ag-ns-ok);
  border-color: rgba(16, 185, 129, 0.35);
  background: rgba(16, 185, 129, 0.12);
}
.ag-ns-pill[data-stage="downloaded"] {
  color: #38bdf8;
  border-color: rgba(56, 189, 248, 0.35);
  background: rgba(56, 189, 248, 0.14);
}
.ag-ns-pill.is-warn,
.ag-ns-pill[data-stage="pending_restart"],
.ag-ns-pill[data-stage="available"] {
  color: var(--ag-ns-warn);
  border-color: rgba(245, 158, 11, 0.38);
  background: rgba(245, 158, 11, 0.14);
}
.ag-ns-pill.is-danger,
.ag-ns-pill[data-stage="error"] {
  color: var(--ag-ns-danger);
  border-color: rgba(239, 68, 68, 0.38);
  background: rgba(239, 68, 68, 0.14);
}
.ag-ns-pill.is-info {
  color: var(--ag-ns-accent);
  border-color: color-mix(in srgb, var(--ag-ns-accent) 40%, transparent);
  background: color-mix(in srgb, var(--ag-ns-accent) 14%, transparent);
}

.ag-cp-bar-track {
  position: relative;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  background: var(--ag-ns-bg-seg-track);
  border: 1px solid var(--ag-ns-border-control);
}
.ag-cp-bar-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: var(--ag-ns-accent);
  transition: width 220ms cubic-bezier(0.23, 1, 0.32, 1);
}
.ag-cp-bar-track[data-indeterminate="true"] .ag-cp-bar-fill {
  width: 38% !important;
  animation: ag-cp-indeterminate 1.4s ease-in-out infinite;
}
@keyframes ag-cp-indeterminate {
  0% { transform: translateX(-110%); }
  100% { transform: translateX(300%); }
}
.ag-cp-events { display: flex; flex-direction: column; gap: 6px; font-size: 12px; color: var(--ag-ns-text-secondary); }
.ag-cp-event-row {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--ag-ns-bg-inset);
}

.ag-ns-inline-feedback { font-size: 12px; line-height: 1.4; color: var(--ag-ns-text-muted); }
.ag-ns-inline-feedback[data-tone="busy"] { color: var(--ag-ns-accent); }
.ag-ns-inline-feedback[data-tone="ok"] { color: var(--ag-ns-ok); }
.ag-ns-inline-feedback[data-tone="error"] { color: var(--ag-ns-danger); }

.ag-ns-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.ag-ns-kv {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--ag-ns-bg-inset);
  border: 1px solid var(--ag-ns-border-divider);
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.ag-ns-k { font-size: 11px; color: var(--ag-ns-text-muted); }
.ag-ns-v { font-size: 12px; font-weight: 600; color: var(--ag-ns-text-primary); word-break: break-word; }

.ag-ns-cand-list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.ag-ns-cand-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 11px 5px 7px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-inset);
  font-size: 12px;
  font-weight: 500;
  color: var(--ag-ns-text-primary);
  cursor: pointer;
  user-select: none;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.ag-ns-cand-chip:hover { border-color: var(--ag-ns-cand-checked-border); }
.ag-ns-cand-chip.is-checked,
.ag-ns-cand-chip:has(input[type="checkbox"]:checked) {
  background: var(--ag-ns-cand-checked-bg);
  border-color: var(--ag-ns-cand-checked-border);
}
.ag-ns-cand-chip input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  position: relative;
  width: 28px;
  height: 16px;
  min-width: 28px;
  min-height: 16px;
  margin: 0;
  padding: 0;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-switch-off-border);
  background: var(--ag-ns-switch-off);
  flex: 0 0 auto;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}
.ag-ns-cand-chip input[type="checkbox"]::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--ag-ns-switch-knob);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
  transform: translateX(0);
  transition: transform 160ms cubic-bezier(0.22, 1.2, 0.36, 1);
}
.ag-ns-cand-chip input[type="checkbox"]:checked {
  background: var(--ag-ns-accent);
  border-color: var(--ag-ns-accent-border);
}
.ag-ns-cand-chip input[type="checkbox"]:checked::after {
  transform: translateX(12px);
  background: var(--ag-ns-accent-knob);
}
.ag-ns-cand-chip input[type="checkbox"]:focus-visible {
  outline: 2px solid var(--ag-ns-accent-border);
  outline-offset: 2px;
}
.ag-ns-cand-active-tag {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ag-ns-accent) 18%, transparent);
  color: var(--ag-ns-accent-text);
}

.ag-ns-collapse-body {
  padding: 12px 16px 14px;
  border-top: 1px solid var(--ag-ns-border-divider);
  background: var(--ag-ns-bg-card-subtle);
}
.ag-ns-collapse-body[hidden] { display: none; }

.ag-ns-color-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.ag-ns-color-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--ag-ns-border-divider);
  background: var(--ag-ns-bg-inset);
  cursor: pointer;
}
.ag-ns-color-item:hover { border-color: var(--ag-ns-border-control); }
.ag-ns-color-meta { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.ag-ns-color-name { font-size: 12px; font-weight: 500; color: var(--ag-ns-text-primary); }
.ag-ns-color-hex { font-size: 11px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; color: var(--ag-ns-text-muted); }
.ag-ns-color-input { display: none !important; }
.ag-ns-color-swatch-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 6px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--swatch-color, #181818);
  cursor: pointer;
  flex: 0 0 24px;
}
.ag-ns-color-actions { margin-top: 10px; display: flex; justify-content: flex-end; }

.ag-ns-note-box {
  padding: 8px 11px;
  border-radius: 8px;
  background: var(--ag-ns-bg-inset);
  border: 1px solid var(--ag-ns-border-divider);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--ag-ns-text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
}
.ag-ns-note-box[hidden] { display: none; }
.ag-ns-note-box.is-error { border-color: rgba(239, 68, 68, 0.35); color: var(--ag-ns-danger); }
.ag-ns-note-box.is-ok { border-color: rgba(16, 185, 129, 0.35); color: var(--ag-ns-ok); }

.ag-ns-toast {
  position: sticky;
  bottom: 16px;
  margin: 14px auto 0;
  width: fit-content;
  max-width: 90%;
  padding: 8px 14px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-dd-menu-bg);
  color: var(--ag-ns-text-primary);
  font-size: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
  z-index: 5;
  pointer-events: none;
  opacity: 1;
  transform: translate3d(0, 0, 0);
  transition: opacity 180ms ease, transform 180ms ease;
}
.ag-ns-toast.is-leaving { opacity: 0; transform: translate3d(0, 4px, 0); }
.ag-ns-toast[hidden] { display: none; }

/* =========================================================
 * 同级独立「账号与额度」页样式（高密度左/中/右三区 + 原生主题融合 + 退零再充能动效）
 * ========================================================= */
.ag-ac-hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 13px 16px;
  border-radius: 12px;
  border: 1px solid var(--ag-ns-border-card);
  background: var(--ag-ns-bg-card);
  margin-bottom: 16px;
}
.ag-ac-hero-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 240px;
}
.ag-ac-avatar {
  width: 36px;
  height: 36px;
  border-radius: 999px;
  flex: 0 0 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 13.5px;
  font-weight: 700;
  color: #ffffff;
  overflow: hidden;
  user-select: none;
  position: relative;
}
.ag-ac-avatar.is-sm { width: 28px; height: 28px; flex-basis: 28px; font-size: 11.5px; }
.ag-ac-avatar.is-xs { width: 24px; height: 24px; flex-basis: 24px; font-size: 10.5px; margin-top: 1px; }
.ag-ac-avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ag-ac-hero-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ag-ac-hero-name-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ag-ac-hero-name { font-size: 14.5px; font-weight: 600; color: var(--ag-ns-text-primary); }
.ag-ac-hero-email { font-size: 12px; color: var(--ag-ns-text-muted); word-break: break-all; }
.ag-ac-plan-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-btn);
  color: var(--ag-ns-text-primary);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.ag-ac-plan-pill.is-ultra {
  background: var(--ag-ns-ultra-bg);
  border-color: var(--ag-ns-ultra-bg);
  color: var(--ag-ns-ultra-text);
}
.ag-ac-plan-pill.is-pro {
  background: color-mix(in srgb, var(--ag-ns-accent) 14%, transparent);
  border-color: color-mix(in srgb, var(--ag-ns-accent-border) 48%, transparent);
  color: var(--ag-ns-accent-text);
}

.ag-ac-count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 600;
  background: var(--ag-ns-bg-seg-track);
  border: 1px solid var(--ag-ns-border-control);
  color: var(--ag-ns-text-secondary);
  font-variant-numeric: tabular-nums;
}

.ag-ac-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.ag-ac-search-wrap {
  position: relative;
  flex: 1 1 190px;
  min-width: 150px;
}
.ag-ac-search-input {
  width: 100%;
  height: 32px;
  padding: 0 12px 0 30px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-input);
  color: var(--ag-ns-text-primary);
  font-size: 12.5px;
  outline: none;
}
.ag-ac-search-input:focus { border-color: var(--ag-ns-accent); box-shadow: 0 0 0 2px var(--ag-ns-accent-ring); }
.ag-ac-search-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--ag-ns-text-muted);
  pointer-events: none;
}

.ag-ac-filter-pills {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 2px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-seg-track);
}
.ag-ac-filter-btn {
  border: none;
  background: transparent;
  color: var(--ag-ns-text-muted);
  font-size: 11.5px;
  font-weight: 500;
  padding: 5px 10px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}
.ag-ac-filter-btn:hover { color: var(--ag-ns-text-primary); }
.ag-ac-filter-btn.is-active {
  background: var(--ag-ns-bg-seg-active);
  color: var(--ag-ns-text-primary);
  box-shadow: var(--ag-ns-seg-shadow);
}

/* 三区列表骨架：左区身份 | 中区双列多池配额 | 右区时间与精简图标操作 */
.ag-ac-list-header {
  display: grid;
  grid-template-columns: minmax(144px, 1.15fr) minmax(240px, 2.35fr) minmax(96px, auto);
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--ag-ns-border-divider);
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ag-ns-text-muted);
}
.ag-ac-col-right-head {
  text-align: right;
}

.ag-ac-rows { display: flex; flex-direction: column; }
.ag-ac-rows.is-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 12px;
}

.ag-ac-item {
  border-top: 1px solid var(--ag-ns-border-divider);
  transition: background-color 140ms ease;
}
.ag-ac-item:first-child { border-top: none; }
.ag-ac-rows.is-cards .ag-ac-item {
  border: 1px solid var(--ag-ns-border-card);
  border-radius: 12px;
  background: var(--ag-ns-bg-card);
  overflow: visible;
  display: flex;
  flex-direction: column;
}

.ag-ac-item.is-switching > .ag-ac-item-summary {
  background: color-mix(in srgb, var(--ag-ns-accent) 12%, transparent);
}

.ag-ac-item-summary {
  display: grid;
  grid-template-columns: minmax(144px, 1.15fr) minmax(240px, 2.35fr) minmax(96px, auto);
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  background: transparent;
}
.ag-ac-item:hover > .ag-ac-item-summary {
  background: color-mix(in srgb, var(--ag-ns-text-primary) 2.5%, transparent);
}
.ag-ac-item.is-active > .ag-ac-item-summary {
  background: color-mix(in srgb, var(--ag-ns-accent) 7%, transparent);
}
.ag-ac-item.is-hidden-quick > .ag-ac-item-summary {
  opacity: 0.72;
}
.ag-ac-rows.is-cards .ag-ac-item-summary {
  grid-template-columns: 1fr;
  gap: 10px;
  padding: 12px;
  flex: 1 1 auto;
}

/* 左区：账号身份 + 真实套餐徽标 + 精简模型能力标签 */
.ag-ac-id-cell {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
}
.ag-ac-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  margin-top: 5px;
  flex: 0 0 7px;
  background: var(--ag-ns-border-control);
}
.ag-ac-status-dot.is-active { background: var(--ag-ns-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ag-ns-ok) 22%, transparent); }
.ag-ac-status-dot.is-danger { background: var(--ag-ns-danger); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ag-ns-danger) 20%, transparent); }
.ag-ac-status-dot.is-warn { background: var(--ag-ns-warn); }

.ag-ac-id-info { min-width: 0; flex: 1 1 auto; display: flex; flex-direction: column; gap: 5px; }
.ag-ac-id-email-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--ag-ns-text-primary);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.ag-ac-id-email-btn:hover { text-decoration: underline; text-underline-offset: 2px; }
.ag-ac-item.is-active .ag-ac-id-email-btn {
  color: var(--ag-ns-accent-text);
}
.ag-ac-id-email-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-ac-id-subname {
  font-size: 11px;
  color: var(--ag-ns-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-ac-tag-row { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.ag-ac-mini-tag[hidden] {
  display: none !important;
}
.ag-ac-mini-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-weight: 600;
  line-height: 1.3;
  padding: 1.5px 6px;
  border-radius: 5px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-inset);
  color: var(--ag-ns-text-secondary);
  white-space: nowrap;
}
.ag-ac-mini-tag.is-ultra { background: var(--ag-ns-ultra-bg); color: var(--ag-ns-ultra-text); border-color: transparent; }
.ag-ac-mini-tag.is-pro { background: color-mix(in srgb, var(--ag-ns-accent) 16%, transparent); color: var(--ag-ns-accent-text); border-color: color-mix(in srgb, var(--ag-ns-accent-border) 42%, transparent); }
.ag-ac-mini-tag.is-free { background: var(--ag-ns-bg-inset); color: var(--ag-ns-text-muted); }
.ag-ac-mini-tag.is-active { background: color-mix(in srgb, var(--ag-ns-ok) 15%, transparent); color: var(--ag-ns-ok); border-color: color-mix(in srgb, var(--ag-ns-ok) 38%, transparent); }
.ag-ac-mini-tag.is-danger { background: rgba(239, 68, 68, 0.14); color: var(--ag-ns-danger); border-color: rgba(239, 68, 68, 0.36); }
.ag-ac-mini-tag.is-warn { background: rgba(245, 158, 11, 0.14); color: var(--ag-ns-warn); border-color: rgba(245, 158, 11, 0.36); }
.ag-ac-mini-tag.is-cap-argon { background: color-mix(in srgb, var(--ag-ns-accent) 14%, transparent); color: var(--ag-ns-accent-text); border-color: color-mix(in srgb, var(--ag-ns-accent-border) 36%, transparent); }
.ag-ac-mini-tag.is-cap-claude { background: rgba(245, 158, 11, 0.12); color: var(--ag-ns-warn); border-color: rgba(245, 158, 11, 0.30); }
.ag-ac-mini-tag.is-cap-gpt { background: rgba(16, 185, 129, 0.12); color: var(--ag-ns-ok); border-color: rgba(16, 185, 129, 0.30); }

/* 中区：2 列紧凑多池配额胶囊网格 + 底部细进度条 */
.ag-ac-pools-cell {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 5px;
  min-width: 0;
}
.ag-ac-rows.is-cards .ag-ac-pools-cell {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.ag-ac-pool-capsule {
  position: relative;
  height: 25px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 0 7px 2px;
  border-radius: 7px;
  background: var(--ag-ns-bg-inset);
  border: 1px solid var(--ag-ns-border-divider);
  overflow: hidden;
  font-size: 10.5px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  min-width: 0;
  transition: border-color 180ms ease, background-color 180ms ease;
}
.ag-ac-pool-capsule.is-full-row {
  grid-column: 1 / -1;
}
.ag-ac-pool-capsule.is-argon {
  border-color: color-mix(in srgb, var(--ag-ns-accent) 32%, var(--ag-ns-border-divider));
  background: color-mix(in srgb, var(--ag-ns-accent) 5%, var(--ag-ns-bg-inset));
}
.ag-ac-pool-capsule.is-exhausted {
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.08);
}
.ag-ac-pool-capsule.is-incomplete {
  border-color: var(--ag-ns-border-divider);
  background: color-mix(in srgb, var(--ag-ns-text-muted) 8%, var(--ag-ns-bg-inset));
  opacity: 0.72;
}
.ag-ac-pool-capsule.is-incomplete .ag-ac-pool-name,
.ag-ac-pool-capsule.is-incomplete .ag-ac-pool-pct,
.ag-ac-pool-capsule.is-incomplete .ag-ac-pool-reset {
  color: var(--ag-ns-text-muted);
}
.ag-ac-pool-capsule.is-incomplete .ag-ac-pool-fill {
  background: var(--ag-ns-text-muted);
  opacity: 0.45;
}
.ag-ac-pool-capsule.is-assumed-reset {
  border-style: dashed;
  border-color: color-mix(in srgb, #22c55e 45%, var(--ag-ns-border-divider));
  background: color-mix(in srgb, #22c55e 8%, var(--ag-ns-bg-inset));
}
.ag-ac-pool-capsule.is-assumed-reset .ag-ac-pool-pct {
  color: #22c55e;
  font-size: 11px;
  font-weight: 600;
}
.ag-ac-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.56);
  backdrop-filter: blur(4px);
}
.ag-ac-modal-backdrop[hidden] {
  display: none !important;
}
.ag-ac-modal-card {
  width: min(460px, 100%);
  border-radius: 14px;
  border: 1px solid var(--ag-ns-dd-menu-border, var(--ag-ns-border-card));
  background: var(--ag-ns-dd-menu-bg, #1e1e22);
  color: var(--ag-ns-text-primary);
  box-shadow: var(--ag-ns-dd-menu-shadow, 0 20px 48px rgba(0, 0, 0, 0.42));
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.ag-ac-feedback-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.ag-ac-feedback-text {
  flex: 1;
  min-width: 0;
}
.ag-ac-dismiss-btn {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  opacity: 0.72;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.ag-ac-dismiss-btn:hover {
  opacity: 1;
  background: rgba(128, 128, 128, 0.16);
}
.ag-ac-pool-empty-banner.is-dismissible {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ag-ac-modal-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--ag-ns-text-primary);
  display: flex;
  align-items: center;
  gap: 8px;
}
.ag-ac-modal-badge-risk {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  white-space: nowrap;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: #ef4444;
  background: rgba(239, 68, 68, 0.14);
  border: 1px solid rgba(239, 68, 68, 0.32);
}
.ag-ac-modal-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ag-ns-text-secondary);
}
.ag-ac-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
.ag-ns-btn.is-danger {
  background: #dc2626;
  border-color: #dc2626;
  color: #fff;
}
.ag-ns-btn.is-danger:hover {
  background: #b91c1c;
  border-color: #b91c1c;
}
.ag-ac-backup-note {
  font-size: 12px;
  color: var(--ag-ns-text-muted);
  margin-top: 4px;
  line-height: 1.5;
}
.ag-ac-pool-capsule.is-recharging-wait .ag-ac-pool-track {
  animation: ag-ac-track-breathe 1.1s ease-in-out infinite;
}
@keyframes ag-ac-track-breathe {
  0%, 100% { opacity: 0.42; }
  50% { opacity: 0.9; }
}

.ag-ac-pool-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2.5px;
  background: color-mix(in srgb, var(--ag-ns-text-primary) 10%, transparent);
  overflow: hidden;
  pointer-events: none;
}
.ag-ac-pool-fill {
  height: 100%;
  width: 0%;
  border-radius: 0 2px 2px 0;
  background: var(--ag-ns-ok);
  will-change: width;
}
.ag-ac-pool-fill[data-tone="warn"] { background: var(--ag-ns-warn); }
.ag-ac-pool-fill[data-tone="danger"] { background: var(--ag-ns-danger); }
.ag-ac-pool-fill[data-tone="muted"] { background: transparent; }

.ag-ac-pool-left {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1 1 auto;
}
.ag-ac-pool-dot {
  width: 5px;
  height: 5px;
  border-radius: 999px;
  flex: 0 0 5px;
  background: var(--ag-ns-accent-text);
}
.ag-ac-pool-dot.is-3p { background: var(--ag-ns-warn); }
.ag-ac-pool-dot.is-argon { background: var(--ag-ns-accent-text); }
.ag-ac-pool-dot.is-muted { background: var(--ag-ns-text-muted); }
.ag-ac-pool-name {
  font-weight: 600;
  color: var(--ag-ns-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ag-ac-pool-reset {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 2.5px;
  color: var(--ag-ns-text-muted);
  font-size: 10px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;
}
.ag-ac-pool-reset.is-soon { color: var(--ag-ns-warn); }
.ag-ac-pool-pct {
  position: relative;
  z-index: 1;
  min-width: 26px;
  text-align: right;
  font-weight: 700;
  font-size: 10.5px;
  color: var(--ag-ns-ok);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  flex-shrink: 0;
}
.ag-ac-pool-pct[data-tone="warn"] { color: var(--ag-ns-warn); }
.ag-ac-pool-pct[data-tone="danger"] { color: var(--ag-ns-danger); }
.ag-ac-pool-pct[data-tone="muted"] { color: var(--ag-ns-text-muted); font-weight: 500; }

.ag-ac-pool-empty-banner {
  grid-column: 1 / -1;
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px dashed var(--ag-ns-border-control);
  background: var(--ag-ns-bg-inset);
  color: var(--ag-ns-text-muted);
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ag-ac-pool-empty-banner.is-danger {
  border-style: solid;
  border-color: rgba(239, 68, 68, 0.42);
  background: rgba(239, 68, 68, 0.08);
  color: var(--ag-ns-danger);
}

/* 右区：最后使用时间 + 单行精简图标操作组 */
.ag-ac-right-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  min-width: 0;
}
.ag-ac-rows.is-cards .ag-ac-right-cell {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-top: 4px;
  border-top: 1px solid var(--ag-ns-border-divider);
}
.ag-ac-last-cell {
  font-size: 11px;
  color: var(--ag-ns-text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.ag-ac-ops-cell {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  flex-wrap: nowrap;
  min-width: 120px;
}
.ag-ac-icon-btn {
  flex: 1 1 0;
  min-width: 30px;
  max-width: 44px;
  height: 27px;
  padding: 0;
  border-radius: 7px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-btn);
  color: var(--ag-ns-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease, transform 120ms ease;
}
.ag-ac-icon-btn:hover:not(:disabled) {
  background: var(--ag-ns-bg-btn-hover);
  color: var(--ag-ns-text-primary);
}
.ag-ac-icon-btn:active:not(:disabled) {
  transform: scale(0.94);
}
.ag-ac-icon-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}
.ag-ac-icon-btn.is-active-mark {
  color: var(--ag-ns-ok);
  border-color: color-mix(in srgb, var(--ag-ns-ok) 36%, transparent);
  background: color-mix(in srgb, var(--ag-ns-ok) 10%, transparent);
  opacity: 0.88;
}
.ag-ac-icon-btn.is-muted-active {
  color: var(--ag-ns-warn);
  border-color: color-mix(in srgb, var(--ag-ns-warn) 38%, transparent);
  background: color-mix(in srgb, var(--ag-ns-warn) 10%, transparent);
}
.ag-ac-icon-btn.is-danger:hover:not(:disabled) {
  color: var(--ag-ns-danger);
  border-color: rgba(239, 68, 68, 0.45);
  background: rgba(239, 68, 68, 0.10);
}
.ag-ac-icon-btn.is-expanded {
  color: var(--ag-ns-accent-text);
  border-color: color-mix(in srgb, var(--ag-ns-accent-border) 50%, transparent);
}
.ag-ac-icon-btn.is-spinning svg,
.ag-ns-btn.is-spinning svg {
  animation: ag-ns-spin 760ms linear infinite;
}

.ag-ac-op-btn {
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-btn);
  color: var(--ag-ns-text-primary);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.ag-ac-op-btn:hover:not(:disabled) { background: var(--ag-ns-bg-btn-hover); }
.ag-ac-op-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ag-ac-op-btn.is-primary {
  background: var(--ag-ns-accent);
  border-color: var(--ag-ns-accent-border);
  color: var(--ag-ns-accent-fg);
}
.ag-ac-op-btn.is-danger {
  background: var(--ag-ns-danger);
  border-color: var(--ag-ns-danger);
  color: #ffffff;
}

/* 页内行级确认条（切号 / 移除二次确认，避免被宿主弹窗遮挡） */
.ag-ac-inline-confirm {
  margin: 0 14px 10px;
  padding: 8px 11px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--ag-ns-accent) 40%, var(--ag-ns-border-control));
  background: color-mix(in srgb, var(--ag-ns-accent) 9%, var(--ag-ns-bg-inset));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.ag-ac-inline-confirm.is-danger {
  border-color: rgba(239, 68, 68, 0.44);
  background: rgba(239, 68, 68, 0.09);
}
.ag-ac-inline-confirm-text {
  font-size: 12px;
  color: var(--ag-ns-text-primary);
  line-height: 1.4;
  flex: 1 1 200px;
}
.ag-ac-inline-confirm-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.ag-ac-detail {
  padding: 12px 14px 14px;
  border-top: 1px solid var(--ag-ns-border-divider);
  background: var(--ag-ns-bg-card-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ag-ac-detail[hidden] { display: none !important; }
.ag-ac-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.ag-ac-rows.is-cards .ag-ac-detail-grid {
  grid-template-columns: 1fr;
}
.ag-ac-detail-card {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--ag-ns-border-divider);
  background: var(--ag-ns-bg-inset);
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  overflow: hidden;
}
.ag-ac-detail-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--ag-ns-text-muted);
}

.ag-ac-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-top: 1px solid var(--ag-ns-border-divider);
  font-size: 11.5px;
  color: var(--ag-ns-text-muted);
}
.ag-ac-pagination[hidden] { display: none !important; }
.ag-ac-page-btns { display: inline-flex; align-items: center; gap: 6px; }

.ag-ac-details-section {
  border-radius: 12px;
  border: 1px solid var(--ag-ns-border-card);
  background: var(--ag-ns-bg-card);
  margin-bottom: 14px;
  overflow: visible;
}
.ag-ac-details-summary {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 600;
  color: var(--ag-ns-text-primary);
  user-select: none;
}
.ag-ac-details-summary::-webkit-details-marker { display: none; }
.ag-ac-details-body {
  border-top: 1px solid var(--ag-ns-border-divider);
}

.ag-ns-btn.is-busy .ag-ns-icon { animation: ag-ns-spin 800ms linear infinite; }
@keyframes ag-ns-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

@media (prefers-reduced-motion: reduce) {
  .ag-ns-seg-indicator,
  .ag-ns-toast,
  .ag-ns-switch,
  .ag-ns-switch::after,
  .ag-ns-chevron,
  .ag-ns-btn.is-busy .ag-ns-icon,
  .ag-ac-icon-btn.is-spinning svg,
  .ag-ns-btn.is-spinning svg,
  .ag-ac-pool-capsule.is-recharging-wait .ag-ac-pool-track,
  .ag-ac-pool-fill {
    transition: none !important;
    animation: none !important;
  }
  .ag-cp-bar-track[data-indeterminate="true"] .ag-cp-bar-fill {
    animation: none;
    transform: none;
    width: 100% !important;
    opacity: 0.55;
  }
}

@media (max-width: 920px) {
  .ag-ac-list-header {
    grid-template-columns: minmax(150px, 1fr) minmax(240px, 1.8fr) auto;
  }
  .ag-ac-item-summary {
    grid-template-columns: minmax(150px, 1fr) minmax(240px, 1.8fr) auto;
  }
  .ag-ac-rows.is-cards,
  .ag-ac-detail-grid { grid-template-columns: 1fr; }
}
@media (max-width: 720px) {
  .ag-ns-page { padding: 18px 16px 44px; }
  .ag-ns-row { flex-direction: column; align-items: flex-start; gap: 10px; }
  .ag-ns-control { width: 100%; justify-content: flex-start; flex-wrap: wrap; }
  .ag-ns-control-nowrap { flex-wrap: wrap; }
  .ag-ns-input { width: 100%; max-width: 280px; }
  .ag-ns-color-grid,
  .ag-ns-grid-2,
  .ag-ac-rows.is-cards,
  .ag-ac-detail-grid { grid-template-columns: 1fr; }
  .ag-ac-list-header { display: none; }
  .ag-ac-item-summary { grid-template-columns: 1fr; gap: 8px; }
  .ag-ac-right-cell {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}

/* 输入框流光独立设置页专属控件样式（强调色统一走 --ag-ns-accent / --primary） */
.ag-cg-preview-stage {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 156px;
  padding: 40px 44px;
  margin-bottom: 18px;
  border-radius: 14px;
  border: 1px solid var(--ag-ns-border-card);
  background: var(--ag-ns-bg-card);
  overflow: hidden;
  box-sizing: border-box;
  isolation: isolate;
}
.ag-cg-preview-stage[data-theme="dark"] {
  background: #141518;
}
.ag-cg-preview-stage[data-theme="light"] {
  background: #f5f6f8;
}
.ag-cg-preview-head {
  position: absolute;
  top: 10px;
  left: 14px;
  right: 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  z-index: 4;
  pointer-events: none;
}
.ag-cg-preview-badge {
  font-size: 11px;
  font-weight: 500;
  color: var(--ag-ns-text-muted);
  letter-spacing: 0.02em;
}
.ag-cg-preview-test-btn {
  pointer-events: auto;
  appearance: none;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-seg-track);
  color: var(--ag-ns-text-secondary);
  font-size: 11px;
  font-weight: 500;
  padding: 3px 9px;
  border-radius: 999px;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, opacity 140ms ease;
}
.ag-cg-preview-test-btn:hover:not(:disabled) {
  color: var(--ag-ns-text-primary);
  border-color: var(--ag-ns-accent, var(--primary, #3274f6));
}
.ag-cg-preview-test-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ag-cg-preview-shell {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 504px;
  min-height: 76px;
  padding: 12px 14px 10px;
  border-radius: 18px;
  border: 1px solid var(--ag-ns-border-control);
  background: var(--ag-ns-bg-content);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
  box-sizing: border-box;
}
.ag-cg-preview-stage[data-theme="dark"] .ag-cg-preview-shell {
  background: #1f2024;
  border-color: rgba(255, 255, 255, 0.09);
}
.ag-cg-preview-stage[data-theme="light"] .ag-cg-preview-shell {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.10);
}
.ag-cg-preview-placeholder {
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--ag-ns-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ag-cg-preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.ag-cg-preview-meta {
  font-size: 11px;
  color: var(--ag-ns-text-muted);
  opacity: 0.82;
}
.ag-cg-preview-send {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 0;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--ag-ns-accent, var(--primary, #3274f6));
  color: #ffffff;
  cursor: pointer;
  flex-shrink: 0;
  transition: transform 120ms ease, opacity 120ms ease;
}
.ag-cg-preview-send:hover:not(:disabled) {
  transform: scale(1.06);
}
.ag-cg-preview-send:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ag-cg-preview-canvas {
  position: absolute !important;
  pointer-events: none !important;
  user-select: none !important;
  z-index: 3 !important;
  mix-blend-mode: screen;
}
.ag-cg-preview-canvas[data-theme="light"] {
  mix-blend-mode: normal;
}
.ag-cg-preview-fallback {
  position: absolute !important;
  pointer-events: none !important;
  user-select: none !important;
  box-sizing: border-box !important;
  z-index: 3 !important;
  overflow: visible !important;
}
.ag-cg-preview-fallback .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback .ag-composer-glow-fallback-halo {
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
  box-sizing: border-box;
}
.ag-cg-preview-fallback .ag-composer-glow-fallback-ring {
  padding: var(--ag-cg-line-width, 1.7px);
  background: var(--ag-cg-conic);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}
.ag-cg-preview-fallback .ag-composer-glow-fallback-halo {
  inset: -8px;
  padding: 10px;
  border-radius: calc(var(--ag-cg-radius, 18px) + 8px);
  background: var(--ag-cg-conic);
  filter: blur(var(--ag-cg-halo-blur, 12px));
  opacity: var(--ag-cg-halo-opacity, 0.56);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}
.ag-cg-preview-fallback[data-theme="dark"] .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback[data-theme="dark"] .ag-composer-glow-fallback-halo {
  mix-blend-mode: screen;
}
.ag-cg-preview-fallback[data-theme="light"] .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback[data-theme="light"] .ag-composer-glow-fallback-halo {
  mix-blend-mode: normal;
}
.ag-cg-preview-fallback[data-anim-state="running"] .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback[data-anim-state="running"] .ag-composer-glow-fallback-halo {
  animation: ag-cg-spin var(--ag-cg-period, 3.8s) linear infinite;
}
.ag-cg-preview-fallback[data-anim-state="paused"] .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback[data-anim-state="paused"] .ag-composer-glow-fallback-halo,
.ag-cg-preview-fallback[data-reduced-motion="true"] .ag-composer-glow-fallback-ring,
.ag-cg-preview-fallback[data-reduced-motion="true"] .ag-composer-glow-fallback-halo {
  animation: none !important;
}
@keyframes ag-cg-spin {
  to { --ag-cg-angle: 360deg; }
}
.ag-cg-spectrum-bar {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  border: 1px solid var(--ag-ns-border-control);
  background: linear-gradient(90deg, #EA4335 0%, #EA4335 17%, #FBBC05 28%, #34A853 46%, #4285F4 52%, #5D9BFF 76%, #4285F4 100%);
  transition: opacity 150ms ease;
}
.ag-cg-section-disabled {
  opacity: 0.52;
}
.ag-cg-slider-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 18px;
  width: 100%;
}
.ag-cg-slider-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.ag-cg-slider-field.is-disabled {
  opacity: 0.48;
}
.ag-cg-slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--ag-ns-text-secondary);
  font-variant-numeric: tabular-nums;
}
.ag-cg-color-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}
.ag-cg-swatch {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}
.ag-cg-val {
  font-size: 12px;
  font-weight: 600;
  color: var(--ag-ns-text-primary);
  font-variant-numeric: tabular-nums;
  flex: 0 0 46px;
  min-width: 46px;
  text-align: right;
  white-space: nowrap;
}
.ag-cg-range-wrap {
  display: inline-flex;
  flex-wrap: nowrap !important;
  align-items: center;
  gap: 10px;
  width: 224px;
  min-width: 210px;
}
.ag-cg-range-wrap .ag-cg-range {
  flex: 1 1 150px;
  min-width: 110px;
  width: auto;
}
.ag-cg-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--ag-ns-bg-seg-track);
  outline: none;
  cursor: pointer;
  accent-color: var(--ag-ns-accent, var(--primary, #3274f6));
}
.ag-cg-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ag-ns-accent, var(--primary, #3274f6));
  border: 2px solid var(--ag-ns-bg-content);
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  cursor: pointer;
  transition: transform 120ms ease;
}
.ag-cg-range:not(:disabled)::-webkit-slider-thumb:hover {
  transform: scale(1.12);
}
.ag-cg-range:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.ag-cg-seg-btn:disabled,
.ag-ns-seg-btn:disabled {
  cursor: not-allowed;
  opacity: 0.52;
}
@media (max-width: 720px) {
  .ag-cg-slider-grid { grid-template-columns: 1fr; }
  .ag-cg-range-wrap { width: 100%; min-width: 0; }
}
` + (typeof AG_UI_FEEDBACK_CSS === 'string' ? ('\n' + AG_UI_FEEDBACK_CSS) : '');
  }

  // =========================================================================
  // 同级独立「账号与额度」页（高密度三区排版 + 全真实链路 + 退零再充能微动效）
  // =========================================================================
  function buildHostAccountsPageHtml() {
    return `
<section id="ag-ac-root" class="ag-ns-page is-accounts-wide" aria-label="账号与额度">
  <!-- 页首：当前账号与 Google 会员等级紧凑身份卡（搜索、筛选、翻页时常驻可见） -->
  <div id="ag-ac-hero-card" class="ag-ac-hero-card">
    <div class="ag-ac-hero-left">
      <div id="ag-ac-hero-avatar" class="ag-ac-avatar" style="background:#2563eb">?</div>
      <div class="ag-ac-hero-meta">
        <div class="ag-ac-hero-name-row">
          <span id="ag-ac-hero-name" class="ag-ac-hero-name">--</span>
          <span id="ag-ac-hero-active-tag" class="ag-ac-mini-tag is-active" data-i18n="accountsPage.activeUse">当前使用</span>
          <span id="ag-ac-hero-status-tag" class="ag-ac-mini-tag is-danger" hidden></span>
        </div>
        <div id="ag-ac-hero-email" class="ag-ac-hero-email">--</div>
      </div>
    </div>
    <div id="ag-ac-hero-plan-pill" class="ag-ac-plan-pill">套餐未知</div>
  </div>

  <!-- 页头与真实操作按钮区 -->
  <header class="ag-ns-header" style="margin-bottom:14px">
    <div class="ag-ns-title-wrap">
      <h1 class="ag-ns-title">
        <span data-i18n="accountsPage.heading">账号管理与切换</span>
        <span id="ag-ac-total-badge" class="ag-ac-count-badge">0</span>
      </h1>
      <p id="ag-ac-subtitle" class="ag-ns-subtitle" data-i18n="accountsPage.subtitle">管理已登记账号、查看 5H 与 7D 剩余配额快照并一键安全切换</p>
    </div>
    <div class="ag-ns-header-links">
      <button type="button" id="ag-ac-btn-refresh" class="ag-ns-btn" data-ag-ac-action="refreshCurrent">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.45-3.72"/><path d="M13.5 2.8v2.7h-2.7"/></svg>
        <span data-i18n="accountsPage.btnRefreshCurrent">刷新当前账号</span>
      </button>
      <button type="button" id="ag-ac-btn-import-current" class="ag-ns-btn" data-ag-ac-action="importCurrent" data-i18n="accounts.importCurrent">导入当前</button>
      <button type="button" id="ag-ac-btn-import-tools" class="ag-ns-btn" data-ag-ac-action="importTools" hidden>
        <span id="ag-ac-btn-import-tools-lbl" data-i18n="accountsPage.btnImportTools">导入 Tools</span>
      </button>
      <button type="button" id="ag-ac-btn-add" class="ag-ns-btn is-primary" data-ag-ac-action="addAccount" data-i18n="accountsPage.btnAddAccount">添加账号</button>
    </div>
  </header>

  <div id="ag-ac-feedback" class="ag-ns-note-box ag-ac-feedback-bar" style="margin-bottom:12px" hidden>
    <span id="ag-ac-feedback-text" class="ag-ac-feedback-text"></span>
    <button type="button" id="ag-ac-feedback-close" class="ag-ac-dismiss-btn" aria-label="关闭提示" title="关闭">×</button>
  </div>

  <!-- 搜索、真实套餐筛选胶囊、高余量优先、隐藏邮箱与列表/卡片视图切换 -->
  <div class="ag-ac-toolbar">
    <div class="ag-ac-search-wrap">
      <svg class="ag-ac-search-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4 13.8 13.8"/></svg>
      <input type="search" id="ag-ac-search" class="ag-ac-search-input" data-i18n-placeholder="accountsPage.searchPlaceholder" placeholder="搜索账号名、邮箱或备注" autocomplete="off" />
    </div>
    <div id="ag-ac-plan-filters" class="ag-ac-filter-pills" role="tablist" aria-label="按套餐筛选"></div>
    <button type="button" id="ag-ac-btn-hide-email" class="ag-ns-btn" aria-pressed="false" data-ag-ac-toggle-hide-email="true" title="隐藏邮箱">
      <svg id="ag-ac-eye-icon" class="ag-ac-eye-open" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z"/><circle cx="8" cy="8" r="1.9"/></svg>
      <span id="ag-ac-btn-hide-email-lbl" data-i18n="accountsPage.hideEmail">隐藏邮箱</span>
    </button>
    <div class="ag-ns-seg" role="radiogroup" id="ag-ac-view-toggle" aria-label="视图切换">
      <button type="button" class="ag-ns-seg-btn is-active" role="radio" aria-checked="true" data-ac-view="list" data-i18n="accountsPage.viewList">列表</button>
      <button type="button" class="ag-ns-seg-btn" role="radio" aria-checked="false" data-ac-view="cards" data-i18n="accountsPage.viewCards">卡片</button>
    </div>
  </div>

  <!-- 账号主表格/卡片容器（三区高密度排版） -->
  <div class="ag-ns-group">
    <div class="ag-ns-card">
      <div id="ag-ac-list-header" class="ag-ac-list-header">
        <span data-i18n="accountsPage.colAccount">账号</span>
        <span data-i18n="accountsPage.colQuota">模型配额</span>
        <span class="ag-ac-col-right-head" data-i18n="accountsPage.colActions">操作</span>
      </div>
      <div id="ag-ac-rows" class="ag-ac-rows"></div>
      <div id="ag-ac-pagination" class="ag-ac-pagination" hidden>
        <span id="ag-ac-page-summary"></span>
        <div class="ag-ac-page-btns">
          <button type="button" id="ag-ac-page-prev" class="ag-ac-op-btn" data-i18n="accountsPage.pagePrev">上一页</button>
          <span id="ag-ac-page-num" style="font-variant-numeric:tabular-nums">1 / 1</span>
          <button type="button" id="ag-ac-page-next" class="ag-ac-op-btn" data-i18n="accountsPage.pageNext">下一页</button>
        </div>
      </div>
    </div>
  </div>

  <!-- 额度查询与直接调用风控设置卡片 -->
  <div id="ag-ac-sec-quota-policy" class="ag-ns-group" data-section-id="settings-quota-policy-card">
    <div class="ag-ns-card">
      <div id="ag-ac-row-directBackupAccountQuotaQueryEnabled" class="ag-ns-row is-switch-row" data-switch-row="directBackupAccountQuotaQueryEnabled">
        <div class="ag-ns-row-text">
          <div id="ag-ac-title-directBackupAccountQuotaQueryEnabled" class="ag-ns-row-title" data-i18n="ns.directBackupQuota.title">允许插件直接请求 Google 接口（有封号风险）</div>
          <div id="ag-ac-desc-directBackupAccountQuotaQueryEnabled" class="ag-ns-row-desc" data-i18n="ns.directBackupQuota.desc">开启后，插件会自己请求 Google 的接口，用于：查询备用账号额度、用 Google 登录添加账号。Google 曾告知其他第三方工具，这类请求可能导致账号被标记。默认关闭，请自行判断是否开启。</div>
        </div>
        <div class="ag-ns-control">
          <div class="ag-ns-switch-wrap">
            <button type="button" id="ag-ac-sw-directBackupAccountQuotaQueryEnabled" class="ag-ns-switch" role="switch" aria-checked="false" data-ag-ac-switch="directBackupAccountQuotaQueryEnabled" aria-labelledby="ag-ac-title-directBackupAccountQuotaQueryEnabled" aria-describedby="ag-ac-desc-directBackupAccountQuotaQueryEnabled"></button>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 页尾独立折叠区：插件一键更新、客户端汉化、免 TUN 代理与一键卸载（默认折叠，保持账号与额度页整洁） -->
  <details id="ag-ac-sec-prefs" class="ag-ac-details-section" data-section-id="settings-prefs-card">
    <summary class="ag-ac-details-summary">
      <span data-i18n="accountsPage.secClientPrefs">插件更新、汉化、代理与卸载</span>
      <span id="ag-ac-prefs-badge" class="ag-ns-pill is-idle" hidden></span>
    </summary>
    <div class="ag-ac-details-body">
      <div id="ag-ac-row-plugin-update" class="ag-ns-row">
        <div class="ag-ns-row-text">
          <div class="ag-ns-row-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span data-i18n="accountsPage.updateTitle">插件一键更新</span>
            <span id="ag-ac-update-ver-pill" class="ag-ns-pill is-idle">v1.0.0</span>
          </div>
          <div id="ag-ac-update-desc" class="ag-ns-row-desc" data-i18n="accountsPage.updateDesc">自动关闭客户端、写入最新版本并重启，无需手动退出或重跑 install.bat</div>
        </div>
        <div class="ag-ns-control ag-ns-control-pair" style="gap:6px;flex-wrap:wrap;justify-content:flex-end;">
          <button type="button" id="ag-ac-btn-check-update" class="ag-ns-btn" data-ag-ac-pref-action="checkUpdate" data-i18n="accountsPage.updateCheckBtn">检查更新</button>
          <button type="button" id="ag-ac-btn-apply-update" class="ag-ns-btn is-primary" data-ag-ac-pref-action="applyUpdate" data-i18n="accountsPage.updateApplyBtn">一键更新并重启</button>
        </div>
      </div>

      <div id="ag-ac-row-auto-guard" class="ag-ns-row is-switch-row" data-switch-row="guardEnabled">
        <div class="ag-ns-row-text">
          <div id="ag-ac-title-guard" class="ag-ns-row-title" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span data-i18n="accountsPage.guardTitle">桌面端更新后自动恢复</span>
            <span id="ag-ac-guard-pill" class="ag-ns-pill is-idle" data-i18n="accountsPage.guardStateOff">已关闭</span>
          </div>
          <div id="ag-ac-guard-desc" class="ag-ns-row-desc" data-i18n="accountsPage.guardDesc">安装时默认开启，零常驻内存。客户端退出触发官方更新器后立即守望检测，并配每 10 分钟定时兜底；检测到 app.asar 被覆盖将在退出后秒级无损重装，卸载插件时自动注销</div>
        </div>
        <div class="ag-ns-control ag-ns-control-pair" style="gap:8px;flex-wrap:nowrap;">
          <button type="button" id="ag-ac-btn-guard-check" class="ag-ns-btn" data-ag-ac-pref-action="checkGuard" data-i18n="accountsPage.guardCheckBtn">立即检查</button>
          <div class="ag-ns-switch-wrap">
            <button type="button" id="ag-ac-sw-guard" class="ag-ns-switch" role="switch" aria-checked="false" data-ag-ac-pref-switch="guardEnabled" aria-labelledby="ag-ac-title-guard" aria-describedby="ag-ac-guard-desc"></button>
          </div>
        </div>
      </div>

      <div id="ag-ac-row-chinese" class="ag-ns-row is-switch-row" data-switch-row="chineseEnabled">
        <div class="ag-ns-row-text">
          <div id="ag-ac-title-chinese" class="ag-ns-row-title" data-i18n="accountsPage.chineseTitle">客户端简体中文汉化</div>
          <div id="ag-ac-desc-chinese" class="ag-ns-row-desc" data-i18n="accountsPage.chineseDesc">仅翻译界面文案，不改写 Antigravity 品牌名与窗口标题；切换后需重启客户端生效</div>
        </div>
        <div class="ag-ns-control">
          <div class="ag-ns-switch-wrap">
            <span id="ag-ac-status-chinese" class="ag-ns-switch-state" aria-live="polite" hidden></span>
            <button type="button" id="ag-ac-sw-chinese" class="ag-ns-switch" role="switch" aria-checked="false" data-ag-ac-pref-switch="chineseEnabled" aria-labelledby="ag-ac-title-chinese" aria-describedby="ag-ac-desc-chinese"></button>
          </div>
        </div>
      </div>

      <div id="ag-ac-row-proxy" class="ag-ns-row is-switch-row" data-switch-row="proxyEnabled">
        <div class="ag-ns-row-text">
          <div id="ag-ac-title-proxy" class="ag-ns-row-title" data-i18n="accountsPage.proxyTitle">免 TUN 本地代理</div>
          <div id="ag-ac-desc-proxy" class="ag-ns-row-desc" data-i18n="accountsPage.proxyDesc">为 Antigravity 进程与账号登录/额度请求注入 HTTP 或 SOCKS5 本地代理；修改后需重启客户端生效</div>
        </div>
        <div class="ag-ns-control">
          <div class="ag-ns-switch-wrap">
            <span id="ag-ac-status-proxy" class="ag-ns-switch-state" aria-live="polite" hidden></span>
            <button type="button" id="ag-ac-sw-proxy" class="ag-ns-switch" role="switch" aria-checked="false" data-ag-ac-pref-switch="proxyEnabled" aria-labelledby="ag-ac-title-proxy" aria-describedby="ag-ac-desc-proxy"></button>
          </div>
        </div>
      </div>

      <div id="ag-ac-row-proxy-url" class="ag-ns-row">
        <div class="ag-ns-row-text">
          <div class="ag-ns-row-title" data-i18n="accountsPage.proxyUrlTitle">代理地址</div>
          <div id="ag-ac-proxy-hint" class="ag-ns-row-desc" data-i18n="accountsPage.proxyUrlDesc">例如 http://127.0.0.1:7890 或 socks5://127.0.0.1:7897</div>
        </div>
        <div class="ag-ns-control ag-ns-control-pair" style="gap:6px;flex-wrap:wrap;justify-content:flex-end;">
          <input type="text" id="ag-ac-input-proxy-url" class="ag-ns-input" style="min-width:210px;" placeholder="http://127.0.0.1:7890" autocomplete="off" spellcheck="false" />
          <button type="button" id="ag-ac-btn-test-proxy" class="ag-ns-btn" data-ag-ac-pref-action="testProxy" data-i18n="accountsPage.proxyTestBtn">测试</button>
          <button type="button" id="ag-ac-btn-save-proxy" class="ag-ns-btn is-primary" data-ag-ac-pref-action="applyProxy" data-i18n="accountsPage.proxySaveBtn">保存</button>
        </div>
      </div>

      <div id="ag-ac-row-restart" class="ag-ns-row" hidden>
        <div class="ag-ns-row-text">
          <div class="ag-ns-row-title" data-i18n="accountsPage.restartPendingTitle">有设置待重启生效</div>
          <div id="ag-ac-restart-desc" class="ag-ns-row-desc" data-i18n="accountsPage.restartPendingDesc">汉化或代理配置已写入 modules.json，重启 Antigravity 后生效</div>
        </div>
        <div class="ag-ns-control">
          <button type="button" id="ag-ac-btn-restart-host" class="ag-ns-btn is-primary" data-ag-ac-pref-action="restartHost" data-i18n="accountsPage.restartNowBtn">立即重启</button>
        </div>
      </div>

      <div id="ag-ac-row-plugin-uninstall" class="ag-ns-row">
        <div class="ag-ns-row-text">
          <div class="ag-ns-row-title" data-i18n="accountsPage.uninstallTitle">卸载并还原原版</div>
          <div id="ag-ac-uninstall-desc" class="ag-ns-row-desc" data-i18n="accountsPage.uninstallDesc">从备份无损恢复原版 Antigravity 并自动重启；本地已保存的账号和配置不会删除</div>
        </div>
        <div class="ag-ns-control">
          <button type="button" id="ag-ac-btn-uninstall-plugin" class="ag-ns-btn is-danger" data-ag-ac-pref-action="uninstallPrompt" data-i18n="accountsPage.uninstallBtn">一键卸载还原</button>
        </div>
      </div>
    </div>
  </details>

  <!-- 一键卸载还原二次确认框 -->
  <div id="ag-ac-uninstall-confirm" class="ag-ac-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ag-ac-uninstall-confirm-title" hidden>
    <div class="ag-ac-modal-card">
      <h3 id="ag-ac-uninstall-confirm-title" class="ag-ac-modal-title">
        <span data-i18n="accountsPage.uninstallConfirmTitle">确认卸载插件并还原原版 Antigravity？</span>
      </h3>
      <p id="ag-ac-uninstall-confirm-body" class="ag-ac-modal-body" data-i18n="accountsPage.uninstallConfirmBody">将自动关闭当前 Antigravity，用备份无损还原 app.asar 并重新打开纯净原版客户端。本地保存的账号（accounts_v1.json）与配置文件会保留，不会删除。</p>
      <div class="ag-ac-modal-actions">
        <button type="button" id="ag-ac-uninstall-cancel" class="ag-ns-btn" data-i18n="accountsPage.cancelBtn">取消</button>
        <button type="button" id="ag-ac-uninstall-ok" class="ag-ns-btn is-danger" data-i18n="accountsPage.uninstallConfirmOk">确认卸载并重启</button>
      </div>
    </div>
  </div>

  <!-- 开启直接请求 Google 接口的二次风险确认框 -->
  <div id="ag-ac-direct-query-confirm" class="ag-ac-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ag-ac-dq-confirm-title" hidden>
    <div class="ag-ac-modal-card">
      <h3 id="ag-ac-dq-confirm-title" class="ag-ac-modal-title">
        <span data-i18n="ns.directBackupQuota.confirmTitle">确认开启「允许插件直接请求 Google 接口（有封号风险）」？</span>
        <span class="ag-ac-modal-badge-risk">风险提示</span>
      </h3>
      <p id="ag-ac-dq-confirm-body" class="ag-ac-modal-body" data-i18n="ns.directBackupQuota.confirmBody">开启后，插件会自己请求 Google 的接口（cloudcode-pa.googleapis.com / oauth2.googleapis.com），用于：查询备用账号额度、用 Google 登录添加账号。Google 曾告知其他第三方工具，这类请求可能导致账号被标记或受限。开启后仍受全局频率限制约束，是否确认承担风险并开启？</p>
      <div class="ag-ac-modal-actions">
        <button type="button" id="ag-ac-dq-confirm-cancel" class="ag-ns-btn" data-i18n="ns.directBackupQuota.confirmCancel">保持关闭</button>
        <button type="button" id="ag-ac-dq-confirm-ok" class="ag-ns-btn is-danger" data-i18n="ns.directBackupQuota.confirmOk">我已知晓风险，确认开启</button>
      </div>
    </div>
  </div>

  <!-- 关闭直接请求时点击「添加账号」的引导提示框 -->
  <div id="ag-ac-add-blocked-modal" class="ag-ac-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ag-ac-add-blocked-title" hidden>
    <div class="ag-ac-modal-card">
      <h3 id="ag-ac-add-blocked-title" class="ag-ac-modal-title">
        <span data-i18n="accounts.addBlockedTitle">需要开启直接请求，或改用导入当前账号</span>
      </h3>
      <p id="ag-ac-add-blocked-body" class="ag-ac-modal-body" data-i18n="accounts.addBlockedBody">用 Google 登录添加账号需要开启「允许插件直接请求 Google 接口（有封号风险）」。也可以先在 Antigravity 里登录这个账号，再点「导入当前账号」，不需要开启。</p>
      <div class="ag-ac-modal-actions">
        <button type="button" id="ag-ac-add-blocked-cancel" class="ag-ns-btn" data-i18n="accounts.addBlockedCancelBtn">取消</button>
        <button type="button" id="ag-ac-add-blocked-enable" class="ag-ns-btn" data-i18n="accounts.addBlockedEnableBtn">开启直接请求并登录</button>
        <button type="button" id="ag-ac-add-blocked-import" class="ag-ns-btn is-primary" data-i18n="accounts.addBlockedImportBtn">导入当前账号</button>
      </div>
    </div>
  </div>

  <div id="ag-ac-toast" class="ag-ns-toast" role="status" aria-live="polite" hidden></div>
</section>
`.trim();
  }

  function createAccountsUiLocalState() {
    return {
      searchQuery: '',
      planFilter: 'all',
      sortByHighQuota: false,
      viewMode: 'list', // 'list' | 'cards'
      page: 1,
      pageSize: 8,
      expandedIds: new Set(),
      revealedEmailIds: new Set(),
      pendingConfirm: null, // { type: 'remove', email: string, stableId: string, isActive: boolean, busy: boolean }
      switchingEmail: '',
      refreshingEmails: new Set(),
      refreshMotions: new Map(), // normEmail -> { seq, phase, startedAtMs, drainDoneAtMs, rafId, timerId, prevSnapshots: Map<barKey, {pct, tone, hasVal}>, pendingResult }
      lastData: null,
      lastHeroSig: '',
      lastFiltersSig: '',
      lastRowsSig: '',
      lastCompareSig: '',
      pointerLockUntil: 0,
      deferredRenderTimer: null,
      deferredData: null,
      itemMap: new Map() // stableId -> acc
    };
  }

  function isValidAvatarSrcSafe(url) {
    if (typeof url !== 'string') return false;
    var s = url.trim();
    return /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(s) || /^https?:\/\//i.test(s);
  }

  function computePrimaryQuotaScore(acc) {
    if (!acc || acc.suspended) return -2;
    var pools = Array.isArray(acc.quotaSnapshot?.pools) ? acc.quotaSnapshot.pools.filter(Boolean) : [];
    if (!pools.length) return -1;
    var best = -1;
    for (var i = 0; i < pools.length; i++) {
      var pl = pools[i];
      if (!pl || pl.noPermission) continue;
      var bkts = Array.isArray(pl.buckets) ? pl.buckets.filter(Boolean) : [];
      var b5 = bkts.find(function (b) { return b.windowKey === '5h' || b.windowShort === '5h'; });
      var frac = b5?.remainingFraction ?? bkts[0]?.remainingFraction ?? pl.remainingFraction;
      if (frac !== null && frac !== undefined && Number.isFinite(Number(frac))) {
        var score = Number(frac) * 100 + (pl.poolKey === 'shared_gemini_main' ? 0.5 : 0);
        if (score > best) best = score;
      }
    }
    return best;
  }

  function pickAvatarColor(seed) {
    var palette = ['#2563eb', '#059669', '#d97706', '#0891b2', '#db2777', '#4f46e5'];
    var str = String(seed || 'a');
    var h = 0;
    for (var i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    return palette[Math.abs(h) % palette.length];
  }

  function fillAvatarBox(doc, box, acc) {
    if (!box || !doc) return;
    if (typeof box.replaceChildren === 'function') box.replaceChildren();
    else box.innerHTML = '';
    var avatarUrl = isValidAvatarSrcSafe(acc?.profilePictureUrl) ? String(acc.profilePictureUrl).trim() : '';
    var fallbackInit = String(acc?.name || acc?.email || '?').trim().charAt(0).toUpperCase() || '?';
    var fallbackBg = pickAvatarColor(acc?.email || acc?.name);
    if (avatarUrl) {
      var img = doc.createElement('img');
      img.src = avatarUrl;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', function () {
        try { img.remove(); } catch { }
        box.style.background = fallbackBg;
        box.textContent = fallbackInit;
      });
      box.style.background = 'transparent';
      box.appendChild(img);
    } else {
      box.style.background = fallbackBg;
      box.textContent = fallbackInit;
    }
  }

  function prefersReducedMotionSafe(node) {
    try {
      var win = (node && node.ownerDocument && node.ownerDocument.defaultView) || (typeof window !== 'undefined' ? window : null);
      if (win && typeof win.matchMedia === 'function') {
        return Boolean(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
      }
    } catch { }
    return false;
  }

  function formatRelativeQuotaAge(tsMs, nowMs, lang) {
    var ts = Number(tsMs);
    var now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    if (!Number.isFinite(ts) || ts <= 0) return '';
    var diff = Math.max(0, now - ts);
    var isEn = lang === 'en';
    var isTw = lang === 'zh-TW';
    if (diff < 60000) return isEn ? 'Just now' : (isTw ? '剛剛' : '刚刚');
    var mins = Math.floor(diff / 60000);
    if (mins < 60) return isEn ? (mins + ' min ago') : (isTw ? (mins + ' 分鐘前') : (mins + ' 分钟前'));
    var hrs = Math.floor(mins / 60);
    if (hrs < 24) return isEn ? (hrs + ' hr ago') : (isTw ? (hrs + ' 小時前') : (hrs + ' 小时前'));
    var days = Math.floor(hrs / 24);
    return isEn ? (days + ' d ago') : (days + ' 天前');
  }

  function formatAccountLastUsed(acc, labels, lang, nowMs, opts) {
    if (!acc) return '—';
    var ageTs = Number(acc.lastQuotaUpdatedAtMs || acc.quotaSnapshot?.fetchedAtMs || 0);
    var ageStr = ageTs > 0 ? formatRelativeQuotaAge(ageTs, nowMs, lang) : '';
    if (acc.isActive) return ageStr ? (labels.activeUse + ' · ' + ageStr) : labels.activeUse;
    if (opts && opts.directQueryEnabled === false) {
      if (ageStr) {
        var tpl = (labels && labels.backupLastRecordTag) || '{age} · 切换到该账号后更新';
        return String(tpl).replace('{age}', ageStr);
      }
      return (labels && labels.backupLastRecordNoData) || '切换到该账号后更新';
    }
    if (ageTs > 0) {
      try {
        var d = new Date(ageTs);
        var y = d.getFullYear();
        var mo = String(d.getMonth() + 1).padStart(2, '0');
        var da = String(d.getDate()).padStart(2, '0');
        var hh = String(d.getHours()).padStart(2, '0');
        var mm = String(d.getMinutes()).padStart(2, '0');
        var absStr = y + '/' + mo + '/' + da + ' ' + hh + ':' + mm;
        return ageStr ? (absStr + ' · ' + ageStr) : absStr;
      } catch { }
    }
    if (Number.isFinite(Number(acc.lastUsedAtMs)) && Number(acc.lastUsedAtMs) > 0) {
      try {
        var du = new Date(Number(acc.lastUsedAtMs));
        var yu = du.getFullYear();
        var mou = String(du.getMonth() + 1).padStart(2, '0');
        var dau = String(du.getDate()).padStart(2, '0');
        var hhu = String(du.getHours()).padStart(2, '0');
        var mmu = String(du.getMinutes()).padStart(2, '0');
        return yu + '/' + mou + '/' + dau + ' ' + hhu + ':' + mmu;
      } catch { }
    }
    return '—';
  }

  function resolvePlanBadgeMeta(acc, labels) {
    var code = String(acc?.tierCode || '').trim().toUpperCase();
    var raw = String(acc?.planLabel || acc?.tierName || acc?.tierId || '').trim();
    var low = raw.toLowerCase();
    if (code === 'ULTRA' || low.includes('ultra')) return { key: 'ultra', badgeText: 'ULTRA', pillText: 'Google AI Ultra', cls: 'is-ultra' };
    if (code === 'PRO' || low.includes('pro')) return { key: 'pro', badgeText: 'PRO', pillText: 'Google AI Pro', cls: 'is-pro' };
    if (code === 'PLUS' || low.includes('plus')) return { key: 'plus', badgeText: 'PLUS', pillText: 'Google AI Plus', cls: 'is-pro' };
    if (code === 'FREE' || low.includes('free') || low.includes('standard') || low.includes('免费') || low.includes('免費')) {
      return { key: 'free', badgeText: 'FREE', pillText: 'Free', cls: 'is-free' };
    }
    if (!raw || raw === '未知' || /^unknown$/i.test(raw)) {
      return { key: 'unknown', badgeText: labels.planUnknown, pillText: labels.planUnknown, cls: 'is-free' };
    }
    return { key: raw.toLowerCase(), badgeText: raw, pillText: raw, cls: '' };
  }

  function resolvePlanFilterKey(acc) {
    return resolvePlanBadgeMeta(acc, { planUnknown: 'unknown' }).key;
  }

  function resolvePlanDisplayName(key, labels) {
    if (key === 'all') return labels.filterAll;
    if (key === 'ultra') return 'Ultra';
    if (key === 'pro') return 'Pro';
    if (key === 'plus') return 'Plus';
    if (key === 'free') return 'Free';
    if (key === 'unknown') return labels.planUnknown;
    return key;
  }

  function formatHumanPoolTitle(poolKey, poolTitle) {
    var pk = String(poolKey || '').trim().toLowerCase();
    var pt = String(poolTitle || '').trim();
    if (pk === 'shared_gemini_main' || pk === 'gemini_generic_main') return 'Gemini';
    if (pk === 'shared_3p_pool' || pk === 'claude_gpt_pool') return 'Claude / GPT';
    if (pk === 'shared_gemini_argon') return 'Gemini 4 Argon';
    if (pk === 'shared_gemini_carbon') return 'Gemini 4 Carbon';
    if (pt && !/^shared_|^group_|_main$|_pool$/i.test(pt)) return pt;
    if (pk.includes('argon')) return 'Gemini 4 Argon';
    if (pk.includes('carbon')) return 'Gemini 4 Carbon';
    if (pk.includes('claude') || pk.includes('3p') || pk.includes('gpt')) return 'Claude / GPT';
    if (pk.includes('gemini')) return 'Gemini';
    return 'Model Pool';
  }

  function formatPoolCountdown(resetTimeIso) {
    if (!resetTimeIso) return '';
    var ms = Date.parse(resetTimeIso);
    if (!Number.isFinite(ms)) return '';
    var diff = ms - Date.now();
    if (diff <= 0) return '';
    var totalMin = Math.floor(diff / 60000);
    var days = Math.floor(totalMin / 1440);
    var hrs = Math.floor((totalMin % 1440) / 60);
    var mins = totalMin % 60;
    if (days > 0) return days + 'd ' + hrs + 'h';
    if (hrs > 0) return hrs + 'h ' + mins + 'm';
    return Math.max(1, mins) + 'm';
  }

  function isCountdownSoon(resetTimeIso) {
    if (!resetTimeIso) return false;
    var ms = Date.parse(resetTimeIso);
    if (!Number.isFinite(ms)) return false;
    var diff = ms - Date.now();
    return diff > 0 && diff <= 2 * 3600 * 1000;
  }

  function resolveQuotaTone(pct, hasVal) {
    if (!hasVal || pct === null || pct === undefined || !Number.isFinite(Number(pct))) return 'muted';
    if (pct <= 15) return 'danger';
    if (pct <= 40) return 'warn';
    return 'ok';
  }

  /**
   * 提取单个账号的标准 2 列紧凑配额胶囊列表：
   * - 第 1 行左：Gemini 5H，第 1 行右：Claude / GPT 5H
   * - 第 2 行左：Gemini 周配额，第 2 行右：Claude / GPT 周配额
   * - 第 3 行通栏：独立高阶池（如 Gemini 4 Argon / Carbon 等）
   */
  function buildAccountQuotaBarsSpec(acc, labels, barOpts) {
    var pools = Array.isArray(acc?.quotaSnapshot?.pools) ? acc.quotaSnapshot.pools.filter(Boolean) : [];
    if (!pools.length) return [];
    var bOpts = barOpts || {};
    var nowMs = Number.isFinite(Number(bOpts.nowMs)) ? Number(bOpts.nowMs) : Date.now();
    // 无论是否开启直查，只要备用账号的重置时间（或记录时间+窗口长度）已过，就展示「≈ 已重置」；
    // 开启直查且成功拉回新数据时，新记录的重置时间在未来，自然会展示最新读数。
    var assumeBackupReset = Boolean(!acc?.isActive);

    var findPool = function (key) {
      return pools.find(function (p) { return p && p.poolKey === key; }) || null;
    };
    var isIncompleteBucket = function (b) {
      if (!b || typeof b !== 'object') return false;
      var wk = String(b.windowKey || '').toLowerCase();
      var src = String(b.fractionSource || '').toLowerCase();
      return wk === 'quota' || src === 'client_config' || Boolean(b.isIncompleteSource);
    };
    var pickBucket = function (pool, targetWin) {
      if (!pool) return null;
      var bkts = Array.isArray(pool.buckets) ? pool.buckets.filter(Boolean) : [];
      var hit = bkts.find(function (b) {
        if (isIncompleteBucket(b)) return false;
        var wk = String(b.windowKey || '').toLowerCase();
        var ws = String(b.windowShort || '').toLowerCase();
        var bid = String(b.bucketId || '').toLowerCase();
        if (targetWin === '5h') return wk === '5h' || ws === '5h' || bid.includes('5h') || bid.includes('hour');
        return wk === 'weekly' || ws === '7d' || bid.includes('week') || bid.includes('7d');
      }) || null;
      return hit;
    };
    var pickIncompleteBucket = function (pool) {
      if (!pool || pool.noPermission) return null;
      var bkts = Array.isArray(pool.buckets) ? pool.buckets.filter(Boolean) : [];
      var inc = bkts.find(isIncompleteBucket) || null;
      if (inc) return inc;
      if (pool.sourceType === 'model_configs_only' && bkts.length > 0) return bkts[0];
      return null;
    };
    var resolveWindowDurationMs = function (winHint, bucket, isDedicatedWeekly) {
      var h = String(winHint || '').toLowerCase();
      var wk = String(bucket?.windowKey || '').toLowerCase();
      var ws = String(bucket?.windowShort || '').toLowerCase();
      var bid = String(bucket?.bucketId || '').toLowerCase();
      if (wk === '5h' || ws === '5h' || h === '5h' || h.endsWith(':5h') || bid.includes('5h') || bid.includes('hour')) {
        return 5 * 3600 * 1000;
      }
      if (wk === 'weekly' || wk === '7d' || ws === '7d' || h === 'weekly' || h === '7d' || h.endsWith(':7d') || bid.includes('week') || bid.includes('7d') || isDedicatedWeekly) {
        return 7 * 24 * 3600 * 1000;
      }
      return 0;
    };
    var makeBar = function (barKey, labelText, bucket, pool, extraOpts) {
      var opts = extraOpts || {};
      var isInc = Boolean(opts.isIncomplete || isIncompleteBucket(bucket));
      var frac = bucket ? bucket.remainingFraction : (opts.allowPoolFallback ? pool?.remainingFraction : null);
      var hasVal = frac !== null && frac !== undefined && Number.isFinite(Number(frac)) && !pool?.noPermission;
      var pct = hasVal ? Math.max(0, Math.min(100, Math.round(Number(frac) * 100))) : null;
      var resetIso = (bucket && (bucket.resetTimeIso || bucket.resetTime)) || (opts.allowPoolFallback ? (pool?.resetTimeIso || pool?.resetTime) : null) || null;
      var rawResetAt = (bucket && bucket.resetAtMs !== null && bucket.resetAtMs !== undefined && bucket.resetAtMs !== '')
        ? Number(bucket.resetAtMs)
        : NaN;
      var resetAtMs = (Number.isFinite(rawResetAt) && rawResetAt > 0)
        ? rawResetAt
        : (resetIso ? Date.parse(resetIso) : NaN);
      var recCandidates = [bucket?.fetchedAtMs, acc?.lastQuotaUpdatedAtMs, acc?.quotaSnapshot?.fetchedAtMs];
      var recordedAtMs = NaN;
      for (var ri = 0; ri < recCandidates.length; ri++) {
        var rNum = Number(recCandidates[ri]);
        if (Number.isFinite(rNum) && rNum > 0) { recordedAtMs = rNum; break; }
      }
      var winDurMs = resolveWindowDurationMs(opts.windowKey || barKey, bucket, Boolean(opts.isDedicatedWeekly));
      var resetPassedByWindow = Boolean(
        !Number.isFinite(resetAtMs)
        && Number.isFinite(recordedAtMs)
        && winDurMs > 0
        && (recordedAtMs + winDurMs) <= nowMs
      );
      var resetPassed = Boolean(
        !isInc
        && !pool?.noPermission
        && (bucket?.isResetPassed || bucket?.resetPassed || (Number.isFinite(resetAtMs) && resetAtMs <= nowMs) || resetPassedByWindow)
      );
      var assumedReset = Boolean(assumeBackupReset && resetPassed);
      if (assumedReset) {
        hasVal = true;
        pct = 100;
      }
      return {
        barKey: barKey,
        label: labelText,
        pct: pct,
        hasVal: hasVal,
        assumedReset: assumedReset,
        displayText: assumedReset ? (labels.backupAssumedReset || '≈ 已重置') : null,
        tone: assumedReset ? 'ok' : (isInc ? 'muted' : resolveQuotaTone(pct, hasVal)),
        resetIso: resetIso,
        countdownText: assumedReset ? '' : formatPoolCountdown(resetIso),
        isSoon: (isInc || assumedReset) ? false : isCountdownSoon(resetIso),
        dotKind: isInc ? 'muted' : (opts.dotKind || 'gemini'),
        fullRow: Boolean(opts.fullRow),
        isArgon: Boolean(opts.isArgon),
        isIncomplete: isInc
      };
    };

    var gemPool = findPool('shared_gemini_main');
    var p3Pool = findPool('shared_3p_pool');
    var gem5h = pickBucket(gemPool, '5h');
    var gem7d = pickBucket(gemPool, 'weekly');
    var gemInc = (!gem5h && !gem7d) ? pickIncompleteBucket(gemPool) : null;
    var p35h = pickBucket(p3Pool, '5h');
    var p37d = pickBucket(p3Pool, 'weekly');
    var p3Inc = (!p35h && !p37d) ? pickIncompleteBucket(p3Pool) : null;
    var incompleteLabel = labels.quotaIncompleteLabel || '额度（来源不完整）';

    var bars = [];
    // 行 1：5H 并排（若双池都无真实 5H 例如 Free 账号或来源不完整则不伪造 5H 条）
    var hasAny5h = Boolean(gem5h || p35h);
    if (hasAny5h) {
      if (gem5h) {
        bars.push(makeBar('gemini:5h', labels.poolGemini5h || 'Gemini 5H', gem5h, gemPool, { dotKind: 'gemini' }));
      }
      if (p35h) {
        bars.push(makeBar('3p:5h', labels.poolClaude5h || 'Claude / GPT 5H', p35h, p3Pool, { dotKind: '3p' }));
      }
    }

    // 行 2：周配额并排（不要将 windowKey = "quota" 等来源不完整 bucket 误标成周配额）
    if (gem7d) {
      bars.push(makeBar('gemini:7d', labels.poolGeminiWeekly || 'Gemini 周配额', gem7d, gemPool, { dotKind: 'gemini' }));
    } else if (gemInc || (gemPool && !gem5h && !gemPool.noPermission && gemPool.remainingFraction !== null && gemPool.remainingFraction !== undefined)) {
      bars.push(makeBar('gemini:incomplete', incompleteLabel, gemInc, gemPool, { dotKind: 'muted', isIncomplete: true, allowPoolFallback: true }));
    }
    if (p37d) {
      bars.push(makeBar('3p:7d', labels.poolClaudeWeekly || 'Claude / GPT 周配额', p37d, p3Pool, { dotKind: '3p' }));
    } else if (p3Inc || (p3Pool && !p35h && !p3Pool.noPermission && p3Pool.remainingFraction !== null && p3Pool.remainingFraction !== undefined)) {
      bars.push(makeBar('3p:incomplete', incompleteLabel, p3Inc, p3Pool, { dotKind: 'muted', isIncomplete: true, allowPoolFallback: true }));
    }

    // 行 3+：独立高阶池（如 Argon / Carbon 等）单独通栏展示
    for (var i = 0; i < pools.length; i++) {
      var pl = pools[i];
      if (!pl || pl.poolKey === 'shared_gemini_main' || pl.poolKey === 'shared_3p_pool') continue;
      if (pl.noPermission) continue;
      var isArgon = pl.poolKey === 'shared_gemini_argon' || String(pl.title || '').toLowerCase().includes('argon');
      var isCarbon = pl.poolKey === 'shared_gemini_carbon' || String(pl.title || '').toLowerCase().includes('carbon');
      var bkt7d = pickBucket(pl, 'weekly') || pickBucket(pl, '5h') || null;
      var bktInc = !bkt7d ? pickIncompleteBucket(pl) : null;
      var bktPick = bkt7d || bktInc || (Array.isArray(pl.buckets) && pl.buckets[0]) || null;
      var hasAnyVal = (bktPick && bktPick.remainingFraction !== null && bktPick.remainingFraction !== undefined)
        || (pl.remainingFraction !== null && pl.remainingFraction !== undefined);
      if (!hasAnyVal) continue;
      var isDedicatedIncomplete = Boolean(!bkt7d && (bktInc || isIncompleteBucket(bktPick)));
      var lbl = isDedicatedIncomplete
        ? incompleteLabel
        : (isArgon
          ? (labels.poolArgonWeekly || 'Gemini 4 Argon 周配额')
          : (isCarbon ? (labels.poolCarbonWeekly || 'Gemini 4 Carbon 周配额') : (formatHumanPoolTitle(pl.poolKey, pl.title) + ' ' + (labels.weeklyShort || '周配额'))));
      bars.push(makeBar(pl.poolKey + (isDedicatedIncomplete ? ':incomplete' : ':dedicated'), lbl, bktPick, pl, {
        dotKind: isDedicatedIncomplete ? 'muted' : (isArgon ? 'argon' : 'gemini'),
        fullRow: true,
        isArgon: isArgon && !isDedicatedIncomplete,
        isIncomplete: isDedicatedIncomplete,
        isDedicatedWeekly: !isDedicatedIncomplete,
        allowPoolFallback: true
      }));
    }

    return bars;
  }

  function createIconSvg(doc, kind) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = doc.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', kind === 'clock' ? '10' : '13');
    svg.setAttribute('height', kind === 'clock' ? '10' : '13');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.55');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    var addPath = function (d) {
      var p = doc.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    };
    var addCircle = function (cx, cy, r) {
      var c = doc.createElementNS(NS, 'circle');
      c.setAttribute('cx', String(cx));
      c.setAttribute('cy', String(cy));
      c.setAttribute('r', String(r));
      svg.appendChild(c);
    };
    if (kind === 'refresh') {
      addPath('M13.5 8a5.5 5.5 0 1 1-1.45-3.72');
      addPath('M13.5 2.8v2.7h-2.7');
    } else if (kind === 'switch') {
      addPath('M3 5.5h9.5');
      addPath('M9.8 2.8 12.5 5.5 9.8 8.2');
      addPath('M13 10.5H3.5');
      addPath('M6.2 7.8 3.5 10.5 6.2 13.2');
    } else if (kind === 'check') {
      addPath('M3.2 8.2 6.4 11.4 12.8 4.8');
    } else if (kind === 'detail') {
      addCircle(8, 8, 5.8);
      addPath('M8 7.2v3.6');
      addPath('M8 4.9h.01');
    } else if (kind === 'remove') {
      addPath('M3.2 4.4h9.6');
      addPath('M6 4.4V3.2h4v1.2');
      addPath('M4.6 4.4l.6 8.2a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.6-8.2');
    } else if (kind === 'support') {
      addCircle(8, 8, 5.8);
      addPath('M6.4 6.2a1.7 1.7 0 0 1 3.2.8c0 1.1-1.6 1.4-1.6 2.4');
      addPath('M8 11.6h.01');
    } else if (kind === 'clock') {
      addCircle(8, 8, 6);
      addPath('M8 4.8V8l2.2 1.4');
    } else if (kind === 'eye') {
      addPath('M1.6 8s2.4-4 6.4-4 6.4 4 6.4 4-2.4 4-6.4 4-6.4-4-6.4-4Z');
      addCircle(8, 8, 1.9);
    } else if (kind === 'eye-off') {
      addPath('M2.2 2.2l11.6 11.6');
      addPath('M6.6 4.2A6.6 6.6 0 0 1 8 4c4 0 6.4 4 6.4 4a11.3 11.3 0 0 1-2.1 2.5');
      addPath('M9.7 11.7A6.8 6.8 0 0 1 8 12c-4 0-6.4-4-6.4-4a11.5 11.5 0 0 1 2.7-3');
    }
    return svg;
  }

  // =========================================================================
  // 动效 2：配额刷新进度条「先归零 → 纯空换气 → 从零同频充能」状态机
  // =========================================================================
  function cancelMotionTimers(motion) {
    if (!motion) return;
    if (motion.rafId) {
      try { cancelAnimationFrame(motion.rafId); } catch { }
      motion.rafId = 0;
    }
    if (motion.timerId) {
      clearTimeout(motion.timerId);
      motion.timerId = null;
    }
  }

  function findRowElementByEmail(root, email) {
    if (!root || !email) return null;
    var norm = String(email).trim().toLowerCase();
    var container = byId(root, 'ag-ac-root');
    if (!container || typeof container.querySelectorAll !== 'function') return null;
    var rows = container.querySelectorAll('.ag-ac-item[data-account-email]');
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].getAttribute('data-account-email') || '').toLowerCase() === norm) {
        return rows[i];
      }
    }
    return null;
  }

  function setBarVisualState(barEl, pctNum, tone, hasVal, labelFallback) {
    if (!barEl) return;
    var fill = barEl.querySelector('.ag-ac-pool-fill');
    var pctEl = barEl.querySelector('.ag-ac-pool-pct');
    var safePct = hasVal ? Math.max(0, Math.min(100, pctNum)) : 0;
    if (fill) {
      fill.setAttribute('data-tone', hasVal ? tone : 'muted');
      fill.style.width = safePct + '%';
    }
    if (pctEl) {
      pctEl.setAttribute('data-tone', hasVal ? tone : 'muted');
      pctEl.textContent = hasVal ? (Math.round(safePct) + '%') : (labelFallback || '未知');
    }
    barEl.classList.toggle('is-exhausted', Boolean(hasVal && Math.round(safePct) === 0));
  }

  function beginAccountQuotaRefreshMotion(root, email) {
    var container = byId(root, 'ag-ac-root');
    if (!container || !email) return null;
    var localState = container._agAcLocalState;
    if (!localState) return null;
    var norm = String(email).trim().toLowerCase();
    if (!norm) return null;

    var prevMotion = localState.refreshMotions.get(norm);
    if (prevMotion) cancelMotionTimers(prevMotion);

    localState.refreshingEmails.add(norm);
    var reduced = prefersReducedMotionSafe(container);
    var rowEl = findRowElementByEmail(root, norm);
    var rfBtn = rowEl ? rowEl.querySelector('[data-ac-op="refresh"]') : null;
    if (rfBtn) {
      rfBtn.classList.add('is-spinning');
      rfBtn.disabled = true;
    }
    var topBtn = byId(root, 'ag-ac-btn-refresh');
    if (topBtn && localState.lastData?.activeAccount && String(localState.lastData.activeAccount.email || '').toLowerCase() === norm) {
      topBtn.classList.add('is-spinning');
    }

    var prevSnapshots = new Map();
    var barNodes = rowEl ? Array.from(rowEl.querySelectorAll('.ag-ac-pool-capsule[data-bar-key]')) : [];
    for (var i = 0; i < barNodes.length; i++) {
      var bn = barNodes[i];
      var bk = bn.getAttribute('data-bar-key');
      var curPctAttr = bn.getAttribute('data-bar-pct');
      var hasVal = curPctAttr !== null && curPctAttr !== '' && Number.isFinite(Number(curPctAttr));
      var curPct = hasVal ? Number(curPctAttr) : 0;
      var curTone = bn.getAttribute('data-bar-tone') || 'ok';
      prevSnapshots.set(bk, { pct: curPct, tone: curTone, hasVal: hasVal });
    }

    var motion = {
      seq: ((prevMotion && prevMotion.seq) || 0) + 1,
      email: norm,
      phase: reduced ? 'waiting' : 'draining',
      reduced: reduced,
      startedAtMs: Date.now(),
      drainDurationMs: reduced ? 0 : 180,
      pauseDurationMs: reduced ? 0 : 50,
      chargeDurationMs: reduced ? 0 : 420,
      drainDoneAtMs: reduced ? Date.now() : (Date.now() + 180),
      rafId: 0,
      timerId: null,
      prevSnapshots: prevSnapshots,
      pendingResult: null
    };
    localState.refreshMotions.set(norm, motion);

    if (reduced || !barNodes.length) {
      for (var r = 0; r < barNodes.length; r++) {
        barNodes[r].classList.add('is-recharging-wait');
      }
      return motion;
    }

    // 阶段 1：退潮归零（180ms 真实回落到 0%，露出 100% 纯净空槽，右侧百分比同频回落）
    var win = container.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    var rafFn = (win && typeof win.requestAnimationFrame === 'function') ? win.requestAnimationFrame.bind(win) : (fn) => setTimeout(() => fn(Date.now()), 16);
    var startTs = Date.now();
    var stepDrain = function () {
      if (localState.refreshMotions.get(norm) !== motion) return;
      var elapsed = Date.now() - startTs;
      var progress = Math.max(0, Math.min(1, elapsed / motion.drainDurationMs));
      // easeInCubic 利落退潮
      var eased = 1 - Math.pow(1 - progress, 2);
      var curRow = findRowElementByEmail(root, norm);
      var curBars = curRow ? Array.from(curRow.querySelectorAll('.ag-ac-pool-capsule[data-bar-key]')) : [];
      for (var j = 0; j < curBars.length; j++) {
        var bNode = curBars[j];
        var key = bNode.getAttribute('data-bar-key');
        var snap = prevSnapshots.get(key);
        if (!snap || !snap.hasVal) continue;
        var val = snap.pct * (1 - eased);
        setBarVisualState(bNode, val, snap.tone, true);
      }
      if (progress < 1) {
        motion.rafId = rafFn(stepDrain);
      } else {
        motion.rafId = 0;
        motion.phase = 'waiting';
        motion.drainDoneAtMs = Date.now();
        for (var k = 0; k < curBars.length; k++) {
          var bn2 = curBars[k];
          var snap2 = prevSnapshots.get(bn2.getAttribute('data-bar-key'));
          if (snap2 && snap2.hasVal) {
            setBarVisualState(bn2, 0, snap2.tone, true);
            bn2.classList.remove('is-exhausted');
          }
          bn2.classList.add('is-recharging-wait');
        }
        if (motion.pendingResult) {
          var resPayload = motion.pendingResult;
          motion.pendingResult = null;
          runChargeFromZero(root, localState, motion, resPayload);
        }
      }
    };
    motion.rafId = rafFn(stepDrain);
    return motion;
  }

  function runChargeFromZero(root, localState, motion, resultPayload) {
    var norm = motion.email;
    if (localState.refreshMotions.get(norm) !== motion) return;

    var container = byId(root, 'ag-ac-root');
    var ok = Boolean(resultPayload && resultPayload.ok);
    var nextData = (resultPayload && resultPayload.data) || localState.lastData;

    // 停转按钮并移除空槽呼吸，但保留 50ms 纯空换气再开始从 0% 上升
    var startCharge = function () {
      if (localState.refreshMotions.get(norm) !== motion) return;
      motion.phase = 'charging';

      // 先以最新真实数据重绘该行（但条宽初态强制锁在 0%），确保新增的池（如 Argon）与最新倒计时立即就位
      localState.refreshingEmails.delete(norm);
      if (nextData) {
        localState.lastData = nextData;
        renderHostAccountsPage(root, nextData, { forceRowEmail: norm, lockZeroForEmail: norm });
      }

      var curRow = findRowElementByEmail(root, norm);
      var curBars = curRow ? Array.from(curRow.querySelectorAll('.ag-ac-pool-capsule[data-bar-key]')) : [];
      var targets = [];
      for (var i = 0; i < curBars.length; i++) {
        var bNode = curBars[i];
        bNode.classList.remove('is-recharging-wait');
        var bk = bNode.getAttribute('data-bar-key');
        var prevSnap = motion.prevSnapshots.get(bk);
        if (!ok && prevSnap && prevSnap.hasVal) {
          targets.push({ node: bNode, targetPct: prevSnap.pct, tone: prevSnap.tone, hasVal: true });
        } else {
          var pctAttr = bNode.getAttribute('data-bar-pct');
          var hasV = pctAttr !== null && pctAttr !== '' && Number.isFinite(Number(pctAttr));
          var tPct = hasV ? Math.max(0, Math.min(100, Number(pctAttr))) : 0;
          var tTone = bNode.getAttribute('data-bar-tone') || resolveQuotaTone(tPct, hasV);
          targets.push({ node: bNode, targetPct: tPct, tone: tTone, hasVal: hasV });
        }
      }

      if (motion.reduced || !targets.length) {
        for (var m = 0; m < targets.length; m++) {
          setBarVisualState(targets[m].node, targets[m].targetPct, targets[m].tone, targets[m].hasVal);
        }
        finishMotionCleanup(root, localState, motion);
        return;
      }

      var win = container && container.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
      var rafFn = (win && typeof win.requestAnimationFrame === 'function') ? win.requestAnimationFrame.bind(win) : (fn) => setTimeout(() => fn(Date.now()), 16);
      var chargeStartTs = Date.now();
      var stepCharge = function () {
        if (localState.refreshMotions.get(norm) !== motion) return;
        var elapsed = Date.now() - chargeStartTs;
        var progress = Math.max(0, Math.min(1, elapsed / motion.chargeDurationMs));
        var eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
        for (var tIdx = 0; tIdx < targets.length; tIdx++) {
          var item = targets[tIdx];
          if (!item.hasVal) continue;
          // 目标为 0% 时保持纯净空槽不回升
          var val = item.targetPct <= 0 ? 0 : (item.targetPct * eased);
          setBarVisualState(item.node, val, item.tone, true);
        }
        if (progress < 1) {
          motion.rafId = rafFn(stepCharge);
        } else {
          motion.rafId = 0;
          for (var fIdx = 0; fIdx < targets.length; fIdx++) {
            var fin = targets[fIdx];
            setBarVisualState(fin.node, fin.targetPct, fin.tone, fin.hasVal);
          }
          finishMotionCleanup(root, localState, motion);
        }
      };
      motion.rafId = rafFn(stepCharge);
    };

    if (motion.pauseDurationMs > 0) {
      motion.phase = 'pausing';
      motion.timerId = setTimeout(function () {
        motion.timerId = null;
        startCharge();
      }, motion.pauseDurationMs);
    } else {
      startCharge();
    }
  }

  function finishMotionCleanup(root, localState, motion) {
    var norm = motion.email;
    cancelMotionTimers(motion);
    if (localState.refreshMotions.get(norm) === motion) {
      localState.refreshMotions.delete(norm);
    }
    localState.refreshingEmails.delete(norm);
    var topBtn = byId(root, 'ag-ac-btn-refresh');
    if (topBtn && localState.refreshingEmails.size === 0) {
      topBtn.classList.remove('is-spinning');
    }
    var curRow = findRowElementByEmail(root, norm);
    var rfBtn = curRow ? curRow.querySelector('[data-ac-op="refresh"]') : null;
    if (rfBtn) {
      rfBtn.classList.remove('is-spinning');
      rfBtn.disabled = false;
    }
    if (localState.lastData) {
      renderHostAccountsPage(root, localState.lastData);
    }
  }

  function completeAccountQuotaRefreshMotion(root, email, resultPayload) {
    var container = byId(root, 'ag-ac-root');
    if (!container || !email) return false;
    var localState = container._agAcLocalState;
    if (!localState) return false;
    var norm = String(email).trim().toLowerCase();
    var motion = localState.refreshMotions.get(norm);
    if (!motion) {
      localState.refreshingEmails.delete(norm);
      if (resultPayload && resultPayload.data) {
        renderHostAccountsPage(root, resultPayload.data);
      }
      return false;
    }
    if (motion.phase === 'draining') {
      motion.pendingResult = resultPayload || { ok: true };
      return true;
    }
    runChargeFromZero(root, localState, motion, resultPayload || { ok: true });
    return true;
  }

  function initHostAccountsPage(root, callbacks) {
    var container = byId(root, 'ag-ac-root');
    if (!container || container.dataset?.agAcBound === '1') return;
    if (container.dataset) container.dataset.agAcBound = '1';

    var cbs = callbacks || {};
    var localState = createAccountsUiLocalState();
    container._agAcLocalState = localState;
    container._agAcCallbacks = cbs;

    var searchEl = byId(root, 'ag-ac-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        localState.searchQuery = String(searchEl.value || '').trim();
        localState.page = 1;
        if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
      });
    }

    var viewToggle = byId(root, 'ag-ac-view-toggle');
    if (viewToggle) {
      viewToggle.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-ac-view]') : null;
        if (!btn) return;
        var nextView = btn.getAttribute('data-ac-view') === 'cards' ? 'cards' : 'list';
        if (nextView === localState.viewMode) return;
        localState.viewMode = nextView;
        if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
      });
    }

    var hideEmailBtn = byId(root, 'ag-ac-btn-hide-email');
    if (hideEmailBtn) {
      hideEmailBtn.addEventListener('click', function () {
        if (typeof cbs.onAction === 'function') {
          cbs.onAction('toggleHideEmail', null);
        }
      });
    }

    var filtersEl = byId(root, 'ag-ac-plan-filters');
    if (filtersEl) {
      filtersEl.addEventListener('click', function (e) {
        var sortBtn = e.target && e.target.closest ? e.target.closest('[data-ac-sort]') : null;
        if (sortBtn) {
          localState.sortByHighQuota = !localState.sortByHighQuota;
          localState.page = 1;
          var lbls = localState.lastData?.labels || {};
          showToast(root, localState.sortByHighQuota ? (lbls.sortHighQuotaOn || '已按最高剩余额度优先排序') : (lbls.sortHighQuotaOff || '已恢复默认排序'));
          if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true, forceFilters: true });
          return;
        }
        var btn = e.target && e.target.closest ? e.target.closest('[data-ac-plan-filter]') : null;
        if (!btn) return;
        localState.planFilter = btn.getAttribute('data-ac-plan-filter') || 'all';
        localState.page = 1;
        if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true, forceFilters: true });
      });
    }

    var prevBtn = byId(root, 'ag-ac-page-prev');
    var nextBtn = byId(root, 'ag-ac-page-next');
    if (prevBtn) {
      prevBtn.addEventListener('click', function () {
        if (localState.page > 1) {
          localState.page -= 1;
          if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        localState.page += 1;
        if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
      });
    }

    // 交互锁 + 全量稳定事件委托：防止后台轮询/状态推送在点击 mousedown->mouseup 间隙摧毁 DOM 造成死按钮
    var rowsBox = byId(root, 'ag-ac-rows');
    if (rowsBox) {
      var lockPointerWindow = function () {
        localState.pointerLockUntil = Date.now() + 320;
      };
      var releasePointerWindow = function () {
        localState.pointerLockUntil = Date.now() + 120;
        if (localState.deferredData && !localState.deferredRenderTimer) {
          localState.deferredRenderTimer = setTimeout(function () {
            localState.deferredRenderTimer = null;
            var d = localState.deferredData;
            localState.deferredData = null;
            if (d) renderHostAccountsPage(root, d);
          }, 140);
        }
      };
      rowsBox.addEventListener('pointerdown', lockPointerWindow);
      rowsBox.addEventListener('mousedown', lockPointerWindow);
      rowsBox.addEventListener('pointerup', releasePointerWindow);
      rowsBox.addEventListener('mouseup', releasePointerWindow);
      rowsBox.addEventListener('pointercancel', releasePointerWindow);

      rowsBox.addEventListener('click', function (e) {
        var target = e.target;
        if (!target || typeof target.closest !== 'function') return;
        var itemEl = target.closest('.ag-ac-item[data-account-id]');
        var stableId = itemEl ? itemEl.getAttribute('data-account-id') : '';
        var acc = stableId ? localState.itemMap.get(stableId) : null;
        var labels = (localState.lastData && localState.lastData.labels) || {};
        var busy = Boolean(localState.lastData && localState.lastData.busy);

        // 1. 行内确认条：取消
        var cancelBtn = target.closest('[data-ac-confirm-cancel]');
        if (cancelBtn) {
          localState.pendingConfirm = null;
          if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
          return;
        }
        // 2. 行内确认条：确认移除
        var goBtn = target.closest('[data-ac-confirm-go]');
        if (goBtn) {
          var pc = localState.pendingConfirm;
          localState.pendingConfirm = null;
          if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
          if (pc && typeof cbs.onAction === 'function') {
            cbs.onAction('removeAccountConfirm', { email: pc.email, isActive: Boolean(pc.isActive), account: acc });
          }
          return;
        }
        if (!acc) return;

        // 3. 点击邮箱：复制完整邮箱并给即时 toast 反馈（若开启了全局隐藏邮箱则同时临时展开/折叠该行）
        var emailBtn = target.closest('[data-ac-email-btn]');
        if (emailBtn) {
          var fullEmail = String(acc.email || '').trim();
          var globalHidden = Boolean(localState.lastData && localState.lastData.hideEmail);
          if (globalHidden) {
            if (localState.revealedEmailIds.has(stableId)) localState.revealedEmailIds.delete(stableId);
            else localState.revealedEmailIds.add(stableId);
            if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
          }
          if (fullEmail) {
            try { navigator?.clipboard?.writeText?.(fullEmail); } catch { }
            showToast(root, (labels.emailCopied || '已复制邮箱') + ' · ' + fullEmail);
          }
          return;
        }

        // 4. 操作按钮组（刷新 / 切号 / 移除 / 核验 / 支持）
        var opBtn = target.closest('[data-ac-op]');
        if (!opBtn) return;
        var op = opBtn.getAttribute('data-ac-op');
        if (op === 'dismissError') {
          if (typeof cbs.onAction === 'function') cbs.onAction('dismissAccountError', { email: acc.email });
          return;
        }
        if (op === 'support') {
          if (typeof cbs.onAction === 'function') {
            cbs.onAction('openSupport', { url: acc.supportUrl || 'https://antigravity.google/support', email: acc.email });
          }
          showToast(root, labels.supportBtn || '官方支持');
          return;
        }
        if (op === 'verify') {
          if (busy) {
            showToast(root, labels.busyBlocked || '已有账号操作进行中，请稍候');
            return;
          }
          if (typeof cbs.onAction === 'function') cbs.onAction('verifyAccount', { email: acc.email });
          return;
        }
        if (op === 'refresh') {
          var directQueryOn = Boolean(localState.lastData && localState.lastData.directBackupAccountQuotaQueryEnabled);
          if (!acc.isActive && !directQueryOn) {
            showToast(root, labels.backupRefreshNeedDirect || '需要开启「允许插件直接请求 Google 接口（有封号风险）」，或者切换到该账号');
            return;
          }
          var canRefresh = Boolean(acc.isActive || acc.hasRefreshToken);
          if (!canRefresh) {
            showToast(root, labels.noRefreshCredHint || '缺少可刷新凭据，请先重新授权或导入');
            return;
          }
          if (busy && !localState.refreshingEmails.has(String(acc.email || '').toLowerCase())) {
            showToast(root, labels.busyBlocked || '已有账号操作进行中，请稍候');
            return;
          }
          if (typeof cbs.onAction === 'function') {
            cbs.onAction('refreshAccount', { email: acc.email, isActive: Boolean(acc.isActive), hasRefreshToken: Boolean(acc.hasRefreshToken) });
          }
          return;
        }
        if (op === 'switch') {
          if (acc.isActive) {
            showToast(root, labels.alreadyActive || '该账号已是当前生效账号');
            return;
          }
          if (acc.suspended) {
            showToast(root, labels.suspendedSwitchBlocked || '该账号已标为服务停用');
            return;
          }
          if (busy) {
            showToast(root, labels.busyBlocked || '已有账号操作进行中，请稍候');
            return;
          }
          if (typeof cbs.onAction === 'function') {
            cbs.onAction('switchAccount', { email: acc.email, account: acc });
          }
          return;
        }
        if (op === 'toggleQuickHide') {
          if (busy) {
            showToast(root, labels.busyBlocked || '已有账号操作进行中，请稍候');
            return;
          }
          if (typeof cbs.onAction === 'function') {
            cbs.onAction('toggleQuickHide', { email: acc.email, hidden: !Boolean(acc.hiddenInQuickSwitch) });
          }
          return;
        }
        if (op === 'remove') {
          if (busy) {
            showToast(root, labels.busyBlocked || '已有账号操作进行中，请稍候');
            return;
          }
          var hideEmail = Boolean(localState.lastData && localState.lastData.hideEmail);
          localState.pendingConfirm = {
            type: 'remove',
            email: acc.email,
            displayEmail: hideEmail ? (acc.maskedEmail || acc.email) : (acc.email || acc.maskedEmail),
            stableId: stableId,
            isActive: Boolean(acc.isActive)
          };
          if (localState.lastData) renderHostAccountsPage(root, localState.lastData, { forceRows: true });
        }
      });
    }

    var ownerDoc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    var asMasterSw = byId(root, 'ag-ns-sw-autoSwitchEnabled');
    if (asMasterSw) {
      asMasterSw.addEventListener('click', function () {
        if (asMasterSw.disabled || asMasterSw.getAttribute('aria-disabled') === 'true' || asMasterSw.getAttribute('aria-busy') === 'true') {
          var hint = asMasterSw.getAttribute('data-disabled-hint') || '';
          if (hint) showToast(root, hint);
          return;
        }
        var nextVal = asMasterSw.getAttribute('aria-checked') !== 'true';
        if (typeof cbs.onChange === 'function') {
          cbs.onChange('autoSwitchEnabled', nextVal, { sourceEl: asMasterSw });
        }
      });
    }

    var perTurnSw = byId(root, 'ag-ac-sw-perTurnQuotaStatsEnabled');
    if (perTurnSw) {
      perTurnSw.addEventListener('click', function () {
        if (perTurnSw.disabled || perTurnSw.getAttribute('aria-disabled') === 'true') {
          var hint = perTurnSw.getAttribute('data-disabled-hint') || '';
          if (hint) showToast(root, hint);
          return;
        }
        var nextVal = perTurnSw.getAttribute('aria-checked') !== 'true';
        if (typeof cbs.onChange === 'function') {
          cbs.onChange('perTurnQuotaStatsEnabled', nextVal, { sourceEl: perTurnSw });
        }
      });
    }

    var directQueryModal = byId(root, 'ag-ac-direct-query-confirm');
    var addBlockedModal = byId(root, 'ag-ac-add-blocked-modal');
    var pendingDirectConfirmAction = '';
    var closeDirectQueryConfirm = function () {
      pendingDirectConfirmAction = '';
      if (directQueryModal) directQueryModal.hidden = true;
    };
    var openDirectQueryConfirm = function (afterAction) {
      pendingDirectConfirmAction = String(afterAction || '');
      if (directQueryModal) directQueryModal.hidden = false;
    };
    var closeAddBlockedModal = function () {
      if (addBlockedModal) addBlockedModal.hidden = true;
    };
    var openAddBlockedModal = function () {
      if (addBlockedModal) addBlockedModal.hidden = false;
    };
    var directQuerySw = byId(root, 'ag-ac-sw-directBackupAccountQuotaQueryEnabled');
    if (directQuerySw) {
      directQuerySw.addEventListener('click', function () {
        var curOn = directQuerySw.getAttribute('aria-checked') === 'true';
        if (!curOn) {
          // 每次由关切开前弹出明确风险确认框，用户确认后才生效
          openDirectQueryConfirm('');
          return;
        }
        if (typeof cbs.onChange === 'function') {
          cbs.onChange('directBackupAccountQuotaQueryEnabled', false, { sourceEl: directQuerySw });
        }
      });
    }
    var dqCancelBtn = byId(root, 'ag-ac-dq-confirm-cancel');
    if (dqCancelBtn) {
      dqCancelBtn.addEventListener('click', closeDirectQueryConfirm);
    }
    var dqOkBtn = byId(root, 'ag-ac-dq-confirm-ok');
    if (dqOkBtn) {
      dqOkBtn.addEventListener('click', function () {
        var afterAct = pendingDirectConfirmAction;
        closeDirectQueryConfirm();
        if (typeof cbs.onChange === 'function') {
          cbs.onChange('directBackupAccountQuotaQueryEnabled', true, {
            confirmed: true,
            afterAction: afterAct || undefined,
            sourceEl: directQuerySw || dqOkBtn
          });
        }
        if (afterAct === 'addAccount' && typeof cbs.onAction === 'function') {
          cbs.onAction('addAccount', { afterDirectConfirm: true });
        }
      });
    }
    var addBlockedCancelBtn = byId(root, 'ag-ac-add-blocked-cancel');
    if (addBlockedCancelBtn) {
      addBlockedCancelBtn.addEventListener('click', closeAddBlockedModal);
    }
    var addBlockedImportBtn = byId(root, 'ag-ac-add-blocked-import');
    if (addBlockedImportBtn) {
      addBlockedImportBtn.addEventListener('click', function () {
        closeAddBlockedModal();
        if (typeof cbs.onAction === 'function') {
          cbs.onAction('importCurrent', { source: 'addBlockedModal' });
        }
      });
    }
    var addBlockedEnableBtn = byId(root, 'ag-ac-add-blocked-enable');
    if (addBlockedEnableBtn) {
      addBlockedEnableBtn.addEventListener('click', function () {
        closeAddBlockedModal();
        openDirectQueryConfirm('addAccount');
      });
    }
    if (directQueryModal) {
      directQueryModal.addEventListener('click', function (ev) {
        if (ev.target === directQueryModal) closeDirectQueryConfirm();
      });
    }
    if (addBlockedModal) {
      addBlockedModal.addEventListener('click', function (ev) {
        if (ev.target === addBlockedModal) closeAddBlockedModal();
      });
    }
    if (ownerDoc && typeof ownerDoc.addEventListener === 'function') {
      ownerDoc.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && directQueryModal && !directQueryModal.hidden) {
          ev.preventDefault?.();
          ev.stopPropagation?.();
          closeDirectQueryConfirm();
        } else if (ev.key === 'Escape' && addBlockedModal && !addBlockedModal.hidden) {
          ev.preventDefault?.();
          ev.stopPropagation?.();
          closeAddBlockedModal();
        }
      }, true);
    }

    var thInp = byId(root, 'ag-ns-inp-autoSwitchThreshold');
    if (thInp) {
      thInp.addEventListener('input', function () {
        if (typeof cbs.onChange === 'function') cbs.onChange('autoSwitchThreshold', thInp.value, { sourceEl: thInp });
      });
    }

    var candWrap = byId(root, 'ag-ns-autoswitch-candidates');
    if (candWrap) {
      candWrap.addEventListener('change', function (e) {
        var chk = e.target;
        if (!chk || chk.type !== 'checkbox') return;
        var chip = chk.closest ? chk.closest('.ag-ns-cand-chip') : chk.parentNode;
        if (chip && chip.classList) chip.classList.toggle('is-checked', Boolean(chk.checked));
        var checkedEmails = [];
        var allChks = candWrap.querySelectorAll ? candWrap.querySelectorAll('input[type="checkbox"]') : [];
        for (var ci = 0; ci < allChks.length; ci++) {
          if (allChks[ci].checked && allChks[ci].value) checkedEmails.push(allChks[ci].value);
        }
        if (typeof cbs.onChange === 'function') {
          cbs.onChange('autoSwitchCandidates', checkedEmails, { sourceEl: chk });
        }
      });
    }

    // 账号页 3 行开关（每轮额度统计 / 允许直接请求 Google 接口 / 启用阈值自动切号）：补齐整行点击联动开关，消除假可点行
    var acSwitchRowPairs = [
      ['ag-ac-row-perTurnQuotaStatsEnabled', 'ag-ac-sw-perTurnQuotaStatsEnabled'],
      ['ag-ac-row-directBackupAccountQuotaQueryEnabled', 'ag-ac-sw-directBackupAccountQuotaQueryEnabled'],
      ['ag-ns-row-autoSwitchEnabled', 'ag-ns-sw-autoSwitchEnabled'],
      ['ag-ac-row-auto-guard', 'ag-ac-sw-guard'],
      ['ag-ac-row-chinese', 'ag-ac-sw-chinese'],
      ['ag-ac-row-proxy', 'ag-ac-sw-proxy']
    ];
    for (var srIdx = 0; srIdx < acSwitchRowPairs.length; srIdx++) {
      (function (pair) {
        var rowEl = byId(root, pair[0]);
        var swEl = byId(root, pair[1]);
        if (!rowEl || !swEl) return;
        rowEl.addEventListener('click', function (ev) {
          var tNode = ev && ev.target;
          if (tNode === swEl) return;
          if (tNode && typeof tNode.closest === 'function') {
            if (tNode.closest('button, input, select, textarea, a, label, .ag-ns-dd-wrap, .ag-ns-seg, [role="switch"], [role="combobox"]')) {
              return;
            }
          }
          try {
            var winObj = container.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
            if (String(winObj?.getSelection?.()?.toString?.() || '').trim().length > 0) return;
          } catch { }
          swEl.click();
        });
      })(acSwitchRowPairs[srIdx]);
    }

    var actionBtns = container.querySelectorAll ? container.querySelectorAll('[data-ag-ac-action]') : [];
    for (var a = 0; a < actionBtns.length; a++) {
      (function (btn) {
        var act = btn.getAttribute('data-ag-ac-action');
        btn.addEventListener('click', function () {
          if (act === 'addAccount') {
            var directOnNow = Boolean(localState.lastData && localState.lastData.directBackupAccountQuotaQueryEnabled);
            if (!directOnNow && addBlockedModal) {
              openAddBlockedModal();
              return;
            }
          }
          if (typeof cbs.onAction === 'function') cbs.onAction(act, null);
        });
      })(actionBtns[a]);
    }

    byId(root, 'ag-ac-feedback-close')?.addEventListener('click', () => {
      const fb = byId(root, 'ag-ac-feedback');
      if (fb) fb.hidden = true;
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('dismissFeedback', {});
    });
    const swChinese = byId(root, 'ag-ac-sw-chinese');
    swChinese?.addEventListener('click', () => {
      const next = swChinese.getAttribute('aria-checked') !== 'true';
      if (typeof callbacks?.onChange === 'function') callbacks.onChange('chineseEnabled', next);
    });
    const swGuard = byId(root, 'ag-ac-sw-guard');
    swGuard?.addEventListener('click', () => {
      if (swGuard.disabled) return;
      const next = swGuard.getAttribute('aria-checked') !== 'true';
      if (typeof callbacks?.onChange === 'function') callbacks.onChange('guardEnabled', next);
    });
    byId(root, 'ag-ac-btn-guard-check')?.addEventListener('click', () => {
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('checkGuard', {});
    });
    const swProxy = byId(root, 'ag-ac-sw-proxy');
    swProxy?.addEventListener('click', () => {
      const next = swProxy.getAttribute('aria-checked') !== 'true';
      const urlInp = byId(root, 'ag-ac-input-proxy-url');
      if (typeof callbacks?.onChange === 'function') {
        callbacks.onChange('proxyEnabled', next, { proxyUrl: urlInp ? String(urlInp.value || '').trim() : '' });
      }
    });
    const proxyInp = byId(root, 'ag-ac-input-proxy-url');
    proxyInp?.addEventListener('input', () => {
      if (typeof callbacks?.onChange === 'function') callbacks.onChange('proxyUrl', String(proxyInp.value || ''));
    });
    byId(root, 'ag-ac-btn-test-proxy')?.addEventListener('click', () => {
      const urlInp = byId(root, 'ag-ac-input-proxy-url');
      if (typeof callbacks?.onAction === 'function') {
        callbacks.onAction('testProxy', { proxyUrl: urlInp ? String(urlInp.value || '').trim() : '' });
      }
    });
    byId(root, 'ag-ac-btn-save-proxy')?.addEventListener('click', () => {
      const urlInp = byId(root, 'ag-ac-input-proxy-url');
      if (typeof callbacks?.onAction === 'function') {
        callbacks.onAction('applyProxy', { proxyUrl: urlInp ? String(urlInp.value || '').trim() : '' });
      }
    });
    byId(root, 'ag-ac-btn-restart-host')?.addEventListener('click', () => {
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('restartHost', {});
    });
    byId(root, 'ag-ac-btn-check-update')?.addEventListener('click', () => {
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('checkUpdate', {});
    });
    byId(root, 'ag-ac-btn-apply-update')?.addEventListener('click', () => {
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('applyUpdate', {});
    });
    const uninstallModal = byId(root, 'ag-ac-uninstall-confirm');
    const closeUninstallModal = () => {
      if (uninstallModal) uninstallModal.hidden = true;
    };
    byId(root, 'ag-ac-btn-uninstall-plugin')?.addEventListener('click', () => {
      if (uninstallModal) uninstallModal.hidden = false;
    });
    byId(root, 'ag-ac-uninstall-cancel')?.addEventListener('click', closeUninstallModal);
    uninstallModal?.addEventListener('click', (ev) => {
      if (ev.target === uninstallModal) closeUninstallModal();
    });
    byId(root, 'ag-ac-uninstall-ok')?.addEventListener('click', () => {
      closeUninstallModal();
      if (typeof callbacks?.onAction === 'function') callbacks.onAction('uninstallPlugin', {});
    });
    if (ownerDoc && typeof ownerDoc.addEventListener === 'function') {
      ownerDoc.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && uninstallModal && !uninstallModal.hidden) {
          ev.preventDefault?.();
          ev.stopPropagation?.();
          closeUninstallModal();
        }
      }, true);
    }
  }

  function renderHostAccountsPage(root, data, renderOpts) {
    var container = byId(root, 'ag-ac-root');
    if (!container || !data) return;
    var localState = container._agAcLocalState || createAccountsUiLocalState();
    container._agAcLocalState = localState;
    localState.lastData = data;
    var opts = renderOpts || {};
    var doc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc) return;

    var hideEmail = Boolean(data.hideEmail);
    var busy = Boolean(data.busy);
    var autoQuotaOn = data.autoQuotaRefreshEnabled !== false;
    var perTurnOn = data.perTurnQuotaStatsEnabled !== false;
    var directQueryOn = data.directBackupAccountQuotaQueryEnabled === true;
    if (!busy && localState.switchingEmail) {
      localState.switchingEmail = '';
    }

    var acPerTurnSw = byId(root, 'ag-ac-sw-perTurnQuotaStatsEnabled');
    var acPerTurnRow = byId(root, 'ag-ac-row-perTurnQuotaStatsEnabled');
    if (acPerTurnSw) {
      var effPerTurn = Boolean(autoQuotaOn && perTurnOn);
      acPerTurnSw.classList.toggle('is-on', effPerTurn);
      acPerTurnSw.setAttribute('aria-checked', effPerTurn ? 'true' : 'false');
      acPerTurnSw.disabled = !autoQuotaOn;
      acPerTurnSw.setAttribute('aria-disabled', !autoQuotaOn ? 'true' : 'false');
      if (!autoQuotaOn) {
        acPerTurnSw.setAttribute('data-disabled-hint', (data.labels && data.labels.needAutoQuotaEnabled) || '需开启自动查询额度');
      } else {
        acPerTurnSw.removeAttribute('data-disabled-hint');
      }
      if (acPerTurnRow) {
        acPerTurnRow.setAttribute('data-switch-disabled', !autoQuotaOn ? 'true' : 'false');
        acPerTurnRow.style.opacity = !autoQuotaOn ? '0.52' : '';
      }
    }
    var acDirectSw = byId(root, 'ag-ac-sw-directBackupAccountQuotaQueryEnabled');
    if (acDirectSw) {
      acDirectSw.classList.toggle('is-on', directQueryOn);
      acDirectSw.setAttribute('aria-checked', directQueryOn ? 'true' : 'false');
    }
    var acBackupNote = byId(root, 'ag-ns-autoswitch-backup-note');
    if (acBackupNote) {
      acBackupNote.hidden = directQueryOn;
    }

    var labels = Object.assign({
      activeUse: '当前使用',
      planUnknown: '套餐未知',
      unknown: '未知',
      filterAll: '全部',
      sortHighQuota: '高余量优先',
      sortHighQuotaOn: '已按最高剩余额度优先排序',
      sortHighQuotaOff: '已恢复默认排序',
      hideEmail: '隐藏邮箱',
      showEmail: '显示邮箱',
      emptyAccounts: '暂无已登记账号',
      noMatches: '无匹配账号',
      expand: '展开详情',
      collapse: '收起详情',
      switchBtn: '切换账号',
      refreshBtn: '刷新配额',
      removeBtn: '移除账号',
      verifyBtn: '手动核验',
      supportBtn: '联系支持',
      statusSuspended: '服务停用',
      statusReauth: '需要重新登录',
      quotaUnsynced: '未同步',
      quotaUnknown: '未知',
      quotaFailed: '刷新失败',
      updatedAt: '更新于',
      pageSummary: '显示第 {start} 到 {end} 条 · 共 {total} 条',
      emptyCompare: '暂无本机消耗对照记录',
      currentTag: '当前',
      importToolsBtn: '导入 Tools',
      poolGemini5h: 'Gemini 5H',
      poolGeminiWeekly: 'Gemini 周配额',
      poolClaude5h: 'Claude / GPT 5H',
      poolClaudeWeekly: 'Claude / GPT 周配额',
      poolArgonWeekly: 'Gemini 4 Argon 周配额',
      poolCarbonWeekly: 'Gemini 4 Carbon 周配额',
      quotaIncompleteLabel: '额度（来源不完整）',
      weeklyShort: '周配额',
      confirmSwitchBody: '确认切换当前账号至 {email} 吗',
      confirmRemoveBody: '确认移除账号 {email} 吗，历史用量记录会保留',
      confirmRemoveActiveBody: '确认移除当前活跃账号 {email} 吗，不会自动退出客户端登录',
      confirmRemoveBtn: '确认移除',
      confirmSwitchBtn: '确认切换',
      cancelBtn: '取消',
      revealEmailHint: '点击复制完整邮箱',
      emailCopied: '已复制邮箱',
      noRefreshCredHint: '缺少可刷新凭据，请先重新授权或导入',
      alreadyActive: '该账号已是当前生效账号',
      busyBlocked: '已有账号操作进行中，请稍候',
      suspendedSwitchBlocked: '该账号已标为服务停用',
      needAutoQuotaEnabled: '需开启自动查询额度',
      autoOffClickRefresh: '自动查询已关闭，点击刷新'
    }, data.labels || {});

    var accounts = Array.isArray(data.accounts) ? data.accounts : [];
    var activeAcc = accounts.find(function (a) { return a && a.isActive; }) || data.activeAccount || null;

    var formatEmailText = function (acc, stableId) {
      if (!acc) return '--';
      if (hideEmail && !localState.revealedEmailIds.has(stableId)) {
        return acc.maskedEmail || acc.email || '--';
      }
      return acc.email || acc.maskedEmail || '--';
    };

    // 1. 页首当前账号与 Google 会员等级卡片（细粒度脏检查，无变化不重建头像 DOM）
    var heroAv = byId(root, 'ag-ac-hero-avatar');
    var heroName = byId(root, 'ag-ac-hero-name');
    var heroEmail = byId(root, 'ag-ac-hero-email');
    var heroActiveTag = byId(root, 'ag-ac-hero-active-tag');
    var heroStatusTag = byId(root, 'ag-ac-hero-status-tag');
    var heroPlan = byId(root, 'ag-ac-hero-plan-pill');
    var heroPlanMeta = resolvePlanBadgeMeta(activeAcc, labels);
    var heroEmailText = activeAcc ? (hideEmail ? (activeAcc.maskedEmail || activeAcc.email || '--') : (activeAcc.email || activeAcc.maskedEmail || '--')) : '--';
    var heroSig = JSON.stringify([
      activeAcc?.accountId || activeAcc?.email || '',
      activeAcc?.name || '',
      heroEmailText,
      activeAcc?.profilePictureUrl ? String(activeAcc.profilePictureUrl).slice(0, 64) : '',
      Boolean(activeAcc?.suspended),
      Boolean(activeAcc?.authInvalid),
      heroPlanMeta.pillText,
      heroPlanMeta.cls,
      labels.activeUse,
      labels.statusSuspended,
      labels.statusReauth
    ]);
    if (heroSig !== localState.lastHeroSig) {
      localState.lastHeroSig = heroSig;
      if (heroAv) fillAvatarBox(doc, heroAv, activeAcc);
      if (heroName) heroName.textContent = activeAcc ? (activeAcc.name || heroEmailText) : labels.emptyAccounts;
      if (heroEmail) heroEmail.textContent = heroEmailText;
      if (heroActiveTag) {
        heroActiveTag.hidden = !activeAcc;
        heroActiveTag.textContent = labels.activeUse;
      }
      if (heroStatusTag) {
        if (activeAcc && activeAcc.suspended) {
          heroStatusTag.hidden = false;
          heroStatusTag.textContent = labels.statusSuspended;
          heroStatusTag.className = 'ag-ac-mini-tag is-danger';
        } else if (activeAcc && activeAcc.authInvalid) {
          heroStatusTag.hidden = false;
          heroStatusTag.textContent = labels.statusReauth;
          heroStatusTag.className = 'ag-ac-mini-tag is-warn';
        } else {
          heroStatusTag.hidden = true;
        }
      }
      if (heroPlan) {
        heroPlan.textContent = heroPlanMeta.pillText;
        heroPlan.className = 'ag-ac-plan-pill' + (heroPlanMeta.cls ? (' ' + heroPlanMeta.cls) : '');
      }
    }

    var totalBadge = byId(root, 'ag-ac-total-badge');
    if (totalBadge && totalBadge.textContent !== String(accounts.length)) {
      totalBadge.textContent = String(accounts.length);
    }

    var fbBox = byId(root, 'ag-ac-feedback');
    if (fbBox) {
      var fbTextEl = byId(root, 'ag-ac-feedback-text') || fbBox;
      if (data.feedbackText) {
        fbBox.hidden = false;
        if (fbTextEl.textContent !== data.feedbackText) fbTextEl.textContent = data.feedbackText;
        var nextFbCls = 'ag-ns-note-box ag-ac-feedback-bar ' + (data.feedbackTone === 'error' ? 'is-error' : (data.feedbackTone === 'success' ? 'is-ok' : ''));
        if (fbBox.className !== nextFbCls) fbBox.className = nextFbCls;
      } else {
        fbBox.hidden = true;
      }
    }

    var btnRef = byId(root, 'ag-ac-btn-refresh');
    var btnAdd = byId(root, 'ag-ac-btn-add');
    var btnImp = byId(root, 'ag-ac-btn-import-current');
    var btnTools = byId(root, 'ag-ac-btn-import-tools');
    var btnToolsLbl = byId(root, 'ag-ac-btn-import-tools-lbl');
    var activeRefreshing = Boolean(activeAcc && localState.refreshingEmails.has(String(activeAcc.email || '').toLowerCase()));
    if (btnRef) {
      btnRef.disabled = busy || activeRefreshing;
      btnRef.classList.toggle('is-spinning', activeRefreshing);
    }
    if (btnAdd) btnAdd.disabled = busy;
    if (btnImp) btnImp.disabled = busy;
    if (btnTools) {
      btnTools.hidden = !data.toolsAvailable;
      btnTools.disabled = busy;
      if (btnToolsLbl && data.toolsCount > 0) {
        btnToolsLbl.textContent = labels.importToolsBtn + ' (' + data.toolsCount + ')';
      }
    }

    var hideEmailBtn = byId(root, 'ag-ac-btn-hide-email');
    if (hideEmailBtn) {
      hideEmailBtn.setAttribute('aria-pressed', hideEmail ? 'true' : 'false');
      hideEmailBtn.classList.toggle('is-toggle-on', hideEmail);
      hideEmailBtn.title = hideEmail ? labels.showEmail : labels.hideEmail;
      var eyeIcon = byId(root, 'ag-ac-eye-icon') || hideEmailBtn.querySelector('svg');
      var hideLbl = byId(root, 'ag-ac-btn-hide-email-lbl');
      if (eyeIcon) {
        var nextEyeState = hideEmail ? 'closed' : 'open';
        if (eyeIcon.getAttribute('data-eye-state') !== nextEyeState) {
          eyeIcon.setAttribute('data-eye-state', nextEyeState);
          eyeIcon.setAttribute('class', hideEmail ? 'ag-ac-eye-closed' : 'ag-ac-eye-open');
          eyeIcon.innerHTML = hideEmail
            ? '<path d="M2 2l12 12"/><path d="M6.4 6.4a2 2 0 0 0 3.2 3.2"/><path d="M4.2 4.9C2.6 6 1.5 8 1.5 8s2.4 4 6.5 4c1.3 0 2.5-.3 3.5-.9"/><path d="M11.8 11.1C13.4 10 14.5 8 14.5 8s-2.4-4-6.5-4c-.7 0-1.4.1-2 .3"/>'
            : '<path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z"/><circle cx="8" cy="8" r="1.9"/>';
        }
      }
      if (hideLbl) hideLbl.textContent = hideEmail ? labels.showEmail : labels.hideEmail;
    }

    // 2. 套餐筛选胶囊 + 「高余量优先」排序胶囊（脏检查）
    var countsByPlan = new Map();
    for (var i = 0; i < accounts.length; i++) {
      var pk = resolvePlanFilterKey(accounts[i]);
      countsByPlan.set(pk, (countsByPlan.get(pk) || 0) + 1);
    }
    var filterOrder = ['all'];
    ['ultra', 'pro', 'plus', 'free', 'unknown'].forEach(function (k) {
      if (countsByPlan.has(k)) filterOrder.push(k);
    });
    countsByPlan.forEach(function (_cnt, k) {
      if (!filterOrder.includes(k)) filterOrder.push(k);
    });
    if (!filterOrder.includes(localState.planFilter)) localState.planFilter = 'all';

    var filtersSig = JSON.stringify([
      filterOrder.map(function (fk) { return fk + ':' + (fk === 'all' ? accounts.length : (countsByPlan.get(fk) || 0)); }),
      localState.planFilter,
      localState.sortByHighQuota,
      labels.filterAll,
      labels.planUnknown,
      labels.sortHighQuota
    ]);
    var filtersEl = byId(root, 'ag-ac-plan-filters');
    if (filtersEl && (opts.forceFilters || filtersSig !== localState.lastFiltersSig)) {
      localState.lastFiltersSig = filtersSig;
      if (typeof filtersEl.replaceChildren === 'function') filtersEl.replaceChildren();
      else filtersEl.innerHTML = '';
      for (var f = 0; f < filterOrder.length; f++) {
        var fk = filterOrder[f];
        var cnt = fk === 'all' ? accounts.length : (countsByPlan.get(fk) || 0);
        var fBtn = doc.createElement('button');
        fBtn.type = 'button';
        fBtn.className = 'ag-ac-filter-btn' + (localState.planFilter === fk ? ' is-active' : '');
        fBtn.setAttribute('data-ac-plan-filter', fk);
        fBtn.setAttribute('role', 'tab');
        fBtn.setAttribute('aria-selected', localState.planFilter === fk ? 'true' : 'false');
        fBtn.textContent = resolvePlanDisplayName(fk, labels) + ' ' + cnt;
        filtersEl.appendChild(fBtn);
      }
      var sortPill = doc.createElement('button');
      sortPill.type = 'button';
      sortPill.id = 'ag-ac-sort-high-quota';
      sortPill.className = 'ag-ac-filter-btn' + (localState.sortByHighQuota ? ' is-active' : '');
      sortPill.setAttribute('data-ac-sort', 'high_quota');
      sortPill.setAttribute('aria-pressed', localState.sortByHighQuota ? 'true' : 'false');
      sortPill.textContent = labels.sortHighQuota;
      filtersEl.appendChild(sortPill);
    }

    var viewBtns = container.querySelectorAll ? container.querySelectorAll('[data-ac-view]') : [];
    for (var vb = 0; vb < viewBtns.length; vb++) {
      var isV = viewBtns[vb].getAttribute('data-ac-view') === localState.viewMode;
      viewBtns[vb].classList?.toggle?.('is-active', isV);
      viewBtns[vb].setAttribute?.('aria-checked', isV ? 'true' : 'false');
    }

    // 3. 搜索 + 套餐过滤 + 高余量优先排序 + 分页
    var kw = localState.searchQuery.toLowerCase();
    var filtered = accounts.filter(function (acc) {
      if (!acc) return false;
      if (localState.planFilter !== 'all' && resolvePlanFilterKey(acc) !== localState.planFilter) return false;
      if (!kw) return true;
      var hay = [acc.name, acc.email, acc.maskedEmail, acc.note, acc.planLabel, acc.tierName, acc.tierCode].filter(Boolean).join(' ').toLowerCase();
      return hay.indexOf(kw) >= 0;
    });

    if (localState.sortByHighQuota) {
      filtered = filtered.slice().sort(function (a, b) {
        return computePrimaryQuotaScore(b) - computePrimaryQuotaScore(a);
      });
    }

    var totalPages = Math.max(1, Math.ceil(filtered.length / localState.pageSize));
    if (localState.page > totalPages) localState.page = totalPages;
    if (localState.page < 1) localState.page = 1;
    var startIdx = (localState.page - 1) * localState.pageSize;
    var pageItems = filtered.slice(startIdx, startIdx + localState.pageSize);

    // 刷新动效中或用户正在按下交互锁定窗口内，延迟整表重绘防止吞掉 click 与引发频闪
    var hasActiveMotion = localState.refreshMotions.size > 0;
    var isPointerLocked = Date.now() < localState.pointerLockUntil && !opts.forceRows && !opts.forceRowEmail;
    if (isPointerLocked) {
      localState.deferredData = data;
    }

    var listHeader = byId(root, 'ag-ac-list-header');
    if (listHeader) listHeader.style.display = localState.viewMode === 'cards' ? 'none' : '';

    var rowsSig = JSON.stringify({
      viewMode: localState.viewMode,
      hideEmail: hideEmail,
      busy: busy,
      page: localState.page,
      sortByHighQuota: localState.sortByHighQuota,
      directQueryOn: directQueryOn,
      switchingEmail: localState.switchingEmail,
      lockZeroForEmail: opts.lockZeroForEmail || '',
      pendingConfirm: localState.pendingConfirm ? [localState.pendingConfirm.type, localState.pendingConfirm.stableId] : null,
      expanded: Array.from(localState.expandedIds).sort(),
      revealed: Array.from(localState.revealedEmailIds).sort(),
      refreshing: Array.from(localState.refreshingEmails).sort(),
      lang: labels.colActions + '|' + labels.activeUse,
      items: pageItems.map(function (acc) {
        var bars = buildAccountQuotaBarsSpec(acc, labels, { directQueryEnabled: directQueryOn, nowMs: data.nowMs });
        return [
          acc.accountId || acc.accountScopeKey || acc.email,
          acc.email,
          acc.name,
          acc.isActive,
          acc.hasRefreshToken,
          acc.authInvalid,
          acc.suspended,
          acc.suspendedReason || '',
          Boolean(acc.hiddenInQuickSwitch),
          acc.tierCode || acc.tierName || acc.planLabel || '',
          acc.profilePictureUrl ? String(acc.profilePictureUrl).slice(0, 48) : '',
          acc.lastUsedAtMs || 0,
          acc.lastQuotaUpdatedAtMs || 0,
          acc.lastQuotaError || '',
          (acc.capabilities || []).join(','),
          bars.map(function (b) { return b.barKey + ':' + (b.assumedReset ? 'reset' : (b.hasVal ? b.pct : 'u')) + ':' + b.countdownText; }).join('|')
        ];
      })
    });

    var skipRowsRebuild = (hasActiveMotion && !opts.forceRowEmail)
      || isPointerLocked
      || (!opts.forceRows && !opts.forceRowEmail && rowsSig === localState.lastRowsSig);

    // 始终更新 itemMap，确保委托点击能拿到最新账号对象
    localState.itemMap.clear();
    for (var mi = 0; mi < pageItems.length; mi++) {
      var mAcc = pageItems[mi];
      var mId = String(mAcc.accountId || mAcc.accountScopeKey || mAcc.email || '');
      localState.itemMap.set(mId, mAcc);
    }

    var rowsBox = byId(root, 'ag-ac-rows');
    if (rowsBox && !skipRowsRebuild) {
      localState.lastRowsSig = rowsSig;
      rowsBox.className = 'ag-ac-rows' + (localState.viewMode === 'cards' ? ' is-cards' : '');
      if (typeof rowsBox.replaceChildren === 'function') rowsBox.replaceChildren();
      else rowsBox.innerHTML = '';

      if (pageItems.length === 0) {
        var emp = doc.createElement('div');
        emp.className = 'ag-ns-row-desc';
        emp.style.padding = '20px 16px';
        emp.style.textAlign = 'center';
        emp.textContent = accounts.length === 0 ? labels.emptyAccounts : labels.noMatches;
        rowsBox.appendChild(emp);
      } else {
        for (var r = 0; r < pageItems.length; r++) {
          (function (acc) {
            var stableId = String(acc.accountId || acc.accountScopeKey || acc.email || '');
            var normEmail = String(acc.email || '').trim().toLowerCase();
            var isRowRefreshing = localState.refreshingEmails.has(normEmail);
            var isRowSwitching = Boolean(localState.switchingEmail && localState.switchingEmail === normEmail);
            var lockZero = opts.lockZeroForEmail && String(opts.lockZeroForEmail).toLowerCase() === normEmail;

            var item = doc.createElement('div');
            item.className = 'ag-ac-item' + (acc.isActive ? ' is-active' : '') + (acc.hiddenInQuickSwitch ? ' is-hidden-quick' : '') + (isRowSwitching ? ' is-switching' : '');
            item.setAttribute('data-account-id', stableId);
            item.setAttribute('data-account-email', normEmail);

            var summary = doc.createElement('div');
            summary.className = 'ag-ac-item-summary';

            // ===== 左区：真实头像 + 邮箱（默认完整，点击复制） + 真实会员等级徽标 + 精简可用模型能力标签 =====
            var idCell = doc.createElement('div');
            idCell.className = 'ag-ac-id-cell';

            var rowAv = doc.createElement('div');
            rowAv.className = 'ag-ac-avatar is-xs';
            fillAvatarBox(doc, rowAv, acc);
            idCell.appendChild(rowAv);

            var idInfo = doc.createElement('div');
            idInfo.className = 'ag-ac-id-info';

            var emailBtn = doc.createElement('button');
            emailBtn.type = 'button';
            emailBtn.className = 'ag-ac-id-email-btn';
            emailBtn.setAttribute('data-ac-email-btn', stableId);
            emailBtn.title = labels.revealEmailHint;
            var emailTextSpan = doc.createElement('span');
            emailTextSpan.className = 'ag-ac-id-email-text';
            emailTextSpan.textContent = formatEmailText(acc, stableId);
            emailBtn.appendChild(emailTextSpan);
            idInfo.appendChild(emailBtn);

            var tagRow = doc.createElement('div');
            tagRow.className = 'ag-ac-tag-row';

            if (acc.isActive) {
              var actTag = doc.createElement('span');
              actTag.className = 'ag-ac-mini-tag is-active';
              actTag.textContent = labels.currentTag;
              tagRow.appendChild(actTag);
            }

            var planMeta = resolvePlanBadgeMeta(acc, labels);
            var pTag = doc.createElement('span');
            pTag.className = 'ag-ac-mini-tag' + (planMeta.cls ? (' ' + planMeta.cls) : '');
            pTag.textContent = planMeta.badgeText;
            tagRow.appendChild(pTag);

            if (acc.suspended) {
              var susTag = doc.createElement('span');
              susTag.className = 'ag-ac-mini-tag is-danger';
              susTag.textContent = labels.statusSuspended;
              tagRow.appendChild(susTag);
            } else if (acc.authInvalid) {
              var reTag = doc.createElement('span');
              reTag.className = 'ag-ac-mini-tag is-warn';
              reTag.textContent = labels.statusReauth;
              tagRow.appendChild(reTag);
            }
            if (acc.hiddenInQuickSwitch) {
              var hidTag = doc.createElement('span');
              hidTag.className = 'ag-ac-mini-tag';
              hidTag.textContent = labels.quickHiddenTag || '快捷切号已隐藏';
              tagRow.appendChild(hidTag);
            }

            // 能力标签：只展示当前账号实际解锁模型；已下线模型（如 Argon）即使残留在旧缓存里也不渲染
            var caps = (Array.isArray(acc.capabilities) ? acc.capabilities : [])
              .map(function (v) { return String(v == null ? '' : v).trim(); })
              .filter(function (v) { return v && !/\bargon\b/i.test(v); })
              .slice(0, 3);
            for (var capIdx = 0; capIdx < caps.length; capIdx++) {
              var capName = caps[capIdx];
              if (!capName) continue;
              var capTag = doc.createElement('span');
              var capCls = capName.toLowerCase().includes('argon')
                ? ' is-cap-argon'
                : (capName.toLowerCase().includes('claude') ? ' is-cap-claude' : (capName.toLowerCase().includes('gpt') ? ' is-cap-gpt' : ''));
              capTag.className = 'ag-ac-mini-tag' + capCls;
              capTag.textContent = capName;
              tagRow.appendChild(capTag);
            }

            idInfo.appendChild(tagRow);
            idCell.appendChild(idInfo);

            // ===== 中区：2 列紧凑多池配额条 =====
            var poolsCell = doc.createElement('div');
            poolsCell.className = 'ag-ac-pools-cell';
            var bars = buildAccountQuotaBarsSpec(acc, labels, { directQueryEnabled: directQueryOn, nowMs: data.nowMs });

            if (acc.suspended) {
              var susBanner = doc.createElement('div');
              susBanner.className = 'ag-ac-pool-empty-banner is-danger';
              var susMsg = doc.createElement('span');
              susMsg.textContent = acc.suspendedReason ? (labels.statusSuspended + ' · ' + acc.suspendedReason) : labels.statusSuspended;
              susBanner.appendChild(susMsg);
              poolsCell.appendChild(susBanner);
            } else if (bars.length === 0) {
              var emptyBanner = doc.createElement('div');
              emptyBanner.className = 'ag-ac-pool-empty-banner' + (acc.authInvalid ? ' is-danger' : '');
              emptyBanner.textContent = acc.authInvalid
                ? (labels.statusReauth + (acc.authError ? (' · ' + acc.authError) : ''))
                : (acc.lastQuotaError ? (labels.quotaFailed + ' · ' + acc.lastQuotaError) : labels.quotaUnsynced);
              poolsCell.appendChild(emptyBanner);
            } else {
              for (var bIdx = 0; bIdx < bars.length; bIdx++) {
                var bSpec = bars[bIdx];
                var capEl = doc.createElement('div');
                capEl.className = 'ag-ac-pool-capsule'
                  + (bSpec.fullRow ? ' is-full-row' : '')
                  + (bSpec.isArgon ? ' is-argon' : '')
                  + (bSpec.isIncomplete ? ' is-incomplete' : '')
                  + (bSpec.assumedReset ? ' is-assumed-reset' : '')
                  + (!lockZero && !bSpec.isIncomplete && !bSpec.assumedReset && bSpec.hasVal && bSpec.pct === 0 ? ' is-exhausted' : '');
                capEl.setAttribute('data-bar-key', bSpec.barKey);
                capEl.setAttribute('data-bar-pct', bSpec.hasVal ? String(bSpec.pct) : '');
                capEl.setAttribute('data-bar-tone', bSpec.tone);
                if (bSpec.isIncomplete) capEl.setAttribute('data-incomplete', 'true');
                if (bSpec.assumedReset) capEl.setAttribute('data-assumed-reset', 'true');
                capEl.title = bSpec.label + ' · ' + (bSpec.assumedReset ? (bSpec.displayText || labels.backupAssumedReset || '≈ 已重置') : (bSpec.hasVal ? (bSpec.pct + '%') : labels.quotaUnknown)) + (bSpec.countdownText ? (' · ' + bSpec.countdownText) : '');

                var pLeft = doc.createElement('span');
                pLeft.className = 'ag-ac-pool-left';
                var dot = doc.createElement('span');
                dot.className = 'ag-ac-pool-dot' + (bSpec.dotKind === 'muted' ? ' is-muted' : (bSpec.dotKind === '3p' ? ' is-3p' : (bSpec.dotKind === 'argon' ? ' is-argon' : '')));
                pLeft.appendChild(dot);
                var pName = doc.createElement('span');
                pName.className = 'ag-ac-pool-name';
                pName.textContent = bSpec.label;
                pLeft.appendChild(pName);
                capEl.appendChild(pLeft);

                var pReset = doc.createElement('span');
                pReset.className = 'ag-ac-pool-reset' + (bSpec.isSoon ? ' is-soon' : '');
                if (bSpec.countdownText) {
                  pReset.appendChild(createIconSvg(doc, 'clock'));
                  var cdTxt = doc.createElement('span');
                  cdTxt.textContent = bSpec.countdownText;
                  pReset.appendChild(cdTxt);
                } else {
                  pReset.textContent = '—';
                }
                capEl.appendChild(pReset);

                var initPct = lockZero ? 0 : (bSpec.hasVal ? bSpec.pct : 0);
                var pPct = doc.createElement('span');
                pPct.className = 'ag-ac-pool-pct';
                pPct.setAttribute('data-tone', bSpec.hasVal ? bSpec.tone : 'muted');
                pPct.textContent = bSpec.assumedReset
                  ? (bSpec.displayText || labels.backupAssumedReset || '≈ 已重置')
                  : (bSpec.hasVal ? (initPct + '%') : labels.quotaUnknown);
                capEl.appendChild(pPct);

                var track = doc.createElement('div');
                track.className = 'ag-ac-pool-track';
                var fill = doc.createElement('div');
                fill.className = 'ag-ac-pool-fill';
                fill.setAttribute('data-tone', bSpec.hasVal ? bSpec.tone : 'muted');
                fill.style.width = bSpec.hasVal ? (initPct + '%') : '0%';
                track.appendChild(fill);
                capEl.appendChild(track);

                poolsCell.appendChild(capEl);
              }
              if (acc.authInvalid) {
                var reauthBanner = doc.createElement('div');
                reauthBanner.className = 'ag-ac-pool-empty-banner is-danger';
                reauthBanner.setAttribute('data-ac-reauth-banner', 'true');
                reauthBanner.textContent = labels.statusReauth + (acc.authError ? (' · ' + acc.authError) : '');
                poolsCell.appendChild(reauthBanner);
              } else if (acc.lastQuotaError) {
                var errAtMs = acc.lastQuotaErrorMeta?.at ? Date.parse(acc.lastQuotaErrorMeta.at) : NaN;
                var errTooOld = Number.isFinite(errAtMs) && (nowMs - errAtMs > 10 * 60 * 1000) && barsSpec.length > 0;
                if (!errTooOld) {
                  var staleErrBanner = doc.createElement('div');
                  staleErrBanner.className = 'ag-ac-pool-empty-banner is-danger is-dismissible';
                  staleErrBanner.setAttribute('data-ac-stale-error', 'true');
                  var staleUpdStr = acc.lastQuotaUpdatedAtMs ? new Date(acc.lastQuotaUpdatedAtMs).toLocaleTimeString() : '';
                  var staleErrTxt = doc.createElement('span');
                  staleErrTxt.className = 'ag-ac-feedback-text';
                  staleErrTxt.textContent = labels.quotaFailed + ' · ' + acc.lastQuotaError + (staleUpdStr ? (' · ' + labels.updatedAt + ' ' + staleUpdStr) : '');
                  staleErrBanner.appendChild(staleErrTxt);
                  var dismissErrBtn = doc.createElement('button');
                  dismissErrBtn.type = 'button';
                  dismissErrBtn.className = 'ag-ac-dismiss-btn';
                  dismissErrBtn.setAttribute('data-ac-op', 'dismissError');
                  dismissErrBtn.setAttribute('aria-label', '关闭错误提示');
                  dismissErrBtn.title = '关闭';
                  dismissErrBtn.textContent = '×';
                  staleErrBanner.appendChild(dismissErrBtn);
                  poolsCell.appendChild(staleErrBanner);
                }
              }
            }

            // ===== 右区（卡片视图位于底部）：最后使用时间 + 完整可点击操作按钮组 =====
            var rightCell = doc.createElement('div');
            rightCell.className = 'ag-ac-right-cell';

            var lastCell = doc.createElement('div');
            lastCell.className = 'ag-ac-last-cell';
            lastCell.textContent = formatAccountLastUsed(acc, labels, data.lang || 'zh-CN', data.nowMs, { directQueryEnabled: directQueryOn });
            rightCell.appendChild(lastCell);

            var opsCell = doc.createElement('div');
            opsCell.className = 'ag-ac-ops-cell';

            if (acc.suspended) {
              var supBtn = doc.createElement('button');
              supBtn.type = 'button';
              supBtn.className = 'ag-ac-icon-btn';
              supBtn.setAttribute('data-ac-op', 'support');
              supBtn.title = labels.supportBtn;
              supBtn.setAttribute('aria-label', labels.supportBtn);
              supBtn.appendChild(createIconSvg(doc, 'support'));
              opsCell.appendChild(supBtn);

              var verBtn = doc.createElement('button');
              verBtn.type = 'button';
              verBtn.className = 'ag-ac-icon-btn' + (isRowRefreshing ? ' is-spinning' : '');
              verBtn.setAttribute('data-ac-op', 'verify');
              verBtn.title = labels.verifyBtn;
              verBtn.setAttribute('aria-label', labels.verifyBtn);
              verBtn.appendChild(createIconSvg(doc, 'refresh'));
              opsCell.appendChild(verBtn);
            } else {
              // 1. 刷新图标按钮（备用账号在直查关闭时点击弹出明确提示，不做无反馈死按钮）
              var backupRefreshBlocked = Boolean(!acc.isActive && !directQueryOn);
              var canRefresh = !backupRefreshBlocked && Boolean(acc.isActive || acc.hasRefreshToken);
              var rfBtn = doc.createElement('button');
              rfBtn.type = 'button';
              rfBtn.className = 'ag-ac-icon-btn' + (isRowRefreshing ? ' is-spinning' : '');
              rfBtn.setAttribute('data-ac-op', 'refresh');
              rfBtn.setAttribute('data-can-refresh', canRefresh ? 'true' : 'false');
              rfBtn.title = backupRefreshBlocked
                ? (labels.backupRefreshNeedDirect || '需要开启「允许插件直接请求 Google 接口（有封号风险）」，或者切换到该账号')
                : (canRefresh ? labels.refreshBtn : labels.noRefreshCredHint);
              rfBtn.setAttribute('aria-label', rfBtn.title);
              if (isRowRefreshing) rfBtn.disabled = true;
              rfBtn.appendChild(createIconSvg(doc, 'refresh'));
              opsCell.appendChild(rfBtn);

              // 2. 切号图标按钮（非当前号单击直接发起平滑切换；无凭据时点击弹出原因提示）
              var swBtn = doc.createElement('button');
              swBtn.type = 'button';
              swBtn.className = 'ag-ac-icon-btn' + (acc.isActive ? ' is-active-mark' : '') + (isRowSwitching ? ' is-spinning' : '');
              swBtn.setAttribute('data-ac-op', 'switch');
              var canSwitch = !acc.isActive && Boolean(acc.hasRefreshToken) && !Boolean(acc.authInvalid);
              swBtn.setAttribute('data-can-switch', canSwitch ? 'true' : 'false');
              swBtn.title = acc.isActive ? labels.activeUse : (canSwitch ? labels.switchBtn : (acc.authInvalid ? labels.statusReauth : labels.noRefreshCredHint));
              swBtn.setAttribute('aria-label', acc.isActive ? labels.activeUse : labels.switchBtn);
              swBtn.appendChild(createIconSvg(doc, isRowSwitching ? 'refresh' : (acc.isActive ? 'check' : 'switch')));
              opsCell.appendChild(swBtn);
            }

            // 3. 快捷切号显示/隐藏切换按钮（保留凭据，恢复后随时一键重新显示）
            var isQuickHidden = Boolean(acc.hiddenInQuickSwitch);
            var qhBtn = doc.createElement('button');
            qhBtn.type = 'button';
            qhBtn.className = 'ag-ac-icon-btn' + (isQuickHidden ? ' is-muted-active' : '');
            qhBtn.setAttribute('data-ac-op', 'toggleQuickHide');
            qhBtn.setAttribute('aria-pressed', isQuickHidden ? 'true' : 'false');
            qhBtn.title = isQuickHidden
              ? (labels.showInQuickBtn || '恢复显示到快捷切号')
              : (labels.hideFromQuickBtn || '从快捷切号隐藏（保留凭据）');
            qhBtn.setAttribute('aria-label', qhBtn.title);
            qhBtn.appendChild(createIconSvg(doc, isQuickHidden ? 'eye-off' : 'eye'));
            opsCell.appendChild(qhBtn);

            // 4. 移除图标按钮（页内直接展开确认条，不依赖宿主底层弹窗）
            var rmBtn = doc.createElement('button');
            rmBtn.type = 'button';
            rmBtn.className = 'ag-ac-icon-btn is-danger';
            rmBtn.setAttribute('data-ac-op', 'remove');
            rmBtn.title = labels.removeBtn;
            rmBtn.setAttribute('aria-label', labels.removeBtn);
            rmBtn.appendChild(createIconSvg(doc, 'remove'));
            opsCell.appendChild(rmBtn);

            rightCell.appendChild(opsCell);

            summary.appendChild(idCell);
            summary.appendChild(poolsCell);
            summary.appendChild(rightCell);
            item.appendChild(summary);

            // 页内行级移除二次确认条
            if (localState.pendingConfirm && localState.pendingConfirm.stableId === stableId) {
              var pc = localState.pendingConfirm;
              var confirmBar = doc.createElement('div');
              confirmBar.className = 'ag-ac-inline-confirm is-danger';
              confirmBar.setAttribute('data-ac-confirm-type', 'remove');
              var cText = doc.createElement('span');
              cText.className = 'ag-ac-inline-confirm-text';
              var tpl = pc.isActive ? labels.confirmRemoveActiveBody : labels.confirmRemoveBody;
              cText.textContent = String(tpl).replace('{email}', pc.displayEmail || pc.email);

              var cActs = doc.createElement('div');
              cActs.className = 'ag-ac-inline-confirm-actions';
              var btnCancel = doc.createElement('button');
              btnCancel.type = 'button';
              btnCancel.className = 'ag-ac-op-btn';
              btnCancel.setAttribute('data-ac-confirm-cancel', stableId);
              btnCancel.textContent = labels.cancelBtn;
              btnCancel.disabled = busy;

              var btnGo = doc.createElement('button');
              btnGo.type = 'button';
              btnGo.className = 'ag-ac-op-btn is-danger';
              btnGo.setAttribute('data-ac-confirm-go', stableId);
              btnGo.textContent = labels.confirmRemoveBtn;
              btnGo.disabled = busy;

              cActs.appendChild(btnCancel);
              cActs.appendChild(btnGo);
              confirmBar.appendChild(cText);
              confirmBar.appendChild(cActs);
              item.appendChild(confirmBar);
            }

            rowsBox.appendChild(item);
          })(pageItems[r]);
        }
      }
    }

    // 4. 分页栏
    var pagBox = byId(root, 'ag-ac-pagination');
    if (pagBox) {
      var showPag = filtered.length > localState.pageSize;
      pagBox.hidden = !showPag;
      if (showPag) {
        var sumEl = byId(root, 'ag-ac-page-summary');
        var numEl = byId(root, 'ag-ac-page-num');
        var pPrev = byId(root, 'ag-ac-page-prev');
        var pNext = byId(root, 'ag-ac-page-next');
        var endNum = Math.min(filtered.length, startIdx + pageItems.length);
        if (sumEl) {
          sumEl.textContent = String(labels.pageSummary)
            .replace('{start}', String(startIdx + 1))
            .replace('{end}', String(endNum))
            .replace('{total}', String(filtered.length));
        }
        if (numEl) numEl.textContent = localState.page + ' / ' + totalPages;
        if (pPrev) pPrev.disabled = localState.page <= 1;
        if (pNext) pNext.disabled = localState.page >= totalPages;
      }
    }

    var agBadge = byId(root, 'ag-ns-autoguard-badge');
    if (agBadge && status.autoGuardBadgeText) {
      agBadge.textContent = status.autoGuardBadgeText;
      agBadge.className = 'ag-ns-pill ' + (status.autoGuardBadgeClass || '');
    }
    var btnAgEn = byId(root, 'ag-ns-btn-autoguard-enable');
    var btnAgDis = byId(root, 'ag-ns-btn-autoguard-disable');
    var btnAgRem = byId(root, 'ag-ns-btn-autoguard-remove');
    if (btnAgEn) btnAgEn.disabled = Boolean(status.autoGuardBusy || status.autoGuardDisableEnable);
    if (btnAgDis) btnAgDis.disabled = Boolean(status.autoGuardBusy || status.autoGuardDisableDisable);
    if (btnAgRem) btnAgRem.disabled = Boolean(status.autoGuardBusy || status.autoGuardDisableRemove);

    // 5. 页尾折叠区 1：历史阈值提醒规则 + 全量候选账号
    var rules = data.rules || {};
    var autoQuotaEnabled = data.autoQuotaRefreshEnabled !== false;

    // 自动查询额度关闭提示条（账号与额度页）：可点击直接手动刷新全部
    var acAutoOffBanner = byId(root, 'ag-ac-auto-quota-off-banner');
    if (!autoQuotaEnabled) {
      if (!acAutoOffBanner) {
        var rowsHost = byId(root, 'ag-ac-rows');
        if (rowsHost && rowsHost.parentElement) {
          acAutoOffBanner = doc.createElement('button');
          acAutoOffBanner.type = 'button';
          acAutoOffBanner.id = 'ag-ac-auto-quota-off-banner';
          acAutoOffBanner.className = 'ag-ns-note-box';
          acAutoOffBanner.style.cssText = 'display:block;width:100%;text-align:left;cursor:pointer;margin-bottom:8px;';
          acAutoOffBanner.setAttribute('data-ag-ac-action', 'refreshAll');
          acAutoOffBanner.addEventListener('click', function () {
            var refreshBtnTop = byId(root, 'ag-ac-btn-refresh-all') || byId(root, 'ag-ac-btn-refresh');
            if (refreshBtnTop && typeof refreshBtnTop.click === 'function') refreshBtnTop.click();
          });
          rowsHost.parentElement.insertBefore(acAutoOffBanner, rowsHost);
        }
      }
      if (acAutoOffBanner) {
        acAutoOffBanner.hidden = false;
        acAutoOffBanner.textContent = labels.autoOffClickRefresh || '自动查询已关闭，点击刷新';
      }
    } else if (acAutoOffBanner) {
      acAutoOffBanner.hidden = true;
    }

    // 自动切号总开关与自动查询额度开关联动：关闭自动查询额度时置灰并提示「需开启自动查询额度」
    var asMasterRow = byId(root, 'ag-ns-row-autoSwitchEnabled');
    var ownerDoc = container.ownerDocument || (typeof document !== 'undefined' ? document : null);
    var asMasterSw = byId(root, 'ag-ns-sw-autoSwitchEnabled');
    var asMasterStatus = byId(root, 'ag-ns-status-autoSwitchEnabled');
    var asMasterDisabled = !autoQuotaEnabled || Boolean(rules.masterDisabled);
    var asMasterHint = !autoQuotaEnabled
      ? (rules.needAutoQuotaText || labels.needAutoQuotaEnabled || '需开启自动查询额度')
      : String(rules.masterStatusText || '');
    var asMasterOn = Boolean(rules.autoSwitchEnabled);
    if (asMasterRow) {
      asMasterRow.setAttribute('data-switch-disabled', asMasterDisabled ? 'true' : 'false');
      asMasterRow.style.opacity = asMasterDisabled ? '0.56' : '';
    }
    if (asMasterSw) {
      asMasterSw.classList?.toggle?.('is-on', asMasterOn && autoQuotaEnabled);
      asMasterSw.setAttribute?.('aria-checked', (asMasterOn && autoQuotaEnabled) ? 'true' : 'false');
      asMasterSw.disabled = asMasterDisabled;
      asMasterSw.setAttribute?.('aria-disabled', asMasterDisabled ? 'true' : 'false');
      if (asMasterHint) asMasterSw.setAttribute('data-disabled-hint', asMasterHint);
      else asMasterSw.removeAttribute('data-disabled-hint');
    }
    if (asMasterStatus) {
      asMasterStatus.textContent = asMasterHint;
      asMasterStatus.hidden = !asMasterHint;
      asMasterStatus.setAttribute('data-tone', !autoQuotaEnabled ? 'warn' : (rules.masterStatusTone || 'idle'));
    }

    var targetSel = byId(root, 'ag-ns-sel-autoSwitchTarget');
    var metricSel = byId(root, 'ag-ns-sel-autoSwitchMetric');
    var thInput = byId(root, 'ag-ns-inp-autoSwitchThreshold');
    if (targetSel) {
      var legacyOpt = byId(root, 'ag-ns-opt-legacy-target');
      var isLegacy = !rules.autoSwitchTarget;
      if (legacyOpt) legacyOpt.hidden = !isLegacy;
      if (isLegacy) targetSel.setAttribute('data-legacy-placeholder', 'true');
      else targetSel.removeAttribute('data-legacy-placeholder');
      if (rules.autoSwitchTarget !== undefined && targetSel.value !== String(rules.autoSwitchTarget) && root.activeElement !== targetSel) {
        targetSel.value = String(rules.autoSwitchTarget);
      }
    }
    if (metricSel && rules.autoSwitchMetric !== undefined && metricSel.value !== String(rules.autoSwitchMetric) && root.activeElement !== metricSel) {
      metricSel.value = String(rules.autoSwitchMetric);
    }
    if (thInput && rules.autoSwitchThreshold !== undefined && root.activeElement !== thInput) {
      var thVal = String(rules.autoSwitchThreshold);
      if (thInput.value !== thVal) thInput.value = thVal;
    }

    var asPill = byId(root, 'ag-ns-autoswitch-pill');
    if (asPill && rules.badgeText) {
      asPill.textContent = rules.badgeText;
      asPill.className = 'ag-ns-pill ' + (rules.badgeClass || '');
    }
    var noteMsg = String(rules.noteText || '').trim();
    var asNote = byId(root, 'ag-ns-autoswitch-note');
    var asNoteRow = asNote ? (asNote.closest ? asNote.closest('.ag-ns-row') : asNote.parentElement) : null;
    if (noteMsg) {
      if (!asNote) {
        var rulesBody = byId(root, 'ag-ns-sec-accounts')?.querySelector?.('.ag-ac-details-body');
        if (rulesBody) {
          asNoteRow = doc.createElement('div');
          asNoteRow.className = 'ag-ns-row ag-ns-row-stack';
          asNoteRow.id = 'ag-ns-row-autoswitch-note';
          asNote = doc.createElement('div');
          asNote.id = 'ag-ns-autoswitch-note';
          asNoteRow.appendChild(asNote);
          var masterRow = byId(root, 'ag-ns-row-autoSwitchEnabled');
          if (masterRow && masterRow.parentElement === rulesBody) {
            rulesBody.insertBefore(asNoteRow, masterRow.nextElementSibling || null);
          } else {
            rulesBody.insertBefore(asNoteRow, rulesBody.firstElementChild || null);
          }
        }
      }
      if (asNote) {
        asNote.textContent = noteMsg;
        asNote.className = 'ag-ns-note-box ' + (rules.noteTone === 'error' ? 'is-error' : '');
      }
    } else if (asNoteRow && typeof asNoteRow.remove === 'function') {
      asNoteRow.remove();
    } else if (asNote && typeof asNote.remove === 'function') {
      asNote.remove();
    }
    var asSummary = byId(root, 'ag-ns-autoswitch-live-summary');
    if (asSummary) {
      if (rules.liveSummaryText) {
        asSummary.hidden = false;
        asSummary.textContent = rules.liveSummaryText;
        asSummary.className = 'ag-ns-note-box ' + (rules.liveSummaryTone === 'warn' ? 'is-error' : '');
      } else {
        asSummary.hidden = true;
      }
    }

    var candWrap = byId(root, 'ag-ns-autoswitch-candidates');
    if (candWrap && Array.isArray(rules.candidates)) {
      var candSig = JSON.stringify(rules.candidates);
      if (candWrap.getAttribute('data-cand-sig') !== candSig) {
        candWrap.setAttribute('data-cand-sig', candSig);
        if (typeof candWrap.replaceChildren === 'function') candWrap.replaceChildren();
        else candWrap.innerHTML = '';
        if (rules.candidates.length === 0) {
          var empCand = doc.createElement('span');
          empCand.className = 'ag-ns-row-desc';
          empCand.textContent = rules.emptyCandidatesText || labels.emptyAccounts;
          candWrap.appendChild(empCand);
        } else {
          for (var ci = 0; ci < rules.candidates.length; ci++) {
            var cItem = rules.candidates[ci];
            var lbl = doc.createElement('label');
            lbl.className = 'ag-ns-cand-chip' + (cItem.selected ? ' is-checked' : '');
            lbl.setAttribute('data-account-id', cItem.accountId || cItem.email || '');
            var chk = doc.createElement('input');
            chk.type = 'checkbox';
            chk.value = cItem.email;
            chk.checked = Boolean(cItem.selected);
            var span = doc.createElement('span');
            span.textContent = cItem.label || (hideEmail ? (cItem.maskedEmail || cItem.email) : (cItem.email || cItem.maskedEmail));
            lbl.appendChild(chk);
            lbl.appendChild(span);
            if (cItem.isActive) {
              var curBadge = doc.createElement('span');
              curBadge.className = 'ag-ns-cand-active-tag';
              curBadge.textContent = labels.currentTag;
              lbl.appendChild(curBadge);
            }
            candWrap.appendChild(lbl);
          }
        }
      }
    }

    // 6. 页尾折叠区 2：本机消耗与共享账号额度对照（脏检查）
    var intervals = Array.isArray(data.quotaIntervals) ? data.quotaIntervals : [];
    var cmpCountEl = byId(root, 'ag-ac-compare-count');
    if (cmpCountEl && cmpCountEl.textContent !== String(intervals.length)) cmpCountEl.textContent = String(intervals.length);
    var cmpSig = JSON.stringify([intervals, labels.emptyCompare]);
    var cmpBox = byId(root, 'ag-ac-compare-list');
    if (cmpBox && cmpSig !== localState.lastCompareSig) {
      localState.lastCompareSig = cmpSig;
      if (typeof cmpBox.replaceChildren === 'function') cmpBox.replaceChildren();
      else cmpBox.innerHTML = '';
      if (intervals.length === 0) {
        var ec = doc.createElement('div');
        ec.className = 'ag-ns-row-desc';
        ec.textContent = labels.emptyCompare;
        cmpBox.appendChild(ec);
      } else {
        for (var ivIdx = 0; ivIdx < intervals.length; ivIdx++) {
          var iv = intervals[ivIdx];
          var rowEl = doc.createElement('div');
          rowEl.className = 'ag-ns-kv';
          var topL = doc.createElement('span');
          topL.className = 'ag-ns-v';
          topL.textContent = iv.titleLine || '';
          var botL = doc.createElement('span');
          botL.className = 'ag-ns-k';
          botL.textContent = iv.detailLine || '';
          rowEl.appendChild(topL);
          rowEl.appendChild(botL);
          cmpBox.appendChild(rowEl);
        }
      }
    }

    if (data.clientPrefs && typeof data.clientPrefs === 'object') {
      const cp = data.clientPrefs;
      const swZh = byId(root, 'ag-ac-sw-chinese');
      if (swZh) {
        const on = Boolean(cp.chineseEnabled);
        swZh.classList?.toggle?.('is-on', on);
        swZh.setAttribute('aria-checked', on ? 'true' : 'false');
        swZh.disabled = Boolean(cp.saving);
      }
      const stZh = byId(root, 'ag-ac-status-chinese');
      if (stZh) {
        stZh.hidden = !cp.chineseNeedsRestart;
        if (cp.chineseNeedsRestart) stZh.textContent = cp.pendingRestartLabel || '待重启';
      }
      const swPx = byId(root, 'ag-ac-sw-proxy');
      if (swPx) {
        const on = Boolean(cp.proxyEnabled);
        swPx.classList?.toggle?.('is-on', on);
        swPx.setAttribute('aria-checked', on ? 'true' : 'false');
        swPx.disabled = Boolean(cp.saving);
      }
      const stPx = byId(root, 'ag-ac-status-proxy');
      if (stPx) {
        stPx.hidden = !cp.proxyNeedsRestart;
        if (cp.proxyNeedsRestart) stPx.textContent = cp.pendingRestartLabel || '待重启';
      }
      const pxInp = byId(root, 'ag-ac-input-proxy-url');
      if (pxInp && root.activeElement !== pxInp && !cp.proxyInputDirty) {
        const nextUrl = String(cp.proxyUrl || '');
        if (pxInp.value !== nextUrl) pxInp.value = nextUrl;
      }
      const pxHint = byId(root, 'ag-ac-proxy-hint');
      if (pxHint && cp.proxyStatusText) {
        pxHint.textContent = cp.proxyStatusText;
      }
      const testBtn = byId(root, 'ag-ac-btn-test-proxy');
      if (testBtn) testBtn.disabled = Boolean(cp.proxyTesting || cp.saving);
      const saveBtn = byId(root, 'ag-ac-btn-save-proxy');
      if (saveBtn) saveBtn.disabled = Boolean(cp.saving);
      const needsRestart = Boolean(cp.chineseNeedsRestart || cp.proxyNeedsRestart);
      const restartRow = byId(root, 'ag-ac-row-restart');
      if (restartRow) restartRow.hidden = !needsRestart;
      const prefsBadge = byId(root, 'ag-ac-prefs-badge');
      const maint = data.maintenance && typeof data.maintenance === 'object' ? data.maintenance : null;
      if (maint) {
        const verPill = byId(root, 'ag-ac-update-ver-pill');
        if (verPill) {
          verPill.textContent = maint.badgeText || ('v' + (maint.currentVersion || '1.0.0'));
          verPill.className = 'ag-ns-pill ' + (maint.updateAvailable ? 'is-warn' : 'is-idle');
        }
        const updDesc = byId(root, 'ag-ac-update-desc');
        if (updDesc && maint.statusText) {
          updDesc.textContent = maint.statusText;
        }
        const btnChk = byId(root, 'ag-ac-btn-check-update');
        if (btnChk) btnChk.disabled = Boolean(maint.busy);
        const btnUpd = byId(root, 'ag-ac-btn-apply-update');
        if (btnUpd) {
          btnUpd.disabled = Boolean(maint.busy);
          if (maint.applyBtnLabel) btnUpd.textContent = maint.applyBtnLabel;
        }
        const btnUninst = byId(root, 'ag-ac-btn-uninstall-plugin');
        if (btnUninst) btnUninst.disabled = Boolean(maint.busy);
        const gd = maint.guard && typeof maint.guard === 'object' ? maint.guard : null;
        if (gd) {
          const swGuardEl = byId(root, 'ag-ac-sw-guard');
          if (swGuardEl) {
            const gOn = Boolean(gd.enabled);
            swGuardEl.classList?.toggle?.('is-on', gOn);
            swGuardEl.setAttribute('aria-checked', gOn ? 'true' : 'false');
            swGuardEl.disabled = Boolean(gd.busy || maint.busy || gd.supported === false);
          }
          const guardRowEl = byId(root, 'ag-ac-row-auto-guard');
          if (guardRowEl) {
            guardRowEl.setAttribute('data-switch-disabled', (gd.busy || maint.busy || gd.supported === false) ? 'true' : 'false');
          }
          const guardPillEl = byId(root, 'ag-ac-guard-pill');
          if (guardPillEl && gd.pillText) {
            guardPillEl.textContent = gd.pillText;
            guardPillEl.className = 'ag-ns-pill ' + (gd.pillClass || 'is-idle');
          }
          const guardDescEl = byId(root, 'ag-ac-guard-desc');
          if (guardDescEl && gd.descText) {
            guardDescEl.textContent = gd.descText;
          }
          const btnGuardChk = byId(root, 'ag-ac-btn-guard-check');
          if (btnGuardChk) btnGuardChk.disabled = Boolean(gd.busy || maint.busy);
        }
      }
      if (prefsBadge) {
        if (maint && maint.updateAvailable) {
          prefsBadge.hidden = false;
          prefsBadge.className = 'ag-ns-pill is-warn';
          prefsBadge.textContent = maint.summaryUpdateBadge || '有更新';
        } else if (needsRestart) {
          prefsBadge.hidden = false;
          prefsBadge.className = 'ag-ns-pill is-warn';
          prefsBadge.textContent = cp.pendingRestartLabel || '待重启';
        } else if (cp.summaryBadge) {
          prefsBadge.hidden = false;
          prefsBadge.className = 'ag-ns-pill is-idle';
          prefsBadge.textContent = cp.summaryBadge;
        } else {
          prefsBadge.hidden = true;
        }
      }
    }

    if (data.toastMessage) showToast(root, data.toastMessage);
  }

  return {
    buildNativeSettingsPageCss,
    buildHostAccountsPageHtml,
    initHostAccountsPage,
    renderHostAccountsPage,
    beginAccountQuotaRefreshMotion,
    completeAccountQuotaRefreshMotion,
    buildAccountQuotaBarsSpec,
    formatHumanPoolTitle
  };
})();
