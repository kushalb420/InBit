import { describe, expect, it } from 'vitest'
import { decide } from './appUpdate'
import { appLink, readAppLink, type Request } from './googleRedirect'

const NOW = 1_000_000
const saved: Request = { state: 'app.s1', nonce: 'n1', at: NOW - 5000, back: '#/friends' }
const token = `x.${btoa(JSON.stringify({ nonce: 'n1' })).replace(/=+$/, '')}.y`
const query = (link: string) => link.slice('intent://auth?'.length, link.indexOf('#Intent'))

describe('Google sign-in for the Android app', () => {
  it('hands the answer to InBit and no other app, dropping what it does not need', () => {
    const link = appLink(`#state=app.s1&id_token=${token}&authuser=0&scope=email`)!
    expect(link).toMatch(/#Intent;scheme=inbit;package=io\.github\.kushalb420\.inbit;end$/)
    expect(query(link)).toBe(`state=app.s1&id_token=${token}`)
  })

  it('leaves the website’s own addresses alone', () => {
    expect(appLink('#/friends')).toBeNull()
    expect(appLink(`#state=s1&id_token=${token}`)).toBeNull()
  })

  it('accepts only the answer to a request this app made', () => {
    const url = `inbit://auth?${query(appLink(`#state=app.s1&id_token=${token}`)!)}`
    expect(readAppLink(url, saved, NOW)).toEqual({ token, back: '#/friends' })
    expect(readAppLink(url, { ...saved, state: 'app.other' }, NOW)).toHaveProperty('error')
    expect(readAppLink(url, null, NOW)).toBeNull()
    expect(readAppLink('inbit://other?state=app.s1', saved, NOW)).toBeNull()
  })
})

describe('app updates', () => {
  const manifest = { build: 20, native: 2, checksum: '' }

  it('takes only a newer build', () => {
    expect(decide(manifest, 19, 2)).toBe('update')
    expect(decide(manifest, 20, 2)).toBe('none')
    expect(decide(manifest, 21, 2)).toBe('none')
    expect(decide(manifest, 0, 2)).toBe('none')
  })

  it('asks for a new APK when the native side is too old', () => {
    expect(decide({ ...manifest, native: 3 }, 19, 2)).toBe('reinstall')
  })
})
