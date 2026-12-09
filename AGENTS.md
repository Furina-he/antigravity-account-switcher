# Development and installation

## Source changes

- Edit modular renderer code in `src/renderer/` (`i18n.js`, `nav-align.js`, `feedback.js`, `accounts-page.js`, `host-settings.js`, `sidebar-account.js`, `switch-overlay.js`, `main.js`), then run `npm run build:renderer`.
  `meter-renderer.js` is the generated bundle; include it with renderer changes.
- Run `npm test` after source changes. Tests use isolated temporary directories for state and mock ASAR archives.
- Keep local credentials, avatars, backups, `.live-session.json` and logs outside the repository.
- Runtime uses only Node.js built-ins (>= 22.4.0) and the bundled `asar-engine.js`. No `npm install` is needed.

## Scope constraints

- Keep Antigravity's native titlebar, menu bar, window close behavior, and right/workspace sidebars untouched.
- Retain strictly two Shadow DOM UI surfaces ported from upstream v0.9.9:
  1. Bottom-left account capsule (`#ag-sidebar-account-host`, `#ag-sidebar-account-popover-host`, `#ag-sidebar-quota-portal-host`), converging native `[data-testid="settings-button"]` cleanly and restoring it on `dispose()`.
  2. Native Settings modal sibling tab **「账号与额度」** (`#ag-cm-host-settings-accounts-nav`, `#ag-cm-host-accounts-page`) with `AGHostSettingsNavAlign` native typography alignment, plus a collapsed footer section (`#ag-ac-sec-prefs`) for one-click update/uninstall (`meter-maintenance.js`), lightweight desktop-update auto-recovery (`meter-guard.js`), Chinese localization, and No-TUN proxy settings.
- Do NOT inject any other Settings tabs (`#ag-cm-host-settings-nav`, `#ag-cm-host-settings-compact-nav`, `#ag-cm-host-settings-glow-nav`), topbar clusters (`#ag-context-meter`), token usage profiles, auto-switch rules, or quota comparison ledgers.
- Do not inject request interceptors (`fetch` / `XMLHttpRequest` / `__JETSKI_LS_CLIENT_DECORATOR__`), `history` patches, or binary patchers.
- Keep `i18n/i18n-runtime.js` strictly translation-only (no brand-name rewriting or `document.title` hooking).

## Installation

Run installation commands only when installation or updating the local client is explicitly requested.

```sh
node cli.js check
node cli.js install
node cli.js status
```

Pass `--path "<path-to-app.asar>"` for a custom installation.
Check `asarPatched` and `liveWindow.active` separately in `status` output.
Do not terminate the host Antigravity client from an agent session running inside Antigravity. If `app.asar` is locked, report the failure and let the user exit Antigravity before retrying.

Other commands:

- `node cli.js live`: hot-inject into a running CDP-enabled window without patching `app.asar`.
- `node cli.js restore`: restore the recorded backup (or pass `--in-place` for surgical removal) and automatically disable any registered auto-recovery task.
- `node cli.js guard:status|enable|disable|check`: manage the lightweight desktop-update auto-recovery guard (auto-enabled on install unless explicitly disabled; zero persistent idle RAM).
