# `@heatiris/cli`

**HeatIris** — CLI. Runtime loads TypeScript via `tsx`.  
Bins: **`heatiris`** (primary) · **`hi`** (short alias, same entry).

```bash
# from monorepo root
pnpm heatiris -- help
pnpm hi -- help

pnpm heatiris -- init
pnpm heatiris -- account new
pnpm heatiris -- account show
pnpm heatiris -- account delete --yes
pnpm heatiris -- account set-email you@example.com
pnpm heatiris -- account export-pub
pnpm heatiris -- layers
pnpm heatiris -- ingest ./opensource/heatiris/examples/toy-events.ndjson
pnpm heatiris -- stats
pnpm heatiris -- analyze
pnpm heatiris -- points balance
pnpm heatiris -- points earn-demo
pnpm heatiris -- points redeem --model local-llm --points 100
pnpm heatiris -- run ./opensource/heatiris/examples/analyze.pipeline.yaml
pnpm heatiris -- serve --port 7788

# or filter form (INIT_CWD keeps paths relative to shell cwd)
pnpm --filter @heatiris/cli heatiris -- ingest ./opensource/heatiris/examples/toy-events.ndjson
pnpm --filter @heatiris/cli hi -- sync --join-global
```

## Paths

Relative ingest / `--data-dir` / pipeline paths resolve from the **invocation directory**:
`HEATIRIS_CWD` → `INIT_CWD` (pnpm) → `process.cwd()`.
Default data dir: `{invokeDir}/.heatiris`.

Commands `ingest` / `stats` / `analyze` / `serve` / `account show|new` auto-init config when missing (`[heatiris] auto-init`).

Account recreate: `account delete --yes` then `account new` (or `account new --force`).

## Commands

| Command | Behavior |
|---------|----------|
| `init` | Write `.heatiris/config.json` with `DEFAULT_LOCAL_SYNC` |
| `sync --join-global` | Set `joinGlobalHotGraph` + force L0; keep prior L1–L4 opt-ins |
| `ingest <file>` | NDJSON / JSON array via `@heatiris/core` `ingestEvents` |
| `stats` | Open Cozo if possible; else config + `events.ndjson` count |
| `layers` | Print L0–L4 definitions from `@heatiris/schema` |
| `analyze [--start id]` | `beamSearch` via `@heatiris/reward`; guidance if empty |
| `points …` | Ledger balance / earn-demo / redeem |
| `account …` | Ed25519 keypair account (`@heatiris/identity`) |
| `run <pipeline.yaml>` | YAML/JSON steps: init · ingest · analyze · points · sync |
| `serve [--port]` | Local JSON API + `opensource/heatiris/client` UI |

## Runtime

`bin/heatiris.mjs` → `tsx/esm/api` register → `src/main.ts` → workspace packages.
