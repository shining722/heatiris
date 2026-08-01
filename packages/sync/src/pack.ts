/**
 * Build + Ed25519-sign a Sync Feed V0 batch from local events.
 */

import type { KeyObject } from 'node:crypto'
import {
  SYNC_FEED_PROTOCOL_V0,
  isSecretRedline,
  type FeedBatch,
  type FeedBatchBody,
  type FeedEvent,
  type FeedWireLevel,
  type HeatIrisEvent,
  type SyncLevel,
  type SyncSettings,
} from '@heatiris/schema'
import {
  DEFAULT_LOCAL_PASSPHRASE,
  decryptPrivateKey,
  formatPublicKeyId,
  readAccount,
  signMessage,
} from '@heatiris/identity'
import { canonicalize } from './canonical.js'
import { batchHash, merkleRootOfEvents } from './merkle.js'

export interface PackFeedOptions {
  /** Author account id (`hi…`) — must match signing key. */
  authorId: string
  /** PKCS8 private key already decrypted, OR pass passphrase + dataDir via packFromDataDir. */
  privateKey: KeyObject
  events: HeatIrisEvent[]
  /**
   * Layers allowed into the batch. L0 required.
   * L3/L4 inclusion sets matching grant flags.
   */
  levels: SyncLevel[]
  seq?: number
  prevBatchHash?: string | null
  createdAt?: number
  /** Force grant flags (default derived from levels). */
  grantL3?: boolean
  grantL4?: boolean
}

export interface PackFeedResult {
  batch: FeedBatch
  batchHash: string
  included: number
  skippedSecret: number
  skippedLayer: number
}

function toFeedEvent(ev: HeatIrisEvent, index: number): FeedEvent {
  const layer = (ev.layer ?? 'L0') as FeedWireLevel
  return {
    id: ev.id ?? `ev-${index}`,
    kind: ev.kind,
    layer,
    ts: typeof ev.ts === 'number' ? ev.ts : Date.now(),
    ...(ev.payload !== undefined ? { payload: ev.payload } : {}),
  }
}

/**
 * Filter raw events: drop secret redline; keep only granted levels.
 * Returns feed events + skip counters.
 */
export function selectFeedEvents(
  events: HeatIrisEvent[],
  levels: SyncLevel[],
): { events: FeedEvent[]; skippedSecret: number; skippedLayer: number } {
  const allowed = new Set(levels)
  const out: FeedEvent[] = []
  let skippedSecret = 0
  let skippedLayer = 0
  let i = 0
  for (const ev of events) {
    if (isSecretRedline(ev.kind)) {
      skippedSecret++
      continue
    }
    const layer = (ev.layer ?? 'L0') as SyncLevel
    if (!allowed.has(layer)) {
      skippedLayer++
      continue
    }
    out.push(toFeedEvent(ev, i++))
  }
  return { events: out, skippedSecret, skippedLayer }
}

/** Derive grant flags + normalize levels (ensure L0). */
export function levelsFromSettings(settings: SyncSettings): {
  levels: SyncLevel[]
  grantL3: boolean
  grantL4: boolean
} {
  const levels = [...new Set(settings.levels)] as SyncLevel[]
  if (!levels.includes('L0')) levels.unshift('L0')
  return {
    levels,
    grantL3: levels.includes('L3'),
    grantL4: levels.includes('L4'),
  }
}

/** Build unsigned body (caller signs). */
export function buildFeedBatchBody(opts: {
  authorId: string
  events: FeedEvent[]
  levels: SyncLevel[]
  seq?: number
  prevBatchHash?: string | null
  createdAt?: number
  grantL3?: boolean
  grantL4?: boolean
}): FeedBatchBody {
  const seq = opts.seq ?? 0
  const grantL3 = opts.grantL3 === true || opts.levels.includes('L3')
  const grantL4 = opts.grantL4 === true || opts.levels.includes('L4')
  const levels = [...opts.levels] as FeedWireLevel[]
  if (!levels.includes('L0')) levels.unshift('L0')

  const body: FeedBatchBody = {
    authorId: formatPublicKeyId(opts.authorId),
    seq,
    prevBatchHash: seq === 0 ? null : (opts.prevBatchHash ?? null),
    merkleRoot: merkleRootOfEvents(opts.events),
    createdAt: opts.createdAt ?? Date.now(),
    joinGlobalHotGraph: true,
    levels,
    events: opts.events,
  }
  if (grantL3) body.grantL3 = true
  if (grantL4) body.grantL4 = true
  return body
}

/** Sign FeedBatchBody → FeedBatch. */
export function signFeedBatchBody(body: FeedBatchBody, privateKey: KeyObject): FeedBatch {
  const message = canonicalize(body)
  const signature = signMessage(privateKey, message)
  return {
    protocol: SYNC_FEED_PROTOCOL_V0,
    body,
    signature,
  }
}

/** Pack + sign from in-memory events + private key. */
export function packFeedBatch(opts: PackFeedOptions): PackFeedResult {
  const levels = [...opts.levels]
  if (!levels.includes('L0')) levels.unshift('L0')
  const grantL3 = opts.grantL3 === true || levels.includes('L3')
  const grantL4 = opts.grantL4 === true || levels.includes('L4')

  const selected = selectFeedEvents(opts.events, levels)
  const body = buildFeedBatchBody({
    authorId: opts.authorId,
    events: selected.events,
    levels,
    seq: opts.seq,
    prevBatchHash: opts.prevBatchHash,
    createdAt: opts.createdAt,
    grantL3,
    grantL4,
  })
  const batch = signFeedBatchBody(body, opts.privateKey)
  return {
    batch,
    batchHash: batchHash(body),
    included: selected.events.length,
    skippedSecret: selected.skippedSecret,
    skippedLayer: selected.skippedLayer,
  }
}

export interface PackFromDataDirOptions {
  dataDir: string
  events: HeatIrisEvent[]
  /** Override levels; default from SyncSettings when provided. */
  levels?: SyncLevel[]
  settings?: SyncSettings
  seq?: number
  prevBatchHash?: string | null
  grantL3?: boolean
  grantL4?: boolean
  passphrase?: string
  createdAt?: number
}

/** Load account from dataDir, decrypt, pack. */
export async function packFeedFromDataDir(opts: PackFromDataDirOptions): Promise<PackFeedResult> {
  const account = await readAccount(opts.dataDir)
  if (!account) throw new Error('no account — run: heatiris account new')

  let levels = opts.levels
  let grantL3 = opts.grantL3
  let grantL4 = opts.grantL4
  if (!levels && opts.settings) {
    const derived = levelsFromSettings(opts.settings)
    levels = derived.levels
    if (grantL3 === undefined) grantL3 = derived.grantL3
    if (grantL4 === undefined) grantL4 = derived.grantL4
  }
  if (!levels) levels = ['L0']

  const priv = decryptPrivateKey(
    account.encryptedPrivateKey,
    opts.passphrase ?? DEFAULT_LOCAL_PASSPHRASE,
  )
  return packFeedBatch({
    authorId: account.publicKeyId,
    privateKey: priv,
    events: opts.events,
    levels,
    seq: opts.seq,
    prevBatchHash: opts.prevBatchHash,
    createdAt: opts.createdAt,
    grantL3,
    grantL4,
  })
}
