#!/usr/bin/env node
/**
 * HeatIris CLI entry.
 *
 * Registers `tsx` so workspace TypeScript packages
 * (`@heatiris/schema|core|reward|points|identity` + `src/main.ts`) load at runtime.
 *
 * Usage (from monorepo root):
 *   pnpm heatiris -- init
 *   pnpm hi -- account new
 *   pnpm --filter @heatiris/cli heatiris -- ingest ./events.ndjson
 *   node packages/heatiris-cli/bin/heatiris.mjs help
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
  let msg = err instanceof Error ? err.message : err
  try {
    const i18n = await import(pathToFileURL(join(here, '../src/i18n.ts')).href)
    if (typeof msg === 'string' && typeof i18n.localizeThrownMessage === 'function') {
      msg = i18n.localizeThrownMessage(msg)
    }
  } catch {
    /* keep raw message */
  }
  console.error('[heatiris]', msg)
  process.exitCode = 1
} finally {
  unregister()
}
