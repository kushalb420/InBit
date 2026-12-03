import { createServer } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApi, openDb } from './api.mjs'

let server
let base

beforeAll(async () => {
  const api = createApi(openDb(':memory:'))
  server = createServer((req, res) => api(req, res))
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${server.address().port}`
})
afterAll(() => server.close())

/** A browser stand-in that remembers its own session cookie. */
function client() {
  let cookie = ''
  return async (method, path, body) => {
    const response = await fetch(base + path, {
      method,
      headers: { cookie, ...(method === 'GET' ? {} : { 'content-type': 'application/json' }) },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    })
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return { status: response.status, ...(await response.json()) }
  }
}

// Throwaway values for the in-memory database used only by these tests.
const PASSWORD = 'test-only-password'

const snapshot = {
  timetable: [{ title: 'Ceramic Glazing', room: 'SJT106', weekday: 0, start: 840, end: 890, secret: 'x' }],
  gaps: [{ date: '2026-12-03', start: 960, end: 1020, kind: 'task', title: 'Private study' }],
}

describe('friends and sharing', () => {
  const asha = client()
  const ben = client()
  const cara = client()
  const ids = {}

  beforeAll(async () => {
    for (const [name, who] of [['asha', asha], ['ben', ben], ['cara', cara]]) {
      ids[name] = (await who('POST', '/register', { username: name, name, password: PASSWORD })).me.id
    }
    await asha('PUT', '/snapshot', snapshot)
    for (const [name, who] of [['ben', ben], ['cara', cara]]) {
      await asha('POST', '/friends', { username: name })
      await who('POST', `/friends/${ids.asha}/accept`)
    }
  })

  it('shows the timetable but keeps gap plans private by default', async () => {
    const seen = await ben('GET', `/friends/${ids.asha}`)
    expect(seen.timetable).toEqual([{ title: 'Ceramic Glazing', room: 'SJT106', weekday: 0, start: 840, end: 890 }])
    expect(seen.gaps).toBeNull()
    expect(JSON.stringify(seen)).not.toContain('Private study')
  })

  it('shows gap plans to one friend and not another', async () => {
    await asha('PUT', `/friends/${ids.ben}/sharing`, { timetable: true, gaps: true })
    expect((await ben('GET', `/friends/${ids.asha}`)).gaps).toEqual(snapshot.gaps)
    expect((await cara('GET', `/friends/${ids.asha}`)).gaps).toBeNull()
  })

  it('takes access away again at once', async () => {
    await asha('PUT', `/friends/${ids.ben}/sharing`, { timetable: false, gaps: false })
    const seen = await ben('GET', `/friends/${ids.asha}`)
    expect([seen.timetable, seen.gaps]).toEqual([null, null])
  })

  it('does not let a friend grant themselves access', async () => {
    // This changes only what Cara shows Asha.
    await cara('PUT', `/friends/${ids.asha}/sharing`, { timetable: true, gaps: true })
    expect((await cara('GET', `/friends/${ids.asha}`)).gaps).toBeNull()
  })

  it('shows nothing to strangers, pending requests or signed-out visitors', async () => {
    const dev = client()
    await dev('POST', '/register', { username: 'devi', password: PASSWORD })
    expect((await dev('GET', `/friends/${ids.asha}`)).status).toBe(404)
    await dev('POST', '/friends', { username: 'asha' })
    expect((await dev('GET', `/friends/${ids.asha}`)).status).toBe(404)
    expect((await dev('POST', `/friends/${ids.asha}/accept`)).status).toBe(404)
    expect((await client()('GET', `/friends/${ids.asha}`)).status).toBe(401)
  })

  it('removes all access when a friendship ends', async () => {
    await asha('DELETE', `/friends/${ids.cara}`)
    expect((await cara('GET', `/friends/${ids.asha}`)).status).toBe(404)
  })

  it('rejects wrong passwords, weak passwords and non-JSON writes', async () => {
    expect((await client()('POST', '/login', { username: 'asha', password: 'wrong-password' })).status).toBe(401)
    expect((await client()('POST', '/register', { username: 'eve', password: 'short' })).status).toBe(400)
    const forged = await fetch(`${base}/logout`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })
    expect(forged.status).toBe(415)
  })

  it('ends the session on sign out', async () => {
    await ben('POST', '/logout')
    expect((await ben('GET', '/friends')).status).toBe(401)
    expect((await ben('POST', '/login', { username: 'ben', password: PASSWORD })).me.username).toBe('ben')
  })
})
