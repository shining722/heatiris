/**
 * In-memory points ledger with optional file-backed JSON persistence.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  earnModelProviderRegisterPoints,
  earnModelServiceInferencePoints,
  earnReasonForRole,
  earnUserUploadPoints,
} from './earn'
import { redeemPoints } from './redeem'
import type {
  EarnRole,
  LedgerEntry,
  LedgerState,
  PointsLedgerOptions,
  RedeemResult,
  UserUploadEarnInput,
  UserUploadEarnResult,
} from './types'

const DEFAULT_FILE = 'points-ledger.json'

function emptyState(balance = 0): LedgerState {
  return { currency: 'points', balance, entries: [] }
}

function newId(): string {
  return `pts_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
}

export class PointsLedger {
  private state: LedgerState
  private readonly dataDir?: string
  private readonly fileName: string
  private loaded = false

  constructor(opts: PointsLedgerOptions = {}) {
    this.dataDir = opts.dataDir
    this.fileName = opts.fileName ?? DEFAULT_FILE
    this.state = emptyState(opts.initialBalance ?? 0)
    if (!this.dataDir) this.loaded = true
  }

  /** Absolute path of the JSON file when dataDir is set. */
  get filePath(): string | undefined {
    return this.dataDir ? join(this.dataDir, this.fileName) : undefined
  }

  balance(): number {
    return this.state.balance
  }

  entries(): readonly LedgerEntry[] {
    return this.state.entries
  }

  snapshot(): LedgerState {
    return {
      currency: this.state.currency,
      balance: this.state.balance,
      entries: [...this.state.entries],
    }
  }

  /** Load from disk when dataDir is configured; no-op otherwise. */
  async load(): Promise<this> {
    if (!this.dataDir) {
      this.loaded = true
      return this
    }
    try {
      const raw = await readFile(this.filePath!, 'utf8')
      const parsed = JSON.parse(raw) as Partial<LedgerState>
      this.state = {
        currency: 'points',
        balance: typeof parsed.balance === 'number' ? parsed.balance : 0,
        entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      }
    } catch {
      this.state = emptyState(0)
    }
    this.loaded = true
    return this
  }

  /** Persist to disk when dataDir is configured. */
  async save(): Promise<this> {
    if (!this.dataDir) return this
    await mkdir(this.dataDir, { recursive: true })
    await writeFile(this.filePath!, `${JSON.stringify(this.state, null, 2)}\n`, 'utf8')
    return this
  }

  private ensureLoaded(): void {
    if (!this.loaded && this.dataDir) {
      throw new Error('PointsLedger: call await ledger.load() before mutating when dataDir is set')
    }
  }

  credit(delta: number, reason: string, meta?: LedgerEntry['meta'], role?: EarnRole): LedgerEntry {
    this.ensureLoaded()
    if (!Number.isFinite(delta) || delta <= 0) {
      throw new Error('PointsLedger.credit: delta must be positive')
    }
    const entry: LedgerEntry = {
      id: newId(),
      ts: Date.now(),
      delta,
      reason,
      ...(role ? { role } : {}),
      ...(meta ? { meta } : {}),
    }
    this.state.entries.push(entry)
    this.state.balance += delta
    return entry
  }

  debit(delta: number, reason: string, meta?: LedgerEntry['meta']): LedgerEntry {
    this.ensureLoaded()
    if (!Number.isFinite(delta) || delta <= 0) {
      throw new Error('PointsLedger.debit: delta must be positive')
    }
    if (this.state.balance < delta) {
      throw new Error(
        `PointsLedger.debit: insufficient balance (have ${this.state.balance}, need ${delta})`,
      )
    }
    const entry: LedgerEntry = {
      id: newId(),
      ts: Date.now(),
      delta: -delta,
      reason,
      ...(meta ? { meta } : {}),
    }
    this.state.entries.push(entry)
    this.state.balance -= delta
    return entry
  }

  /** Apply user upload earn rule and credit ledger. */
  earnUserUpload(input: UserUploadEarnInput): UserUploadEarnResult & { entry?: LedgerEntry } {
    const result = earnUserUploadPoints(input)
    if (result.points <= 0) return result
    const entry = this.credit(
      result.points,
      earnReasonForRole('user', 'sync'),
      { byLayer: result.byLayer, skipped: result.skipped },
      'user',
    )
    return { ...result, entry }
  }

  /** Apply model_provider register bonus. */
  earnModelProviderRegister(modelId: string): LedgerEntry {
    const pts = earnModelProviderRegisterPoints(modelId)
    return this.credit(pts, earnReasonForRole('model_provider', modelId), { modelId }, 'model_provider')
  }

  /** Apply model_service inference bonus. */
  earnModelServiceInference(units = 1, detail?: string): LedgerEntry {
    const pts = earnModelServiceInferencePoints(units)
    if (pts <= 0) throw new Error('PointsLedger.earnModelServiceInference: units must be > 0')
    return this.credit(
      pts,
      earnReasonForRole('model_service', detail ?? String(units)),
      { units },
      'model_service',
    )
  }

  /**
   * Redeem points for million-token quota on `modelId`.
   * Debits ledger; returns quota result.
   */
  redeem(points: number, modelId: string): RedeemResult & { entry: LedgerEntry } {
    const result = redeemPoints(points, modelId)
    const entry = this.debit(result.pointsSpent, `redeem:${modelId}`, {
      modelId: result.modelId,
      millionTokens: result.millionTokens,
      pointsPerMillionTokens: result.pointsPerMillionTokens,
    })
    return { ...result, entry }
  }
}
