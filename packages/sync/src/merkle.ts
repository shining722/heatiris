/**
 * SHA-256 leaf / Merkle helpers for Sync Feed V0.
 */

import { createHash } from 'node:crypto'
import { canonicalize } from './canonical.js'
import type { FeedBatchBody, FeedEvent } from '@heatiris/schema'

export function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

/** Event leaf: SHA-256(canonical JSON of FeedEvent). */
export function eventLeafHash(event: FeedEvent): string {
  return sha256Hex(canonicalize(event))
}

/**
 * Binary Merkle root over hex leaf hashes (odd leaf duplicated).
 * Empty batch → SHA-256 of empty string.
 */
export function merkleRootFromLeaves(leafHexes: string[]): string {
  if (leafHexes.length === 0) return sha256Hex('')
  let level: Buffer[] = leafHexes.map((h) => Buffer.from(h, 'hex'))
  while (level.length > 1) {
    if (level.length % 2 === 1) level = [...level, level[level.length - 1]!]
    const next: Buffer[] = []
    for (let i = 0; i < level.length; i += 2) {
      next.push(
        Buffer.from(
          createHash('sha256').update(Buffer.concat([level[i]!, level[i + 1]!])).digest(),
        ),
      )
    }
    level = next
  }
  return level[0]!.toString('hex')
}

export function merkleRootOfEvents(events: FeedEvent[]): string {
  return merkleRootFromLeaves(events.map(eventLeafHash))
}

/** Content id / chain hash of unsigned body. */
export function batchHash(body: FeedBatchBody): string {
  return sha256Hex(canonicalize(body))
}
