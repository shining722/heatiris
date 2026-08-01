# HeatIris client UX — Home nav / default EN / demo seed

## Problem pattern

Local product felt “broken” because: (1) `/` forced Graph, so Home was unreachable by habit; (2) locale followed `navigator.language` so Chinese machines never saw English default; (3) mark/fallback mixed draft paths and「虹」; (4) no one-click path from toy NDJSON → live graph.

## Method

1. **Landing = hub**: serve `/` → `/index.html`; Graph is an explicit CTA/menu. Tauri menus mirror: Home / Graph / Settings(`#sync`).
2. **Locale = opt-in only**: `detect()` reads `localStorage.heatiris_locale` when supported; else `en`. Never `navigator.language`.
3. **Assets via serve map**: put mark at `client/assets/heatiris-mark.png` (+ parent `assets/`); pages use `/assets/…`; serve prefers client then parent.
4. **Demo API thin wrapper**: `POST /api/demo/seed` resolves `examples/toy-events.ndjson`, reuses `runIngest` (+ optional `runSync` / earn); `GET|POST /api/demo/scenario` = scenario `demo=1`.
5. **Monorepo first**: edit `packages/heatiris-cli`, then `sync-from-monorepo.mjs`; boot changes → `sync-dist-ui.mjs`.

## Smoke checklist

- `GET /` → 302 `/index.html`
- `GET /assets/heatiris-mark.png` → 200
- `POST /api/demo/seed` → `accepted≈10`
- `GET /api/graph/scenario?demo=1` → `demo=true`, forward/backward/topPaths present
- Fresh browser (no locale key) → EN; after click 中文 → zh-CN persists
