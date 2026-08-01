#!/usr/bin/env node
/**
 * Sync HeatIris packages from upstream private monorepo → this public-repo mirror.
 *
 * Source of truth: ../../packages/heatiris-*
 * Dest:            ./packages/{schema,core,cli,reward,points,identity,sync,relay}
 *
 * Usage (from opensource/heatiris or anywhere):
 *   node opensource/heatiris/scripts/sync-from-monorepo.mjs
 *
 * Does NOT copy node_modules, dist, .heatiris, or secrets.
 */

import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const MONOREPO = join(ROOT, '..', '..')

/** @type {ReadonlyArray<{ src: string, dest: string }>} */
const PACKAGES = [
  { src: 'packages/heatiris-schema', dest: 'packages/schema' },
  { src: 'packages/heatiris-core', dest: 'packages/core' },
  { src: 'packages/heatiris-cli', dest: 'packages/cli' },
  { src: 'packages/heatiris-reward', dest: 'packages/reward' },
  { src: 'packages/heatiris-points', dest: 'packages/points' },
  { src: 'packages/heatiris-identity', dest: 'packages/identity' },
  { src: 'packages/heatiris-sync', dest: 'packages/sync' },
  { src: 'packages/heatiris-relay', dest: 'packages/relay' },
]

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  'out',
  '.heatiris',
  '.smoke-heatiris',
  '.turbo',
  'coverage',
])

/**
 * @param {string} src
 * @param {string} dest
 */
function copyPackage(src, dest) {
  if (!existsSync(src)) {
    throw new Error(`missing monorepo package: ${src}`)
  }
  if (existsSync(dest)) {
    rmSync(dest, { recursive: true, force: true })
  }
  mkdirSync(dirname(dest), { recursive: true })
  cpSync(src, dest, {
    recursive: true,
    filter: (path) => {
      const base = path.split(/[/\\]/).pop() ?? ''
      return !SKIP_DIR_NAMES.has(base)
    },
  })
}

/**
 * Point package tsconfig at local base (monorepo uses ../../tsconfig.json).
 * @param {string} packageDir
 */
function rewriteTsconfig(packageDir) {
  const tsconfigPath = join(packageDir, 'tsconfig.json')
  if (!existsSync(tsconfigPath)) return
  const raw = readFileSync(tsconfigPath, 'utf8')
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    console.warn(`[sync] skip tsconfig rewrite (invalid JSON): ${tsconfigPath}`)
    return
  }
  data.extends = '../../tsconfig.base.json'
  writeFileSync(tsconfigPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function main() {
  console.log('[heatiris-sync] monorepo →', relative(process.cwd(), ROOT) || '.')
  console.log('[heatiris-sync] source    →', relative(process.cwd(), MONOREPO) || '.')

  for (const { src, dest } of PACKAGES) {
    const from = join(MONOREPO, src)
    const to = join(ROOT, dest)
    copyPackage(from, to)
    rewriteTsconfig(to)
    console.log(`[heatiris-sync] ${src} → ${dest}`)
  }

  console.log('[heatiris-sync] done. Next: pnpm install && pnpm typecheck && pnpm test')
}

main()
