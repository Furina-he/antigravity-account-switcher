# Development and installation

## Source changes

- Edit renderer code in `src/renderer/` (`style.css`, `template.html`, `main.js`), then run `npm run build:renderer`.
  `meter-renderer.js` is the generated bundle; include it with renderer changes.
- Run `npm test` after source changes. Tests use isolated temporary directories for state and mock ASAR archives.
- Keep local credentials, backups, `.live-session.json` and logs outside the repository.
- Runtime uses only Node.js built-ins (>= 22.4.0) and the bundled `asar-engine.js`. No `npm install` is needed.

## Scope constraints

- Keep Antigravity's native titlebar, menu bar, window close behavior, and native settings page untouched.
- Mount the switcher strictly inside Shadow DOM (`#ag-account-switcher`) at the bottom-left sidebar account area (with a subtle bottom-left floating fallback when the sidebar is collapsed).
- Do not inject global host stylesheets, request interceptors (`fetch` / `XMLHttpRequest` / `__JETSKI_LS_CLIENT_DECORATOR__`), `history` patches, or binary patchers.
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
- `node cli.js restore`: restore the recorded backup (or pass `--in-place` for surgical removal).
