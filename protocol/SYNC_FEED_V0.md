# HeatIris Sync Feed Protocol — V0 (draft stub)

> **Status:** protocol draft only. No live seed hosting required.  
> **Decision (D2):** 托管不急，先做协议 — seed relay operators / count deferred.  
> **Types:** `@heatiris/schema` → `sync-feed-v0.ts`  
> **Design note:** monorepo `docs/design/2607302250-HeatIris同步协议V0草纲.md`

Phase B shape: each client is a local PDS; optional **seed relay** accepts signed batches (L0–L4 when explicitly granted), **always rejects secret redline** (password / token / cookie / api_key), and exposes a firehose. Implementations may use a local loopback relay or in-process mock — **no production seeds**.

---

## 1. Identity & signing

| Field | Rule |
|-------|------|
| Account id | `hi` + lowercase hex of raw Ed25519 public key (32 bytes) — same as `@heatiris/identity` |
| Signature alg | **Ed25519** (frozen D1) |
| Signed bytes | Canonical JSON of `FeedBatchBody` (UTF-8), **excluding** `signature` |
| `signature` | lowercase hex of 64-byte Ed25519 signature |

Relay verifies: `verify(publicKeyRaw, bodyBytes, signature)` where `publicKeyRaw` is derived from `authorId` (`hi…` → 64 hex).

---

## 2. Batch schema (signed feed)

```text
FeedBatch {
  protocol: "heatiris.sync.feed/v0"
  body: FeedBatchBody
  signature: hex64          // Ed25519 over canonical body
}

FeedBatchBody {
  authorId: "hi" + hex64    // pubkey id
  seq: u64                  // per-author monotonic batch sequence
  prevBatchHash: hex64 | null   // hash chain; null only for seq=0
  merkleRoot: hex64         // Merkle root over leaf hashes of events[]
  createdAt: epoch_ms
  joinGlobalHotGraph: true  // must be true to POST
  levels: ("L0"|"L1"|"L2"|"L3"|"L4")[]  // declared egress layers; L0 required
  grantL3?: boolean         // MUST be true if levels/events include L3
  grantL4?: boolean         // MUST be true if levels/events include L4
  events: FeedEvent[]
}

FeedEvent {
  id: string                // stable idempotency key
  kind: string              // EVENT_CATALOG key
  layer: "L0"|"L1"|"L2"|"L3"|"L4"
  ts: epoch_ms
  payload?: unknown         // must already be redacted; never secret redline
}
```

### Hash / Merkle

- **Event leaf:** `SHA-256(canonical JSON of FeedEvent)` → 32-byte hex.
- **`merkleRoot`:** binary Merkle over leaves (odd leaf duplicated); empty batch → hash of empty string.
- **`batchHash`:** `SHA-256(canonical JSON of FeedBatchBody)` — used as content id and next `prevBatchHash`.
- Chain rule: if `seq > 0`, `prevBatchHash` MUST equal the prior accepted `batchHash` for `authorId`.

---

## 3. Relay HTTP (draft)

Local loopback under `hi serve` uses base path **`/api/relay/v0`**.  
(Short `/v0/*` remains the conceptual prefix; implementations map to `/api/relay/v0/*`.)  
Content-Type: `application/json`.

### `POST /api/relay/v0/batch`

Upload one signed batch.

**200** `{ "ok": true, "batchHash": "<hex64>", "seq": <u64>, "duplicate"?: boolean }`

**4xx** `{ "ok": false, "code": <RejectCode>, "message": "<short>" }`

### `GET /api/relay/v0/firehose`

Pull accepted batches (index cursor).

Query: `?since=<u64>&limit=<1..100>` (default `since=0`, limit 50).  
`since` is the inclusive firehose index (0-based).

**200** `{ "batches": FeedBatch[], "nextCursor": string | null, "nextSince": number | null }`

### `GET /api/relay/v0/status`

**200** `{ "ok": true, "mode": "local-memory", "accepted": <n>, "authors": <n>, ... }`

No auth in V0 stub (local/dev). Production auth / allowlists are out of scope.

---

## 4. Reject codes (protocol-hard)

| Code | When |
|------|------|
| `UNSIGNED` | missing/invalid signature |
| `BAD_AUTHOR` | `authorId` not valid `hi`+hex64 |
| `BAD_CHAIN` | `prevBatchHash` / `seq` mismatch |
| `BAD_MERKLE` | `merkleRoot` ≠ recomputed |
| `LAYER_L3` | L3 in levels/events **without** `grantL3 === true` |
| `LAYER_L4` | L4 in levels/events **without** `grantL4 === true` |
| `SECRET_REDLINE` | any event kind is password/token/cookie/api_key (`isSecretRedline`) |
| `NO_JOIN` | `joinGlobalHotGraph` ≠ true |
| `NO_L0` | `levels` lacks `L0` |
| `RATE_LIMIT` | per-author quota (stub) |
| `TOO_LARGE` | batch over size limit (stub: 256 KiB) |

**Secret redline is always rejected** — UI prefs and L3 grants are not sufficient; relays MUST enforce `isSecretRedline` / `NEVER_SYNC_KINDS` here.

**L3/L4 are allowed only with explicit batch grant flags** (`grantL3` / `grantL4`), matching client `SyncSettings.levels` opt-in.

---

## 5. Phase B without live seeds

| Mode | Purpose |
|------|---------|
| **Offline pack/verify** | `hi feed pack` / `hi feed verify` (+ `@heatiris/sync`) — local Ed25519 batch; no POST |
| **Local relay** | `LocalRelay` + `hi serve` `/api/relay/v0/*`; CLI `hi feed push` / `hi feed pull` |
| **Inproc push** | `hi feed push --relay inproc` — same accept path without HTTP (pipeline/CI) |
| **File / seed relay** | `createFileRelay` + `@heatiris/relay` (`heatiris-relay`, `:7789`); `config.relayUrl` / UI |
| **Serve pack API** | `POST /api/feed/pack` on `hi serve` — client builds signed batch for later relay |
| **Public seed (ops)** | Optional: `heat.ipcoin.club` — see `deploy/README.md` |

Local loopback V0 still works without DNS/TLS; public seed is optional ops.

---

## 6. Non-goals (V0)

- Blockchain / global consensus / tokens  
- Sync of login passwords / auth secrets (redline)  
- AppView / indexer query API (Phase C)  
- Peer discovery beyond static seed list (later)
