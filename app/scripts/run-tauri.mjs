#!/usr/bin/env node
/**
 * Run `tauri <args…>` after preflight, with ~/.cargo/bin on PATH
 * (winget rustup often leaves the current PowerShell without Cargo until reopen).
 */
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync } from 'node:fs'

const here = dirname(fileURLToPath(import.meta.url))
const appRoot = resolve(here, '..')

const cargoBin = join(process.env.USERPROFILE || process.env.HOME || '', '.cargo', 'bin')
if (cargoBin && existsSync(cargoBin)) {
  const sep = process.platform === 'win32' ? ';' : ':'
  const next = `${cargoBin}${sep}${process.env.Path || process.env.PATH || ''}`
  process.env.Path = next
  process.env.PATH = next
}

const check = spawnSync(process.execPath, [join(here, 'dev-check.mjs')], {
  cwd: appRoot,
  env: process.env,
  stdio: 'inherit',
})
if (check.status !== 0) process.exit(check.status ?? 1)

const args = process.argv.slice(2)
if (args.length === 0) args.push('dev')

const heatirisRoot = resolve(appRoot, '..')
const tauriCandidates = [
  join(appRoot, 'node_modules', '@tauri-apps', 'cli', 'tauri.js'),
  join(heatirisRoot, 'node_modules', '@tauri-apps', 'cli', 'tauri.js'),
  join(appRoot, 'node_modules', '@tauri-apps', 'cli', 'bin', 'tauri.js'),
  join(heatirisRoot, 'node_modules', '@tauri-apps', 'cli', 'bin', 'tauri.js'),
]
const tauriJs = tauriCandidates.find((p) => existsSync(p))
if (!tauriJs) {
  console.error(
    '[HeatIris app] @tauri-apps/cli not found. From opensource/heatiris run:\n' +
      '  pnpm install\n' +
      '  pnpm --filter @heatiris/app hi:app\n',
  )
  process.exit(1)
}

const child = spawn(process.execPath, [tauriJs, ...args], {
  cwd: appRoot,
  env: process.env,
  stdio: 'inherit',
  // avoid Windows shell mangling args to tauri.js
  shell: false,
})
child.on('exit', (code) => process.exit(code ?? 1))
