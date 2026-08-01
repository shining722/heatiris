/**
 * @heatiris/reward — path-analysis for contributor reward signals
 * (beam / induction / meeting) on a local knowledge / planning graph.
 *
 * R2: beam search extracted from legacy cockpit (Electron/IPC-free).
 * Path finance (thin BS/BOPM for A→B schemes) lives in `path-finance` —
 * full Track F plugin surface remains optional elsewhere.
 */

export {
  beamSearch,
  multiSourceBeamSearch,
  DEFAULT_BEAM_CONFIG,
} from './beam-search'

export { scoreNode, scorePath } from './score'

export {
  aggregateUnderlyingValue,
  aggregateExecutionCost,
  blackScholesCall,
  bopmAmericanCall,
  valuatePathFinance,
  inferPathDataProfile,
  type PathFinanceNode,
  type PathFinanceReward,
  type PathFinanceCost,
  type PathFinanceValuation,
  type PathRecommendation,
  type PathDataProfile,
} from './path-finance'

export {
  REWARD_MODES,
  type RewardMode,
  type RewardNode,
  type RewardNodeReward,
  type RewardNodeCost,
  type RewardEdge,
  type RewardGraphStore,
  type BeamSearchConfig,
  type BeamSearchStep,
  type BeamSearchPath,
  type BeamSearchResult,
} from './types'
