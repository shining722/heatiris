/**
 * `heatiris serve` — local HTTP API (127.0.0.1) + static client UI.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertSyncSettings,
  type SyncSettings,
} from '@heatiris/schema'
import {
  createAccount,
  exportPublicKey,
  readAccount,
  setAccountEmail,
  setAccountPhone,
  toPublicView,
  sign,
  verify,
} from '@heatiris/identity'
import {
  readSyncSettings,
  writeSyncSettings,
  runInit,
  runSync,
  runIngest,
  runAnalyze,
  runPointsBalance,
  runPointsEarnDemo,
  runLayers,
  runStats,
  runEvents,
  runGraph,
  runGraphNodes,
  runGraphEdges,
  runGraphPaths,
  runGraphScenario,
  clampListLimit,
  runFeedPack,
  runFeedPush,
  runFeedPull,
  resolveFeedRelayUrl,
  type AnalyzeCliResult,
} from './cli.js'
import { configureDnsFallback, withDnsFetchHint } from './dns.js'
import { t } from './i18n.js'
import { createLocalRelay, LocalRelay } from '@heatiris/sync'
import type { FeedBatch } from '@heatiris/schema'

const __dirname = dirname(fileURLToPath(import.meta.url))

/** Last successful analyze payload (in-process) for `/api/graph/scenario`. */
let lastAnalyzeResult: AnalyzeCliResult | null = null

/** Process-local relay for `/api/relay/v0/*` (no public hosting). */
let serveRelay: LocalRelay | null = null

function getServeRelay(): LocalRelay {
  if (!serveRelay) serveRelay = createLocalRelay()
  return serveRelay
}

export interface ServeOptions {
  port?: number
  host?: string
  dataDir: string
  /** Static client root (default: opensource/heatiris/client). */
  clientDir?: string
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body, null, 2)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
  })
  res.end(payload)
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

function defaultClientDir(): string {
  const fromEnv = process.env.HEATIRIS_CLIENT_DIR?.trim()
  if (fromEnv && existsSync(fromEnv)) return resolve(fromEnv)

  // Walk known layouts; tsx `__dirname` = …/packages/(heatiris-cli|cli)/src
  const candidates = [
    // upstream monorepo: packages/heatiris-cli/src → opensource/heatiris/client
    resolve(__dirname, '../../../opensource/heatiris/client'),
    // opensource mirror: packages/cli/src → ../../.. /client  (NOT ../../client)
    resolve(__dirname, '../../../client'),
    // package root siblings (if ever run from dist/)
    resolve(__dirname, '../../client'),
    resolve(__dirname, '../client'),
    // cwd-based fallbacks (Tauri sets cwd to packages/cli)
    resolve(process.cwd(), '../../client'),
    resolve(process.cwd(), 'client'),
    resolve(process.cwd(), '../client'),
  ]
  for (const c of candidates) {
    if (existsSync(resolve(c, 'graph.html'))) return c
  }
  return candidates[0]!
}

/** Resolve `examples/toy-events.ndjson` for demo seed. */
function resolveToyEventsPath(clientDir: string): string | null {
  const fromEnv = process.env.HEATIRIS_TOY_EVENTS?.trim()
  const candidates = [
    fromEnv ? resolve(fromEnv) : '',
    resolve(clientDir, '../examples/toy-events.ndjson'),
    resolve(__dirname, '../../../opensource/heatiris/examples/toy-events.ndjson'),
    resolve(__dirname, '../../../examples/toy-events.ndjson'),
    resolve(process.cwd(), '../../examples/toy-events.ndjson'),
    resolve(process.cwd(), '../examples/toy-events.ndjson'),
    resolve(process.cwd(), 'examples/toy-events.ndjson'),
  ].filter(Boolean)
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return null
}

/** Resolve SNAP social sample NDJSON (`examples/social/facebook.2k.ndjson`). */
function resolveSocialEventsPath(clientDir: string): string | null {
  const fromEnv = process.env.HEATIRIS_SOCIAL_EVENTS?.trim()
  const candidates = [
    fromEnv ? resolve(fromEnv) : '',
    resolve(clientDir, '../examples/social/facebook.2k.ndjson'),
    resolve(__dirname, '../../../opensource/heatiris/examples/social/facebook.2k.ndjson'),
    resolve(__dirname, '../../../examples/social/facebook.2k.ndjson'),
    resolve(process.cwd(), '../../examples/social/facebook.2k.ndjson'),
    resolve(process.cwd(), '../examples/social/facebook.2k.ndjson'),
    resolve(process.cwd(), 'examples/social/facebook.2k.ndjson'),
  ].filter(Boolean)
  for (const c of candidates) {
    if (existsSync(c)) return c
  }
  return null
}

async function ensureDataDir(dataDir: string): Promise<void> {
  const settings = await readSyncSettings(dataDir)
  if (!settings) {
    await runInit(dataDir)
    console.log(t('log.autoInit', { dataDir }))
  }
}

async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  dataDir: string,
  url: URL,
  clientDir: string,
): Promise<boolean> {
  const path = url.pathname
  const method = (req.method ?? 'GET').toUpperCase()

  if (method === 'OPTIONS' && path.startsWith('/api/')) {
    sendJson(res, 204, {})
    return true
  }

  if (method === 'GET' && path === '/api/health') {
    sendJson(res, 200, { ok: true, service: 'heatiris', dataDir })
    return true
  }

  if (method === 'GET' && path === '/api/account') {
    const account = await readAccount(dataDir)
    sendJson(res, 200, {
      exists: !!account,
      account: account ? toPublicView(account) : null,
    })
    return true
  }

  if (method === 'POST' && path === '/api/account/new') {
    const raw = await readBody(req)
    const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    const account = await createAccount({
      dataDir,
      force: body.force === true,
      email: typeof body.email === 'string' ? body.email : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
    })
    sendJson(res, 200, { ok: true, account: toPublicView(account) })
    return true
  }

  if (method === 'POST' && path === '/api/account/set-email') {
    const body = JSON.parse(await readBody(req)) as { email?: string }
    if (!body.email) {
      sendJson(res, 400, { error: 'email required' })
      return true
    }
    const account = await setAccountEmail(dataDir, body.email)
    sendJson(res, 200, { ok: true, account: toPublicView(account) })
    return true
  }

  if (method === 'POST' && path === '/api/account/set-phone') {
    const body = JSON.parse(await readBody(req)) as { phone?: string }
    if (!body.phone) {
      sendJson(res, 400, { error: 'phone required' })
      return true
    }
    const account = await setAccountPhone(dataDir, body.phone)
    sendJson(res, 200, { ok: true, account: toPublicView(account) })
    return true
  }

  if (method === 'GET' && path === '/api/account/export-pub') {
    try {
      const publicKey = await exportPublicKey(dataDir)
      sendJson(res, 200, { publicKey })
    } catch (err) {
      sendJson(res, 404, { error: err instanceof Error ? err.message : String(err) })
    }
    return true
  }

  if (method === 'POST' && path === '/api/account/sign') {
    const body = JSON.parse(await readBody(req)) as { message?: string }
    if (!body.message) {
      sendJson(res, 400, { error: 'message required' })
      return true
    }
    const out = await sign(dataDir, body.message)
    sendJson(res, 200, out)
    return true
  }

  if (method === 'POST' && path === '/api/account/verify') {
    const body = JSON.parse(await readBody(req)) as {
      publicKey?: string
      message?: string
      signature?: string
    }
    if (!body.publicKey || !body.message || !body.signature) {
      sendJson(res, 400, { error: 'publicKey, message, signature required' })
      return true
    }
    sendJson(res, 200, {
      ok: verify(body.publicKey, body.message, body.signature),
    })
    return true
  }

  if (method === 'GET' && path === '/api/sync') {
    const settings = (await readSyncSettings(dataDir)) ?? (await runInit(dataDir))
    sendJson(res, 200, settings)
    return true
  }

  if (method === 'POST' && path === '/api/sync') {
    const body = JSON.parse(await readBody(req)) as SyncSettings
    assertSyncSettings(body)
    await writeSyncSettings(dataDir, body)
    sendJson(res, 200, { ok: true, sync: body })
    return true
  }

  if (method === 'GET' && path === '/api/layers') {
    sendJson(res, 200, { layers: runLayers() })
    return true
  }

  if (method === 'GET' && path === '/api/stats') {
    sendJson(res, 200, await runStats(dataDir))
    return true
  }

  if (method === 'GET' && path === '/api/events') {
    const limitRaw = url.searchParams.get('limit')
    const limit =
      limitRaw != null && limitRaw !== '' ? Number(limitRaw) : 20
    sendJson(res, 200, await runEvents(dataDir, clampListLimit(limit, 20)))
    return true
  }

  if (method === 'POST' && path === '/api/analyze') {
    const raw = await readBody(req)
    const body = raw ? (JSON.parse(raw) as { start?: string }) : {}
    const result = await runAnalyze(dataDir, body.start)
    if (result.status === 'ok' && result.topPaths?.length) {
      lastAnalyzeResult = result
    }
    sendJson(res, 200, result)
    return true
  }

  if (method === 'GET' && path === '/api/graph') {
    const demo = url.searchParams.get('demo') === '1' || url.searchParams.get('demo') === 'true'
    const graph = await runGraph(dataDir, { demo })
    sendJson(res, 200, graph)
    return true
  }

  if (method === 'GET' && path === '/api/graph/nodes') {
    const demo = url.searchParams.get('demo') === '1' || url.searchParams.get('demo') === 'true'
    const limitRaw = url.searchParams.get('limit')
    const limit =
      limitRaw != null && limitRaw !== '' ? Number(limitRaw) : 200
    sendJson(
      res,
      200,
      await runGraphNodes(dataDir, { demo, limit: clampListLimit(limit, 200) }),
    )
    return true
  }

  if (method === 'GET' && path === '/api/graph/edges') {
    const demo = url.searchParams.get('demo') === '1' || url.searchParams.get('demo') === 'true'
    const limitRaw = url.searchParams.get('limit')
    const limit =
      limitRaw != null && limitRaw !== '' ? Number(limitRaw) : 200
    sendJson(
      res,
      200,
      await runGraphEdges(dataDir, { demo, limit: clampListLimit(limit, 200) }),
    )
    return true
  }

  if (method === 'GET' && path === '/api/graph/scenario') {
    const demo = url.searchParams.get('demo') === '1' || url.searchParams.get('demo') === 'true'
    const scenario = await runGraphScenario(dataDir, {
      demo,
      lastAnalyze: lastAnalyzeResult,
      clientDir,
    })
    sendJson(res, 200, scenario)
    return true
  }

  if (method === 'GET' && path === '/api/graph/paths') {
    const from = String(url.searchParams.get('from') || '')
    const to = String(url.searchParams.get('to') || '')
    const kRaw = url.searchParams.get('k')
    const k = kRaw != null && kRaw !== '' ? Number(kRaw) : 5
    const demo = url.searchParams.get('demo') === '1' || url.searchParams.get('demo') === 'true'
    if (!from || !to) {
      sendJson(res, 400, {
        from,
        to,
        k: Number.isFinite(k) ? k : 5,
        paths: [],
        message: 'query params from and to are required',
      })
      return true
    }
    sendJson(
      res,
      200,
      await runGraphPaths(dataDir, {
        from,
        to,
        k: Number.isFinite(k) ? k : 5,
        demo,
      }),
    )
    return true
  }

  if (method === 'GET' && path === '/api/points') {
    sendJson(res, 200, await runPointsBalance(dataDir))
    return true
  }

  if (method === 'POST' && path === '/api/points/earn-demo') {
    sendJson(res, 200, await runPointsEarnDemo(dataDir))
    return true
  }

  // —— Demo seed / scenario (toy events + optional join sync) ——
  if (method === 'POST' && path === '/api/demo/seed') {
    const raw = await readBody(req)
    const body = raw
      ? (JSON.parse(raw) as { joinSync?: boolean; earn?: boolean })
      : {}
    const toyPath = resolveToyEventsPath(clientDir)
    if (!toyPath) {
      sendJson(res, 404, {
        ok: false,
        error: 'toy-events.ndjson not found (set HEATIRIS_TOY_EVENTS or place under examples/)',
      })
      return true
    }
    const ingest = await runIngest(dataDir, toyPath)
    let sync: Awaited<ReturnType<typeof runSync>> | null = null
    if (body.joinSync === true) {
      sync = await runSync(dataDir, true)
    }
    let points: Awaited<ReturnType<typeof runPointsEarnDemo>> | null = null
    if (body.earn === true) {
      points = await runPointsEarnDemo(dataDir)
    }
    sendJson(res, 200, {
      ok: true,
      file: toyPath,
      accepted: ingest.accepted,
      nodes: ingest.nodes,
      edges: ingest.edges,
      byLayer: ingest.byLayer,
      store: ingest.store,
      error: ingest.error,
      sync,
      points,
    })
    return true
  }

  // —— Demo seed: SNAP Facebook social sample (L2 structure edges) ——
  if (method === 'POST' && path === '/api/demo/seed-social') {
    const socialPath = resolveSocialEventsPath(clientDir)
    if (!socialPath) {
      sendJson(res, 404, {
        ok: false,
        error:
          'facebook.2k.ndjson not found — run: node scripts/fetch-social-sample.mjs (or set HEATIRIS_SOCIAL_EVENTS)',
      })
      return true
    }
    const ingest = await runIngest(dataDir, socialPath)
    sendJson(res, 200, {
      ok: true,
      file: socialPath,
      accepted: ingest.accepted,
      nodes: ingest.nodes,
      edges: ingest.edges,
      byLayer: ingest.byLayer,
      store: ingest.store,
      error: ingest.error,
    })
    return true
  }

  if (
    (method === 'GET' || method === 'POST') &&
    path === '/api/demo/scenario'
  ) {
    const scenario = await runGraphScenario(dataDir, {
      demo: true,
      lastAnalyze: lastAnalyzeResult,
      clientDir,
    })
    sendJson(res, 200, scenario)
    return true
  }

  if (method === 'POST' && path === '/api/feed/pack') {
    const raw = await readBody(req)
    const body = raw
      ? (JSON.parse(raw) as {
          levels?: string[]
          grantL3?: boolean
          grantL4?: boolean
          seq?: number
          prevBatchHash?: string | null
        })
      : {}
    const levels = Array.isArray(body.levels)
      ? (body.levels as import('@heatiris/schema').SyncLevel[])
      : undefined
    const result = await runFeedPack(dataDir, {
      levels,
      grantL3: body.grantL3 === true,
      grantL4: body.grantL4 === true,
      seq: typeof body.seq === 'number' ? body.seq : undefined,
      prevBatchHash: body.prevBatchHash,
    })
    if (result.status === 'error') {
      sendJson(res, 400, result)
      return true
    }
    sendJson(res, 200, {
      ok: true,
      batchHash: result.batchHash,
      seq: result.seq,
      included: result.included,
      skippedSecret: result.skippedSecret,
      skippedLayer: result.skippedLayer,
      batch: result.batch,
    })
    return true
  }

  // —— Push/pull via Node (browser never resolves remote DNS) ——
  if (method === 'POST' && path === '/api/feed/push') {
    const raw = await readBody(req)
    const body = raw
      ? (JSON.parse(raw) as { relayUrl?: string })
      : {}
    const result = await runFeedPush(dataDir, {
      relayUrl: typeof body.relayUrl === 'string' ? body.relayUrl : undefined,
    })
    sendJson(res, 200, {
      ...result,
      ok: result.status === 'ok',
      error: result.status === 'error' ? result.message : undefined,
    })
    return true
  }

  if (method === 'POST' && path === '/api/feed/pull') {
    const raw = await readBody(req)
    const body = raw
      ? (JSON.parse(raw) as { relayUrl?: string; since?: number })
      : {}
    const result = await runFeedPull(dataDir, {
      relayUrl: typeof body.relayUrl === 'string' ? body.relayUrl : undefined,
      since: typeof body.since === 'number' ? body.since : undefined,
    })
    sendJson(res, 200, {
      ...result,
      ok: result.status === 'ok',
      error: result.status === 'error' ? result.message : undefined,
    })
    return true
  }

  if (method === 'POST' && path === '/api/relay/probe') {
    const raw = await readBody(req)
    const body = raw ? (JSON.parse(raw) as { relayUrl?: string }) : {}
    const override =
      typeof body.relayUrl === 'string' && body.relayUrl.trim()
        ? body.relayUrl.trim()
        : undefined
    const base = await resolveFeedRelayUrl(dataDir, override)
    const probes = [`${base}/health`, `${base}/v0/status`, `${base}/api/relay/v0/status`]
    let lastError = ''
    let lastCause = ''
    for (const url of probes) {
      try {
        const resProbe = await fetch(url, { method: 'GET' })
        const text = await resProbe.text().catch(() => '')
        if (resProbe.ok) {
          sendJson(res, 200, {
            ok: true,
            url,
            status: resProbe.status,
            bodyPreview: text.slice(0, 200),
          })
          return true
        }
        lastError = `HTTP ${resProbe.status}`
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        const cause = err instanceof Error ? (err as Error & { cause?: unknown }).cause : undefined
        lastCause =
          cause instanceof Error
            ? cause.message
            : cause != null
              ? String(cause)
              : ''
        lastError = withDnsFetchHint(msg, cause)
      }
    }
    sendJson(res, 200, {
      ok: false,
      url: base,
      error: lastError || 'probe failed',
      cause: lastCause || undefined,
    })
    return true
  }

  // —— Local Sync Feed relay (in-memory; Phase B loopback) ——
  if (method === 'GET' && path === '/api/relay/v0/status') {
    sendJson(res, 200, getServeRelay().status())
    return true
  }

  if (method === 'GET' && path === '/api/relay/v0/firehose') {
    const sinceRaw = url.searchParams.get('since')
    const since = sinceRaw != null && sinceRaw !== '' ? Number(sinceRaw) : 0
    const limitRaw = url.searchParams.get('limit')
    const limit = limitRaw != null && limitRaw !== '' ? Number(limitRaw) : undefined
    const hose = getServeRelay().firehoseList({
      since: Number.isFinite(since) ? since : 0,
      limit: limit !== undefined && Number.isFinite(limit) ? limit : undefined,
    })
    sendJson(res, 200, hose)
    return true
  }

  if (method === 'POST' && path === '/api/relay/v0/batch') {
    const raw = await readBody(req)
    let batch: FeedBatch
    try {
      batch = JSON.parse(raw) as FeedBatch
    } catch {
      sendJson(res, 400, { ok: false, code: 'UNSIGNED', message: 'invalid JSON body' })
      return true
    }
    const result = getServeRelay().accept(batch, Buffer.byteLength(raw, 'utf8'))
    const body = LocalRelay.toPostResponse(result)
    sendJson(res, result.ok ? 200 : 400, body)
    return true
  }

  return false
}

async function serveStatic(
  res: ServerResponse,
  clientDir: string,
  urlPath: string,
): Promise<void> {
  // Home / settings hub is the default landing; graph stays at /graph.html
  if (urlPath === '/' || urlPath === '') {
    res.writeHead(302, {
      location: '/index.html',
      'cache-control': 'no-store',
    })
    res.end()
    return
  }
  let rel = urlPath
  let filePath = join(clientDir, rel.replace(/^\//, ''))
  // /assets/* → client/assets first, then package ../assets
  if (rel.startsWith('/assets/')) {
    const underClient = join(clientDir, rel.replace(/^\//, ''))
    const underParent = join(clientDir, '..', rel.replace(/^\//, ''))
    filePath = existsSync(underClient) ? underClient : underParent
  }
  if (!existsSync(filePath)) {
    sendJson(res, 404, { error: 'not found', path: rel })
    return
  }
  const buf = await readFile(filePath)
  const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
  res.writeHead(200, { 'content-type': type })
  res.end(buf)
}

/** Start local server; resolves when listening. Returns stop(). */
export async function startServe(opts: ServeOptions): Promise<{
  port: number
  host: string
  url: string
  stop: () => Promise<void>
}> {
  configureDnsFallback()
  const port = opts.port ?? 7788
  const host = opts.host ?? '127.0.0.1'
  const dataDir = resolve(opts.dataDir)
  const clientDir = opts.clientDir ?? defaultClientDir()

  await ensureDataDir(dataDir)

  const server = createServer(async (req, res) => {
    try {
      const hostHeader = req.headers.host ?? `${host}:${port}`
      const url = new URL(req.url ?? '/', `http://${hostHeader}`)
      if (url.pathname.startsWith('/api/')) {
        const handled = await handleApi(req, res, dataDir, url, clientDir)
        if (!handled) sendJson(res, 404, { error: 'unknown api route', path: url.pathname })
        return
      }
      await serveStatic(res, clientDir, url.pathname)
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) })
    }
  })

  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolveListen())
  })

  // Ensure relay exists for the process lifetime of this serve.
  getServeRelay()

  return {
    port,
    host,
    url: `http://${host}:${port}/`,
    stop: () =>
      new Promise((resolveStop, reject) => {
        server.close((err) => (err ? reject(err) : resolveStop()))
      }),
  }
}
