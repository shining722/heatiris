import { describe, expect, it } from 'vitest'
import { findGraphPaths, yenKShortest } from './graph-paths.js'
import { syntheticFinanceFromUid } from '@heatiris/core'

function finNode(id: string, uid: string) {
  const f = syntheticFinanceFromUid(uid)
  return {
    id,
    label: 'social.user',
    reward: f.reward,
    cost: f.cost,
    gamma: f.gamma,
    v: f.v,
    roi: f.roi,
    p: f.p,
    dataProfile: 'finance-synthetic',
    financeSource: 'synthetic-from-social-topology',
  }
}

function tinySocial() {
  // A—M1—B and A—M2—M3—B
  const nodes = [
    finNode('social:user:A', 'A'),
    finNode('social:user:B', 'B'),
    finNode('social:user:M1', 'M1'),
    finNode('social:user:M2', 'M2'),
    finNode('social:user:M3', 'M3'),
  ]
  const edges = [
    { from: 'social:user:A', to: 'social:user:M1', type: 'correlates', weight: 1, operation: 'follow' },
    { from: 'social:user:M1', to: 'social:user:B', type: 'correlates', weight: 1, operation: 'mention' },
    { from: 'social:user:A', to: 'social:user:M2', type: 'correlates', weight: 1, operation: 'share' },
    { from: 'social:user:M2', to: 'social:user:M3', type: 'correlates', weight: 1, operation: 'dm_request' },
    { from: 'social:user:M3', to: 'social:user:B', type: 'correlates', weight: 1, operation: 'follow' },
  ]
  return { source: 'events' as const, nodes, edges }
}

describe('syntheticFinanceFromUid (SNAP has no native labels)', () => {
  it('is deterministic and strictly positive', () => {
    const a = syntheticFinanceFromUid('0')
    expect(a).toEqual(syntheticFinanceFromUid('0'))
    expect(a.reward.exposure).toBeGreaterThan(0)
    expect(a.cost.credits).toBeGreaterThan(0)
    expect(a.roi).not.toBe(0)
  })
})

describe('yenKShortest / findGraphPaths', () => {
  it('returns schemes ranked by finance with S/K/BS/BOPM primaries', () => {
    const g = tinySocial()
    const r = findGraphPaths(g, 'social:user:A', 'social:user:B', 5)
    expect(r.paths.length).toBeGreaterThanOrEqual(2)
    expect(r.dataProfile).toBe('finance-synthetic')
    expect(r.paths[0]!.nodes[0]).toBe('social:user:A')
    expect(r.paths[0]!.nodes.at(-1)).toBe('social:user:B')
    const m = r.paths[0]!.metrics
    expect(m.underlyingValue).toBeGreaterThan(0)
    expect(m.executionCost).toBeGreaterThan(0)
    expect(m.efficiency).toBeGreaterThan(0)
    expect(m.blackScholesValue).toBeGreaterThanOrEqual(0)
    expect(m.bopmTreeValue).toBeGreaterThanOrEqual(0)
    expect(['execute', 'defer', 'abandon']).toContain(m.recommendation)
    expect(Object.keys(m.operationMix).length).toBeGreaterThan(0)
    // hops secondary only
    expect(m.hops).toBeGreaterThanOrEqual(2)
    expect((m as { reachCost?: number }).reachCost).toBeUndefined()
  })

  it('ranks by efficiency not hop count when longer path has better S/K', () => {
    // Short path through low-reward M1; longer through high-reward M2-M3
    const low = {
      id: 'social:user:L',
      label: 'social.user',
      reward: { exposure: 100, leads: 1, deals: 0 },
      cost: { time: 5, credits: 500, labor: 5, riskDraw: 0.5 },
      gamma: 0.8,
      dataProfile: 'finance-synthetic',
    }
    const highA = {
      id: 'social:user:H1',
      label: 'social.user',
      reward: { exposure: 9000, leads: 40, deals: 8 },
      cost: { time: 0.5, credits: 20, labor: 0.2, riskDraw: 0.05 },
      gamma: 0.9,
      dataProfile: 'finance-synthetic',
    }
    const highB = {
      id: 'social:user:H2',
      label: 'social.user',
      reward: { exposure: 8000, leads: 30, deals: 6 },
      cost: { time: 0.5, credits: 20, labor: 0.2, riskDraw: 0.05 },
      gamma: 0.92,
      dataProfile: 'finance-synthetic',
    }
    const A = {
      id: 'social:user:A',
      label: 'social.user',
      reward: { exposure: 1000, leads: 2, deals: 1 },
      cost: { time: 1, credits: 50, labor: 0.5, riskDraw: 0.1 },
      gamma: 0.85,
      dataProfile: 'finance-synthetic',
    }
    const B = {
      id: 'social:user:B',
      label: 'social.user',
      reward: { exposure: 1000, leads: 2, deals: 1 },
      cost: { time: 1, credits: 50, labor: 0.5, riskDraw: 0.1 },
      gamma: 0.85,
      dataProfile: 'finance-synthetic',
    }
    const g = {
      source: 'events' as const,
      nodes: [A, B, low, highA, highB],
      edges: [
        { from: A.id, to: low.id, type: 'correlates', weight: 1, operation: 'follow' },
        { from: low.id, to: B.id, type: 'correlates', weight: 1, operation: 'mention' },
        { from: A.id, to: highA.id, type: 'correlates', weight: 1, operation: 'share' },
        { from: highA.id, to: highB.id, type: 'correlates', weight: 1, operation: 'dm_request' },
        { from: highB.id, to: B.id, type: 'correlates', weight: 1, operation: 'follow' },
      ],
    }
    const r = findGraphPaths(g, A.id, B.id, 2)
    expect(r.paths[0]!.metrics.efficiency).toBeGreaterThanOrEqual(r.paths[1]!.metrics.efficiency)
    // Best efficiency path should be the longer high-value one
    expect(r.paths[0]!.nodes).toContain(highA.id)
  })

  it('yen finds the shorter hop path first among candidates', () => {
    const g = tinySocial()
    const adj = new Map<string, Array<{ to: string; weight: number; type: string }>>()
    for (const e of g.edges) {
      for (const [a, b] of [
        [e.from, e.to],
        [e.to, e.from],
      ] as const) {
        if (!adj.has(a)) adj.set(a, [])
        adj.get(a)!.push({ to: b, weight: e.weight ?? 1, type: e.type ?? 'edge' })
      }
    }
    const paths = yenKShortest(adj, 'social:user:A', 'social:user:B', 2)
    expect(paths[0]!.length).toBeLessThanOrEqual(paths[1]!.length)
  })
})

