/**
 * FileRelay: persist accept → reopen → firehose roundtrip.
 */
import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccount } from '@heatiris/identity'
import type { HeatIrisEvent } from '@heatiris/schema'
import { packFeedFromDataDir, createFileRelay } from './index.js'

const SAFE: HeatIrisEvent[] = [
  { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
  { kind: 'button_click', layer: 'L1', id: 'e1', ts: 2 },
]

describe('FileRelay', () => {
  it('persists accept and reloads firehose after restart', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'hi-file-relay-'))
    const storeDir = join(dataDir, 'relay-store')
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: SAFE,
        levels: ['L0', 'L1'],
        createdAt: 1000,
      })

      const relay = await createFileRelay(storeDir)
      const accepted = await relay.accept(packed.batch)
      expect(accepted.ok).toBe(true)
      if (accepted.ok) {
        expect(accepted.duplicate).toBe(false)
        expect(accepted.batchHash).toBe(packed.batchHash)
      }
      expect(relay.status().mode).toBe('file-jsonl')
      expect(relay.status().accepted).toBe(1)

      // Simulate process restart
      const reopened = await createFileRelay(storeDir)
      const st = reopened.status()
      expect(st.mode).toBe('file-jsonl')
      expect(st.accepted).toBe(1)
      expect(st.authors).toBe(1)

      const hose = reopened.firehoseList({ since: 0 })
      expect(hose.batches).toHaveLength(1)
      expect(hose.batches[0]?.body.authorId).toBe(packed.batch.body.authorId)
      expect(hose.batches[0]?.body.seq).toBe(0)
      expect(hose.nextSince).toBeNull()

      const again = await reopened.accept(packed.batch)
      expect(again.ok).toBe(true)
      if (again.ok) expect(again.duplicate).toBe(true)
      expect(reopened.status().accepted).toBe(1)
    } finally {
      await rm(dataDir, { recursive: true, force: true })
    }
  })
})
