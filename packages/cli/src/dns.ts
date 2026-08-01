/**
 * Prefer public DNS when the system resolver cannot resolve public hostnames
 * (common on some Windows home routers: getaddrinfo ENOTFOUND).
 *
 * Set HEATIRIS_DNS=system to keep Node's default resolver order.
 */
import dns from 'node:dns'

let applied = false

const PUBLIC_DNS = ['8.8.8.8', '1.1.1.1'] as const

export function configureDnsFallback(): void {
  if (applied) return
  applied = true

  const mode = (process.env.HEATIRIS_DNS ?? '').trim().toLowerCase()
  if (mode === 'system') return

  const existing = dns.getServers()
  const merged = [
    ...PUBLIC_DNS,
    ...existing.filter((s) => !(PUBLIC_DNS as readonly string[]).includes(s)),
  ]
  dns.setServers(merged)
  console.log(`[heatiris] DNS servers: ${merged.join(', ')}`)
}

/** Append a clear DNS / IP fallback hint when fetch fails with ENOTFOUND. */
export function withDnsFetchHint(message: string, cause?: unknown): string {
  const causeText =
    cause instanceof Error
      ? cause.message
      : cause != null
        ? String(cause)
        : ''
  const blob = `${message} ${causeText}`
  if (!/ENOTFOUND|getaddrinfo|fetch failed/i.test(blob)) return message
  const tip =
    ' DNS lookup failed — try relay URL http://103.126.211.100:7789, set PC DNS to 8.8.8.8, or add hosts; HeatIris prepends public DNS unless HEATIRIS_DNS=system.'
  if (message.includes('DNS lookup failed')) return message
  return `${message}${causeText && !message.includes(causeText) ? ` (${causeText})` : ''}.${tip}`
}
