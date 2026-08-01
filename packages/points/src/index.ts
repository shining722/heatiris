/**
 * @heatiris/points — R3 skeleton: single-currency 积分 ledger.
 *
 * Earn: user (L0/L1/L2 upload when joinGlobalHotGraph) |
 *       model_provider (register bonus) |
 *       model_service (inference bonus)
 * Redeem: points × rate table → million-token quota (non-transferable credits).
 */

export {
  LAYER_WEIGHTS,
  EARNABLE_LAYERS,
  DEFAULT_EARN_ALLOWED_LEVELS,
  MODEL_PROVIDER_REGISTER_BONUS,
  MODEL_SERVICE_INFERENCE_BONUS_PER_UNIT,
  earnUserUploadPoints,
  earnModelProviderRegisterPoints,
  earnModelServiceInferencePoints,
  earnReasonForRole,
} from './earn'

export {
  REDEEM_RATE_TABLE,
  getRedeemRate,
  listRedeemRates,
  redeemPoints,
} from './redeem'

export { PointsLedger } from './ledger'

export type {
  PointsCurrency,
  EarnRole,
  PointsSyncLayer,
  PointsEarnEvent,
  LayerWeightTable,
  RedeemRateRow,
  LedgerEntry,
  LedgerState,
  UserUploadEarnInput,
  UserUploadEarnResult,
  RedeemResult,
  PointsLedgerOptions,
} from './types'
