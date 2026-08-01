/**
 * Canonical HeatIris account id: `hi` + lowercase hex of raw Ed25519 pubkey (32 bytes).
 */

export const PUBLIC_KEY_ID_PREFIX = 'hi' as const

const RAW_HEX_RE = /^[0-9a-f]{64}$/

/** Normalize hex (strip optional 0x, lowercase). */
function normalizeHex(hex: string): string {
  let s = hex.trim().toLowerCase()
  if (s.startsWith('0x')) s = s.slice(2)
  return s
}

/**
 * Format raw 32-byte Ed25519 public key hex as canonical account id.
 * Accepts already-prefixed ids (idempotent).
 */
export function formatPublicKeyId(rawHexOrId: string): string {
  const raw = parsePublicKeyId(rawHexOrId)
  return `${PUBLIC_KEY_ID_PREFIX}${raw}`
}

/**
 * Parse account id or raw hex → lowercase 64-char raw pubkey hex.
 * Accepts `hi…`, bare hex, or `0x…` for migration.
 */
export function parsePublicKeyId(id: string): string {
  let s = id.trim().toLowerCase()
  if (s.startsWith(PUBLIC_KEY_ID_PREFIX) && !RAW_HEX_RE.test(s)) {
    s = s.slice(PUBLIC_KEY_ID_PREFIX.length)
  }
  s = normalizeHex(s)
  if (!RAW_HEX_RE.test(s)) {
    throw new Error(
      `invalid HeatIris public key id (expect hi + 64 hex or 64 hex), got length=${s.length}`,
    )
  }
  return s
}

/** True if string looks like a canonical `hi` + 64 hex id. */
export function isPublicKeyId(id: string): boolean {
  try {
    const raw = parsePublicKeyId(id)
    return id.trim().toLowerCase() === `${PUBLIC_KEY_ID_PREFIX}${raw}`
  } catch {
    return false
  }
}
