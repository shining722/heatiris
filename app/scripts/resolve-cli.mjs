#!/usr/bin/env node
/** Print absolute path to heatiris.mjs (for debugging / env wiring). */
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const heatirisRoot = resolve(here, '../..')
const candidates = [
  process.env.HEATIRIS_CLI,
  join(heatirisRoot, 'packages/cli/bin/heatiris.mjs'),
  resolve(heatirisRoot, '../../packages/heatiris-cli/bin/heatiris.mjs'),
].filter(Boolean)

const hit = candidates.find((p) => existsSync(p))
if (!hit) {
  console.error('heatiris.mjs not found')
  process.exit(1)
}
console.log(hit)
