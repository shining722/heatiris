# `@heatiris/schema`

**HeatIris** — public schema package (R1 scaffold).

## Contents

- DAGE-v2 node/edge/engine types (`dage-schema-v2`)
- DataIngestion event contracts (`dage-ingest`)
- Client sync switches: `SyncLevel` L0–L4, `SyncSettings`, `HeatIrisEvent` (`sync`)
- Sync feed V0 stub + `isSecretRedline` / `NEVER_SYNC_KINDS` (`event-catalog`)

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
  isSecretRedline,
} from '@heatiris/schema'

assertSyncSettings(DEFAULT_JOIN_GLOBAL) // L0 required; L3/L4 allowed if explicit
isSecretRedline('password_secret') // → true
```

## Boundary

- No Electron / commercial-host UI dependencies.
- Maintained as a public mirror; may also live as `opensource/heatiris` inside an upstream private monorepo.

See [../README.md](../README.md).
