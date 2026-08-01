/**
 * Standalone HeatIris seed relay HTTP server (0.0.0.0:7789 by default).
 * Multi-client; file-persisted via createFileRelay.
 */

import {
  createServer,
  type IncomingMessage,
  type Server as HttpServer,
  type ServerResponse,
} from 'node:http'
import { resolve } from 'node:path'
import type { FeedBatch } from '@heatiris/schema'
import {
  LOCAL_RELAY_HTTP,
  LOCAL_RELAY_MAX_BATCH_BYTES,
  createFileRelay,
  FileRelay,
  type FileRelayStatus,
} from '@heatiris/sync'

/** Canonical short paths (aliases of LOCAL_RELAY_HTTP). */
export const SEED_RELAY_HTTP = {
  postBatch: '/v0/batch',
  getFirehose: '/v0/firehose',
  getStatus: '/v0/status',
  health: '/health',
} as const

export const DEFAULT_SEED_RELAY_PORT = 7789
export const DEFAULT_SEED_RELAY_HOST = '0.0.0.0'

export interface SeedRelayServerOptions {
  /** Bind host (default 0.0.0.0). */
  host?: string
  /** Listen port (default 7789 / HEATIRIS_RELAY_PORT). */
  port?: number
  /** Persistence directory for batches.ndjson. */
  dataDir: string
  /** CORS Access-Control-Allow-Origin (default `*`). */
  corsOrigin?: string
  maxBatchBytes?: number
}

export interface SeedRelayServer {
  host: string
  port: number
  dataDir: string
  url: string
  close: () => Promise<void>
  status: () => FileRelayStatus
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? Math.floor(n) : fallback
}

export function resolveSeedRelayOptions(
  opts: Partial<SeedRelayServerOptions> & { dataDir?: string } = {},
): Required<
  Pick<SeedRelayServerOptions, 'host' | 'port' | 'dataDir' | 'corsOrigin' | 'maxBatchBytes'>
> {
  const dataDir =
    opts.dataDir?.trim() ||
    process.env.HEATIRIS_RELAY_DATA_DIR?.trim() ||
    resolve(process.cwd(), '.heatiris-relay')
  return {
    host: opts.host?.trim() || process.env.HEATIRIS_RELAY_HOST?.trim() || DEFAULT_SEED_RELAY_HOST,
    port: opts.port ?? envInt('HEATIRIS_RELAY_PORT', DEFAULT_SEED_RELAY_PORT),
    dataDir,
    corsOrigin:
      opts.corsOrigin?.trim() || process.env.HEATIRIS_RELAY_CORS?.trim() || '*',
    maxBatchBytes: opts.maxBatchBytes ?? LOCAL_RELAY_MAX_BATCH_BYTES,
  }
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  corsOrigin: string,
): void {
  const payload = JSON.stringify(body, null, 2)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'access-control-allow-origin': corsOrigin,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type',
    'cache-control': 'no-store',
  })
  res.end(payload)
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        reject(new Error(`body exceeds ${maxBytes} bytes`))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function matchPath(pathname: string, ...candidates: string[]): boolean {
  return candidates.includes(pathname)
}

export async function startSeedRelayServer(
  opts: SeedRelayServerOptions,
): Promise<SeedRelayServer> {
  const cfg = resolveSeedRelayOptions(opts)
  const relay = await createFileRelay(cfg.dataDir, { maxBatchBytes: cfg.maxBatchBytes })

  const server = createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase()
    const hostHdr = req.headers.host ?? `${cfg.host}:${cfg.port}`
    let url: URL
    try {
      url = new URL(req.url ?? '/', `http://${hostHdr}`)
    } catch {
      sendJson(res, 400, { error: 'bad request url' }, cfg.corsOrigin)
      return
    }
    const path = url.pathname

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': cfg.corsOrigin,
        'access-control-allow-methods': 'GET,POST,OPTIONS',
        'access-control-allow-headers': 'content-type',
      })
      res.end()
      return
    }

    try {
      if (method === 'GET' && path === SEED_RELAY_HTTP.health) {
        sendJson(
          res,
          200,
          {
            service: 'heatiris-relay',
            ...relay.status(),
          },
          cfg.corsOrigin,
        )
        return
      }

      if (
        method === 'GET' &&
        matchPath(path, SEED_RELAY_HTTP.getStatus, LOCAL_RELAY_HTTP.getStatus)
      ) {
        sendJson(res, 200, relay.status(), cfg.corsOrigin)
        return
      }

      if (
        method === 'GET' &&
        matchPath(path, SEED_RELAY_HTTP.getFirehose, LOCAL_RELAY_HTTP.getFirehose)
      ) {
        const sinceRaw = url.searchParams.get('since')
        const since = sinceRaw != null && sinceRaw !== '' ? Number(sinceRaw) : 0
        const limitRaw = url.searchParams.get('limit')
        const limit = limitRaw != null && limitRaw !== '' ? Number(limitRaw) : undefined
        const hose = relay.firehoseList({
          since: Number.isFinite(since) ? since : 0,
          limit: limit !== undefined && Number.isFinite(limit) ? limit : undefined,
        })
        sendJson(res, 200, hose, cfg.corsOrigin)
        return
      }

      if (
        method === 'POST' &&
        matchPath(path, SEED_RELAY_HTTP.postBatch, LOCAL_RELAY_HTTP.postBatch)
      ) {
        let raw: string
        try {
          raw = await readBody(req, cfg.maxBatchBytes + 1024)
        } catch (err) {
          sendJson(
            res,
            413,
            {
              ok: false,
              code: 'TOO_LARGE',
              message: err instanceof Error ? err.message : String(err),
            },
            cfg.corsOrigin,
          )
          return
        }
        let batch: FeedBatch
        try {
          batch = JSON.parse(raw) as FeedBatch
        } catch {
          sendJson(
            res,
            400,
            { ok: false, code: 'UNSIGNED', message: 'invalid JSON body' },
            cfg.corsOrigin,
          )
          return
        }
        const result = await relay.accept(batch, Buffer.byteLength(raw, 'utf8'))
        const body = FileRelay.toPostResponse(result)
        sendJson(res, result.ok ? 200 : 400, body, cfg.corsOrigin)
        return
      }

      sendJson(res, 404, { error: 'not found', path }, cfg.corsOrigin)
    } catch (err) {
      sendJson(
        res,
        500,
        { error: err instanceof Error ? err.message : String(err) },
        cfg.corsOrigin,
      )
    }
  })

  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(cfg.port, cfg.host, () => resolveListen())
  })

  const boundPort = boundListenPort(server, cfg.port)
  const displayHost = cfg.host === '0.0.0.0' ? '127.0.0.1' : cfg.host
  return {
    host: cfg.host,
    port: boundPort,
    dataDir: cfg.dataDir,
    url: `http://${displayHost}:${boundPort}`,
    status: () => relay.status(),
    close: () =>
      new Promise((resolveClose, reject) => {
        server.close((err) => (err ? reject(err) : resolveClose()))
      }),
  }
}

function boundListenPort(server: HttpServer, fallback: number): number {
  const addr = server.address()
  if (addr && typeof addr === 'object' && typeof addr.port === 'number') {
    return addr.port
  }
  return fallback
}
