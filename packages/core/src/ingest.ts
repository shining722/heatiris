/**
 * HeatIris event ingest — tag SyncLevel and bulk-insert minimal graph nodes.
 *
 * R1: simplified Cozo path via DcGraphStore.bulkInsert. Callers pass an opened store.
 * Social L2 edges (`social.edge`) create person nodes + `correlates` graph edges
 * (structure only — no message bodies).
 *
 * SNAP Facebook topology has **no native finance labels**. For pricing-analysis demos we
 * synthesize deterministic finance-like reward/cost/roi/v/gamma/p from `uid` hash
 * (`dataProfile: finance-synthetic`). Re-ingest required after this change.
 */

import {
  layerOfEvent,
  type HeatIrisEvent,
  type SyncLevel,
} from '@heatiris/schema'
import type { DcGraphStore, GraphEdge, GraphNode, GraphNodeCost, GraphNodeReward } from './graph-store'

export interface IngestEventsResult {
  accepted: number
  nodes: number
  edges: number
  byLayer: Partial<Record<SyncLevel, number>>
}

/** Demo edge “中间操作方式” labels — rotate by endpoint hash (not SNAP-native). */
const SOCIAL_OPERATIONS = ['follow', 'mention', 'share', 'dm_request'] as const

function emptyState() {
  return { accounts: [] as string[], inventory: {}, slot: '', riskBudget: 1 }
}

function emptyCost() {
  return { time: 0, credits: 0, labor: 0, riskDraw: 0 }
}

function emptyReward() {
  return { exposure: 0, leads: 0, deals: 0 }
}

/** FNV-1a 32-bit — stable across runs / platforms for the same uid string. */
export function hashUid(uid: string): number {
  let h = 2166136261
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Synthetic finance-shaped fields from topology identity only.
 * All reward/cost dimensions are strictly > 0; roi/v/gamma/p non-trivial.
 */
export function syntheticFinanceFromUid(uid: string): {
  reward: GraphNodeReward
  cost: GraphNodeCost
  gamma: number
  p: number
  v: number
  roi: number
} {
  const h = hashUid(uid)
  const reward: GraphNodeReward = {
    exposure: 500 + (h % 9500),
    leads: 1 + ((h >>> 8) % 50),
    deals: 1 + ((h >>> 16) % 10),
  }
  const cost: GraphNodeCost = {
    time: Math.round((0.5 + ((h >>> 4) % 40) / 10) * 100) / 100,
    credits: 10 + ((h >>> 12) % 490),
    labor: Math.round((0.2 + ((h >>> 20) % 30) / 10) * 100) / 100,
    riskDraw: Math.round((0.05 + ((h >>> 24) % 40) / 100) * 1000) / 1000,
  }
  const gamma = Math.round((0.7 + (h % 30) / 100) * 1000) / 1000
  const p = Math.round((0.4 + ((h >>> 6) % 55) / 100) * 1000) / 1000
  // Same S/K aggregation as legacy beam-search-engine computeTerminalValuation
  const S = reward.exposure / 1000 + reward.leads * 10 + reward.deals * 100
  const K = cost.time * 50 + cost.credits * 1 + cost.labor * 100 + cost.riskDraw * 200
  const roi = Math.round((S / Math.max(K, 1e-9)) * 10000) / 10000
  const v = Math.round((S - K) * 100) / 100
  return { reward, cost, gamma, p, v, roi }
}

function socialEdgeOperation(from: string, to: string, index: number): string {
  const h = hashUid(`${from}->${to}#${index}`)
  return SOCIAL_OPERATIONS[h % SOCIAL_OPERATIONS.length]!
}

/**
 * Normalize a raw event: ensure `layer` (explicit or via layerOfEvent).
 * Does not strip payload — redaction is a sync-egress concern.
 */
export function tagEventLayer(event: HeatIrisEvent | (Omit<HeatIrisEvent, 'layer'> & { layer?: SyncLevel })): HeatIrisEvent {
  const kind = event.kind || 'unknown'
  const layer = event.layer ?? layerOfEvent(kind)
  return { ...event, kind, layer }
}

const SOCIAL_EDGE_KINDS = new Set(['social.edge', 'social_edge', 'social.friend'])

function parseSocialEndpoints(ev: HeatIrisEvent): { from: string; to: string } | null {
  if (!SOCIAL_EDGE_KINDS.has(ev.kind)) return null
  const p = ev.payload
  if (!p || typeof p !== 'object') return null
  const o = p as Record<string, unknown>
  const from = o.from ?? o.fromId ?? o.u ?? o.source
  const to = o.to ?? o.toId ?? o.v ?? o.target
  if (from == null || to == null) return null
  const a = String(from)
  const b = String(to)
  if (!a || !b || a === b) return null
  return { from: a, to: b }
}

function personNodeId(uid: string): string {
  return `social:user:${uid}`
}

function makePersonNode(uid: string, layer: SyncLevel, now: number, ts?: number): GraphNode {
  // SNAP has no valuations — synthesize finance tags for pricing-analysis demos only.
  const fin = syntheticFinanceFromUid(uid)
  return {
    id: personNodeId(uid),
    direction: 'forward',
    action: 'social.user',
    p: fin.p,
    state: emptyState(),
    cost: fin.cost,
    reward: fin.reward,
    gamma: fin.gamma,
    v: fin.v,
    roi: fin.roi,
    meetKey: '',
    earlyStop: false,
    createdAt: ts ?? now,
    updatedAt: now,
    layer,
    syncLayer: layer,
    extraProps: {
      nodeKind: 'person',
      heatIrisKind: 'social.user',
      externalId: uid,
      source: 'snap-facebook',
      dataProfile: 'finance-synthetic',
      financeSource: 'synthetic-from-social-topology',
    },
  }
}

/**
 * Map HeatIris events → minimal GraphNodes (+ social edges) and bulk-insert.
 * Payload is stored under extraProps only as a redaction hint flag (hasPayload),
 * not the raw body — keeps L3/L4 out of accidental dumps in R1.
 */
export async function ingestEvents(
  store: DcGraphStore,
  events: Array<HeatIrisEvent | (Omit<HeatIrisEvent, 'layer'> & { layer?: SyncLevel })>,
): Promise<IngestEventsResult> {
  const tagged = events.map(tagEventLayer)
  const now = Date.now()
  const byLayer: Partial<Record<SyncLevel, number>> = {}

  const personById = new Map<string, GraphNode>()
  const eventNodes: GraphNode[] = []
  const edges: GraphEdge[] = []

  for (let i = 0; i < tagged.length; i++) {
    const ev = tagged[i]!
    byLayer[ev.layer] = (byLayer[ev.layer] ?? 0) + 1

    const social = parseSocialEndpoints(ev)
    if (social) {
      if (!personById.has(social.from)) {
        personById.set(social.from, makePersonNode(social.from, ev.layer, now, ev.ts))
      }
      if (!personById.has(social.to)) {
        personById.set(social.to, makePersonNode(social.to, ev.layer, now, ev.ts))
      }
      edges.push({
        fromId: personNodeId(social.from),
        toId: personNodeId(social.to),
        type: 'correlates',
        weight: 1,
        layer: ev.layer,
        syncLayer: ev.layer,
        props: {
          relation: 'social',
          undirected: true,
          source: 'snap-facebook',
          eventId: ev.id ?? `fb-edge-${i}`,
          /** Demo mid-path operation (not SNAP-native). */
          operation: socialEdgeOperation(social.from, social.to, i),
          dataProfile: 'finance-synthetic',
          financeSource: 'synthetic-from-social-topology',
        },
      })
      continue
    }

    const id = ev.id || `hi:${ev.layer}:${ev.kind}:${ev.ts ?? now}:${i}`
    eventNodes.push({
      id,
      direction: 'forward' as const,
      action: ev.kind,
      p: 1,
      state: emptyState(),
      cost: emptyCost(),
      reward: emptyReward(),
      gamma: 1,
      v: 0,
      roi: 0,
      meetKey: '',
      earlyStop: false,
      createdAt: ev.ts ?? now,
      updatedAt: now,
      layer: ev.layer,
      syncLayer: ev.layer,
      extraProps: {
        nodeKind: 'other',
        heatIrisKind: ev.kind,
        hasPayload: ev.payload !== undefined,
      },
    })
  }

  const nodes = [...personById.values(), ...eventNodes]
  if (nodes.length > 0 || edges.length > 0) {
    await store.bulkInsert(nodes, edges)
  }

  return {
    accepted: tagged.length,
    nodes: nodes.length,
    edges: edges.length,
    byLayer,
  }
}
