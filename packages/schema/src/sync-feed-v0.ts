/**
 * Sync Feed Protocol V0 — typed stub (no network / no live seeds).
 *
 * Canonical: opensource/heatiris/protocol/SYNC_FEED_V0.md
 * L0–L4 may appear when explicit grant flags are set on the batch.
 * Secret redline kinds (password/token/cookie/api_key) are always rejected.
 */

import type { SyncLevel } from './sync'
import { isGlobalEligibleLayer } from './sync'
import { isSecretRedline } from './event-catalog'

/** Protocol id string embedded in every batch envelope. */
export const SYNC_FEED_PROTOCOL_V0 = 'heatiris.sync.feed/v0' as const

/** Layers allowed on the wire when granted (L0–L4). */
export type FeedWireLevel = SyncLevel

/** Reject codes from SYNC_FEED_V0 §4. */
export type SyncFeedRejectCode =
  | 'UNSIGNED'
  | 'BAD_AUTHOR'
  | 'BAD_CHAIN'
  | 'BAD_MERKLE'
  | 'LAYER_L3'
  | 'LAYER_L4'
  | 'SECRET_REDLINE'
  | 'NO_JOIN'
  | 'NO_L0'
  | 'RATE_LIMIT'
  | 'TOO_LARGE'

/** Single egress event — redline secrets forbidden; L3/L4 need grants. */
export interface FeedEvent {
  id: string
  kind: string
  layer: FeedWireLevel
  ts: number
  /** Must already be redacted for the declared layer. */
  payload?: unknown
}

/** Unsigned body; Ed25519 signs canonical JSON of this object. */
export interface FeedBatchBody {
  authorId: string
  seq: number
  /** SHA-256 hex of prior body; null only when seq === 0. */
  prevBatchHash: string | null
  /** Merkle root over FeedEvent leaf hashes. */
  merkleRoot: string
  createdAt: number
  joinGlobalHotGraph: true
  /**
   * Declared egress layers; must include L0.
   * L3/L4 require matching `grantL3` / `grantL4` flags.
   */
  levels: FeedWireLevel[]
  /** Explicit grant to upload L3 personal content (privacy opt-in). */
  grantL3?: boolean
  /** Explicit grant to upload L4 financial content. */
  grantL4?: boolean
  events: FeedEvent[]
}

/** Signed envelope. */
export interface FeedBatch {
  protocol: typeof SYNC_FEED_PROTOCOL_V0
  body: FeedBatchBody
  /** Ed25519 signature hex (64 bytes → 128 hex chars). */
  signature: string
}

/** POST /v0/batch success. */
export interface BatchPostOk {
  ok: true
  batchHash: string
  seq: number
}

/** POST /v0/batch failure. */
export interface BatchPostErr {
  ok: false
  code: SyncFeedRejectCode
  message: string
}

export type BatchPostResponse = BatchPostOk | BatchPostErr

/** GET /v0/firehose response stub. */
export interface FirehoseResponse {
  batches: FeedBatch[]
  nextCursor: string | null
}

/**
 * Local / seed relay HTTP paths (Phase B loopback under `hi serve`).
 * Protocol draft also documents short `/v0/*`; implementations use `/api/relay/v0/*`.
 */
export const SYNC_FEED_HTTP_V0 = {
  postBatch: 'POST /api/relay/v0/batch',
  getFirehose: 'GET /api/relay/v0/firehose',
  getStatus: 'GET /api/relay/v0/status',
} as const

/** True if level may appear in a feed batch (when granted). */
export function isFeedWireLevel(level: SyncLevel): level is FeedWireLevel {
  return isGlobalEligibleLayer(level)
}

/**
 * Structural gate for a batch body (no crypto). Returns reject code or null.
 * Callers still MUST verify Ed25519 + merkle + hash chain.
 *
 * - Secret redline kinds → `SECRET_REDLINE` (always)
 * - L3 without `grantL3 === true` → `LAYER_L3`
 * - L4 without `grantL4 === true` → `LAYER_L4`
 */
export function rejectFeedBatchBody(body: FeedBatchBody): SyncFeedRejectCode | null {
  if (!body || typeof body !== 'object') return 'BAD_AUTHOR'
  if (typeof body.authorId !== 'string' || !body.authorId.startsWith('hi')) {
    return 'BAD_AUTHOR'
  }
  if (body.joinGlobalHotGraph !== true) return 'NO_JOIN'
  if (!Array.isArray(body.levels) || !body.levels.includes('L0')) return 'NO_L0'

  const grantL3 = body.grantL3 === true
  const grantL4 = body.grantL4 === true

  for (const lv of body.levels as string[]) {
    if (lv === 'L3' && !grantL3) return 'LAYER_L3'
    if (lv === 'L4' && !grantL4) return 'LAYER_L4'
    if (lv !== 'L0' && lv !== 'L1' && lv !== 'L2' && lv !== 'L3' && lv !== 'L4') {
      return 'NO_L0'
    }
  }

  if (!Array.isArray(body.events)) return 'TOO_LARGE'
  for (const ev of body.events) {
    if (!ev || typeof ev !== 'object') return 'TOO_LARGE'
    const kind = (ev as { kind?: string }).kind
    if (typeof kind === 'string' && isSecretRedline(kind)) return 'SECRET_REDLINE'
    const layer = (ev as { layer?: string }).layer
    if (layer === 'L3' && !grantL3) return 'LAYER_L3'
    if (layer === 'L4' && !grantL4) return 'LAYER_L4'
    if (
      layer !== 'L0' &&
      layer !== 'L1' &&
      layer !== 'L2' &&
      layer !== 'L3' &&
      layer !== 'L4'
    ) {
      return 'LAYER_L3'
    }
  }

  if (body.seq === 0 && body.prevBatchHash !== null) return 'BAD_CHAIN'
  if (body.seq > 0 && (typeof body.prevBatchHash !== 'string' || !body.prevBatchHash)) {
    return 'BAD_CHAIN'
  }
  return null
}
