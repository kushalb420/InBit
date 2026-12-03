import { describe, expect, it } from 'vitest'
import { authUrl, readReturn, type Request } from './googleRedirect'

const NOW = 1_000_000
const saved: Request = { state: 's1', nonce: 'n1', at: NOW - 5000, back: '#/friends' }
const token = (nonce: string) => `x.${btoa(JSON.stringify({ nonce })).replace(/=+$/, '')}.y`

describe('Google redirect sign-in', () => {
  it('asks Google for a token bound to this request', () => {
    const url = new URL(authUrl(saved, 'https://example.test/InBit/'))
    expect(url.host).toBe('accounts.google.com')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: 'id_token', state: 's1', nonce: 'n1', redirect_uri: 'https://example.test/InBit/' })
  })

  it('ignores ordinary screen addresses', () => {
    expect(readReturn('#/friends', saved, NOW)).toBeNull()
    expect(readReturn('', null, NOW)).toBeNull()
  })

  it('accepts the token that answers our request', () => {
    expect(readReturn(`#state=s1&id_token=${token('n1')}`, saved, NOW)).toEqual({ token: token('n1'), back: '#/friends' })
  })

  it('refuses a token it did not ask for', () => {
    for (const [hash, request] of [
      [`#state=other&id_token=${token('n1')}`, saved],
      [`#state=s1&id_token=${token('other')}`, saved],
      [`#state=s1&id_token=${token('n1')}`, null],
      [`#state=s1&id_token=${token('n1')}`, { ...saved, at: NOW - 11 * 60_000 }],
      ['#state=s1&id_token=garbage', saved],
    ] as const) {
      expect(readReturn(hash, request, NOW)).toHaveProperty('error', expect.stringContaining('could not be matched'))
    }
  })

  it('says nothing when the person cancels', () => {
    expect(readReturn('#state=s1&error=access_denied', saved, NOW)).toEqual({ error: '', back: '#/friends' })
  })
})
