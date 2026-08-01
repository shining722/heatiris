# `@heatiris/reward`

**HeatIris** — path analysis for contributor reward signals on a local knowledge & planning graph.

Electron/IPC-free. Extracted from legacy cockpit `beam-search-engine` for OSS R2 readiness.

## Analysis modes

| Mode | Status | API |
|------|--------|-----|
| **beam** | ✅ Implemented | `beamSearch` / `multiSourceBeamSearch` |
| **induction** | Planned (R2+) | backward induction over DAG |
| **meeting** | Planned (R2+) | meeting-face convergence |

Mode constants: `'beam' | 'induction' | 'meeting'`.

## Public API

```ts
import {
  beamSearch,
  multiSourceBeamSearch,
  scoreNode,
  scorePath,
  DEFAULT_BEAM_CONFIG,
} from '@heatiris/reward'
import type {
  BeamSearchConfig,
  BeamSearchResult,
} from '@heatiris/reward'

// Inject any store with getNode + getChildren (e.g. @heatiris/core HeatIrisGraphStore)
const result = await beamSearch(store, startNodeId, { maxHops: 5, topK: 10 })
```

### Injected graph interface

The reward graph store only needs:

- `getNode(id) → node | null`
- `getChildren(id) → { node, edge }[]`

`@heatiris/core` `DcGraphStore` / `HeatIrisGraphStore` satisfy this structurally — no adapter required.

Scoring node/edge types are a **minimal scorable subset** of BinTree graph types so this package stays free of Cozo / Electron.

## Path finance (thin)

`valuatePathFinance` / `blackScholesCall` / `bopmAmericanCall` provide Electron-free S/K → BS/BOPM ranking for HeatIris `/api/graph/paths`. Full Track F plugin surface (`@heatiris/finance`) remains optional; this is the minimal port used by the CLI path API.

## Scoring model (beam)

```
pathScore = Σ (edgeWeight_i × nodeScore_i × gamma^hop_i)
nodeScore = f(roi, v, reward, planPower?, metrics?) × p
```

## CLI

```bash
pnpm --filter @heatiris/cli heatiris -- analyze --data-dir ./.heatiris
pnpm --filter @heatiris/cli heatiris -- analyze --data-dir ./.heatiris --start <nodeId>
```

If the local graph has no nodes, the CLI prints ingest guidance. (`analyze` is the documented command; implementation imports `@heatiris/reward`.)

## Dev

```bash
pnpm --filter @heatiris/reward typecheck
pnpm --filter @heatiris/reward test
```

See [`opensource/heatiris/README.md`](../../opensource/heatiris/README.md).
