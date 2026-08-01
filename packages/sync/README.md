# `@heatiris/sync`

Phase B sync-feed packer / verifier / local + file-backed relay.

- Build signed `FeedBatch` from L0–L4 events (grants + secret redline)
- Verify Ed25519 with `hi` + pubkey id (`authorId`)
- Canonical JSON + Merkle root per `protocol/SYNC_FEED_V0.md`
- `LocalRelay` — in-memory accept / firehose / status for loopback (`hi serve`)
- `createFileRelay(dataDir)` — JSONL persist (`batches.ndjson`) + authorId:seq index; survives restart

```ts
import { packFeedBatch, verifyFeedBatch, createLocalRelay, createFileRelay } from '@heatiris/sync'
```

CLI: `hi feed pack` / `hi feed verify` / `hi feed push` / `hi feed pull`  
Serve: `POST /api/relay/v0/batch`, `GET /api/relay/v0/firehose`, `GET /api/relay/v0/status`  
Seed: `@heatiris/relay` / `heatiris-relay` (file persist, `0.0.0.0:7789`)
