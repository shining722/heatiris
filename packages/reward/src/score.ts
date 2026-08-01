/**
 * Pure scoring helpers for beam path analysis.
 * Finance / BOPM terminal valuation is intentionally omitted (Track F).
 */

import type { BeamSearchStep, RewardNode } from './types'

/**
 * Node score — weighted multi-metric sum, then × probability.
 *
 * Dimensions (typical range [0, 10]):
 * - roi × 0.25
 * - log1p(v)/10 × 0.20
 * - reward aggregate × 0.20 (capped)
 * - planPower.intrinsicROI × 0.15 (dense)
 * - metrics.conversionRate / engagementRate × 0.10 each (dense)
 */
export function scoreNode(node: RewardNode): number {
  let score = 0

  score += Math.max(node.roi, 0) * 0.25

  const vNorm = node.v > 0 ? Math.log1p(node.v) / 10 : 0
  score += vNorm * 0.2

  const rewardAgg =
    node.reward.exposure / 10000 +
    node.reward.leads * 0.01 +
    node.reward.deals * 0.1
  score += Math.min(rewardAgg, 5) * 0.2

  if (node.planPower?.intrinsicROI != null) {
    score += Math.max(node.planPower.intrinsicROI, 0) * 0.15
  }
  if (node.metrics?.conversionRate != null) {
    score += node.metrics.conversionRate * 0.1
  }
  if (node.metrics?.engagementRate != null) {
    score += node.metrics.engagementRate * 0.1
  }

  score *= node.p
  return Math.max(score, 0.001)
}

/**
 * Path score with gamma discount:
 * Σ (edgeWeight_i × nodeScore_i × gamma^i)
 */
export function scorePath(path: BeamSearchStep[], gamma: number): number {
  let total = 0
  for (let i = 0; i < path.length; i++) {
    const step = path[i]!
    const edgeWeight = step.edge?.weight ?? 1.0
    total += edgeWeight * step.stepScore * Math.pow(gamma, i)
  }
  return total
}
