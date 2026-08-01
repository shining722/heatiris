# `@heatiris/cli`

**HeatIris** — CLI (R1+). Runtime loads TypeScript via `tsx`.

```bash
# from monorepo root
pnpm heatiris -- help
pnpm heatiris -- init
pnpm heatiris -- layers
pnpm heatiris -- ingest ./opensource/heatiris/examples/toy-events.ndjson
pnpm heatiris -- stats
pnpm heatiris -- analyze
pnpm heatiris -- points
pnpm heatiris -- points balance
pnpm heatiris -- points earn-demo
pnpm heatiris -- points redeem --model local-llm --points 100

# or filter form
pnpm --filter @heatiris/cli heatiris -- sync --join-global
```

## Commands

| Command | Behavior |
|---------|----------|
| `init` | Write `.heatiris/config.json` with `DEFAULT_LOCAL_SYNC` |
| `sync --join-global` | Set `joinGlobalHotGraph` + force L0; keep prior L1–L4 opt-ins |
| `ingest <file>` | NDJSON / JSON array via `@heatiris/core` `ingestEvents` |
| `stats` | Open Cozo if possible; else config + `events.ndjson` count |
| `layers` | Print L0–L4 definitions from `@heatiris/schema` |
| `analyze [--start id]` | `beamSearch` via `@heatiris/reward`; guidance if empty |
| `points` | Show earn weights + redeem rate table |
| `points balance` | File-backed ledger balance under `--data-dir` |
| `points earn-demo` | Demo user L0–L2 upload + provider/service stubs |
| `points redeem --model X --points N` | Redeem → million-token quota |

## Runtime

`bin/heatiris.mjs` → `tsx/esm/api` register → `src/main.ts` → real workspace packages.
