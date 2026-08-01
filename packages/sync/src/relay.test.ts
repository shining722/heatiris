/**
 * Local relay: accept signed batches; reject password_secret redline.
 */
import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccount } from '@heatiris/identity'
import type { FeedBatch, HeatIrisEvent } from '@heatiris/schema'
import { SYNC_FEED_PROTOCOL_V0 } from '@heatiris/schema'
import { packFeedFromDataDir, verifyFeedBatch, createLocalRelay } from './index.js'

const SAFE: HeatIrisEvent[] = [
  { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
  { kind: 'button_click', layer: 'L1', id: 'e1', ts: 2 },
]

describe('LocalRelay', () => {
  it('accepts verified pack and lists firehose', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-relay-'))
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: SAFE,
        levels: ['L0', 'L1'],
        createdAt: 1000,
      })
      expect(verifyFeedBatch(packed.batch).ok).toBe(true)

      const relay = createLocalRelay()
      const accepted = relay.accept(packed.batch)
      expect(accepted.ok).toBe(true)
      if (accepted.ok) {
        expect(accepted.duplicate).toBe(false)
        expect(accepted.batchHash).toBe(packed.batchHash)
      }

      const again = relay.accept(packed.batch)
      expect(again.ok).toBe(true)
      if (again.ok) expect(again.duplicate).toBe(true)

      const hose = relay.firehoseList({ since: 0 })
      expect(hose.batches).toHaveLength(1)
      expect(hose.nextSince).toBeNull()

      const st = relay.status()
      expect(st.accepted).toBe(1)
      expect(st.authors).toBe(1)
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  it('rejects password_secret via SECRET_REDLINE', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-relay-sec-'))
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: SAFE,
        levels: ['L0', 'L1'],
        createdAt: 2000,
      })

      // Forge a signed-looking batch that includes redline (bypass pack filter).
      const forged: FeedBatch = {
        protocol: SYNC_FEED_PROTOCOL_V0,
        body: {
          ...packed.batch.body,
          events: [
            ...packed.batch.body.events,
            {
              id: 'bad',
              kind: 'password_secret',
              layer: 'L3',
              ts: 99,
              payload: { p: 'x' },
            },
          ],
          grantL3: true,
          // Keep original merkle/signature — verify may fail UNSIGNED or SECRET first.
        },
        signature: packed.batch.signature,
      }

      const relay = createLocalRelay()
      const result = relay.accept(forged)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        // Structural redline gate runs before / with verify; either SECRET or UNSIGNED if merkle breaks first.
        expect(['SECRET_REDLINE', 'BAD_MERKLE', 'UNSIGNED']).toContain(result.code)
      }

      // Stronger: inject redline into a freshly packed body by rebuilding with secret after pack.
      // Use verifyFeedBatch path: pack strips secrets; forge body with secret + recompute is hard without key.
      // Assert rejectFeedBatchBody path via accept on batch that fails structural check with valid-looking shell:
      const redlineOnly: FeedBatch = {
        protocol: SYNC_FEED_PROTOCOL_V0,
        body: {
          authorId: packed.batch.body.authorId,
          seq: 0,
          prevBatchHash: null,
          merkleRoot: packed.batch.body.merkleRoot,
          createdAt: 1,
          joinGlobalHotGraph: true,
          levels: ['L0', 'L3'],
          grantL3: true,
          events: [
            { id: 's', kind: 'password_secret', layer: 'L3', ts: 1, payload: { p: 'x' } },
          ],
        },
        signature: packed.batch.signature,
      }
      const rejected = relay.accept(redlineOnly)
      expect(rejected.ok).toBe(false)
      if (!rejected.ok) {
        expect(rejected.code).toBe('SECRET_REDLINE')
      }
      expect(relay.status().accepted).toBe(0)
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  it('rejects oversized batch', () => {
    const relay = createLocalRelay({ maxBatchBytes: 64 })
    const result = relay.accept(
      {
        protocol: SYNC_FEED_PROTOCOL_V0,
        body: {
          authorId: 'hi' + 'ab'.repeat(32),
          seq: 0,
          prevBatchHash: null,
          merkleRoot: '00'.repeat(32),
          createdAt: 1,
          joinGlobalHotGraph: true,
          levels: ['L0'],
          events: [],
        },
        signature: 'cd'.repeat(64),
      },
      128,
    )
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('TOO_LARGE')
  })
})
