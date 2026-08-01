/**
 * HeatIris graph store facade — Electron-free path injection.
 *
 * Opens a Cozo RocksDB under `<dataDir>/graph.cozo`.
 * Implementation currently lives in `./graph-store.ts` (copied from
 * legacy `apps/desktop/.../graph-store.ts`; TODO: full extract + rename).
 */

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { DcGraphStore } from './graph-store'

export * from './graph-store'
export * from './ingest'

export interface OpenHeatIrisStoreOptions {
  /** Absolute directory for HeatIris local data (NOT Electron app.getPath). */
  dataDir: string
  /** Optional override of the RocksDB relative name (default `graph.cozo`). */
  dbName?: string
}

export type OpenHeatIrisStoreResult =
  | { ok: true; store: DcGraphStore; dbPath: string }
  | { ok: false; error: string; dbPath: string }

/**
 * Open (or create) a local HeatIris graph store under `dataDir`.
 * Throws on failure (legacy API). Prefer `tryOpenHeatIrisStore` in CLI / soft paths.
 */
export async function openHeatIrisStore(
  options: OpenHeatIrisStoreOptions,
): Promise<DcGraphStore> {
  const result = await tryOpenHeatIrisStore(options)
  if (!result.ok) throw new Error(result.error)
  return result.store
}

/**
 * Open store with graceful error path when Cozo/native binding fails in env.
 */
export async function tryOpenHeatIrisStore(
  options: OpenHeatIrisStoreOptions,
): Promise<OpenHeatIrisStoreResult> {
  const dbName = options.dbName ?? 'graph.cozo'
  const dbPath = join(options.dataDir, dbName)
  try {
    await mkdir(options.dataDir, { recursive: true })
    const store = new DcGraphStore()
    await store.open(dbPath)
    return { ok: true, store, dbPath }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      error: `HeatIris store open failed (${dbPath}): ${message}`,
      dbPath,
    }
  }
}

/** Alias kept for public naming; same class as DcGraphStore during R1. */
export { DcGraphStore as HeatIrisGraphStore }
