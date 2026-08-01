# `@heatiris/schema`

**HeatIris** — public schema package (R1 scaffold).

## Contents

- DAGE-v2 node/edge/engine types (`dage-schema-v2`)
- DataIngestion event contracts (`dage-ingest`)
- Client sync switches: `SyncLevel` L0–L4, `SyncSettings`, `HeatIrisEvent` (`sync`)
- Sync feed V0 stub: `FeedBatch` / `rejectFeedBatchBody` (`sync-feed-v0`) — see `protocol/SYNC_FEED_V0.md`
- Normative event kinds: `EVENT_CATALOG` / `layerOfEvent` / `isSecretRedline` (`event-catalog`)

## SyncLevel

| Level | Meaning |
|-------|---------|
| L0 | coarse macros (session/window/app; no payloads) |
| L1 | fine UI acts (stableIds; no values) |
| L2 | structure / nav (path/panel/tool/field names; no values) |
| L3 | personal content (MAY opt into global sync; secrets excluded) |
| L4 | financial (MAY opt into global sync) |

## Usage

```ts
import {
  NODE_TYPES,
  type IngestEvent,
  type HeatIrisEvent,
  type SyncSettings,
  DEFAULT_LOCAL_SYNC,
  DEFAULT_JOIN_GLOBAL,
  assertSyncSettings,
  layerOfEvent,
  EVENT_CATALOG,
  isSecretRedline,
  NEVER_SYNC_KINDS,
} from '@heatiris/schema'

assertSyncSettings(DEFAULT_JOIN_GLOBAL) // L0 required; L3/L4 allowed if explicit
assertSyncSettings({
  enabled: true,
  joinGlobalHotGraph: true,
  levels: ['L0', 'L3', 'L4'], // explicit privacy/financial grant
})
isSecretRedline('password_secret') // → true (always stripped)
```

## Boundary

- No Electron / commercial-host UI dependencies.
- Lives inside the upstream private monorepo for now; later mirrored to the public `heatiris` repo.

See [`opensource/heatiris/README.md`](../../opensource/heatiris/README.md).
