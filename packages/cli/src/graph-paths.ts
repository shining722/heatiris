/**
 * A→B path schemes for HeatIris graphs — enumerate simple paths, rank by finance.
 *
 * Enumeration still uses Yen k-shortest as a candidate generator; primary ranking
 * and display metrics are S/K/efficiency/BS/BOPM (finance-style), not hop count.
 */

import {
  inferPathDataProfile,
  valuatePathFinance,
  type PathDataProfile,
  type PathRecommendation,
} from '@heatiris/reward'

export interface PathGraphNode {
  id: string
  label: string
  layer?: string
  reward?: { exposure: number; leads: number; deals: number }
  cost?: { time: number; credits: number; labor: number; riskDraw?: number }
  gamma?: number
  v?: number
  roi?: number
  p?: number
  dataProfile?: string
  financeSource?: string
}

export interface PathGraphEdge {
  from: string
  to: string
  type?: string
  weight?: number
  /** Demo mid-path operation (follow|mention|share|dm_request). */
  operation?: string
}

export interface PathGraph {
  source: 'cozo' | 'events' | 'demo'
  nodes: PathGraphNode[]
  edges: PathGraphEdge[]
  demo?: boolean
}

export interface GraphPathMetrics {
  /** Primary: aggregated reward value S. */
  underlyingValue: number
  /** Primary: aggregated execution cost K. */
  executionCost: number
  /** Primary: S/K. */
  efficiency: number
  blackScholesValue: number
  bopmTreeValue: number
  recommendation: PathRecommendation
  pathRoi: number
  /** Counts of edge.operation along the path. */
  operationMix: Record<string, number>
  /** Realized sharpe-like ratio from S/K valuation (not degree proxy). */
  sharpeRatio: number
  /** Secondary / topological (do not lead UI). */
  hops: number
  intermediaries: number
  totalWeight: number
  edgeTypes: string[]
}

export interface GraphPathEdge {
  from: string
  to: string
  type?: string
  weight?: number
  operation?: string
}

export interface GraphPathScheme {
  id: string
  nodes: string[]
  edges: GraphPathEdge[]
  metrics: GraphPathMetrics
}

export interface GraphPathsResult {
  from: string
  to: string
  k: number
  paths: GraphPathScheme[]
  source: PathGraph['source']
  demo?: boolean
  message?: string
  /** finance-synthetic | finance | structural */
  dataProfile: PathDataProfile
}

type Adj = Map<string, Array<{ to: string; weight: number; type: string; operation?: string }>>

const MAX_HOPS = 12
/** Oversample Yen candidates then re-rank by finance. */
const CANDIDATE_MULTIPLIER = 3

function buildUndirectedAdj(edges: PathGraphEdge[]): Adj {
  const adj: Adj = new Map()
  const add = (a: string, b: string, weight: number, type: string, operation?: string) => {
    if (!adj.has(a)) adj.set(a, [])
    adj.get(a)!.push({ to: b, weight, type, operation })
  }
  for (const e of edges) {
    const w = e.weight != null && Number.isFinite(e.weight) && e.weight > 0 ? e.weight : 1
    const type = e.type || 'edge'
    add(e.from, e.to, w, type, e.operation)
    add(e.to, e.from, w, type, e.operation)
  }
  return adj
}

function pathKey(nodes: string[]): string {
  return nodes.join('\0')
}

function edgeBetween(
  adj: Adj,
  a: string,
  b: string,
): { weight: number; type: string; operation?: string } | null {
  const list = adj.get(a) || []
  let best: { weight: number; type: string; operation?: string } | null = null
  for (const x of list) {
    if (x.to !== b) continue
    if (!best || x.weight < best.weight) best = { weight: x.weight, type: x.type, operation: x.operation }
  }
  return best
}

function dijkstra(
  adj: Adj,
  source: string,
  target: string,
  bannedNodes: Set<string>,
  bannedEdges: Set<string>,
): string[] | null {
  if (source === target) return [source]
  const dist = new Map<string, number>()
  const prev = new Map<string, string>()
  const pq: Array<{ id: string; d: number }> = [{ id: source, d: 0 }]
  dist.set(source, 0)

  while (pq.length) {
    pq.sort((a, b) => a.d - b.d)
    const cur = pq.shift()!
    if (cur.id === target) break
    if (cur.d !== dist.get(cur.id)) continue
    for (const nb of adj.get(cur.id) || []) {
      if (nb.to !== target && bannedNodes.has(nb.to)) continue
      const ek = edgeKey(cur.id, nb.to)
      if (bannedEdges.has(ek)) continue
      const nd = cur.d + nb.weight
      if (nd < (dist.get(nb.to) ?? Infinity)) {
        dist.set(nb.to, nd)
        prev.set(nb.to, cur.id)
        pq.push({ id: nb.to, d: nd })
      }
    }
  }

  if (!prev.has(target) && source !== target) return null
  const path: string[] = [target]
  let walk = target
  while (walk !== source) {
    const p = prev.get(walk)
    if (p == null) return null
    path.push(p)
    walk = p
  }
  path.reverse()
  if (path.length - 1 > MAX_HOPS) return null
  return path
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/** Yen's algorithm for k loopless shortest paths (undirected) — candidate generator only. */
export function yenKShortest(
  adj: Adj,
  source: string,
  target: string,
  k: number,
): string[][] {
  if (!adj.has(source) || !adj.has(target)) return []
  const A: string[][] = []
  const first = dijkstra(adj, source, target, new Set(), new Set())
  if (!first) return []
  A.push(first)

  type Cand = { path: string[]; cost: number }
  const B: Cand[] = []
  const seen = new Set<string>([pathKey(first)])

  const pathCost = (nodes: string[]) => {
    let c = 0
    for (let i = 0; i < nodes.length - 1; i++) {
      const e = edgeBetween(adj, nodes[i]!, nodes[i + 1]!)
      c += e?.weight ?? 1
    }
    return c
  }

  for (let ki = 1; ki < k; ki++) {
    const prevPath = A[ki - 1]!
    for (let i = 0; i < prevPath.length - 1; i++) {
      const spurNode = prevPath[i]!
      const rootPath = prevPath.slice(0, i + 1)
      const bannedNodes = new Set(rootPath.slice(0, -1))
      const bannedEdges = new Set<string>()
      for (const p of A) {
        if (p.length > i && rootPath.every((n, idx) => n === p[idx])) {
          bannedEdges.add(edgeKey(p[i]!, p[i + 1]!))
        }
      }
      const spur = dijkstra(adj, spurNode, target, bannedNodes, bannedEdges)
      if (!spur) continue
      const total = [...rootPath.slice(0, -1), ...spur]
      const key = pathKey(total)
      if (seen.has(key)) continue
      seen.add(key)
      B.push({ path: total, cost: pathCost(total) })
    }
    if (!B.length) break
    B.sort((a, b) => a.cost - b.cost || a.path.length - b.path.length)
    const next = B.shift()!
    A.push(next.path)
  }
  return A
}

function operationMixForPath(nodes: string[], adj: Adj): Record<string, number> {
  const mix: Record<string, number> = {}
  for (let i = 0; i < nodes.length - 1; i++) {
    const e = edgeBetween(adj, nodes[i]!, nodes[i + 1]!)
    const op = e?.operation || e?.type || 'edge'
    mix[op] = (mix[op] ?? 0) + 1
  }
  return mix
}

export function computePathMetrics(
  nodes: string[],
  adj: Adj,
  nodeById: Map<string, PathGraphNode>,
): GraphPathMetrics {
  const hops = Math.max(0, nodes.length - 1)
  const intermediaries = Math.max(0, nodes.length - 2)
  let totalWeight = 0
  const edgeTypes: string[] = []

  for (let i = 0; i < nodes.length - 1; i++) {
    const e = edgeBetween(adj, nodes[i]!, nodes[i + 1]!)
    totalWeight += e?.weight ?? 1
    if (e?.type) edgeTypes.push(e.type)
  }

  const financeNodes = nodes.map((id) => {
    const n = nodeById.get(id)
    return {
      reward: n?.reward,
      cost: n?.cost,
      gamma: n?.gamma,
    }
  })

  const fin = valuatePathFinance(financeNodes, {
    timeHorizonDays: Math.max(hops * 7, 7),
  })

  return {
    underlyingValue: fin.underlyingValue,
    executionCost: fin.executionCost,
    efficiency: fin.efficiency,
    blackScholesValue: fin.blackScholesValue,
    bopmTreeValue: fin.bopmTreeValue,
    recommendation: fin.recommendation,
    pathRoi: fin.pathRoi,
    operationMix: operationMixForPath(nodes, adj),
    sharpeRatio: fin.sharpeRatio,
    hops,
    intermediaries,
    totalWeight,
    edgeTypes: [...new Set(edgeTypes)],
  }
}

export function schemesFromNodePaths(
  nodePaths: string[][],
  adj: Adj,
  nodeById: Map<string, PathGraphNode>,
): GraphPathScheme[] {
  return nodePaths.map((nodes, i) => {
    const edges: GraphPathEdge[] = []
    for (let j = 0; j < nodes.length - 1; j++) {
      const a = nodes[j]!
      const b = nodes[j + 1]!
      const e = edgeBetween(adj, a, b)
      edges.push({
        from: a,
        to: b,
        type: e?.type,
        weight: e?.weight,
        operation: e?.operation,
      })
    }
    return {
      id: `path-${i + 1}`,
      nodes,
      edges,
      metrics: computePathMetrics(nodes, adj, nodeById),
    }
  })
}

/** Rank by finance: efficiency → BS → BOPM → fewer hops as weak tie-break. */
function rankByFinance(paths: GraphPathScheme[]): GraphPathScheme[] {
  const sorted = [...paths].sort(
    (a, b) =>
      b.metrics.efficiency - a.metrics.efficiency ||
      b.metrics.blackScholesValue - a.metrics.blackScholesValue ||
      b.metrics.bopmTreeValue - a.metrics.bopmTreeValue ||
      a.metrics.hops - b.metrics.hops,
  )
  return sorted.map((p, i) => ({ ...p, id: `path-${i + 1}` }))
}

/** Pure path finder over a flat node/edge graph (undirected). */
export function findGraphPaths(
  graph: PathGraph,
  from: string,
  to: string,
  k = 5,
): GraphPathsResult {
  const kk = Math.max(1, Math.min(20, Math.floor(k) || 5))
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]))
  const dataProfile = inferPathDataProfile(graph.nodes)

  if (!from || !to) {
    return {
      from,
      to,
      k: kk,
      paths: [],
      source: graph.source,
      demo: graph.demo,
      dataProfile,
      message: 'from and to are required',
    }
  }
  if (from === to) {
    const m = computePathMetrics([from], buildUndirectedAdj(graph.edges), nodeById)
    return {
      from,
      to,
      k: kk,
      paths: [
        {
          id: 'path-1',
          nodes: [from],
          edges: [],
          metrics: { ...m, hops: 0, intermediaries: 0 },
        },
      ],
      source: graph.source,
      demo: graph.demo,
      dataProfile: inferPathDataProfile(
        [nodeById.get(from)].filter(Boolean) as PathGraphNode[],
      ),
    }
  }

  const adj = buildUndirectedAdj(graph.edges)

  if (!adj.has(from) || !adj.has(to)) {
    return {
      from,
      to,
      k: kk,
      paths: [],
      source: graph.source,
      demo: graph.demo,
      dataProfile,
      message: 'from or to not found in graph adjacency',
    }
  }

  const candidateK = Math.min(20, kk * CANDIDATE_MULTIPLIER)
  const nodePaths = yenKShortest(adj, from, to, candidateK)
  const schemes = schemesFromNodePaths(nodePaths, adj, nodeById)
  const ranked = rankByFinance(schemes).slice(0, kk)

  // Path-level profile: prefer synthetic if any node on returned paths is tagged
  const pathNodes = ranked.flatMap((p) =>
    p.nodes.map((id) => nodeById.get(id)).filter(Boolean),
  ) as PathGraphNode[]
  const resultProfile =
    pathNodes.length > 0 ? inferPathDataProfile(pathNodes) : dataProfile

  return {
    from,
    to,
    k: kk,
    paths: ranked.length
      ? ranked
      : [],
    source: graph.source,
    demo: graph.demo,
    dataProfile: resultProfile,
    message: ranked.length
      ? `found ${ranked.length} value scheme(s) ranked by finance`
      : 'no path between from and to',
  }
}

