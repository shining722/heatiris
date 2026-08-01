# `@heatiris/reward`

**HeatIris** — path analysis for contributor reward signals on a local knowledge & planning graph.

Electron/IPC-free. Extracted from legacy cockpit `beam-search-engine` for OSS R2 readiness.

## Analysis modes

| Mode | Status | API |
|------|--------|-----|
| **beam** | ✅ Implemented | `beamSearch` / `multiSourceBeamSearch` |
| **induction** | Planned (R2+) | backward induction over DAG |
| **meeting** | Planned (R2+) | meeting-face convergence |

Constants: `REWARD_MODES` (`'beam' | 'induction' | 'meeting'`).

## Public API

```ts
import {
  beamSearch,
  multiSourceBeamSearch,
  scoreNode,
  scorePath,
  DEFAULT_BEAM_CONFIG,
  REWARD_MODES,
} from '@heatiris/reward'
import type {
  RewardGraphStore,
  RewardNode,
  RewardEdge,
  BeamSearchConfig,
  BeamSearchResult,
} from '@heatiris/reward'

// Inject any store with getNode + getChildren (e.g. @heatiris/core HeatIrisGraphStore)
const result = await beamSearch(store, startNodeId, { maxHops: 5, topK: 10 })
```

### Injected graph interface

`RewardGraphStore` only needs:

- `getNode(id) → RewardNode | null`
- `getChildren(id) → { node, edge }[]`

`@heatiris/core` `DcGraphStore` / `HeatIrisGraphStore` satisfy this structurally — no adapter required.

Scoring types (`RewardNode` / `RewardEdge`) are a **minimal scorable subset** of BinTree graph types so this package stays free of Cozo / Electron.

## Out of scope (Track F)

**Finance / BOPM / Black-Scholes terminal valuation stays OUT.**  
The legacy cockpit may still call a private `pricing-engine`; that path is a separate optional plugin track (`@heatiris/finance`), not a hard dependency of this package.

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

If the local graph has no nodes, the CLI prints ingest guidance. (CLI command is `analyze`; implementation imports `@heatiris/reward`.)

## Dev

```bash
pnpm --filter @heatiris/reward typecheck
pnpm --filter @heatiris/reward test
```

See [`opensource/heatiris/README.md`](../../opensource/heatiris/README.md).
