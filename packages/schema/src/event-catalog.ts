/**
 * HeatIris normative event catalog (L0–L4).
 *
 * Canonical list: docs/design/2607292338-HeatIris事件目录L0-L4.md
 * Layer defs: docs/design/2607292310-HeatIris数据分层L0-L4定义.md
 *
 * `layerOfEvent` resolves kinds through this catalog (plus legacy aliases).
 * Unknown kinds default to L2 (structure interim).
 *
 * L3/L4 content MAY sync when the user explicitly opts those levels in.
 * Password / auth secrets are a separate redline (`NEVER_SYNC_KINDS` /
 * `isSecretRedline`) and are always stripped — even if L3 is enabled.
 */

import type { SyncLevel } from './sync'

/** One normative event kind entry. */
export interface EventCatalogEntry {
  /** Sensitivity / sync layer. */
  layer: SyncLevel
  /** Short human description. */
  description: string
  /** Concrete payload / surface examples (ids only for L0–L2). */
  examples: string[]
  /**
   * When true, event must never leave the device (commons / federation).
   * Reserved for secret redline kinds; L3/L4 content uses opt-in levels instead.
   */
  neverSync?: boolean
}

/**
 * Auth / login secret kinds — always stripped from global sync.
 * Orthogonal to L3 personal content: redline wins even when L3 is opted in.
 */
export const NEVER_SYNC_KINDS = [
  'password_secret',
  'auth_token',
  'api_key',
  'auth_cookie',
] as const

export type NeverSyncKind = (typeof NEVER_SYNC_KINDS)[number]

const NEVER_SYNC_KIND_SET: ReadonlySet<string> = new Set(NEVER_SYNC_KINDS)

/**
 * Normative event kinds → layer metadata.
 * Keys are canonical snake_case; prefer these in new adapters.
 */
export const EVENT_CATALOG: Record<string, EventCatalogEntry> = {
  // ── L0 coarse macros (no control ids / payloads) ─────────────────────────
  window_switch: {
    layer: 'L0',
    description: 'Foreground window / app surface changed (platform enum only)',
    examples: ['appId=douyin→xiaohongshu', 'hwnd focus hop within session'],
  },
  session_start: {
    layer: 'L0',
    description: 'Local HeatIris / host session began',
    examples: ['session.open', 'cli init workspace'],
  },
  session_end: {
    layer: 'L0',
    description: 'Session closed; may carry duration bucket only',
    examples: ['durationBucket=1-5m', 'session.close'],
  },
  window_focus: {
    layer: 'L0',
    description: 'Window gained focus (no control path)',
    examples: ['focusTargetKind=main', 'window.focus'],
  },
  app_activate: {
    layer: 'L0',
    description: 'Host app / platform became active',
    examples: ['app.activate', 'appId enum activate'],
  },

  // ── L1 fine UI acts (stableIds; no field values) ──────────────────────────
  button_click: {
    layer: 'L1',
    description: 'Button / primary control click by stableId',
    examples: ['controlStableId=publish.submit', 'action=click'],
  },
  menu_open: {
    layer: 'L1',
    description: 'Menu opened (id only; no label free text with user content)',
    examples: ['controlStableId=file.menu', 'action=open'],
  },
  toggle_change: {
    layer: 'L1',
    description: 'Toggle / checkbox flipped (id + on/off; no related field values)',
    examples: ['controlStableId=sync.join', 'action=toggle', 'state=on'],
  },
  tab_switch: {
    layer: 'L1',
    description: 'Tab / segmented control switched by stableId',
    examples: ['controlStableId=editor.tab.preview', 'action=select'],
  },
  ui_click: {
    layer: 'L1',
    description: 'Generic UI click on a stableId surface (alias-friendly)',
    examples: ['surfaceId=toolbar', 'controlStableId=zoom.in'],
  },

  // ── L2 structure / nav (names & paths; no values / body) ──────────────────
  panel_open: {
    layer: 'L2',
    description: 'Panel / drawer / sheet opened by panel id',
    examples: ['panelId=inspector', 'panelId=heat-graph'],
  },
  tool_select: {
    layer: 'L2',
    description: 'Tool selected by name (no tool args)',
    examples: ['toolName=brush', 'toolName=bopm.simulator'],
  },
  field_focus_name: {
    layer: 'L2',
    description: 'Form field focused — field name only, never value',
    examples: ['fieldName=title', 'fieldName=caption'],
  },
  nav_path: {
    layer: 'L2',
    description: 'Navigation path as id sequence (no free-text titles)',
    examples: ['navPath=[home,workspace,graph]', 'route ids only'],
  },
  route_change: {
    layer: 'L2',
    description: 'Client route / view id changed',
    examples: ['routeId=/workspace/:id', 'view=analyze'],
  },
  social_edge: {
    layer: 'L2',
    description: 'Social / friendship structure edge (ids only; no message body)',
    examples: ['from=0 to=1', 'undirected friend link from SNAP facebook_combined'],
  },

  // ── L3 personal content (MAY opt into global sync) ───────────────────────
  message_text: {
    layer: 'L3',
    description: 'Message / comment / caption body text',
    examples: ['comment body', 'dm text', 'post caption'],
  },
  file_content: {
    layer: 'L3',
    description: 'File bytes or extracted document text',
    examples: ['docx body', 'uploaded asset text'],
  },
  ocr_text: {
    layer: 'L3',
    description: 'Screenshot / image OCR full text',
    examples: ['screen OCR paragraph', 'image-to-text dump'],
  },
  pii_entity: {
    layer: 'L3',
    description: 'Named entities: person, phone, address, etc.',
    examples: ['phone NER span', 'street address in doc'],
  },
  dm_thread: {
    layer: 'L3',
    description: 'Private-message thread content or identifiers tied to content',
    examples: ['dm thread body', 'private reply chain'],
  },

  // ── Secret redline (layer L3 for local tagging; neverSync always wins) ───
  password_secret: {
    layer: 'L3',
    description: 'Login password / passphrase plaintext',
    examples: ['password field value', 'passphrase'],
    neverSync: true,
  },
  auth_token: {
    layer: 'L3',
    description: 'Session / refresh / bearer auth token',
    examples: ['Bearer …', 'refresh_token'],
    neverSync: true,
  },
  api_key: {
    layer: 'L3',
    description: 'API key / access key material',
    examples: ['sk-…', 'x-api-key value'],
    neverSync: true,
  },
  auth_cookie: {
    layer: 'L3',
    description: 'Auth / session cookie plaintext',
    examples: ['Set-Cookie session=', 'cookie jar auth'],
    neverSync: true,
  },

  // ── L4 financial (MAY opt into global sync) ──────────────────────────────
  payment_amount: {
    layer: 'L4',
    description: 'Payment / transfer / settlement amount',
    examples: ['amount=128.50 CNY', 'payment.capture total'],
  },
  pricing_input: {
    layer: 'L4',
    description: 'BOPM / pricing / quote model inputs',
    examples: ['strike', 'spot', 'vol surface params'],
  },
  account_fragment: {
    layer: 'L4',
    description: 'Account / card number fragments or payment account ids',
    examples: ['card last4', 'bank account mask'],
  },
  ledger_entry: {
    layer: 'L4',
    description: 'Ledger / revenue / cost / holdings row',
    examples: ['cost center line', 'position qty+symbol'],
  },
}

/**
 * Legacy / dotted kind aliases → canonical EVENT_CATALOG keys.
 * Kept so existing adapters keep correct layers after catalog cutover.
 */
export const EVENT_KIND_ALIASES: Record<string, keyof typeof EVENT_CATALOG | string> = {
  'session.start': 'session_start',
  'session.end': 'session_end',
  'window.focus': 'window_focus',
  'window.blur': 'window_focus',
  'app.activate': 'app_activate',
  'app.deactivate': 'app_activate',
  focus: 'window_focus',
  blur: 'window_focus',
  macro: 'window_switch',
  'ui.click': 'ui_click',
  'menu.open': 'menu_open',
  control: 'ui_click',
  button: 'button_click',
  'nav.path': 'nav_path',
  panel: 'panel_open',
  tool: 'tool_select',
  structure: 'nav_path',
  'social.edge': 'social_edge',
  'social.friend': 'social_edge',
  // DAGE ingest (structure without payload → L2; content → L3)
  publish: 'route_change',
  comment: 'message_text',
  dm: 'dm_thread',
  'content.message': 'message_text',
  asset: 'file_content',
  trend: 'nav_path',
  account_state: 'route_change',
  personal: 'message_text',
  personal_content: 'message_text',
  financial: 'payment_amount',
  payment: 'payment_amount',
  ledger: 'ledger_entry',
  'payment.capture': 'payment_amount',
  // Secret redline aliases
  password: 'password_secret',
  passphrase: 'password_secret',
  token: 'auth_token',
  'auth.token': 'auth_token',
  refresh_token: 'auth_token',
  cookie: 'auth_cookie',
  'auth.cookie': 'auth_cookie',
  session_cookie: 'auth_cookie',
  'api.key': 'api_key',
  apikey: 'api_key',
}

/** Resolve kind string to a catalog key (alias → canonical). */
export function resolveEventKind(kind: string): string {
  const key = (kind || '').trim().toLowerCase()
  return EVENT_KIND_ALIASES[key] ?? key
}

/** Catalog entry for a kind, or undefined if unknown. */
export function lookupEventCatalog(kind: string): EventCatalogEntry | undefined {
  const canonical = resolveEventKind(kind)
  return EVENT_CATALOG[canonical]
}

/**
 * Resolve sync layer for an event kind via EVENT_CATALOG.
 * Unknown kinds default to L2 (structure interim).
 */
export function layerOfEvent(kind: string): SyncLevel {
  return lookupEventCatalog(kind)?.layer ?? 'L2'
}

/**
 * True when kind is a login/auth secret redline (password / token / cookie / api_key).
 * Redline is orthogonal to L3: always strip even if L3 sync is opted in.
 */
export function isSecretRedline(kind: string): boolean {
  const canonical = resolveEventKind(kind)
  if (NEVER_SYNC_KIND_SET.has(canonical)) return true
  const entry = EVENT_CATALOG[canonical]
  return entry?.neverSync === true && NEVER_SYNC_KIND_SET.has(canonical)
}

/**
 * True when the event must never leave the device.
 * Secret redline kinds always; catalog `neverSync` also counts.
 * Ordinary L3/L4 content is NOT never-sync — gated by SyncSettings levels.
 */
export function isNeverSyncEvent(kind: string): boolean {
  if (isSecretRedline(kind)) return true
  const entry = lookupEventCatalog(kind)
  return entry?.neverSync === true
}
