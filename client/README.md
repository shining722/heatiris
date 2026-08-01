# HeatIris client

Local light-client Web UI (**separate from the commercial host product**). Served by `heatiris serve` / `hi serve` (default `http://127.0.0.1:7788/`).  
**Desktop shell (Tauri, not Electron)**: see [`../app/`](../app/) — `pnpm hi:app`.

> 中文：本目录为 HeatIris 本地轻客户端；默认语言为英文，工具栏可切换 **EN | 中文**（`localStorage.heatiris_locale`）。

Use for sync policy, account keys, pricing analysis / points, and local landing stats. **Graph 3D workbench**: `graph.html`.

Static root: `opensource/heatiris/client` (`serve` reads `index.html` / `graph.html` from here).

## i18n

| File | Role |
|------|------|
| `i18n.js` | Tiny loader: `localStorage.heatiris_locale` → `navigator.language` → fallback **`en`**; `t(key)`, `setLocale(lang)`, `data-i18n` / `data-i18n-title` |
| `i18n/en.json` | English (default) |
| `i18n/zh-CN.json` | Simplified Chinese |

Document `lang` defaults to `en`; switches to `zh-CN` when Chinese is selected.

## Sync layers (L0–L4)

- Local collection/view: always L0–L4.
- Global join: L0 mandatory; **L1–L4 opt-in upload**.
- L3/L4: privacy/financial **may** sync when checked; **passwords / tokens / cookies / API keys never** (schema redline).

Talks to JSON API on the same origin:

| Route | Purpose |
|-------|---------|
| `GET /api/health` | Liveness + `dataDir` |
| `GET/POST /api/account*` | Keypair account (`hi:` pubkey) + optional email/phone |
| `GET/POST /api/sync` | Global sync policy (`joinGlobalHotGraph` + L0–L4 opt-in; secrets never) |
| `GET /api/stats` | `byLayer` / `fileEvents` / `store` / nodes·edges |
| `GET /api/events?limit=20` | `events.ndjson` landing preview |
| `GET /api/graph` | Graph nodes/edges; `?demo=1` forces demo |
| `GET /api/graph/scenario` | BinTree scenario (`forward`/`backward`/`topPaths`); `?demo=1` → `demo-scenario.json` |
| `POST /api/analyze` | Beam path / pricing analysis; response includes `topPaths` for highlight |
| `GET /api/points` · `POST /api/points/earn-demo` | Points |

## Pages

| File | Description |
|------|-------------|
| `index.html` | Client: account / sync / stats / analyze; CTA to graph workbench |
| `graph.html` | BinTree workbench (three.js r160): node list · 3D · path cards; F0/B0 start/end |
| `demo-scenario.json` | Demo scenario aligned with legacy cockpit workbench |

## Index sections

1. Banner — local light client (separate product); dataDir
2. Account — `hi:` pubkey, email/phone
3. Global sync — join + L0–L4 upload checkboxes (L3/L4 opt-in with warning)
4. Local collect/view — L0–L4 always local
5. Local landing — `/api/stats` + events preview
6. Pricing analysis / points

## Graph interactions (`graph.html`)

- Layout: **left nodes | center 3D | right path cards**
- Bidirectional: F0 start · B0 end · meet plane · `topPaths` tubes
- Side view moves camera only (**no flatten**)
- First open highlights **path #1** (full F0→B0)
- Demo data → `?demo=1`; empty API falls back to demo
- Analyze refresh → `POST /api/analyze` then reload

## Run

```bash
# monorepo
pnpm heatiris -- serve --port 7788
# or
pnpm hi -- serve
```

Open the printed URL. Brand mark: `../assets/heatiris-mark-draft.png`.

Smoke:

```bash
# API scenario
curl -s "http://127.0.0.1:7788/api/graph/scenario?demo=1" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const j=JSON.parse(d);console.log(j.forward?.id,j.backward?.id,j.topPaths?.length)})"

# i18n default en keys resolve (no server)
node -e "const en=require('./i18n/en.json'); const zh=require('./i18n/zh-CN.json'); function t(c,k){return k.split('.').reduce((a,p)=>a&&a[p],c)}; const keys=['page.indexTitle','sync.l3Tag','graph.labelStartF0','graph.badgeEnd']; for (const k of keys){ if(!t(en,k)) throw new Error('missing en '+k); if(!t(zh,k)) throw new Error('missing zh '+k); } console.log('ok', t(en,'page.indexTitle'), '|', t(zh,'page.indexTitle'));"
```

Opening `index.html` / `graph.html` as a file works in degraded offline mode (`demo-scenario.json`); locale JSON needs HTTP (or `file:` fetch) for full i18n apply.
