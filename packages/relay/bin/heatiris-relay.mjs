#!/usr/bin/env node
/**
 * HeatIris seed relay entry.
 *
 * Registers `tsx` so workspace TypeScript (`@heatiris/sync|schema` + `src/main.ts`) loads.
 *
 * Usage:
 *   pnpm heatiris-relay
 *   node packages/heatiris-relay/bin/heatiris-relay.mjs --port 7789
 *   HEATIRIS_RELAY_PORT=7789 pnpm --filter @heatiris/relay heatiris-relay
 */

import { register } from 'tsx/esm/api'
import { pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const unregister = register()

const here = dirname(fileURLToPath(import.meta.url))

try {
  const mainUrl = pathToFileURL(join(here, '../src/main.ts')).href
  const mod = await import(mainUrl)
  await mod.main(process.argv)
} catch (err) {
  const msg = err instanceof Error ? err.message : err
  console.error('[heatiris-relay]', msg)
  process.exitCode = 1
} finally {
  unregister()
}
