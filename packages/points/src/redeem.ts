/**
 * Redeem points → million-token quota via per-model rate table.
 */

import type { RedeemRateRow, RedeemResult } from './types'

/**
 * Mock rate table: points required per 1 million tokens.
 * Governance owns production numbers; this is R3 skeleton.
 */
export const REDEEM_RATE_TABLE: readonly RedeemRateRow[] = [
  {
    modelId: 'gpt-like',
    pointsPerMillionTokens: 1000,
    label: 'GPT-like cloud models',
  },
  {
    modelId: 'local-llm',
    pointsPerMillionTokens: 100,
    label: 'Local / self-hosted LLM',
  },
  {
    modelId: 'heatiris-default',
    pointsPerMillionTokens: 500,
    label: 'HeatIris default commons model',
  },
] as const

const RATE_BY_ID = new Map(REDEEM_RATE_TABLE.map((r) => [r.modelId, r]))

export function getRedeemRate(modelId: string): RedeemRateRow | undefined {
  return RATE_BY_ID.get(modelId)
}

export function listRedeemRates(): readonly RedeemRateRow[] {
  return REDEEM_RATE_TABLE
}

/**
 * Convert points → million-token quota for `modelId`.
 * Does not mutate a ledger — caller debits via PointsLedger.
 *
 * @throws if points ≤ 0, model unknown, or rate invalid
 */
export function redeemPoints(points: number, modelId: string): RedeemResult {
  if (!Number.isFinite(points) || points <= 0) {
    throw new Error('redeemPoints: points must be a positive number')
  }
  const row = getRedeemRate(modelId)
  if (!row) {
    const known = REDEEM_RATE_TABLE.map((r) => r.modelId).join(', ')
    throw new Error(`redeemPoints: unknown modelId "${modelId}" (known: ${known})`)
  }
  if (!Number.isFinite(row.pointsPerMillionTokens) || row.pointsPerMillionTokens <= 0) {
    throw new Error(`redeemPoints: invalid rate for ${modelId}`)
  }

  const millionTokens = points / row.pointsPerMillionTokens
  return {
    modelId: row.modelId,
    pointsSpent: points,
    millionTokens,
    pointsPerMillionTokens: row.pointsPerMillionTokens,
  }
}
