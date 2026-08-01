/**
 * Resolve user invocation directory and relative paths.
 *
 * Prefer `INIT_CWD` (pnpm) or `HEATIRIS_CWD`, else `process.cwd()`.
 * This keeps `pnpm --filter @heatiris/cli … ./opensource/…` rooted at the
 * shell cwd (repo root), not `packages/heatiris-cli`.
 */

import { isAbsolute, resolve } from 'node:path'

/** Directory from which the user invoked the CLI. */
export function invokeDir(): string {
  const fromEnv = process.env.HEATIRIS_CWD?.trim() || process.env.INIT_CWD?.trim()
  if (fromEnv) return resolve(fromEnv)
  return process.cwd()
}

/** Resolve a user-supplied path relative to {@link invokeDir}. Absolute unchanged. */
export function resolveUserPath(p: string): string {
  return isAbsolute(p) ? resolve(p) : resolve(invokeDir(), p)
}

/** Default data directory: `{invokeDir}/.heatiris`. */
export function defaultDataDir(): string {
  return resolve(invokeDir(), '.heatiris')
}
