/**
 * @heatiris/points unit tests — pure earn/redeem + in-memory / file ledger.
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LAYER_WEIGHTS,
  MODEL_PROVIDER_REGISTER_BONUS,
  MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT,
  PointsLedger,
  REDEEM_RATE_TABLE,
  earnModelProviderRegisterPoints,
  earnModelServiceInferencePoints,
  earnUserUploadPoints,
  getRedeemRate,
  redeemPoints,
} from './index'

const tmpDirs: string[] = []

afterEach(async () => {
  while (tmpDirs.length) {
    const d = tmpDirs.pop()!
    await rm(d, { recursive: true, force: true })
  }
})

async function makeTmpDir(): Promise<string> {
  const d = await mkdtemp(join(tmpdir(), 'heatiris-points-'))
  tmpDirs.push(d)
  return d
}

describe('LAYER_WEIGHTS', () => {
  it('weights L0=1 L1=2 L2=3 and L3/L4=0', () => {
    expect(LAYER_WEIGHTS.L0).toBe(1)
    expect(LAYER_WEIGHTS.L1).toBe(2)
    expect(LAYER_WEIGHTS.L2).toBe(3)
    expect(LAYER_WEIGHTS.L3).toBe(0)
    expect(LAYER_WEIGHTS.L4).toBe(0)
  })
})

describe('earnUserUploadPoints', () => {
  it('returns 0 when joinGlobalHotGraph is false', () => {
    const r = earnUserUploadPoints({
      joinGlobalHotGraph: false,
      events: [
        { layer: 'L0' },
        { layer: 'L1' },
        { layer: 'L2' },
      ],
    })
    expect(r.points).toBe(0)
    expect(r.skipped).toBe(3)
  })

  it('scores event count × layer weight for L0/L1/L2', () => {
    const r = earnUserUploadPoints({
      joinGlobalHotGraph: true,
      events: [
        { layer: 'L0' },
        { layer: 'L0' },
        { layer: 'L1' },
        { layer: 'L2' },
      ],
    })
    // 2*1 + 1*2 + 1*3 = 7
    expect(r.points).toBe(7)
    expect(r.byLayer.L0).toEqual({ count: 2, points: 2 })
    expect(r.byLayer.L1).toEqual({ count: 1, points: 2 })
    expect(r.byLayer.L2).toEqual({ count: 1, points: 3 })
    expect(r.skipped).toBe(0)
  })

  it('earns 0 for L3/L4 even when listed', () => {
    const r = earnUserUploadPoints({
      joinGlobalHotGraph: true,
      events: [{ layer: 'L3' }, { layer: 'L4' }],
      allowedLevels: ['L0', 'L1', 'L2', 'L3', 'L4'],
    })
    expect(r.points).toBe(0)
    expect(r.skipped).toBe(2)
  })

  it('respects allowedLevels (skip L1 when not allowed)', () => {
    const r = earnUserUploadPoints({
      joinGlobalHotGraph: true,
      events: [{ layer: 'L0' }, { layer: 'L1' }, { layer: 'L2' }],
      allowedLevels: ['L0'],
    })
    expect(r.points).toBe(1)
    expect(r.skipped).toBe(2)
  })
})

describe('provider / service earn stubs', () => {
  it('model_provider register bonus', () => {
    expect(earnModelProviderRegisterPoints('m1')).toBe(MODEL_PROVIDER_REGISTER_BONUS)
  })

  it('model_service inference bonus scales by units', () => {
    expect(earnModelServiceInferencePoints()).toBe(MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT)
    expect(earnModelServiceInferencePoints(3)).toBe(3 * MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT)
    expect(earnModelServiceInferencePoints(0)).toBe(0)
  })
})

describe('redeemPoints', () => {
  it('exposes mock rate table for gpt-like / local-llm / heatiris-default', () => {
    expect(REDEEM_RATE_TABLE.map((r) => r.modelId).sort()).toEqual(
      ['gpt-like', 'heatiris-default', 'local-llm'].sort(),
    )
    expect(getRedeemRate('local-llm')?.pointsPerMillionTokens).toBe(100)
  })

  it('converts points to million-token quota', () => {
    const r = redeemPoints(500, 'heatiris-default')
    expect(r.pointsSpent).toBe(500)
    expect(r.millionTokens).toBe(1)
    expect(r.modelId).toBe('heatiris-default')
  })

  it('throws on unknown model or non-positive points', () => {
    expect(() => redeemPoints(10, 'no-such-model')).toThrow(/unknown modelId/)
    expect(() => redeemPoints(0, 'gpt-like')).toThrow(/positive/)
  })
})

describe('PointsLedger', () => {
  it('credits and debits in memory', () => {
    const ledger = new PointsLedger()
    ledger.credit(50, 'seed')
    expect(ledger.balance()).toBe(50)
    ledger.debit(20, 'spend')
    expect(ledger.balance()).toBe(30)
    expect(ledger.entries()).toHaveLength(2)
  })

  it('earnUserUpload + redeem end-to-end', () => {
    const ledger = new PointsLedger()
    const earned = ledger.earnUserUpload({
      joinGlobalHotGraph: true,
      events: [{ layer: 'L0' }, { layer: 'L1' }, { layer: 'L2' }],
    })
    expect(earned.points).toBe(6)
    expect(ledger.balance()).toBe(6)

    ledger.earnModelProviderRegister('demo-model')
    expect(ledger.balance()).toBe(6 + MODEL_PROVIDER_REGISTER_BONUS)

    const red = ledger.redeem(100, 'local-llm')
    expect(red.millionTokens).toBe(1)
    expect(ledger.balance()).toBe(6 + MODEL_PROVIDER_REGISTER_BONUS - 100)
  })

  it('rejects overdraft', () => {
    const ledger = new PointsLedger({ initialBalance: 5 })
    expect(() => ledger.debit(10, 'too-much')).toThrow(/insufficient/)
  })

  it('persists to JSON under dataDir', async () => {
    const dataDir = await makeTmpDir()
    const a = new PointsLedger({ dataDir })
    await a.load()
    a.credit(42, 'demo')
    await a.save()

    const raw = await readFile(join(dataDir, 'points-ledger.json'), 'utf8')
    const parsed = JSON.parse(raw) as { balance: number }
    expect(parsed.balance).toBe(42)

    const b = new PointsLedger({ dataDir })
    await b.load()
    expect(b.balance()).toBe(42)
  })
})
