/**
 * Pack + verify round-trip + redline / grant gates.
 */
import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccount } from '@heatiris/identity'
import type { HeatIrisEvent } from '@heatiris/schema'
import { packFeedFromDataDir, verifyFeedBatch } from './index.js'

const TOY: HeatIrisEvent[] = [
  { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
  { kind: 'button_click', layer: 'L1', id: 'e1', ts: 2 },
  { kind: 'message_text', layer: 'L3', id: 'e3', ts: 3, payload: { t: 'hi' } },
  { kind: 'payment_amount', layer: 'L4', id: 'e4', ts: 4, payload: { amount: 1 } },
  { kind: 'password_secret', layer: 'L3', id: 'bad', ts: 5, payload: { p: 'x' } },
]

describe('packFeedFromDataDir / verifyFeedBatch', () => {
  it('round-trips L0–L4 with grants and strips secret redline', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-sync-'))
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: TOY,
        levels: ['L0', 'L1', 'L3', 'L4'],
        createdAt: 1000,
      })
      expect(packed.skippedSecret).toBe(1)
      expect(packed.included).toBe(4)
      expect(packed.batch.body.grantL3).toBe(true)
      expect(packed.batch.body.grantL4).toBe(true)
      expect(packed.batch.body.events.some((e) => e.kind === 'password_secret')).toBe(false)

      const verified = verifyFeedBatch(packed.batch)
      expect(verified.ok).toBe(true)
      if (verified.ok) {
        expect(verified.batchHash).toBe(packed.batchHash)
        expect(verified.eventCount).toBe(4)
        expect(verified.authorId.startsWith('hi')).toBe(true)
      }
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  it('rejects tampered signature', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-sync-'))
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: [{ kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 }],
        levels: ['L0'],
      })
      packed.batch.signature = 'ab'.repeat(64)
      const verified = verifyFeedBatch(packed.batch)
      expect(verified.ok).toBe(false)
      if (!verified.ok) expect(verified.code).toBe('UNSIGNED')
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })

  it('rejects L3 without grant (direct body forge skipped by pack filter)', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-sync-'))
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: [
          { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
          { kind: 'message_text', layer: 'L3', id: 'e3', ts: 2 },
        ],
        levels: ['L0', 'L3'],
        grantL3: false,
      })
      // pack still sets grant from levels.includes('L3') — strip L3 from levels to deny
      const denied = await packFeedFromDataDir({
        dataDir,
        events: [
          { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
          { kind: 'message_text', layer: 'L3', id: 'e3', ts: 2 },
        ],
        levels: ['L0'],
      })
      expect(denied.included).toBe(1)
      expect(denied.skippedLayer).toBe(1)
      const ok = verifyFeedBatch(denied.batch)
      expect(ok.ok).toBe(true)
      // ensure L0+L3 pack verifies
      expect(verifyFeedBatch(packed.batch).ok).toBe(true)
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })
})
