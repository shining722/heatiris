/**
 * CLI entry for `heatiris-relay`.
 */

import { resolve } from 'node:path'
import { startSeedRelayServer, resolveSeedRelayOptions } from './server.js'

function printHelp(): void {
  console.log(`HeatIris seed relay — Sync Feed V0 (file-persisted)

Usage:
  heatiris-relay [options]

Options:
  --host <addr>       Bind address (default 0.0.0.0 / HEATIRIS_RELAY_HOST)
  --port <n>          Listen port (default 7789 / HEATIRIS_RELAY_PORT)
  --data-dir <path>   Persist dir for batches.ndjson (HEATIRIS_RELAY_DATA_DIR)
  --cors <origin>     Access-Control-Allow-Origin (default * / HEATIRIS_RELAY_CORS)
  -h, --help          Show help

Endpoints:
  GET  /health
  POST /v0/batch              (+ alias /api/relay/v0/batch)
  GET  /v0/firehose?since=    (+ alias /api/relay/v0/firehose)
  GET  /v0/status             (+ alias /api/relay/v0/status)
`)
}

function parseArgs(argv: string[]): {
  host?: string
  port?: number
  dataDir?: string
  corsOrigin?: string
  help?: boolean
} {
  let host: string | undefined
  let port: number | undefined
  let dataDir: string | undefined
  let corsOrigin: string | undefined
  let help = false

  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    const next = argv[i + 1]
    if (a === '-h' || a === '--help') {
      help = true
      continue
    }
    if (a === '--host' && next) {
      host = next
      i++
      continue
    }
    if (a === '--port' && next) {
      port = Number(next)
      i++
      continue
    }
    if ((a === '--data-dir' || a === '--dataDir') && next) {
      dataDir = resolve(next)
      i++
      continue
    }
    if (a === '--cors' && next) {
      corsOrigin = next
      i++
      continue
    }
    throw new Error(`unknown argument: ${a}`)
  }

  return { host, port, dataDir, corsOrigin, help }
}

export async function main(argv: string[] = process.argv): Promise<void> {
  const args = parseArgs(argv)
  if (args.help) {
    printHelp()
    return
  }

  const cfg = resolveSeedRelayOptions({
    host: args.host,
    port: args.port,
    dataDir: args.dataDir,
    corsOrigin: args.corsOrigin,
  })

  const srv = await startSeedRelayServer(cfg)
  console.log(`[heatiris-relay] listening ${srv.host}:${srv.port}`)
  console.log(`[heatiris-relay] url      ${srv.url}`)
  console.log(`[heatiris-relay] dataDir  ${srv.dataDir}`)
  console.log(`[heatiris-relay] cors     ${cfg.corsOrigin}`)
  console.log(
    `[heatiris-relay] routes   /health /v0/{batch,firehose,status} /api/relay/v0/{batch,firehose,status}`,
  )

  const shutdown = async (signal: string) => {
    console.log(`[heatiris-relay] ${signal} — shutting down`)
    try {
      await srv.close()
    } finally {
      process.exit(0)
    }
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}
