/**
 * Beam Search multi-hop path analysis — discover high-value capability composition paths.
 *
 * Electron/IPC-free. Finance terminal valuation (BS/BOPM) is OUT (Track F).
 *
 * Algorithm:
 * 1. beam = [{ startNode }]
 * 2. each hop: expand children → filter → score → keep top beamWidth
 * 3. mustPass filter → Top-K
 */

import { scoreNode, scorePath } from './score'
import type {
  BeamSearchConfig,
  BeamSearchPath,
  BeamSearchResult,
  BeamSearchStep,
  RewardEdge,
  RewardGraphStore,
  RewardNode,
} from './types'

export const DEFAULT_BEAM_CONFIG: BeamSearchConfig = {
  beamWidth: 50,
  maxHops: 5,
  minScore: 0,
  topK: 10,
  includeNodeTypes: [],
  excludeNodeTypes: [],
  includeEdgeTypes: [],
  mustPassNodes: [],
  gamma: 0.9,
}

function extractNodeType(node: RewardNode): string {
  if (node.nodeType) return node.nodeType
  return node.direction
}

function isNodeAllowed(node: RewardNode, config: BeamSearchConfig): boolean {
  const nodeType = extractNodeType(node)
  if (config.excludeNodeTypes.length > 0 && config.excludeNodeTypes.includes(nodeType)) {
    return false
  }
  if (config.includeNodeTypes.length > 0 && !config.includeNodeTypes.includes(nodeType)) {
    return false
  }
  return true
}

function isEdgeAllowed(edge: RewardEdge, config: BeamSearchConfig): boolean {
  if (config.includeEdgeTypes.length > 0 && !config.includeEdgeTypes.includes(edge.type)) {
    return false
  }
  return true
}

function satisfiesMustPass(path: BeamSearchStep[], config: BeamSearchConfig): boolean {
  if (config.mustPassNodes.length === 0) return true
  const pathNodeIds = new Set(path.map((s) => s.node.id))
  return config.mustPassNodes.some((id) => pathNodeIds.has(id))
}

function hasCircle(path: BeamSearchStep[], candidateId: string): boolean {
  return path.some((s) => s.node.id === candidateId)
}

/**
 * Multi-hop beam search on an injected {@link RewardGraphStore}.
 *
 * @param store  Graph read surface (e.g. HeatIrisGraphStore / in-memory mock)
 * @param startNodeId  Start node id
 * @param config  Partial override of {@link DEFAULT_BEAM_CONFIG}
 */
export async function beamSearch(
  store: RewardGraphStore,
  startNodeId: string,
  config: Partial<BeamSearchConfig> = {},
): Promise<BeamSearchResult> {
  const cfg: BeamSearchConfig = { ...DEFAULT_BEAM_CONFIG, ...config }
  const startTime = Date.now()
  let nodesExplored = 0
  let pathsEvaluated = 0
  let pathsPruned = 0

  const startNode = await store.getNode(startNodeId)
  if (!startNode) {
    return {
      paths: [],
      stats: { nodesExplored: 0, pathsEvaluated: 0, pathsPruned: 0, elapsedMs: 0 },
    }
  }

  const startScore = scoreNode(startNode)
  let beam: BeamSearchPath[] = [
    {
      steps: [{ node: startNode, edge: null, stepScore: startScore }],
      totalScore: startScore,
      hops: 0,
    },
  ]

  for (let hop = 0; hop < cfg.maxHops; hop++) {
    const candidates: BeamSearchPath[] = []

    for (const path of beam) {
      const lastNode = path.steps[path.steps.length - 1]!.node

      if (lastNode.earlyStop) {
        candidates.push(path)
        continue
      }

      const children = await store.getChildren(lastNode.id)
      nodesExplored += children.length

      if (children.length === 0) {
        candidates.push(path)
        continue
      }

      let expanded = false
      for (const { node: childNode, edge } of children) {
        if (!isEdgeAllowed(edge, cfg)) continue
        if (!isNodeAllowed(childNode, cfg)) continue
        if (hasCircle(path.steps, childNode.id)) continue

        const childScore = scoreNode(childNode)
        const newStep: BeamSearchStep = { node: childNode, edge, stepScore: childScore }
        const newSteps = [...path.steps, newStep]
        const newTotalScore = scorePath(newSteps, cfg.gamma)

        pathsEvaluated++

        if (newTotalScore < cfg.minScore) {
          pathsPruned++
          continue
        }

        candidates.push({
          steps: newSteps,
          totalScore: newTotalScore,
          hops: hop + 1,
        })
        expanded = true
      }

      if (!expanded) {
        candidates.push(path)
      }
    }

    if (candidates.length === 0) break

    candidates.sort((a, b) => b.totalScore - a.totalScore)
    beam = candidates.slice(0, cfg.beamWidth)
    pathsPruned += Math.max(candidates.length - cfg.beamWidth, 0)
  }

  let finalPaths = beam.filter((p) => satisfiesMustPass(p.steps, cfg))
  if (finalPaths.length === 0 && cfg.mustPassNodes.length > 0) {
    finalPaths = beam
  }

  finalPaths.sort((a, b) => b.totalScore - a.totalScore)
  finalPaths = finalPaths.slice(0, cfg.topK)

  return {
    paths: finalPaths,
    stats: {
      nodesExplored,
      pathsEvaluated,
      pathsPruned,
      elapsedMs: Date.now() - startTime,
    },
  }
}

/**
 * Run beam search from multiple starts; merge, dedupe by node-id sequence, Top-K.
 */
export async function multiSourceBeamSearch(
  store: RewardGraphStore,
  startNodeIds: string[],
  config: Partial<BeamSearchConfig> = {},
): Promise<BeamSearchResult> {
  const startTime = Date.now()
  const allPaths: BeamSearchPath[] = []
  let totalNodesExplored = 0
  let totalPathsEvaluated = 0
  let totalPathsPruned = 0

  for (const startId of startNodeIds) {
    const result = await beamSearch(store, startId, config)
    allPaths.push(...result.paths)
    totalNodesExplored += result.stats.nodesExplored
    totalPathsEvaluated += result.stats.pathsEvaluated
    totalPathsPruned += result.stats.pathsPruned
  }

  const seen = new Set<string>()
  const uniquePaths: BeamSearchPath[] = []
  for (const path of allPaths) {
    const key = path.steps.map((s) => s.node.id).join('→')
    if (!seen.has(key)) {
      seen.add(key)
      uniquePaths.push(path)
    }
  }

  const cfg = { ...DEFAULT_BEAM_CONFIG, ...config }
  uniquePaths.sort((a, b) => b.totalScore - a.totalScore)

  return {
    paths: uniquePaths.slice(0, cfg.topK),
    stats: {
      nodesExplored: totalNodesExplored,
      pathsEvaluated: totalPathsEvaluated,
      pathsPruned: totalPathsPruned,
      elapsedMs: Date.now() - startTime,
    },
  }
}
