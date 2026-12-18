import { resolveClientAddress } from './client-address.js'

const request = (
  forwardedFor: string | string[] | undefined,
  peer = '10.0.0.9'
) =>
  ({
    headers: { 'x-forwarded-for': forwardedFor },
    socket: { remoteAddress: peer },
  }) as unknown as Parameters<typeof resolveClientAddress>[0]

describe('resolveClientAddress', () => {
  it('uses the socket peer and ignores X-Forwarded-For when no proxy is trusted', () => {
    expect(resolveClientAddress(request('198.51.100.7'), 0)).toBe('10.0.0.9')
  })

  it('uses the entry appended by the nearest proxy', () => {
    expect(resolveClientAddress(request('192.0.2.1, 198.51.100.7'), 1)).toBe(
      '198.51.100.7'
    )
  })

  it('counts hops from the right', () => {
    expect(
      resolveClientAddress(request('192.0.2.1, 198.51.100.7, 203.0.113.5'), 2)
    ).toBe('198.51.100.7')
  })

  it('falls back to the peer when there are fewer entries than hops', () => {
    expect(resolveClientAddress(request('198.51.100.7'), 2)).toBe('10.0.0.9')
    expect(resolveClientAddress(request(undefined), 1)).toBe('10.0.0.9')
  })

  it('falls back to the peer when the entry is not an IP address', () => {
    expect(resolveClientAddress(request('not-an-ip'), 1)).toBe('10.0.0.9')
  })

  it('joins repeated headers', () => {
    expect(
      resolveClientAddress(request(['192.0.2.1', '198.51.100.7']), 1)
    ).toBe('198.51.100.7')
  })
})
