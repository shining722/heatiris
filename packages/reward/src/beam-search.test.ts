/**
 * Beam Search unit tests — in-memory RewardGraphStore mock (no Cozo / Electron).
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  beamSearch,
  multiSourceBeamSearch,
  scoreNode,
  scorePath,
} from './index'
import type { BeamSearchStep, RewardEdge, RewardGraphStore, RewardNode } from './types'

class MockGraphStore implements RewardGraphStore {
  nodes: Map<string, RewardNode> = new Map()
  edges: RewardEdge[] = []

  async getNode(id: string): Promise<RewardNode | null> {
    return this.nodes.get(id) ?? null
  }

  async getChildren(nodeId: string): Promise<Array<{ node: RewardNode; edge: RewardEdge }>> {
    const results: Array<{ node: RewardNode; edge: RewardEdge }> = []
    for (const edge of this.edges) {
      if (edge.fromId === nodeId) {
        const node = this.nodes.get(edge.toId)
        if (node) results.push({ node, edge })
      }
    }
    return results
  }
}

function makeNode(id: string, overrides: Partial<RewardNode> = {}): RewardNode {
  return {
    id,
    direction: 'forward',
    action: `action-${id}`,
    p: 0.8,
    cost: { time: 1, credits: 10, labor: 0.5, riskDraw: 0.1 },
    reward: { exposure: 1000, leads: 5, deals: 1 },
    gamma: 0.9,
    v: 100,
    roi: 2.0,
    earlyStop: false,
    ...overrides,
  }
}

function makeEdge(fromId: string, toId: string, overrides: Partial<RewardEdge> = {}): RewardEdge {
  return {
    fromId,
    toId,
    type: 'expands_to',
    weight: 1.0,
    ...overrides,
  }
}

describe('scoreNode', () => {
  it('produces a positive score for a normal node', () => {
    expect(scoreNode(makeNode('n1'))).toBeGreaterThan(0)
  })

  it('ranks higher ROI above lower ROI', () => {
    expect(scoreNode(makeNode('high', { roi: 5.0 }))).toBeGreaterThan(
      scoreNode(makeNode('low', { roi: 0.5 })),
    )
  })

  it('near-zero score when p=0', () => {
    expect(scoreNode(makeNode('zero-p', { p: 0 }))).toBeLessThanOrEqual(0.001)
  })

  it('ranks higher reward above lower reward', () => {
    const low = makeNode('lr', { reward: { exposure: 100, leads: 0, deals: 0 } })
    const high = makeNode('hr', { reward: { exposure: 50000, leads: 50, deals: 10 } })
    expect(scoreNode(high)).toBeGreaterThan(scoreNode(low))
  })
})

describe('scorePath', () => {
  it('single step equals stepScore × edgeWeight(1)', () => {
    const step: BeamSearchStep = {
      node: makeNode('n1'),
      edge: null,
      stepScore: 2.5,
    }
    expect(scorePath([step], 0.9)).toBeCloseTo(2.5, 5)
  })

  it('applies gamma discount across hops', () => {
    const steps: BeamSearchStep[] = [
      { node: makeNode('n1'), edge: null, stepScore: 1.0 },
      { node: makeNode('n2'), edge: makeEdge('n1', 'n2', { weight: 0.8 }), stepScore: 1.0 },
      { node: makeNode('n3'), edge: makeEdge('n2', 'n3', { weight: 0.6 }), stepScore: 1.0 },
    ]
    const expected = 1.0 + 0.72 + 0.486
    expect(scorePath(steps, 0.9)).toBeCloseTo(expected, 3)
  })
})

describe('beamSearch - linear graph', () => {
  let store: MockGraphStore

  beforeEach(() => {
    store = new MockGraphStore()
    store.nodes.set('A', makeNode('A', { roi: 3.0, v: 200 }))
    store.nodes.set('B', makeNode('B', { roi: 2.0, v: 150 }))
    store.nodes.set('C', makeNode('C', { roi: 1.5, v: 100 }))
    store.nodes.set('D', makeNode('D', { roi: 1.0, v: 50 }))
    store.edges.push(makeEdge('A', 'B'), makeEdge('B', 'C'), makeEdge('C', 'D'))
  })

  it('finds full A→B→C→D path', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 5 })
    expect(result.paths.length).toBeGreaterThan(0)
    const longest = result.paths.reduce(
      (max, p) => (p.steps.length > max.steps.length ? p : max),
      result.paths[0]!,
    )
    expect(longest.steps.map((s) => s.node.id)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('respects maxHops=1', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 1 })
    const maxLen = Math.max(...result.paths.map((p) => p.steps.length))
    expect(maxLen).toBeLessThanOrEqual(2)
  })

  it('returns empty for missing start', async () => {
    const result = await beamSearch(store, 'MISSING', {})
    expect(result.paths).toHaveLength(0)
  })
})

describe('beamSearch - fork graph', () => {
  let store: MockGraphStore

  beforeEach(() => {
    store = new MockGraphStore()
    store.nodes.set('A', makeNode('A', { roi: 2.0 }))
    store.nodes.set(
      'B',
      makeNode('B', {
        roi: 5.0,
        v: 500,
        reward: { exposure: 10000, leads: 20, deals: 5 },
      }),
    )
    store.nodes.set(
      'C',
      makeNode('C', {
        roi: 0.5,
        v: 10,
        reward: { exposure: 100, leads: 0, deals: 0 },
      }),
    )
    store.nodes.set('D', makeNode('D', { roi: 3.0 }))
    store.edges.push(
      makeEdge('A', 'B', { weight: 0.9 }),
      makeEdge('A', 'C', { weight: 0.3 }),
      makeEdge('B', 'D'),
      makeEdge('C', 'D'),
    )
  })

  it('prefers high-value branch via B', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 3, beamWidth: 10 })
    expect(result.paths[0]!.steps.some((s) => s.node.id === 'B')).toBe(true)
  })

  it('beamWidth=1 keeps a single path', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 3, beamWidth: 1 })
    expect(result.paths.length).toBe(1)
  })
})

describe('beamSearch - constraints', () => {
  let store: MockGraphStore

  beforeEach(() => {
    store = new MockGraphStore()
    store.nodes.set('A', makeNode('A'))
    store.nodes.set('B', makeNode('B', { earlyStop: true }))
    store.nodes.set('C', makeNode('C'))
    store.nodes.set('D', makeNode('D'))
    store.edges.push(
      makeEdge('A', 'B'),
      makeEdge('A', 'C'),
      makeEdge('B', 'D'),
      makeEdge('C', 'D'),
    )
  })

  it('does not expand earlyStop nodes', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 3 })
    const hasBD = result.paths.some((p) => {
      const ids = p.steps.map((s) => s.node.id)
      const bIdx = ids.indexOf('B')
      return bIdx >= 0 && ids[bIdx + 1] === 'D'
    })
    expect(hasBD).toBe(false)
  })

  it('rejects cycles', async () => {
    store.edges.push(makeEdge('C', 'A'))
    const result = await beamSearch(store, 'A', { maxHops: 5 })
    for (const path of result.paths) {
      expect(path.steps.filter((s) => s.node.id === 'A')).toHaveLength(1)
    }
  })

  it('honors excludeNodeTypes', async () => {
    store.nodes.set('C', makeNode('C', { direction: 'backward' }))
    const result = await beamSearch(store, 'A', {
      maxHops: 3,
      excludeNodeTypes: ['backward'],
    })
    for (const path of result.paths) {
      expect(path.steps.every((s) => s.node.direction !== 'backward')).toBe(true)
    }
  })

  it('honors includeEdgeTypes', async () => {
    const result = await beamSearch(store, 'A', {
      maxHops: 3,
      includeEdgeTypes: ['requires'],
    })
    expect(result.paths[0]!.steps.length).toBe(1)
  })

  it('prunes by minScore', async () => {
    const result = await beamSearch(store, 'A', { maxHops: 3, minScore: 99999 })
    expect(result.paths.length).toBeGreaterThan(0)
    expect(result.stats.pathsPruned).toBeGreaterThan(0)
  })
})

describe('multiSourceBeamSearch', () => {
  it('merges starts and dedupes', async () => {
    const store = new MockGraphStore()
    store.nodes.set('A', makeNode('A'))
    store.nodes.set('B', makeNode('B'))
    store.nodes.set('C', makeNode('C'))
    store.edges.push(makeEdge('A', 'C'), makeEdge('B', 'C'))

    const result = await multiSourceBeamSearch(store, ['A', 'B'], { maxHops: 2 })
    expect(result.paths.length).toBeGreaterThan(0)
    const keys = result.paths.map((p) => p.steps.map((s) => s.node.id).join('→'))
    expect(new Set(keys).size).toBe(keys.length)
  })
})
