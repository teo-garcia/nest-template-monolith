import { isIP } from 'node:net'

import type { Request } from 'express'

/**
 * Resolve the client address used as the rate-limit key.
 *
 * With 0 hops the socket peer is the client and X-Forwarded-For is ignored.
 * With N hops the Nth entry from the right is used (1 = the entry appended by
 * the nearest trusted proxy). Missing or malformed entries fall back to the
 * peer address, so a spoofed header can never choose its own key.
 */
export const resolveClientAddress = (
  request: { headers: Request['headers']; socket?: { remoteAddress?: string } },
  trustProxyHops: number
): string => {
  const peer = request.socket?.remoteAddress ?? 'unknown'
  if (trustProxyHops < 1) {
    return peer
  }

  const header = request.headers['x-forwarded-for']
  const entries = (Array.isArray(header) ? header.join(',') : (header ?? ''))
    .split(',')
    .map((entry) => entry.trim())
  const candidate = entries[entries.length - trustProxyHops]

  return candidate && isIP(candidate) ? candidate : peer
}
