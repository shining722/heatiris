/**
 * Seed relay HTTP smoke: health + batch roundtrip via file persist.
 */
import { describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAccount } from '@heatiris/identity'
import type { HeatIrisEvent } from '@heatiris/schema'
import { packFeedFromDataDir } from '@heatiris/sync'
import { startSeedRelayServer } from './server.js'

const SAFE: HeatIrisEvent[] = [
  { kind: 'session_start', layer: 'L0', id: 'e0', ts: 1 },
  { kind: 'button_click', layer: 'L1', id: 'e1', ts: 2 },
]

describe('startSeedRelayServer', () => {
  it('serves /health and persists POST /v0/batch', async () => {
    const root = await mkdtemp(join(tmpdir(), 'hi-seed-http-'))
    const dataDir = join(root, 'account')
    const relayDir = join(root, 'relay')
    let srv: Awaited<ReturnType<typeof startSeedRelayServer>> | null = null
    try {
      await createAccount({ dataDir })
      const packed = await packFeedFromDataDir({
        dataDir,
        events: SAFE,
        levels: ['L0', 'L1'],
        createdAt: 42,
      })

      srv = await startSeedRelayServer({
        host: '127.0.0.1',
        port: 0,
        dataDir: relayDir,
      })
      expect(srv.port).toBeGreaterThan(0)
      const base = srv.url

      const health = await fetch(`${base}/health`)
      expect(health.ok).toBe(true)
      const hj = (await health.json()) as { ok: boolean; mode: string }
      expect(hj.ok).toBe(true)
      expect(hj.mode).toBe('file-jsonl')

      const post = await fetch(`${base}/v0/batch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(packed.batch),
      })
      expect(post.ok).toBe(true)
      const pj = (await post.json()) as { ok: boolean; batchHash: string; duplicate?: boolean }
      expect(pj.ok).toBe(true)
      expect(pj.batchHash).toBe(packed.batchHash)

      const alias = await fetch(`${base}/api/relay/v0/status`)
      expect(alias.ok).toBe(true)
      const st = (await alias.json()) as { accepted: number }
      expect(st.accepted).toBe(1)

      await srv.close()
      srv = null

      // Restart — firehose must still have the batch
      srv = await startSeedRelayServer({
        host: '127.0.0.1',
        port: 0,
        dataDir: relayDir,
      })
      const hose = await fetch(`${srv.url}/v0/firehose?since=0`)
      const body = (await hose.json()) as { batches: unknown[] }
      expect(body.batches).toHaveLength(1)
    } finally {
      if (srv) await srv.close().catch(() => undefined)
      await rm(root, { recursive: true, force: true })
    }
  })
})
