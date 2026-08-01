/**
 * @heatiris/schema — public-facing type kit for HeatIris.
 *
 * R1: DAGE-v2 schema + ingest event contracts + sync level switches.
 * Upstream hosts may keep re-exports from shared kits until cutover.
 */

export * from './dage-schema-v2'
export * from './dage-ingest'
export * from './sync'
export * from './sync-feed-v0'
export * from './event-catalog'
