# `@heatiris/core`

**HeatIris** — local Cozo-backed graph store (R1).

```ts
import { tryOpenHeatIrisStore, ingestEvents } from '@heatiris/core'
import type { HeatIrisEvent } from '@heatiris/schema'

const opened = await tryOpenHeatIrisStore({ dataDir: './.heatiris' })
if (opened.ok) {
  await ingestEvents(opened.store, [
    { kind: 'window_switch', layer: 'L0' },
    { kind: 'button_click' }, // auto-layer → L1
  ] satisfies HeatIrisEvent[])
  await opened.store.close()
}
```

## Notes

- `graph-store.ts` is a copy of legacy `DcGraphStore` with `@heatiris/schema` types.
- Nodes/edges may carry `layer` / `syncLayer` (mirrored into props).
- Cozo open failures return a graceful `{ ok: false, error }` via `tryOpenHeatIrisStore`.

See [`opensource/heatiris/README.md`](../../opensource/heatiris/README.md).
