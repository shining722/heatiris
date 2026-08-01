/**
 * In-memory local Sync Feed V0 relay (loopback / tests).
 * No public hosting — verify Ed25519 + grants + secret redline, then store.
 */

import type {
  BatchPostResponse,
  FeedBatch,
  FirehoseResponse,
  SyncFeedRejectCode,
} from '@heatiris/schema'
import { verifyFeedBatch } from './verify.js'

/** Default max JSON body size (protocol stub: 256 KiB). */
export const LOCAL_RELAY_MAX_BATCH_BYTES = 256 * 1024

export const LOCAL_RELAY_HTTP = {
  postBatch: '/api/relay/v0/batch',
  getFirehose: '/api/relay/v0/firehose',
  getStatus: '/api/relay/v0/status',
} as const

export const DEFAULT_LOCAL_RELAY_BASE_URL = 'http://127.0.0.1:7788'

export interface LocalRelayOptions {
  /** Reject batches whose JSON exceeds this (default 256 KiB). */
  maxBatchBytes?: number
}

export interface LocalRelayAcceptOk {
  ok: true
  batchHash: string
  seq: number
  /** True when the same authorId+seq+batchHash was already stored. */
  duplicate: boolean
}

export interface LocalRelayAcceptErr {
  ok: false
  code: SyncFeedRejectCode
  message: string
}

export type LocalRelayAcceptResult = LocalRelayAcceptOk | LocalRelayAcceptErr

export type LocalRelayMode = 'local-memory' | 'file-jsonl'

export interface LocalRelayStatus {
  ok: true
  mode: LocalRelayMode
  accepted: number
  authors: number
  maxBatchBytes: number
}

export interface LocalRelayFirehoseOpts {
  /** Inclusive firehose index cursor (0-based). Alias of HTTP `since`. */
  since?: number
  limit?: number
}

export interface LocalRelayFirehoseResult extends FirehoseResponse {
  /** Next `since` index, or null when exhausted. */
  nextSince: number | null
}

interface StoredEntry {
  batch: FeedBatch
  batchHash: string
  authorId: string
  seq: number
  acceptedAt: number
}

function authorSeqKey(authorId: string, seq: number): string {
  return `${authorId}:${seq}`
}

/**
 * Process-local relay store. One instance per `hi serve` (or test).
 */
export class LocalRelay {
  private readonly maxBatchBytes: number
  private readonly byAuthorSeq = new Map<string, StoredEntry>()
  private readonly firehose: StoredEntry[] = []
  private readonly lastHashByAuthor = new Map<string, string>()
  private readonly lastSeqByAuthor = new Map<string, number>()

  constructor(opts: LocalRelayOptions = {}) {
    this.maxBatchBytes = opts.maxBatchBytes ?? LOCAL_RELAY_MAX_BATCH_BYTES
  }

  status(): LocalRelayStatus {
    return {
      ok: true,
      mode: 'local-memory',
      accepted: this.firehose.length,
      authors: this.lastSeqByAuthor.size,
      maxBatchBytes: this.maxBatchBytes,
    }
  }

  /**
   * Verify + accept a signed batch. Stores by authorId+seq.
   * Chain: seq=0 or prevBatchHash must match last accepted for author.
   */
  accept(batch: FeedBatch, rawBytes?: number): LocalRelayAcceptResult {
    if (typeof rawBytes === 'number' && rawBytes > this.maxBatchBytes) {
      return { ok: false, code: 'TOO_LARGE', message: `batch exceeds ${this.maxBatchBytes} bytes` }
    }

    const authorId = batch?.body?.authorId
    const seq = batch?.body?.seq
    if (typeof authorId === 'string' && typeof seq === 'number') {
      const existing = this.byAuthorSeq.get(authorSeqKey(authorId, seq))
      if (existing) {
        const probe = verifyFeedBatch(batch)
        if (probe.ok && probe.batchHash === existing.batchHash) {
          return {
            ok: true,
            batchHash: existing.batchHash,
            seq: existing.seq,
            duplicate: true,
          }
        }
        return {
          ok: false,
          code: 'BAD_CHAIN',
          message: `seq ${seq} already accepted with different batchHash`,
        }
      }
    }

    const lastHash = typeof authorId === 'string' ? this.lastHashByAuthor.get(authorId) : undefined
    const lastSeq = typeof authorId === 'string' ? this.lastSeqByAuthor.get(authorId) : undefined

    const verified = verifyFeedBatch(batch, {
      expectedPrevBatchHash:
        typeof seq === 'number' && seq > 0 ? (lastHash ?? null) : undefined,
    })
    if (!verified.ok) {
      return { ok: false, code: verified.code, message: verified.message }
    }

    if (lastSeq !== undefined) {
      if (verified.seq !== lastSeq + 1) {
        return {
          ok: false,
          code: 'BAD_CHAIN',
          message: `expected seq ${lastSeq + 1}, got ${verified.seq}`,
        }
      }
    } else if (verified.seq !== 0) {
      return {
        ok: false,
        code: 'BAD_CHAIN',
        message: `first batch for author must be seq=0, got ${verified.seq}`,
      }
    }

    const entry: StoredEntry = {
      batch,
      batchHash: verified.batchHash,
      authorId: verified.authorId,
      seq: verified.seq,
      acceptedAt: Date.now(),
    }
    this.byAuthorSeq.set(authorSeqKey(verified.authorId, verified.seq), entry)
    this.firehose.push(entry)
    this.lastHashByAuthor.set(verified.authorId, verified.batchHash)
    this.lastSeqByAuthor.set(verified.authorId, verified.seq)

    return {
      ok: true,
      batchHash: verified.batchHash,
      seq: verified.seq,
      duplicate: false,
    }
  }

  /** List accepted batches in firehose order. `since` = start index. */
  firehoseList(opts: LocalRelayFirehoseOpts = {}): LocalRelayFirehoseResult {
    const since = Math.max(0, Math.floor(opts.since ?? 0))
    const limit = Math.min(100, Math.max(1, Math.floor(opts.limit ?? 50)))
    const slice = this.firehose.slice(since, since + limit)
    const next = since + slice.length
    const nextSince = next < this.firehose.length ? next : null
    return {
      batches: slice.map((e) => e.batch),
      nextCursor: nextSince === null ? null : String(nextSince),
      nextSince,
    }
  }

  /** Map accept result to protocol BatchPostResponse (+ duplicate flag). */
  static toPostResponse(result: LocalRelayAcceptResult): BatchPostResponse & { duplicate?: boolean } {
    if (!result.ok) {
      return { ok: false, code: result.code, message: result.message }
    }
    return {
      ok: true,
      batchHash: result.batchHash,
      seq: result.seq,
      duplicate: result.duplicate,
    }
  }
}

/** Factory helper. */
export function createLocalRelay(opts?: LocalRelayOptions): LocalRelay {
  return new LocalRelay(opts)
}
