/**
 * Typed CLI surface for `@heatiris/cli`.
 * Runtime: `bin/heatiris.mjs` registers `tsx` and loads `src/main.ts`.
 */

import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile, appendFile, access } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_LOCAL_SYNC,
  DEFAULT_JOIN_GLOBAL,
  SYNC_LEVEL_DEFS,
  SYNC_LEVELS,
  assertSyncSettings,
  layerOfEvent,
  type HeatIrisEvent,
  type SyncLevel,
  type SyncSettings,
} from '@heatiris/schema'
import { ingestEvents, tryOpenHeatIrisStore } from '@heatiris/core'
import { defaultDataDir, resolveUserPath } from './paths.js'
import { t } from './i18n.js'

export const CLI_VERSION = '0.0.1' as const

export type HeatIrisCommand =
  | 'init'
  | 'sync'
  | 'ingest'
  | 'stats'
  | 'layers'
  | 'analyze'
  | 'points'
  | 'account'
  | 'feed'
  | 'run'
  | 'serve'
  | 'help'
  | 'version'

export type PointsSubcommand = 'balance' | 'earn-demo' | 'redeem'

export type FeedSubcommand = 'pack' | 'verify' | 'push' | 'pull'

export type AccountSubcommand =
  | 'new'
  | 'show'
  | 'delete'
  | 'set-email'
  | 'set-phone'
  | 'export-pub'
  | 'sign'
  | 'verify'

export interface ParsedCliArgs {
  cmd: HeatIrisCommand
  dataDir: string
  /** True when user passed `--data-dir`. */
  dataDirExplicit: boolean
  joinGlobal: boolean
  ingestFile?: string
  /** Optional start node for `analyze`. */
  startNodeId?: string
  /** Subcommand when `cmd === 'points'`. */
  pointsSub?: PointsSubcommand
  /** `--model` for `points redeem`. */
  modelId?: string
  /** `--points N` for `points redeem`. */
  pointsAmount?: number
  /** Subcommand when `cmd === 'account'`. */
  accountSub?: AccountSubcommand
  /** Value for set-email / set-phone / sign message / verify args. */
  accountValue?: string
  /** Extra positional for verify (signature) or sign message. */
  accountValue2?: string
  accountValue3?: string
  /** Subcommand when `cmd === 'feed'`. */
  feedSub?: FeedSubcommand
  /** Input batch JSON for `feed verify` / optional push file, or events override path. */
  feedFile?: string
  /** Output path for `feed pack` (`--out`). */
  feedOut?: string
  /** Batch seq for pack (default 0). */
  feedSeq?: number
  /** prevBatchHash for pack when seq > 0. */
  feedPrevHash?: string
  /** Explicit grant flags for pack. */
  feedGrantL3?: boolean
  feedGrantL4?: boolean
  /** Comma-separated levels override for pack (e.g. L0,L1,L3). */
  feedLevels?: SyncLevel[]
  /** Relay base URL for `feed push` / `feed pull` (default http://127.0.0.1:7788). */
  feedRelayUrl?: string
  /** `feed pull --since` firehose cursor (index). */
  feedSince?: number
  /**
   * `feed push --relay inproc` — accept via in-memory LocalRelay (pipeline / offline).
   * When set, skips HTTP POST.
   */
  feedInproc?: boolean
  /** `--email` for account new. */
  email?: string
  /** `--phone` for account new. */
  phone?: string
  /** Pipeline file for `run`. */
  pipelineFile?: string
  /** `--port` for `serve` (default 7788). */
  port?: number
  /** `--client-dir` for `serve` static UI root (must contain graph.html). */
  clientDir?: string
  /** `--force` for account new. */
  force?: boolean
  /** `--yes` confirm for destructive commands (account delete). */
  yes?: boolean
  /** `--lang en|zh-CN` (also HEATIRIS_LANG). Default en. */
  lang?: string
}

const CONFIG_NAME = 'config.json'
const EVENTS_NAME = 'events.ndjson'

export function configPath(dataDir: string): string {
  return join(dataDir, CONFIG_NAME)
}

export function eventsPath(dataDir: string): string {
  return join(dataDir, EVENTS_NAME)
}

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const args = argv.slice(2)
  let cmd: HeatIrisCommand = 'help'
  let dataDir = defaultDataDir()
  let dataDirExplicit = false
  let joinGlobal = false
  let ingestFile: string | undefined
  let startNodeId: string | undefined
  let pointsSub: PointsSubcommand | undefined
  let modelId: string | undefined
  let pointsAmount: number | undefined
  let accountSub: AccountSubcommand | undefined
  let accountValue: string | undefined
  let accountValue2: string | undefined
  let accountValue3: string | undefined
  let feedSub: FeedSubcommand | undefined
  let feedFile: string | undefined
  let feedOut: string | undefined
  let feedSeq: number | undefined
  let feedPrevHash: string | undefined
  let feedGrantL3: boolean | undefined
  let feedGrantL4: boolean | undefined
  let feedLevels: SyncLevel[] | undefined
  let feedRelayUrl: string | undefined
  let feedSince: number | undefined
  let feedInproc = false
  let email: string | undefined
  let phone: string | undefined
  let pipelineFile: string | undefined
  let port: number | undefined
  let clientDir: string | undefined
  let force = false
  let yes = false
  let lang: string | undefined

  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    if (a === '--lang' || a === '--locale') {
      const next = args[++i]
      if (!next) throw new Error('--lang requires en or zh-CN')
      lang = next
      continue
    }
    if (a === '--data-dir' || a === '--dataDir') {
      const next = args[++i]
      if (!next) throw new Error('--data-dir requires a path')
      dataDir = resolveUserPath(next)
      dataDirExplicit = true
      continue
    }
    if (a === '--client-dir' || a === '--clientDir') {
      const next = args[++i]
      if (!next) throw new Error('--client-dir requires a path')
      clientDir = resolveUserPath(next)
      continue
    }
    if (a === '--join-global' || a === '--joinGlobal') {
      joinGlobal = true
      continue
    }
    if (a === '--out' || a === '--output') {
      const next = args[++i]
      if (!next) throw new Error('--out requires a path')
      feedOut = resolveUserPath(next)
      continue
    }
    if (a === '--seq') {
      const next = args[++i]
      if (!next) throw new Error('--seq requires a number')
      feedSeq = Number(next)
      if (!Number.isFinite(feedSeq) || feedSeq < 0) throw new Error('--seq must be >= 0')
      continue
    }
    if (a === '--prev-hash' || a === '--prevHash') {
      const next = args[++i]
      if (!next) throw new Error('--prev-hash requires a hex hash')
      feedPrevHash = next
      continue
    }
    if (a === '--grant-l3' || a === '--grantL3') {
      feedGrantL3 = true
      continue
    }
    if (a === '--grant-l4' || a === '--grantL4') {
      feedGrantL4 = true
      continue
    }
    if (a === '--relay' || a === '--relay-url' || a === '--relayUrl') {
      const next = args[++i]
      if (!next) throw new Error('--relay requires a URL or "inproc"')
      if (next === 'inproc' || next === 'local' || next === 'memory') {
        feedInproc = true
        feedRelayUrl = 'inproc'
      } else {
        feedRelayUrl = next.replace(/\/$/, '')
      }
      continue
    }
    if (a === '--since') {
      const next = args[++i]
      if (!next) throw new Error('--since requires a number')
      feedSince = Number(next)
      if (!Number.isFinite(feedSince) || feedSince < 0) throw new Error('--since must be >= 0')
      continue
    }
    if (a === '--levels') {
      const next = args[++i]
      if (!next) throw new Error('--levels requires comma-separated SyncLevels')
      feedLevels = next.split(/[,+\s]+/).filter(Boolean) as SyncLevel[]
      for (const lv of feedLevels) {
        if (!SYNC_LEVELS.includes(lv)) throw new Error(`invalid SyncLevel in --levels: ${lv}`)
      }
      continue
    }
    if (a === '--start' || a === '--start-node') {
      const next = args[++i]
      if (!next) throw new Error('--start requires a node id')
      startNodeId = next
      continue
    }
    if (a === '--model') {
      const next = args[++i]
      if (!next) throw new Error('--model requires a model id')
      modelId = next
      continue
    }
    if (a === '--points') {
      const next = args[++i]
      if (!next) throw new Error('--points requires a number')
      pointsAmount = Number(next)
      if (!Number.isFinite(pointsAmount)) throw new Error('--points must be a number')
      continue
    }
    if (a === '--port') {
      const next = args[++i]
      if (!next) throw new Error('--port requires a number')
      port = Number(next)
      if (!Number.isFinite(port) || port <= 0) throw new Error('--port must be a positive number')
      continue
    }
    if (a === '--force') {
      force = true
      continue
    }
    if (a === '--yes' || a === '-y') {
      yes = true
      continue
    }
    if (a === '--email') {
      const next = args[++i]
      if (!next) throw new Error('--email requires a value')
      email = next
      continue
    }
    if (a === '--phone') {
      const next = args[++i]
      if (!next) throw new Error('--phone requires a value')
      phone = next
      continue
    }
    if (a === '--message' || a === '--msg') {
      const next = args[++i]
      if (!next) throw new Error('--message requires a value')
      accountValue = next
      continue
    }
    if (a.startsWith('-')) continue
    if (cmd === 'help') {
      if (
        a === 'init' ||
        a === 'sync' ||
        a === 'ingest' ||
        a === 'stats' ||
        a === 'layers' ||
        a === 'analyze' ||
        a === 'points' ||
        a === 'account' ||
        a === 'feed' ||
        a === 'run' ||
        a === 'serve' ||
        a === 'help'
      ) {
        cmd = a
      } else if (a === 'version' || a === '-V' || a === '--version') {
        cmd = 'version'
      }
      continue
    }
    if (cmd === 'ingest' && !ingestFile) {
      ingestFile = resolveUserPath(a)
      continue
    }
    if (cmd === 'run' && !pipelineFile) {
      pipelineFile = resolveUserPath(a)
      continue
    }
    if (cmd === 'points' && !pointsSub) {
      if (a === 'balance' || a === 'earn-demo' || a === 'redeem') {
        pointsSub = a
      }
      continue
    }
    if (cmd === 'feed') {
      if (!feedSub) {
        if (a === 'pack' || a === 'verify' || a === 'push' || a === 'pull') feedSub = a
        continue
      }
      if (!feedFile && (feedSub === 'verify' || feedSub === 'push')) {
        feedFile = resolveUserPath(a)
      }
      continue
    }
    if (cmd === 'account') {
      if (!accountSub) {
        if (
          a === 'new' ||
          a === 'show' ||
          a === 'delete' ||
          a === 'set-email' ||
          a === 'set-phone' ||
          a === 'export-pub' ||
          a === 'sign' ||
          a === 'verify'
        ) {
          accountSub = a
        }
        continue
      }
      if (!accountValue) {
        accountValue = a
        continue
      }
      if (!accountValue2) {
        accountValue2 = a
        continue
      }
      if (!accountValue3) {
        accountValue3 = a
      }
    }
  }
  return {
    cmd,
    dataDir,
    dataDirExplicit,
    joinGlobal,
    ingestFile,
    startNodeId,
    pointsSub,
    modelId,
    pointsAmount,
    accountSub,
    accountValue,
    accountValue2,
    accountValue3,
    feedSub,
    feedFile,
    feedOut,
    feedSeq,
    feedRelayUrl,
    feedSince,
    feedInproc,
    feedPrevHash,
    feedGrantL3,
    feedGrantL4,
    feedLevels,
    email,
    phone,
    pipelineFile,
    port,
    clientDir,
    force,
    yes,
    lang,
  }
}

/**
 * Quietly create dataDir + DEFAULT_LOCAL_SYNC when config is missing.
 * Logs `[heatiris] auto-init` once. Returns true if init ran.
 */
export async function ensureAutoInit(dataDir: string): Promise<boolean> {
  const existing = await readSyncSettings(dataDir)
  if (existing) return false
  await runInit(dataDir)
  console.log(t('log.autoInit', { dataDir }))
  return true
}

export async function readSyncSettings(dataDir: string): Promise<SyncSettings | null> {
  try {
    const raw = await readFile(configPath(dataDir), 'utf8')
    return JSON.parse(raw) as SyncSettings
  } catch {
    return null
  }
}

export async function writeSyncSettings(dataDir: string, settings: SyncSettings): Promise<void> {
  assertSyncSettings(settings)
  await mkdir(dataDir, { recursive: true })
  await writeFile(configPath(dataDir), `${JSON.stringify(settings, null, 2)}\n`, 'utf8')
}

export async function runInit(dataDir: string): Promise<SyncSettings> {
  await mkdir(dataDir, { recursive: true })
  const settings = { ...DEFAULT_LOCAL_SYNC }
  await writeSyncSettings(dataDir, settings)
  return settings
}

/**
 * `heatiris sync --join-global` — set joinGlobalHotGraph + force L0;
 * preserve prior L1–L4 opt-ins (secrets still redline-stripped at egress).
 */
export async function runSync(dataDir: string, joinGlobal: boolean): Promise<SyncSettings> {
  if (!joinGlobal) {
    throw new Error('sync requires --join-global (local-only: use init defaults)')
  }
  const existing = (await readSyncSettings(dataDir)) ?? { ...DEFAULT_LOCAL_SYNC }
  const next: SyncSettings = {
    ...DEFAULT_JOIN_GLOBAL,
    enabled: true,
    joinGlobalHotGraph: true,
    // Preserve configured remote seed relay URL
    relayUrl: existing.relayUrl ?? '',
    // Force L0; keep optional L1–L4 from prior if already opt-in
    levels: Array.from(
      new Set<SyncLevel>([
        'L0',
        ...existing.levels.filter(
          (l) => l === 'L1' || l === 'L2' || l === 'L3' || l === 'L4',
        ),
      ]),
    ),
  }
  assertSyncSettings(next)
  await writeSyncSettings(dataDir, next)
  return next
}

export function parseEventsFile(text: string): HeatIrisEvent[] {
  const trimmed = text.trim()
  if (!trimmed) return []

  // JSON array
  if (trimmed.startsWith('[')) {
    const arr = JSON.parse(trimmed) as unknown[]
    return arr.map(normalizeRawEvent)
  }

  // Single JSON object
  if (trimmed.startsWith('{') && !trimmed.includes('\n{')) {
    try {
      return [normalizeRawEvent(JSON.parse(trimmed))]
    } catch {
      // fall through to NDJSON
    }
  }

  // NDJSON
  const out: HeatIrisEvent[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    const s = line.trim()
    if (!s) continue
    out.push(normalizeRawEvent(JSON.parse(s)))
  }
  return out
}

function normalizeRawEvent(raw: unknown): HeatIrisEvent {
  if (!raw || typeof raw !== 'object') throw new Error('event must be an object')
  const o = raw as Record<string, unknown>
  const kind = String(o.kind ?? 'unknown')
  const layer = (o.layer as SyncLevel | undefined) ?? layerOfEvent(kind)
  return {
    kind,
    layer,
    payload: o.payload,
    id: o.id != null ? String(o.id) : undefined,
    ts: typeof o.ts === 'number' ? o.ts : undefined,
  }
}

export async function runIngest(
  dataDir: string,
  filePath: string,
): Promise<{
  accepted: number
  nodes?: number
  edges?: number
  byLayer: Partial<Record<SyncLevel, number>>
  store: 'ok' | 'fallback'
  error?: string
}> {
  const text = await readFile(filePath, 'utf8')
  const events = parseEventsFile(text)
  if (events.length === 0) {
    return { accepted: 0, byLayer: {}, store: 'fallback' }
  }

  // Always append tagged events to local NDJSON for stats fallback
  await mkdir(dataDir, { recursive: true })
  const lines = events.map((e) => JSON.stringify(e)).join('\n') + '\n'
  await appendFile(eventsPath(dataDir), lines, 'utf8')

  const opened = await tryOpenHeatIrisStore({ dataDir })
  if (!opened.ok) {
    const byLayer: Partial<Record<SyncLevel, number>> = {}
    for (const e of events) byLayer[e.layer] = (byLayer[e.layer] ?? 0) + 1
    return { accepted: events.length, byLayer, store: 'fallback', error: opened.error }
  }

  try {
    const result = await ingestEvents(opened.store, events)
    opened.store.close()
    return {
      accepted: result.accepted,
      nodes: result.nodes,
      edges: result.edges,
      byLayer: result.byLayer,
      store: 'ok',
    }
  } catch (err) {
    try {
      opened.store.close()
    } catch {
      /* ignore */
    }
    const byLayer: Partial<Record<SyncLevel, number>> = {}
    for (const e of events) byLayer[e.layer] = (byLayer[e.layer] ?? 0) + 1
    return {
      accepted: events.length,
      byLayer,
      store: 'fallback',
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

export interface FeedPackCliResult {
  status: 'ok' | 'error'
  message: string
  batchHash?: string
  seq?: number
  included?: number
  skippedSecret?: number
  skippedLayer?: number
  outPath?: string
  batch?: unknown
}

export interface FeedVerifyCliResult {
  status: 'ok' | 'error'
  message: string
  detail?: unknown
}

/**
 * Pack signed Sync Feed V0 batch from `.heatiris/events.ndjson` + account.
 * Respects sync levels (or `--levels`) and always strips secret redline.
 */
export async function runFeedPack(
  dataDir: string,
  opts: {
    outPath?: string
    eventsFile?: string
    levels?: SyncLevel[]
    seq?: number
    prevBatchHash?: string | null
    grantL3?: boolean
    grantL4?: boolean
  } = {},
): Promise<FeedPackCliResult> {
  const { packFeedFromDataDir } = await import('@heatiris/sync')
  const settings = (await readSyncSettings(dataDir)) ?? { ...DEFAULT_LOCAL_SYNC }

  let levels = opts.levels
  if (!levels) {
    levels = settings.joinGlobalHotGraph
      ? ([...settings.levels] as SyncLevel[])
      : (['L0'] as SyncLevel[])
  }
  if (opts.grantL3 && !levels.includes('L3')) levels = [...levels, 'L3']
  if (opts.grantL4 && !levels.includes('L4')) levels = [...levels, 'L4']
  if (!levels.includes('L0')) levels = ['L0', ...levels]

  const evPath = opts.eventsFile ?? eventsPath(dataDir)
  let events: HeatIrisEvent[] = []
  try {
    await access(evPath)
    events = parseEventsFile(await readFile(evPath, 'utf8'))
  } catch {
    events = []
  }

  try {
    const packed = await packFeedFromDataDir({
      dataDir,
      events,
      levels,
      settings,
      seq: opts.seq ?? 0,
      prevBatchHash: opts.prevBatchHash,
      grantL3: opts.grantL3,
      grantL4: opts.grantL4,
    })

    if (opts.outPath) {
      await mkdir(dirname(opts.outPath), { recursive: true })
      await writeFile(opts.outPath, `${JSON.stringify(packed.batch, null, 2)}\n`, 'utf8')
    }

    return {
      status: 'ok',
      message: `packed ${packed.included} events (skipped secret=${packed.skippedSecret} layer=${packed.skippedLayer})`,
      batchHash: packed.batchHash,
      seq: packed.batch.body.seq,
      included: packed.included,
      skippedSecret: packed.skippedSecret,
      skippedLayer: packed.skippedLayer,
      outPath: opts.outPath,
      batch: packed.batch,
    }
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

/** Verify a signed FeedBatch JSON file (local Ed25519 + merkle + grants). */
export async function runFeedVerify(
  _dataDir: string,
  batchFile: string,
): Promise<FeedVerifyCliResult> {
  const { verifyFeedBatch } = await import('@heatiris/sync')
  try {
    const raw = JSON.parse(await readFile(batchFile, 'utf8')) as import('@heatiris/schema').FeedBatch
    const result = verifyFeedBatch(raw)
    if (!result.ok) {
      return {
        status: 'error',
        message: `${result.code}: ${result.message}`,
        detail: result,
      }
    }
    return {
      status: 'ok',
      message: `verified seq=${result.seq} events=${result.eventCount} author=${result.authorId}`,
      detail: result,
    }
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : String(err),
    }
  }
}

export interface FeedPushCliResult {
  status: 'ok' | 'error'
  message: string
  batchHash?: string
  seq?: number
  included?: number
  duplicate?: boolean
  pointsCredited?: number
  balance?: number
  relayUrl?: string
  detail?: unknown
}

export interface FeedPullCliResult {
  status: 'ok' | 'error'
  message: string
  batches?: unknown[]
  nextSince?: number | null
  relayUrl?: string
  detail?: unknown
}

/** Module-scoped inproc relay for pipeline / `--relay inproc` (process-local). */
let inprocRelay: import('@heatiris/sync').LocalRelay | null = null

async function ensureInprocRelay(): Promise<import('@heatiris/sync').LocalRelay> {
  if (!inprocRelay) {
    const { createLocalRelay } = await import('@heatiris/sync')
    inprocRelay = createLocalRelay()
  }
  return inprocRelay
}

/** Credit points ledger for accepted feed events (L0–L2 earn; granted L3/L4 count as 0). */
async function creditPointsForAcceptedBatch(
  dataDir: string,
  batch: import('@heatiris/schema').FeedBatch,
  batchHash: string,
): Promise<{ points: number; balance: number; skipped: number }> {
  const ledger = await openPointsLedger(dataDir)
  const already = ledger.entries().some(
    (e) => e.reason === 'user.upload:sync' && e.meta?.batchHash === batchHash,
  )
  if (already) {
    return { points: 0, balance: ledger.balance(), skipped: batch.body.events.length }
  }
  const upload = ledger.earnUserUpload({
    joinGlobalHotGraph: batch.body.joinGlobalHotGraph === true,
    events: batch.body.events.map((ev) => ({
      layer: ev.layer,
      kind: ev.kind,
      id: ev.id,
    })),
    allowedLevels: batch.body.levels,
  })
  // Attach batchHash on last entry for idempotency
  if (upload.entry) {
    upload.entry.meta = { ...(upload.entry.meta ?? {}), batchHash, seq: batch.body.seq }
  }
  await ledger.save()
  return {
    points: upload.points,
    balance: ledger.balance(),
    skipped: upload.skipped,
  }
}

/**
 * Pack (unless `--file` batch given) then POST to local relay.
 * Default relay: http://127.0.0.1:7788. Use `--relay inproc` for offline/pipeline.
 * On successful accept of a new batch, credits `@heatiris/points` ledger in dataDir.
 */
/** Resolve feed relay base URL: CLI override → config.relayUrl → local loopback. */
export async function resolveFeedRelayUrl(
  dataDir: string,
  override?: string,
): Promise<string> {
  const { DEFAULT_LOCAL_RELAY_BASE_URL } = await import('@heatiris/sync')
  if (override != null && override !== '') {
    return override.replace(/\/$/, '')
  }
  const settings = await readSyncSettings(dataDir)
  const fromConfig = settings?.relayUrl?.trim()
  if (fromConfig) return fromConfig.replace(/\/$/, '')
  return DEFAULT_LOCAL_RELAY_BASE_URL
}

export async function runFeedPush(
  dataDir: string,
  opts: {
    relayUrl?: string
    inproc?: boolean
    batchFile?: string
    levels?: SyncLevel[]
    seq?: number
    prevBatchHash?: string | null
    grantL3?: boolean
    grantL4?: boolean
    outPath?: string
  } = {},
): Promise<FeedPushCliResult> {
  const { LOCAL_RELAY_HTTP, LocalRelay } = await import('@heatiris/sync')
  const relayUrl = await resolveFeedRelayUrl(dataDir, opts.relayUrl)
  const inproc = opts.inproc === true || relayUrl === 'inproc'

  let batch: import('@heatiris/schema').FeedBatch
  let included: number | undefined
  let batchHashHint: string | undefined

  if (opts.batchFile) {
    batch = JSON.parse(await readFile(opts.batchFile, 'utf8')) as import('@heatiris/schema').FeedBatch
  } else {
    const packed = await runFeedPack(dataDir, {
      outPath: opts.outPath,
      levels: opts.levels,
      seq: opts.seq,
      prevBatchHash: opts.prevBatchHash,
      grantL3: opts.grantL3,
      grantL4: opts.grantL4,
    })
    if (packed.status === 'error' || !packed.batch) {
      return { status: 'error', message: packed.message, detail: packed }
    }
    batch = packed.batch as import('@heatiris/schema').FeedBatch
    included = packed.included
    batchHashHint = packed.batchHash
  }

  try {
    let accept:
      | { ok: true; batchHash: string; seq: number; duplicate?: boolean }
      | { ok: false; code: string; message: string }

    if (inproc) {
      const relay = await ensureInprocRelay()
      const result = relay.accept(batch)
      accept = LocalRelay.toPostResponse(result)
    } else {
      const url = `${relayUrl}${LOCAL_RELAY_HTTP.postBatch}`
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(batch),
      })
      accept = (await res.json()) as typeof accept
    }

    if (!accept.ok) {
      return {
        status: 'error',
        message: `${accept.code}: ${accept.message}`,
        relayUrl: inproc ? 'inproc' : relayUrl,
        detail: accept,
      }
    }

    let pointsCredited = 0
    let balance: number | undefined
    if (!accept.duplicate) {
      const credit = await creditPointsForAcceptedBatch(dataDir, batch, accept.batchHash)
      pointsCredited = credit.points
      balance = credit.balance
    } else {
      const ledger = await openPointsLedger(dataDir)
      balance = ledger.balance()
    }

    return {
      status: 'ok',
      message: `pushed seq=${accept.seq} duplicate=${!!accept.duplicate} points+=${pointsCredited}`,
      batchHash: accept.batchHash ?? batchHashHint,
      seq: accept.seq,
      included,
      duplicate: !!accept.duplicate,
      pointsCredited,
      balance,
      relayUrl: inproc ? 'inproc' : relayUrl,
      detail: accept,
    }
  } catch (err) {
    const { withDnsFetchHint } = await import('./dns.js')
    const raw = err instanceof Error ? err.message : String(err)
    const cause = err instanceof Error ? (err as Error & { cause?: unknown }).cause : undefined
    return {
      status: 'error',
      message: withDnsFetchHint(raw, cause),
      relayUrl: inproc ? 'inproc' : relayUrl,
    }
  }
}

/** Pull accepted batches from relay firehose (`?since=`). Uses config.relayUrl when set. */
export async function runFeedPull(
  dataDir: string,
  opts: { relayUrl?: string; inproc?: boolean; since?: number } = {},
): Promise<FeedPullCliResult> {
  const { LOCAL_RELAY_HTTP } = await import('@heatiris/sync')
  const relayUrl = await resolveFeedRelayUrl(dataDir, opts.relayUrl)
  const inproc = opts.inproc === true || relayUrl === 'inproc'
  const since = opts.since ?? 0

  try {
    if (inproc) {
      const relay = await ensureInprocRelay()
      const hose = relay.firehoseList({ since })
      return {
        status: 'ok',
        message: `pulled ${hose.batches.length} batches since=${since}`,
        batches: hose.batches,
        nextSince: hose.nextSince,
        detail: hose,
      }
    }
    const url = new URL(`${relayUrl}${LOCAL_RELAY_HTTP.getFirehose}`)
    url.searchParams.set('since', String(since))
    const res = await fetch(url)
    const body = (await res.json()) as {
      batches?: unknown[]
      nextSince?: number | null
      nextCursor?: string | null
      error?: string
    }
    if (!res.ok) {
      return {
        status: 'error',
        message: body.error ?? `HTTP ${res.status}`,
        detail: body,
      }
    }
    const batches = Array.isArray(body.batches) ? body.batches : []
    const nextSince =
      typeof body.nextSince === 'number'
        ? body.nextSince
        : body.nextCursor != null
          ? Number(body.nextCursor)
          : null
    return {
      status: 'ok',
      message: `pulled ${batches.length} batches since=${since}`,
      batches,
      nextSince: Number.isFinite(nextSince as number) ? (nextSince as number) : null,
      detail: body,
      relayUrl,
    }
  } catch (err) {
    const { withDnsFetchHint } = await import('./dns.js')
    const raw = err instanceof Error ? err.message : String(err)
    const cause = err instanceof Error ? (err as Error & { cause?: unknown }).cause : undefined
    return {
      status: 'error',
      message: withDnsFetchHint(raw, cause),
      relayUrl: inproc ? 'inproc' : relayUrl,
    }
  }
}

/** Expose inproc relay for serve sharing (optional). */
export async function getOrCreateInprocRelay(): Promise<import('@heatiris/sync').LocalRelay> {
  return ensureInprocRelay()
}

export async function runStats(dataDir: string): Promise<Record<string, unknown>> {
  const settings = await readSyncSettings(dataDir)
  const opened = await tryOpenHeatIrisStore({ dataDir })

  let fileEvents = 0
  try {
    await access(eventsPath(dataDir))
    const text = await readFile(eventsPath(dataDir), 'utf8')
    fileEvents = text.split(/\r?\n/).filter((l) => l.trim()).length
  } catch {
    fileEvents = 0
  }

  if (opened.ok) {
    try {
      const stats = await opened.store.getStats()
      opened.store.close()
      return {
        status: 'ok',
        dataDir,
        sync: settings,
        nodes: stats.totalNodes,
        edges: stats.totalEdges,
        fileEvents,
      }
    } catch (err) {
      try {
        opened.store.close()
      } catch {
        /* ignore */
      }
      return {
        status: 'partial',
        dataDir,
        sync: settings,
        nodes: 0,
        edges: 0,
        fileEvents,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  return {
    status: 'config-only',
    dataDir,
    sync: settings,
    nodes: 0,
    edges: 0,
    fileEvents,
    storeError: opened.error,
  }
}

export interface EventsApiResult {
  events: HeatIrisEvent[]
}

/** Clamp API list limits to a positive integer within `[1, max]`. */
export function clampListLimit(limit: unknown, fallback: number, max = 200): number {
  const n = typeof limit === 'number' ? limit : Number(limit)
  if (!Number.isFinite(n)) return Math.min(max, Math.max(1, Math.floor(fallback) || 1))
  return Math.min(max, Math.max(1, Math.floor(n)))
}

/** `GET /api/events` — recent rows from local `events.ndjson` (same source as stats fileEvents). */
export async function runEvents(dataDir: string, limit = 20): Promise<EventsApiResult> {
  const clamped = clampListLimit(limit, 20)
  try {
    await access(eventsPath(dataDir))
    const text = await readFile(eventsPath(dataDir), 'utf8')
    const all = parseEventsFile(text)
    if (all.length === 0) return { events: [] }
    const sorted = [...all].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0))
    return { events: sorted.slice(-clamped) }
  } catch {
    return { events: [] }
  }
}

export function runLayers(): Array<{ level: SyncLevel; title: string; summary: string }> {
  return SYNC_LEVELS.map((level) => ({
    level,
    title: SYNC_LEVEL_DEFS[level].title,
    summary: SYNC_LEVEL_DEFS[level].summary,
  }))
}

/** One ranked path for client graph highlight (step node ids). */
export interface AnalyzePathSummary {
  id: string
  score: number
  hops: number
  nodeIds: string[]
  labels: string[]
}

export interface AnalyzeCliResult {
  status: 'ok' | 'empty' | 'error'
  paths: number
  nodesExplored: number
  message: string
  /** Ranked paths with step node ids (for graph viewer). */
  topPaths?: AnalyzePathSummary[]
}

function summarizeBeamPaths(
  paths: Array<{
    steps: Array<{ node: { id: string; action?: string } }>
    totalScore: number
    hops: number
  }>,
): AnalyzePathSummary[] {
  return paths.map((p, i) => ({
    id: `path-${i + 1}`,
    score: p.totalScore,
    hops: p.hops,
    nodeIds: p.steps.map((s) => s.node.id),
    labels: p.steps.map((s) => s.node.action || s.node.id),
  }))
}

/**
 * R2: reward beam search / path analysis via `@heatiris/reward` when the graph has data.
 * Empty graph / open failure → guidance (no silent demo fallback).
 */
export async function runAnalyze(
  dataDir: string,
  startNodeId?: string,
): Promise<AnalyzeCliResult> {
  const opened = await tryOpenHeatIrisStore({ dataDir })
  if (!opened.ok) {
    return {
      status: 'error',
      paths: 0,
      nodesExplored: 0,
      message:
        `Could not open graph (${opened.error}). ` +
        'Guidance: heatiris init → ingest → analyze --start <nodeId>. ' +
        'API: import { beamSearch } from "@heatiris/reward"',
    }
  }

  try {
    const { beamSearch, multiSourceBeamSearch } = await import('@heatiris/reward')
    const stats = await opened.store.getStats()
    if (stats.totalNodes === 0) {
      return {
        status: 'empty',
        paths: 0,
        nodesExplored: 0,
        message:
          'Graph is empty. Run: heatiris init → ingest → heatiris analyze --start <nodeId>',
      }
    }

    if (startNodeId) {
      const result = await beamSearch(opened.store, startNodeId, { maxHops: 5, topK: 10 })
      const topPaths = summarizeBeamPaths(result.paths)
      return {
        status: 'ok',
        paths: result.paths.length,
        nodesExplored: result.stats.nodesExplored,
        message: `beamSearch start=${startNodeId} paths=${result.paths.length} explored=${result.stats.nodesExplored}`,
        topPaths,
      }
    }

    const forwards = await opened.store.getNodesByDirection('forward')
    const starts = forwards.slice(0, 5).map((n) => n.id)
    if (starts.length === 0) {
      return {
        status: 'empty',
        paths: 0,
        nodesExplored: 0,
        message: 'No forward nodes. Pass --start <nodeId> after ingest.',
      }
    }

    const result = await multiSourceBeamSearch(opened.store, starts, { maxHops: 5, topK: 10 })
    const topPaths = summarizeBeamPaths(result.paths)
    return {
      status: 'ok',
      paths: result.paths.length,
      nodesExplored: result.stats.nodesExplored,
      message: `multiSourceBeamSearch starts=${starts.length} paths=${result.paths.length} explored=${result.stats.nodesExplored}`,
      topPaths,
    }
  } catch (err) {
    return {
      status: 'error',
      paths: 0,
      nodesExplored: 0,
      message:
        `beamSearch failed (${err instanceof Error ? err.message : String(err)}). ` +
        'Programmatic API: import { beamSearch } from "@heatiris/reward"',
    }
  } finally {
    try {
      opened.store.close()
    } catch {
      /* ignore */
    }
  }
}

/** Viewer-facing graph node (id / label / layer + optional finance bag). */
export interface GraphApiNode {
  id: string
  label: string
  layer: string
  direction?: string
  reward?: { exposure: number; leads: number; deals: number }
  cost?: { time: number; credits: number; labor: number; riskDraw?: number }
  gamma?: number
  v?: number
  roi?: number
  p?: number
  dataProfile?: string
  financeSource?: string
}

/** Viewer-facing edge. */
export interface GraphApiEdge {
  from: string
  to: string
  type: string
  weight?: number
  operation?: string
}

export interface GraphApiResult {
  source: 'cozo' | 'events' | 'demo'
  nodes: GraphApiNode[]
  edges: GraphApiEdge[]
  demo?: boolean
}

/** BinTree node (matches legacy cockpit `makeScenario()` shape). */
export interface BinTreeScenarioNode {
  id: string
  label: string
  action?: string
  stage?: number
  branch?: number
  depth?: number
  p?: number
  gamma?: number
  cost?: { time: number; credits: number; labor: number; riskDraw: number }
  reward?: { exposure: number; leads: number; deals: number }
  state?: { accounts: number; inventory: number; slot: string; riskBudget: number }
  meetKey?: string | null
  children?: BinTreeScenarioNode[]
  subtree?: BinTreeScenarioNode[]
}

/** Viewer layout mode — BinTree cockpit vs generic node-edge network. */
export type GraphScenarioMode = 'bintree' | 'network'

/** Pre-laid-out node for `mode: 'network'` (social / flat L2 graphs). */
export interface NetworkScenarioNode {
  id: string
  label: string
  layer?: string
  degree?: number
  x: number
  y: number
  z: number
}

export interface NetworkScenarioEdge {
  from: string
  to: string
  type?: string
  weight?: number
}

/**
 * Viewer scenario — bidirectional BinTree (F0…meet…B0) + topPaths tubes,
 * or `mode: 'network'` for undirected / social structure graphs.
 * Ported from legacy `BinTreePanel.makeScenario()`.
 */
export interface GraphScenarioResult {
  name: string
  source: 'cozo' | 'events' | 'demo' | 'analyze'
  mode?: GraphScenarioMode
  meetX: number
  stageGap: number
  branchGap: number
  depthGap: number
  baseY: number
  gamma: number
  forward: BinTreeScenarioNode
  backward: BinTreeScenarioNode
  topPaths: Array<{ id: string; label: string; color: number; nodes: string[]; score?: number }>
  /** Optional flat dump for `/api/graph` parity / debugging. */
  nodes?: GraphApiNode[]
  edges?: GraphApiEdge[]
  /** Sampled / laid-out graph when `mode === 'network'`. */
  network?: {
    nodes: NetworkScenarioNode[]
    edges: NetworkScenarioEdge[]
    totalNodes: number
    totalEdges: number
    sampled: boolean
  }
  demo?: boolean
}

/** Cap for 3D network view — full Cozo dump stays on `/api/graph`. */
const NETWORK_VIEW_NODE_CAP = 280

const PATH_COLORS = [0x38e1c8, 0xf2b134, 0xc77dff, 0x6f8fb8, 0xef8a3c]

const SCENARIO_LAYOUT = {
  meetX: 0,
  stageGap: 3.4,
  branchGap: 2.15,
  depthGap: 2.4,
  baseY: 5.5,
  gamma: 0.9,
} as const

function resolveClientDemoScenarioPath(clientDir?: string): string | null {
  const candidates: string[] = []
  if (clientDir) candidates.push(join(clientDir, 'demo-scenario.json'))
  const here = dirname(fileURLToPath(import.meta.url))
  // packages/heatiris-cli/src → ../../../opensource/heatiris/client
  candidates.push(resolve(here, '../../../opensource/heatiris/client/demo-scenario.json'))
  // mirrored opensource layout: packages/cli/src → ../../client
  candidates.push(resolve(here, '../../client/demo-scenario.json'))
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return null
}

/** Built-in demo when Cozo / events are empty so the 3D viewer is never blank. */
export function buildDemoGraph(): GraphApiResult {
  const nodes: GraphApiNode[] = [
    { id: 'F0', label: '前向根 · 当前资源', layer: 'L0', direction: 'forward' },
    { id: 'F1a', label: '批量做图', layer: 'L1', direction: 'forward' },
    { id: 'F2a', label: '早高峰发布', layer: 'L2', direction: 'forward' },
    { id: 'F3a', label: '话题投放', layer: 'L3', direction: 'meeting' },
    { id: 'B3a', label: '钩子内容', layer: 'L3', direction: 'backward' },
    { id: 'B0', label: '后向根 · KPI 终态', layer: 'L0', direction: 'backward' },
  ]
  const edges: GraphApiEdge[] = [
    { from: 'F0', to: 'F1a', type: 'expands_to', weight: 1 },
    { from: 'F1a', to: 'F2a', type: 'expands_to', weight: 0.9 },
    { from: 'F2a', to: 'F3a', type: 'expands_to', weight: 0.85 },
    { from: 'F3a', to: 'B3a', type: 'meets', weight: 1 },
    { from: 'B3a', to: 'B0', type: 'expands_to', weight: 0.8 },
  ]
  return { source: 'demo', nodes, edges, demo: true }
}

/**
 * Full BinTree demo (F0 / B0 / topPaths) from `client/demo-scenario.json`.
 * Falls back to a minimal embedded stub if the file is missing.
 */
export function buildDemoScenario(clientDir?: string): GraphScenarioResult {
  const path = resolveClientDemoScenarioPath(clientDir)
  if (path) {
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8')) as GraphScenarioResult
      if (raw?.forward?.id && raw?.backward?.id && Array.isArray(raw.topPaths)) {
        return {
          ...SCENARIO_LAYOUT,
          ...raw,
          mode: raw.mode ?? 'bintree',
          source: 'demo',
          demo: true,
        }
      }
    } catch {
      // fall through to stub
    }
  }
  // Minimal stub — should not be hit when client/demo-scenario.json is present.
  return {
    name: '三账号抖音 · 日增咨询 80 条',
    source: 'demo',
    mode: 'bintree',
    demo: true,
    ...SCENARIO_LAYOUT,
    forward: {
      id: 'F0',
      label: '前向根 · 当前资源',
      action: '资源快照',
      stage: 0,
      p: 1,
      children: [
        {
          id: 'F1a',
          label: '批量做图',
          action: '做图',
          stage: 1,
          p: 0.92,
          children: [
            {
              id: 'F2a',
              label: '早高峰发布',
              action: '发布',
              stage: 2,
              p: 0.86,
              children: [
                {
                  id: 'F3a',
                  label: '话题投放',
                  action: '投放',
                  stage: 3,
                  p: 0.83,
                  meetKey: 'M-hook',
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    },
    backward: {
      id: 'B0',
      label: '后向根 · KPI 终态',
      action: '目标: 日增咨询80',
      stage: 0,
      p: 1,
      children: [
        {
          id: 'B1a',
          label: '成交转化',
          action: '私信成交',
          stage: 1,
          p: 0.65,
          children: [
            {
              id: 'B2a',
              label: '意向沉淀',
              action: '回私信',
              stage: 2,
              p: 0.78,
              children: [
                {
                  id: 'B3a',
                  label: '钩子内容',
                  action: '钩子',
                  stage: 3,
                  p: 0.82,
                  meetKey: 'M-hook',
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    },
    topPaths: [
      {
        id: 'P1',
        label: '做图→发布→投放→(会合)→钩子→意向→成交',
        color: PATH_COLORS[0],
        nodes: ['F0', 'F1a', 'F2a', 'F3a', 'B3a', 'B2a', 'B1a', 'B0'],
      },
      {
        id: 'P2',
        label: '做图→回评→维护→(会合)→引导→意向→成交',
        color: PATH_COLORS[1],
        nodes: ['F0', 'F1a', 'F2a', 'F3a', 'B3a', 'B2a', 'B1a', 'B0'],
      },
    ],
  }
}

function layerOfNode(n: { layer?: string; syncLayer?: string; extraProps?: Record<string, unknown> }): string {
  if (typeof n.layer === 'string') return n.layer
  if (typeof n.syncLayer === 'string') return n.syncLayer
  const ep = n.extraProps
  if (ep && typeof ep.layer === 'string') return ep.layer
  return 'L0'
}

function eventsToGraph(events: HeatIrisEvent[]): GraphApiResult {
  const sorted = [...events].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0))
  const nodes: GraphApiNode[] = sorted.map((ev, i) => ({
    id: ev.id || `ev-${i}`,
    label: ev.kind || ev.id || `event-${i}`,
    layer: ev.layer || layerOfEvent(ev.kind || 'unknown'),
    direction: 'forward',
  }))
  const edges: GraphApiEdge[] = []
  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({
      from: nodes[i].id,
      to: nodes[i + 1].id,
      type: 'sequence',
      weight: 1,
    })
  }
  return { source: 'events', nodes, edges }
}

/**
 * `GET /api/graph/nodes` — nodes slice of `runGraph` (optional limit).
 */
export async function runGraphNodes(
  dataDir: string,
  opts?: { demo?: boolean; limit?: number },
): Promise<{ source: GraphApiResult['source']; demo?: boolean; nodes: GraphApiNode[]; total: number }> {
  const graph = await runGraph(dataDir, { demo: opts?.demo })
  const limit = clampListLimit(opts?.limit, 200)
  return {
    source: graph.source,
    demo: graph.demo,
    nodes: graph.nodes.slice(0, limit),
    total: graph.nodes.length,
  }
}

/**
 * `GET /api/graph/edges` — edges slice of `runGraph` (optional limit).
 */
export async function runGraphEdges(
  dataDir: string,
  opts?: { demo?: boolean; limit?: number },
): Promise<{ source: GraphApiResult['source']; demo?: boolean; edges: GraphApiEdge[]; total: number }> {
  const graph = await runGraph(dataDir, { demo: opts?.demo })
  const limit = clampListLimit(opts?.limit, 200)
  return {
    source: graph.source,
    demo: graph.demo,
    edges: graph.edges.slice(0, limit),
    total: graph.edges.length,
  }
}

/**
 * `GET /api/graph` — Cozo dump, else events.ndjson chain, else optional demo.
 */
export async function runGraph(
  dataDir: string,
  opts?: { demo?: boolean },
): Promise<GraphApiResult> {
  const forceDemo = opts?.demo === true
  if (forceDemo) return buildDemoGraph()

  const opened = await tryOpenHeatIrisStore({ dataDir })
  if (opened.ok) {
    try {
      const [rawNodes, rawEdges] = await Promise.all([
        opened.store.listAllNodes(),
        opened.store.listAllEdges(),
      ])
      if (rawNodes.length > 0) {
        return {
          source: 'cozo',
          nodes: rawNodes.map((n) => {
            const xp = (n.extraProps ?? {}) as Record<string, unknown>
            return {
              id: n.id,
              label: n.action || n.id,
              layer: layerOfNode(n),
              direction: n.direction,
              reward: n.reward,
              cost: n.cost,
              gamma: n.gamma,
              v: n.v,
              roi: n.roi,
              p: n.p,
              dataProfile:
                typeof xp.dataProfile === 'string' ? xp.dataProfile : undefined,
              financeSource:
                typeof xp.financeSource === 'string' ? xp.financeSource : undefined,
            }
          }),
          edges: rawEdges.map((e) => {
            const props = (e.props ?? {}) as Record<string, unknown>
            return {
              from: e.fromId,
              to: e.toId,
              type: e.type,
              weight: e.weight,
              operation:
                typeof props.operation === 'string' ? props.operation : undefined,
            }
          }),
        }
      }
    } finally {
      try {
        opened.store.close()
      } catch {
        /* ignore */
      }
    }
  }

  try {
    const text = await readFile(eventsPath(dataDir), 'utf8')
    const events = parseEventsFile(text)
    if (events.length > 0) return eventsToGraph(events)
  } catch {
    /* no events file */
  }

  // Empty → demo so viewer is never blank
  return buildDemoGraph()
}

/**
 * Social / flat L2 graphs lack backward/meeting structure that BinTree expects.
 * Forcing them into F0→…→B0 DFS creates thousands of duplicate stubs and blank/frozen UI.
 */
export function isGenericNetworkGraph(graph: GraphApiResult): boolean {
  if (graph.nodes.length === 0) return false
  const hasBidirectional = graph.nodes.some(
    (n) => n.direction === 'backward' || n.direction === 'meeting',
  )
  if (hasBidirectional) return false
  if (graph.nodes.some((n) => n.id === 'F0' || n.id === 'B0')) return false

  const socialHint =
    graph.nodes.some((n) => n.id.startsWith('social:') || n.label === 'social.user') ||
    graph.edges.some((e) => e.type === 'correlates')
  if (socialHint) return true

  // Large dense graphs without BinTree directions → network view
  return graph.nodes.length >= 48 && graph.edges.length >= graph.nodes.length
}

function sampleNetworkGraph(
  graph: GraphApiResult,
  cap = NETWORK_VIEW_NODE_CAP,
): { nodes: GraphApiNode[]; edges: GraphApiEdge[]; sampled: boolean } {
  if (graph.nodes.length <= cap) {
    return { nodes: graph.nodes, edges: graph.edges, sampled: false }
  }
  const degree = new Map<string, number>()
  for (const n of graph.nodes) degree.set(n.id, 0)
  for (const e of graph.edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1)
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1)
  }
  const ranked = [...graph.nodes].sort(
    (a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id),
  )
  const keep = new Set(ranked.slice(0, cap).map((n) => n.id))
  return {
    nodes: ranked.slice(0, cap),
    edges: graph.edges.filter((e) => keep.has(e.from) && keep.has(e.to)),
    sampled: true,
  }
}

/**
 * Chain-plane + fork-Z layout for network graphs.
 * Primary BFS child stays on the parent Z (chains stay planar on XY, z≈0);
 * sibling forks offset on Z. Components stacked on Y.
 */
function layoutNetworkNodes(
  nodes: GraphApiNode[],
  edges: GraphApiEdge[],
): NetworkScenarioNode[] {
  const degree = new Map<string, number>()
  for (const n of nodes) degree.set(n.id, 0)
  for (const e of edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1)
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1)
  }

  const adj = new Map<string, string[]>()
  for (const n of nodes) adj.set(n.id, [])
  for (const e of edges) {
    if (!adj.has(e.from)) adj.set(e.from, [])
    if (!adj.has(e.to)) adj.set(e.to, [])
    adj.get(e.from)!.push(e.to)
    adj.get(e.to)!.push(e.from)
  }
  for (const [, list] of adj) {
    list.sort(
      (a, b) =>
        (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || a.localeCompare(b),
    )
  }

  const { stageGap, branchGap, baseY } = SCENARIO_LAYOUT
  const pos = new Map<string, { x: number; y: number; z: number }>()
  const visited = new Set<string>()

  const roots = [...nodes]
    .filter((n) => (adj.get(n.id) || []).length > 0)
    .sort(
      (a, b) =>
        (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) ||
        a.id.localeCompare(b.id),
    )
  // Isolated nodes after roots
  for (const n of nodes) {
    if ((adj.get(n.id) || []).length === 0) roots.push(n)
  }
  const seenRoot = new Set<string>()
  const uniqueRoots = roots.filter((r) => {
    if (seenRoot.has(r.id)) return false
    seenRoot.add(r.id)
    return true
  })

  let component = 0
  for (const root of uniqueRoots) {
    if (visited.has(root.id)) continue
    const y0 = baseY + component * 2.4
    component++

    // BFS tree: first neighbor continues chain (same Z); later siblings fork on Z
    type Q = { id: string; depth: number; z: number }
    const q: Q[] = [{ id: root.id, depth: 0, z: 0 }]
    visited.add(root.id)
    pos.set(root.id, { x: 0, y: y0, z: 0 })

    while (q.length) {
      const cur = q.shift()!
      const kids = (adj.get(cur.id) || []).filter((id) => !visited.has(id))
      // Bound fork fan in Z: primary child stays on parent plane; others spread in ±zSpan
      const zSpan = Math.min(10, branchGap * Math.log2(kids.length + 1))
      kids.forEach((kid, si) => {
        visited.add(kid)
        let z = cur.z
        if (si > 0) {
          const forkCount = kids.length - 1
          const fi = si - 1
          z =
            forkCount === 1
              ? cur.z + zSpan
              : cur.z + (fi / (forkCount - 1)) * 2 * zSpan - zSpan
        }
        const depth = cur.depth + 1
        pos.set(kid, {
          x: depth * stageGap * 0.85,
          y: y0,
          z,
        })
        q.push({ id: kid, depth, z })
      })
    }
  }

  // Center X around 0 for camera framing
  let minX = Infinity
  let maxX = -Infinity
  for (const p of pos.values()) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
  }
  const midX = Number.isFinite(minX) ? (minX + maxX) / 2 : 0

  return nodes.map((n) => {
    const p = pos.get(n.id) ?? { x: 0, y: baseY, z: 0 }
    return {
      id: n.id,
      label: n.label,
      layer: n.layer,
      degree: degree.get(n.id) ?? 0,
      x: p.x - midX,
      y: p.y,
      z: p.z,
    }
  })
}

export function buildNetworkScenario(graph: GraphApiResult): GraphScenarioResult {
  const { nodes, edges, sampled } = sampleNetworkGraph(graph)
  const laid = layoutNetworkNodes(nodes, edges)
  return {
    name: `HeatIris network (${graph.source}${sampled ? ', sampled' : ''})`,
    source: graph.source,
    mode: 'network',
    ...SCENARIO_LAYOUT,
    // Minimal stubs keep older clients that require forward/backward from hard-failing.
    forward: {
      id: 'F0',
      label: 'Network view',
      action: 'network',
      stage: 0,
      p: 1,
      children: [],
    },
    backward: {
      id: 'B0',
      label: '—',
      action: '—',
      stage: 0,
      p: 1,
      children: [],
    },
    topPaths: [],
    nodes: graph.nodes,
    edges: graph.edges,
    network: {
      nodes: laid,
      edges: edges.map((e) => ({
        from: e.from,
        to: e.to,
        type: e.type,
        weight: e.weight,
      })),
      totalNodes: graph.nodes.length,
      totalEdges: graph.edges.length,
      sampled,
    },
  }
}

/**
 * Build bidirectional BinTree scenario + topPaths for the 3D viewer,
 * or a network projection for social / generic graphs.
 * Prefer last analyze topPaths when provided; empty / demo → full BinTree demo JSON.
 */
export async function runGraphScenario(
  dataDir: string,
  opts?: { demo?: boolean; lastAnalyze?: AnalyzeCliResult | null; clientDir?: string },
): Promise<GraphScenarioResult> {
  if (opts?.demo === true) return buildDemoScenario(opts.clientDir)

  const graph = await runGraph(dataDir, { demo: false })
  if (graph.source === 'demo' || graph.demo || graph.nodes.length === 0) {
    return buildDemoScenario(opts?.clientDir)
  }

  const analyze = opts?.lastAnalyze
  const hasAnalyzePaths = !!(analyze?.topPaths && analyze.topPaths.length > 0)

  // Social / flat L2: do not force BinTree DFS (empty B0 + explode tree).
  if (!hasAnalyzePaths && isGenericNetworkGraph(graph)) {
    return buildNetworkScenario(graph)
  }

  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const childMap = new Map<string, string[]>()
  for (const n of graph.nodes) childMap.set(n.id, [])
  for (const e of graph.edges) {
    if (!childMap.has(e.from)) childMap.set(e.from, [])
    childMap.get(e.from)!.push(e.to)
  }
  const targets = new Set(graph.edges.map((e) => e.to))
  const roots = graph.nodes.filter((n) => !targets.has(n.id))

  const buildTree = (id: string, stage: number, seen: Set<string>): BinTreeScenarioNode => {
    seen.add(id)
    const kids = (childMap.get(id) ?? []).filter((cid) => !seen.has(cid))
    return {
      id,
      label: byId.get(id)?.label ?? id,
      action: byId.get(id)?.label ?? '—',
      stage,
      p: 0.8,
      children: kids.map((cid) => buildTree(cid, stage + 1, seen)),
    }
  }

  let forward: BinTreeScenarioNode =
    roots[0] != null
      ? buildTree(roots[0].id, 0, new Set())
      : {
          id: 'F0',
          label: '前向根 · 当前资源',
          action: '资源快照',
          stage: 0,
          p: 1,
          children: graph.nodes.slice(0, 8).map((n, i) => ({
            id: n.id,
            label: n.label,
            action: n.label,
            stage: Math.min(3, i + 1),
            p: 0.7,
            children: [] as BinTreeScenarioNode[],
          })),
        }
  // Keep cockpit convention: ensure root id is F0.
  if (forward.id !== 'F0') {
    forward = {
      id: 'F0',
      label: '前向根 · 当前资源',
      action: '资源快照',
      stage: 0,
      p: 1,
      children: [{ ...forward, stage: (forward.stage ?? 0) + 1 }],
    }
  }

  const backward: BinTreeScenarioNode = {
    id: 'B0',
    label: '后向根 · KPI 终态',
    action: '目标',
    stage: 0,
    p: 1,
    children: [],
  }

  let topPaths: GraphScenarioResult['topPaths'] = []
  if (hasAnalyzePaths && analyze?.topPaths) {
    topPaths = analyze.topPaths.map((p, i) => ({
      id: p.id,
      label: `#${i + 1} score=${p.score.toFixed(2)} (${p.hops} hops)`,
      color: PATH_COLORS[i % PATH_COLORS.length],
      nodes: p.nodeIds.includes('B0') ? p.nodeIds : [...p.nodeIds, 'B0'],
      score: p.score,
    }))
  } else {
    const chain: string[] = []
    const seen = new Set<string>()
    const walkIds = (n: BinTreeScenarioNode) => {
      if (seen.has(n.id) || chain.length >= 8) return
      seen.add(n.id)
      chain.push(n.id)
      const kid = n.children?.[0]
      if (kid) walkIds(kid)
    }
    walkIds(forward)
    if (!chain.includes('B0')) chain.push('B0')
    if (chain.length >= 2) {
      topPaths = [
        {
          id: 'path-1',
          label: '#1 forward chain',
          color: PATH_COLORS[0],
          nodes: chain,
        },
      ]
    }
  }

  return {
    name: `HeatIris graph (${graph.source})`,
    source: hasAnalyzePaths ? 'analyze' : graph.source,
    mode: 'bintree',
    ...SCENARIO_LAYOUT,
    forward,
    backward,
    topPaths,
    nodes: graph.nodes,
    edges: graph.edges,
  }
}

/**
 * `GET /api/graph/paths?from=&to=&k=` — A→B schemes ranked by finance (S/K/BS/BOPM).
 * Yen enumerates candidates; hops are secondary. Social SNAP tags are synthetic.
 */
export async function runGraphPaths(
  dataDir: string,
  opts: { from: string; to: string; k?: number; demo?: boolean },
): Promise<import('./graph-paths.js').GraphPathsResult> {
  const { findGraphPaths } = await import('./graph-paths.js')
  const graph = await runGraph(dataDir, { demo: opts.demo })
  return findGraphPaths(graph, opts.from, opts.to, opts.k ?? 5)
}

export interface PointsCliResult {
  status: 'ok' | 'error'
  balance: number
  message: string
  detail?: Record<string, unknown>
}

async function openPointsLedger(dataDir: string) {
  const { PointsLedger } = await import('@heatiris/points')
  const ledger = new PointsLedger({ dataDir })
  await ledger.load()
  return ledger
}

/** `heatiris points balance` */
export async function runPointsBalance(dataDir: string): Promise<PointsCliResult> {
  const ledger = await openPointsLedger(dataDir)
  return {
    status: 'ok',
    balance: ledger.balance(),
    message: `balance=${ledger.balance()} entries=${ledger.entries().length}`,
    detail: { currency: 'points', entries: ledger.entries().length },
  }
}

/**
 * `heatiris points earn-demo` — demo user L0/L1/L2 upload + provider/service stubs.
 */
export async function runPointsEarnDemo(dataDir: string): Promise<PointsCliResult> {
  const ledger = await openPointsLedger(dataDir)
  const upload = ledger.earnUserUpload({
    joinGlobalHotGraph: true,
    events: [
      { layer: 'L0' },
      { layer: 'L0' },
      { layer: 'L1' },
      { layer: 'L2' },
      { layer: 'L3' },
    ],
    allowedLevels: ['L0', 'L1', 'L2'],
  })
  ledger.earnModelProviderRegister('demo-model')
  ledger.earnModelServiceInference(1, 'demo')
  await ledger.save()
  return {
    status: 'ok',
    balance: ledger.balance(),
    message: `earn-demo ok — uploadPts=${upload.points} balance=${ledger.balance()}`,
    detail: {
      uploadPoints: upload.points,
      byLayer: upload.byLayer,
      skipped: upload.skipped,
      balance: ledger.balance(),
    },
  }
}

/** `heatiris points redeem --model X --points N` */
export async function runPointsRedeem(
  dataDir: string,
  modelId: string | undefined,
  pointsAmount: number | undefined,
): Promise<PointsCliResult> {
  if (!modelId) throw new Error('points redeem requires --model <modelId>')
  if (pointsAmount == null || !Number.isFinite(pointsAmount) || pointsAmount <= 0) {
    throw new Error('points redeem requires --points <positive number>')
  }
  const ledger = await openPointsLedger(dataDir)
  try {
    const result = ledger.redeem(pointsAmount, modelId)
    await ledger.save()
    return {
      status: 'ok',
      balance: ledger.balance(),
      message: `redeemed ${result.pointsSpent} pts → ${result.millionTokens} M-tokens on ${result.modelId}`,
      detail: {
        ...result,
        balance: ledger.balance(),
      },
    }
  } catch (err) {
    return {
      status: 'error',
      balance: ledger.balance(),
      message: err instanceof Error ? err.message : String(err),
      detail: { balance: ledger.balance() },
    }
  }
}
