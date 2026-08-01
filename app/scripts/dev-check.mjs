#!/usr/bin/env node
/**
 * Preflight for HeatIris desktop (Tauri).
 * Fails fast with install steps when Rust/Cargo or Node CLI entry is missing.
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const appRoot = resolve(here, '..')
const heatirisRoot = resolve(appRoot, '..')

/** After winget rustup, current shell often lacks ~/.cargo/bin until reopen. */
const cargoBin = join(process.env.USERPROFILE || process.env.HOME || '', '.cargo', 'bin')
if (cargoBin && existsSync(cargoBin)) {
  process.env.Path = `${cargoBin}${process.platform === 'win32' ? ';' : ':'}${process.env.Path || process.env.PATH || ''}`
  if (process.env.PATH !== undefined) process.env.PATH = process.env.Path
}

const blockers = []

function hasCmd(cmd, args = ['--version']) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    shell: true,
    env: process.env,
  })
  return r.status === 0
}

if (!hasCmd('cargo')) {
  blockers.push(
    'Rust/Cargo not found. Install from https://rustup.rs/ then reopen the terminal.\n' +
      '  Windows: winget install Rustlang.Rustup   (or download rustup-init.exe)\n' +
      '  Then OPEN A NEW terminal (PATH must include %USERPROFILE%\\.cargo\\bin).',
  )
}
if (!hasCmd('rustc')) {
  blockers.push('rustc not found (install Rust toolchain via rustup; reopen terminal).')
}

const cliCandidates = [
  join(heatirisRoot, 'packages', 'cli', 'bin', 'heatiris.mjs'),
  // monorepo source (when developing inside upstream checkout)
  resolve(heatirisRoot, '..', '..', 'packages', 'heatiris-cli', 'bin', 'heatiris.mjs'),
]

const cli = cliCandidates.find((p) => existsSync(p))
if (!cli) {
  blockers.push(
    'heatiris CLI entry not found. Expected one of:\n' +
      cliCandidates.map((p) => `  - ${p}`).join('\n'),
  )
}

if (blockers.length) {
  console.error('\n[HeatIris app] Blocked — fix before tauri:dev / tauri:build:\n')
  for (const b of blockers) console.error(' • ' + b + '\n')
  console.error('See opensource/heatiris/app/README.md § Prerequisites\n')
  process.exit(1)
}

console.log('[HeatIris app] preflight ok')
console.log(`  cargo/rustc: present`)
console.log(`  CLI: ${cli}`)
process.exit(0)
