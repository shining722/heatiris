/**
 * Minimal reward / path-analysis graph types.
 *
 * Structurally compatible with `@heatiris/core` GraphNode / GraphEdge /
 * DcGraphStore.getNode+getChildren — inject any store that satisfies
 * {@link RewardGraphStore}. No Electron / Cozo / finance coupling.
 */

/** Reward dimensions used by {@link scoreNode}. */
export interface RewardNodeReward {
  exposure: number
  leads: number
  deals: number
}

/** Cost dimensions (kept for future valuators; beam scoring uses reward/roi/v). */
export interface RewardNodeCost {
  time: number
  credits: number
  labor: number
  riskDraw?: number
}

/**
 * Scorable graph node — subset of BinTree GraphNode + optional dense v2 fields.
 * Dense props may appear top-level after store flatten (`metrics` / `planPower` / `nodeType`).
 */
export interface RewardNode {
  id: string
  /** Direction role or logical type fallback when nodeType absent. */
  direction: string
  action?: string
  /** Transition probability (0–1); scales node score. */
  p: number
  reward: RewardNodeReward
  cost: RewardNodeCost
  gamma: number
  v: number
  roi: number
  earlyStop: boolean
  /** Dense v2 logical type (preferred over direction for filters). */
  nodeType?: string
  planPower?: { intrinsicROI?: number }
  metrics?: { conversionRate?: number; engagementRate?: number }
}

/** Directed edge used for expansion + edge-weight scoring. */
export interface RewardEdge {
  fromId: string
  toId: string
  type: string
  weight: number
}

/**
 * Injected graph read surface for beam search.
 * `DcGraphStore` / `HeatIrisGraphStore` satisfy this without adapters.
 */
export interface RewardGraphStore {
  getNode(id: string): Promise<RewardNode | null>
  getChildren(nodeId: string): Promise<Array<{ node: RewardNode; edge: RewardEdge }>>
}

/** Beam Search configuration (no Track F finance / BOPM fields). */
export interface BeamSearchConfig {
  /** Candidates kept per hop (default 50). */
  beamWidth: number
  /** Maximum expansion hops (default 5). */
  maxHops: number
  /** Drop paths below this score (default 0). */
  minScore: number
  /** Return Top-K paths (default 10). */
  topK: number
  /** Node-type allowlist (empty = all). Uses nodeType || direction. */
  includeNodeTypes: string[]
  /** Node-type denylist. */
  excludeNodeTypes: string[]
  /** Edge-type allowlist (empty = all). */
  includeEdgeTypes: string[]
  /** Path must include at least one of these node ids (empty = no constraint). */
  mustPassNodes: string[]
  /** Per-hop discount factor (default 0.9). */
  gamma: number
}

/** One step on a beam path. */
export interface BeamSearchStep {
  node: RewardNode
  /** Null for the start node. */
  edge: RewardEdge | null
  stepScore: number
}

/** One ranked path. */
export interface BeamSearchPath {
  steps: BeamSearchStep[]
  totalScore: number
  hops: number
}

/** Beam Search result + stats. */
export interface BeamSearchResult {
  paths: BeamSearchPath[]
  stats: {
    nodesExplored: number
    pathsEvaluated: number
    pathsPruned: number
    elapsedMs: number
  }
}

/** Named reward / path-analysis modes exposed / planned by this package. */
export type RewardMode =
  | 'beam'
  | 'induction'
  | 'meeting'

export const REWARD_MODES: readonly RewardMode[] = [
  'beam',
  'induction',
  'meeting',
] as const
