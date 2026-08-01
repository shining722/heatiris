/**
 * HeatIris client sync switch types (L0–L4).
 *
 * Canonical defs: docs/design/2607292310-HeatIris数据分层L0-L4定义.md
 * - L0 coarse macros — session/window/app activate; duration buckets; no payloads
 * - L1 fine UI acts — stableId clicks / menu / toggle (no field values)
 * - L2 structure/nav — nav.path, panel/tool/field names (no values / body)
 * - L3 personal content — message/file/OCR/PII text (MAY opt into global sync)
 * - L4 financial — amounts, accounts, payments (MAY opt into global sync)
 *
 * Global hot-graph join requires L0 in `levels`. L3/L4 MAY appear when the user
 * explicitly opts in. Password / auth secrets are a separate redline
 * (`isSecretRedline`) and never sync even when L3 is enabled.
 * Orthogonality: `layer` ≠ sync prefs (`joinGlobalHotGraph` + `enabledLevels`).
 */

/** Data layer sync levels — coarse → fine controls → structure → personal → financial. */
export type SyncLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4'

/** Ordered list of all sync levels (low → high sensitivity). */
export const SYNC_LEVELS: readonly SyncLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4'] as const

/** Human-readable layer definitions for CLI / docs. */
export const SYNC_LEVEL_DEFS: Record<
  SyncLevel,
  { title: string; summary: string }
> = {
  L0: {
    title: 'coarse macros',
    summary: 'session/window/app activate; duration buckets; no control ids or payloads',
  },
  L1: {
    title: 'fine UI acts',
    summary: 'button/menu/toggle stableIds; no field values or body text',
  },
  L2: {
    title: 'structure / nav',
    summary: 'nav.path, panel/tool/field names, edge types — no values or content',
  },
  L3: {
    title: 'personal content',
    summary: 'messages, files, OCR, PII — MAY opt into global sync; passwords/tokens excluded',
  },
  L4: {
    title: 'financial',
    summary: 'amounts, account/card fragments, payments, BOPM inputs — MAY opt into global sync',
  },
}

/** Client-side sync preferences. */
export interface SyncSettings {
  /** Master switch; when false, no sync I/O. */
  enabled: boolean
  /** Layers included in local policy / export eligibility. */
  levels: SyncLevel[]
  /**
   * Opt-in to the shared global hot-graph federation.
   * When true, `levels` MUST include `'L0'`. L3/L4 are allowed only as
   * explicit user grants (listing them in `levels`).
   */
  joinGlobalHotGraph: boolean
  /**
   * Remote seed relay base URL for feed push/pull (e.g. `https://heat.ipcoin.club`).
   * Empty / omitted → use local `hi serve` loopback (`http://127.0.0.1:7788`).
   * Stored in `.heatiris/config.json`.
   */
  relayUrl?: string
}

/** Default local: sync off, L0 retained for local graph baseline. */
export const DEFAULT_LOCAL_SYNC: SyncSettings = {
  enabled: false,
  levels: ['L0'],
  joinGlobalHotGraph: false,
  relayUrl: '',
}

/** Default when joining global hot-graph: sync on, L0 only. */
export const DEFAULT_JOIN_GLOBAL: SyncSettings = {
  enabled: true,
  levels: ['L0'],
  joinGlobalHotGraph: true,
  relayUrl: '',
}

/** @deprecated Prefer DEFAULT_LOCAL_SYNC. */
export const DEFAULT_SYNC_SETTINGS: SyncSettings = DEFAULT_LOCAL_SYNC

/**
 * HeatIris sync/ingest event envelope.
 * `payload` is a redaction hint: present payloads may contain L3/L4 data —
 * strip secret-redline kinds before any global egress; L3/L4 content only
 * when those levels are explicitly enabled.
 */
export interface HeatIrisEvent {
  /** Event kind (e.g. window_switch, button_click, route_change). */
  kind: string
  /** Sensitivity / sync layer for this event. */
  layer: SyncLevel
  /** Optional payload; treat as redact-before-sync when present. */
  payload?: unknown
  /** Optional stable id for idempotent ingest. */
  id?: string
  /** Business time epoch ms. */
  ts?: number
}

/**
 * Validate sync settings. Returns null if OK, otherwise a short error message.
 *
 * When `joinGlobalHotGraph`, L0 is mandatory. L3/L4 in `levels` are treated as
 * explicit opt-in grants (allowed). Secret redline kinds are enforced at
 * egress (`isSecretRedline`), not by forbidding L3 in settings.
 */
export function validateSyncSettings(settings: SyncSettings): string | null {
  if (!settings || typeof settings !== 'object') {
    return 'SyncSettings must be an object'
  }
  if (!Array.isArray(settings.levels)) {
    return 'SyncSettings.levels must be an array'
  }
  for (const lv of settings.levels) {
    if (!SYNC_LEVELS.includes(lv as SyncLevel)) {
      return `invalid SyncLevel: ${String(lv)}`
    }
  }
  if (settings.enabled && settings.levels.length === 0) {
    return 'enabled sync requires at least one SyncLevel'
  }
  if (settings.joinGlobalHotGraph) {
    if (!settings.levels.includes('L0')) {
      return 'joinGlobalHotGraph requires SyncLevel L0 (macros baseline)'
    }
  }
  if (settings.relayUrl !== undefined && settings.relayUrl !== null) {
    if (typeof settings.relayUrl !== 'string') {
      return 'SyncSettings.relayUrl must be a string'
    }
    const u = settings.relayUrl.trim()
    if (u && u !== 'inproc' && !/^https?:\/\//i.test(u)) {
      return 'SyncSettings.relayUrl must be empty, "inproc", or an http(s) URL'
    }
  }
  return null
}

/**
 * Assert sync settings are valid; throws Error with message on failure.
 */
export function assertSyncSettings(settings: SyncSettings): asserts settings is SyncSettings {
  const err = validateSyncSettings(settings)
  if (err) throw new Error(err)
}

/**
 * True if level may appear on the global wire when the client has granted it
 * (L0–L4). Secret redline kinds are stripped separately regardless of level.
 */
export function isGlobalEligibleLayer(level: SyncLevel): boolean {
  return SYNC_LEVELS.includes(level)
}
