/**
 * @heatiris/core — local knowledge graph store.
 *
 * R1: DcGraphStore / HeatIrisGraphStore + dataDir-injected open helper + ingestEvents.
 * Electron-free: callers pass an absolute dataDir (CLI, Node service, or host main).
 */

export * from './store'
