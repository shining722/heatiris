/**
 * Pure earn rules for HeatIris points (积分).
 */

import type {
  EarnRole,
  LayerWeightTable,
  PointsSyncLayer,
  UserUploadEarnInput,
  UserUploadEarnResult,
} from './types'

/** L0=1, L1=2, L2=3; L3/L4 earn 0 commons points. */
export const LAYER_WEIGHTS: LayerWeightTable = {
  L0: 1,
  L1: 2,
  L2: 3,
  L3: 0,
  L4: 0,
} as const

/** Layers that can contribute to commons earn when sync-allowed. */
export const EARNABLE_LAYERS: readonly PointsSyncLayer[] = ['L0', 'L1', 'L2'] as const

/** Default allowed sync set for earn when caller omits `allowedLevels`. */
export const DEFAULT_EARN_ALLOWED_LEVELS: readonly PointsSyncLayer[] = [
  'L0',
  'L1',
  'L2',
] as const

/** Stub bonus: model_provider registers a model. */
export const MODEL_PROVIDER_REGISTER_BONUS = 100

/** Stub bonus: model_service serves one inference unit. */
export const MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT = 10

/**
 * User earn: after upload of allowed sync layers when `joinGlobalHotGraph`.
 * points = Σ (eventCount[layer] × LAYER_WEIGHTS[layer]); L3/L4 → 0.
 * Local-only (`joinGlobalHotGraph: false`) → 0.
 */
export function earnUserUploadPoints(input: UserUploadEarnInput): UserUploadEarnResult {
  const byLayer: UserUploadEarnResult['byLayer'] = {}
  let skipped = 0

  if (!input.joinGlobalHotGraph) {
    return { points: 0, byLayer, skipped: input.events.length }
  }

  const allowed = new Set<PointsSyncLayer>(
    input.allowedLevels ?? DEFAULT_EARN_ALLOWED_LEVELS,
  )

  let points = 0
  for (const ev of input.events) {
    const layer = ev.layer
    if (!allowed.has(layer) || !EARNABLE_LAYERS.includes(layer)) {
      skipped += 1
      continue
    }
    const weight = LAYER_WEIGHTS[layer]
    if (weight <= 0) {
      skipped += 1
      continue
    }
    const slot = byLayer[layer] ?? { count: 0, points: 0 }
    slot.count += 1
    slot.points += weight
    byLayer[layer] = slot
    points += weight
  }

  return { points, byLayer, skipped }
}

/** model_provider: register model → fixed bonus stub. */
export function earnModelProviderRegisterPoints(_modelId?: string): number {
  return MODEL_PROVIDER_REGISTER_BONUS
}

/**
 * model_service: serve inference → bonus stub.
 * @param units number of inference units (default 1)
 */
export function earnModelServiceInferencePoints(units = 1): number {
  if (!Number.isFinite(units) || units <= 0) return 0
  return Math.floor(units) * MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT
}

/** Map role → human reason string for ledger entries. */
export function earnReasonForRole(role: EarnRole, detail?: string): string {
  switch (role) {
    case 'user':
      return detail ? `user.upload:${detail}` : 'user.upload'
    case 'model_provider':
      return detail ? `model_provider.register:${detail}` : 'model_provider.register'
    case 'model_service':
      return detail ? `model_service.inference:${detail}` : 'model_service.inference'
  }
}
