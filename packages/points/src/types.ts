/**
 * HeatIris points types — single currency: 积分 (points).
 * Credits = redeemed million-token quota; non-transferable.
 */

/** Sole currency for v1–R3. */
export type PointsCurrency = 'points'

/** Who earns points. */
export type EarnRole = 'user' | 'model_provider' | 'model_service'

/** Sync / sensitivity layers (mirrors @heatiris/schema SyncLevel). */
export type PointsSyncLayer = 'L0' | 'L1' | 'L2' | 'L3' | 'L4'

/** Minimal event shape for earn calculation. */
export interface PointsEarnEvent {
  layer: PointsSyncLayer
  kind?: string
  id?: string
}

/** Layer → points weight (event count × weight). L3/L4 earn 0. */
export type LayerWeightTable = Readonly<Record<PointsSyncLayer, number>>

/** Redeem rate: points required per 1 million tokens for a model. */
export interface RedeemRateRow {
  modelId: string
  /** Points spent to redeem 1M tokens on this model. */
  pointsPerMillionTokens: number
  label?: string
}

/** One ledger mutation. */
export interface LedgerEntry {
  id: string
  ts: number
  /** Positive = credit, negative = debit. */
  delta: number
  reason: string
  role?: EarnRole
  meta?: Record<string, unknown>
}

/** Persisted / in-memory ledger snapshot. */
export interface LedgerState {
  currency: PointsCurrency
  balance: number
  entries: LedgerEntry[]
}

export interface UserUploadEarnInput {
  /** Must be true to earn commons points from uploads. */
  joinGlobalHotGraph: boolean
  /** Events considered for this upload batch. */
  events: readonly PointsEarnEvent[]
  /**
   * Sync levels allowed for upload (client `SyncSettings.levels`).
   * Only events whose layer is in this set (and earnable) count.
   * Defaults to L0+L1+L2 when omitted.
   */
  allowedLevels?: readonly PointsSyncLayer[]
}

export interface UserUploadEarnResult {
  points: number
  byLayer: Partial<Record<PointsSyncLayer, { count: number; points: number }>>
  skipped: number
}

export interface RedeemResult {
  modelId: string
  pointsSpent: number
  /** Million-token quota granted (points / pointsPerMillionTokens). */
  millionTokens: number
  pointsPerMillionTokens: number
}

export interface PointsLedgerOptions {
  /** When set, persist ledger as JSON under this directory. */
  dataDir?: string
  /** Filename inside dataDir (default: points-ledger.json). */
  fileName?: string
  /** Seed balance for in-memory / new file. */
  initialBalance?: number
}
