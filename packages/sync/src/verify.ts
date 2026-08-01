/**
 * Local Sync Feed V0 verifier (Ed25519 + merkle + grants / redline).
 * No network / no live seeds.
 */

import {
  SYNC_FEED_PROTOCOL_V0,
  rejectFeedBatchBody,
  type FeedBatch,
  type SyncFeedRejectCode,
} from '@heatiris/schema'
import { isPublicKeyId, verifyMessage } from '@heatiris/identity'
import { canonicalize } from './canonical.js'
import { batchHash, merkleRootOfEvents } from './merkle.js'

export interface VerifyFeedOk {
  ok: true
  batchHash: string
  seq: number
  authorId: string
  eventCount: number
}

export interface VerifyFeedErr {
  ok: false
  code: SyncFeedRejectCode
  message: string
}

export type VerifyFeedResult = VerifyFeedOk | VerifyFeedErr

export interface VerifyFeedOptions {
  /**
   * When set (seq > 0), require body.prevBatchHash === expectedPrevBatchHash.
   * Local offline verify may omit (only checks seq/null consistency via rejectFeedBatchBody).
   */
  expectedPrevBatchHash?: string | null
  /** Optional expected author (`hi…`). */
  expectedAuthorId?: string
}

/**
 * Verify a signed feed batch: protocol, structure, merkle, Ed25519.
 */
export function verifyFeedBatch(
  batch: FeedBatch,
  opts: VerifyFeedOptions = {},
): VerifyFeedResult {
  if (!batch || typeof batch !== 'object') {
    return { ok: false, code: 'UNSIGNED', message: 'missing batch' }
  }
  if (batch.protocol !== SYNC_FEED_PROTOCOL_V0) {
    return { ok: false, code: 'UNSIGNED', message: `unsupported protocol: ${String(batch.protocol)}` }
  }
  if (!batch.body || typeof batch.signature !== 'string' || !batch.signature) {
    return { ok: false, code: 'UNSIGNED', message: 'missing body or signature' }
  }

  const body = batch.body
  if (!isPublicKeyId(body.authorId)) {
    return { ok: false, code: 'BAD_AUTHOR', message: 'authorId must be hi + 64 hex' }
  }
  if (opts.expectedAuthorId && body.authorId !== opts.expectedAuthorId) {
    return { ok: false, code: 'BAD_AUTHOR', message: 'authorId mismatch' }
  }

  const structural = rejectFeedBatchBody(body)
  if (structural) {
    return { ok: false, code: structural, message: `rejected: ${structural}` }
  }

  const recomputedMerkle = merkleRootOfEvents(body.events)
  if (recomputedMerkle !== body.merkleRoot) {
    return { ok: false, code: 'BAD_MERKLE', message: 'merkleRoot mismatch' }
  }

  if (opts.expectedPrevBatchHash !== undefined && body.seq > 0) {
    if (body.prevBatchHash !== opts.expectedPrevBatchHash) {
      return { ok: false, code: 'BAD_CHAIN', message: 'prevBatchHash mismatch' }
    }
  }

  const message = canonicalize(body)
  const sigOk = verifyMessage(body.authorId, message, batch.signature)
  if (!sigOk) {
    return { ok: false, code: 'UNSIGNED', message: 'Ed25519 signature invalid' }
  }

  return {
    ok: true,
    batchHash: batchHash(body),
    seq: body.seq,
    authorId: body.authorId,
    eventCount: body.events.length,
  }
}
