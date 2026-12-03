/**
 * Accounts, friendships and sharing. Every privacy rule is enforced here: data a
 * friend may not see is never sent to them.
 */
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const SESSION_DAYS = 30
const MAX_BODY = 200_000

/** Kept outside the project, so the web server can never hand the file out. */
export const defaultDbPath = () => process.env.INBIT_DB ?? join(homedir(), '.inbit', 'inbit.db')

export function openDb(path = defaultDbPath()) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      salt BLOB NOT NULL, hash BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS friendships (
      requester INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      addressee INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      accepted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (requester, addressee)
    );
    -- What "owner" lets "viewer" see. Gap plans stay private until switched on.
    CREATE TABLE IF NOT EXISTS shares (
      owner INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      viewer INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      timetable INTEGER NOT NULL DEFAULT 1,
      gaps INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (owner, viewer)
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,
      timetable TEXT NOT NULL, gaps TEXT NOT NULL, updated INTEGER NOT NULL
    );
  `)
  return db
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message)
}

const sha = (value) => createHash('sha256').update(value).digest('hex')
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max

/** Keeps only the expected fields, so nothing else a client sends is stored or shared. */
function cleanTimetable(list) {
  if (!Array.isArray(list)) return []
  return list.slice(0, 200).flatMap((c) => {
    const title = text(c?.title, 120)
    if (!title || !whole(c.weekday, 0, 6) || !whole(c.start, 0, 1440) || !whole(c.end, 0, 1440)) return []
    return [{ title, room: text(c.room, 60), weekday: c.weekday, start: c.start, end: c.end }]
  })
}

function cleanGaps(list) {
  if (!Array.isArray(list)) return []
  return list.slice(0, 400).flatMap((g) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(g?.date) || !whole(g.start, 0, 1440) || !whole(g.end, 0, 1440)) return []
    const kind = g.kind === 'task' ? 'task' : 'free'
    return [{ date: g.date, start: g.start, end: g.end, kind, title: kind === 'task' ? text(g.title, 120) : '' }]
  })
}

export function createApi(db = openDb()) {
  const q = (sql) => db.prepare(sql)
  const attempts = new Map()

  /** Slows down password guessing. */
  function throttle(key) {
    const now = Date.now()
    const recent = (attempts.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
    if (recent.length >= 10) fail(429, 'Too many tries. Wait a few minutes, then try again.')
    attempts.set(key, [...recent, now])
  }

  const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name })
  const tokenOf = (req) => /(?:^|;\s*)inbit=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1]

  function currentUser(req) {
    const token = tokenOf(req)
    if (!token) return null
    return (
      q('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?').get(sha(token), Date.now()) ?? null
    )
  }

  function cookie(value, maxAge, req) {
    const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
    return `inbit=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`
  }

  function signIn(user, req, res) {
    const token = randomBytes(32).toString('hex')
    q('DELETE FROM sessions WHERE expires <= ?').run(Date.now())
    q('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)').run(sha(token), user.id, Date.now() + SESSION_DAYS * 86_400_000)
    res.setHeader('Set-Cookie', cookie(token, SESSION_DAYS * 86_400, req))
    return { me: publicUser(user) }
  }

  const link = (a, b) =>
    q('SELECT * FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)').get(a, b, b, a)

  function mustBeFriends(me, other) {
    if (!link(me, other)?.accepted) fail(404, 'You are not friends with this person.')
  }

  const shareFrom = (owner, viewer) => {
    const row = q('SELECT timetable, gaps FROM shares WHERE owner = ? AND viewer = ?').get(owner, viewer)
    return { timetable: !!row?.timetable, gaps: !!row?.gaps }
  }

  function accept(requester, addressee) {
    q('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?').run(requester, addressee)
    const add = q('INSERT OR IGNORE INTO shares (owner, viewer) VALUES (?, ?)')
    add.run(requester, addressee)
    add.run(addressee, requester)
  }

  function friendLists(me) {
    const rows = q(
      `SELECT f.requester, f.accepted, u.id, u.username, u.name, s.updated
       FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.requester = ? THEN f.addressee ELSE f.requester END
       LEFT JOIN snapshots s ON s.user_id = u.id
       WHERE f.requester = ? OR f.addressee = ?
       ORDER BY u.name COLLATE NOCASE`,
    ).all(me, me, me)
    return {
      friends: rows
        .filter((r) => r.accepted)
        .map((r) => ({ ...publicUser(r), updated: r.updated ?? null, iShare: shareFrom(me, r.id), theyShare: shareFrom(r.id, me) })),
      incoming: rows.filter((r) => !r.accepted && r.requester !== me).map(publicUser),
      outgoing: rows.filter((r) => !r.accepted && r.requester === me).map(publicUser),
    }
  }

  function route(req, res, path, body) {
    const method = req.method

    if (method === 'POST' && (path === '/register' || path === '/login')) {
      const username = text(body.username, 30).toLowerCase()
      const password = typeof body.password === 'string' ? body.password.slice(0, 200) : ''
      throttle(`${req.socket.remoteAddress}:${path === '/login' ? username : 'new'}`)

      if (path === '/register') {
        if (!/^[a-z0-9_.]{3,30}$/.test(username)) fail(400, 'Usernames are 3 to 30 letters, numbers, dots or underscores.')
        if (password.length < 8) fail(400, 'Use a password of at least 8 characters.')
        if (q('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'That username is taken. Try another.')
        const salt = randomBytes(16)
        const { lastInsertRowid } = q('INSERT INTO users (username, name, salt, hash) VALUES (?, ?, ?, ?)').run(
          username,
          text(body.name, 40) || username,
          salt,
          scryptSync(password, salt, 64),
        )
        return signIn(q('SELECT * FROM users WHERE id = ?').get(lastInsertRowid), req, res)
      }

      const user = q('SELECT * FROM users WHERE username = ?').get(username)
      // Hash even for unknown names, so timing does not reveal which exist.
      const hash = scryptSync(password, user?.salt ?? 'unknown', 64)
      if (!user || !timingSafeEqual(hash, user.hash)) fail(401, 'That username and password do not match.')
      return signIn(user, req, res)
    }

    const me = currentUser(req)
    if (method === 'GET' && path === '/me') return { me: me ? publicUser(me) : null }
    if (!me) fail(401, 'Sign in to continue.')

    if (method === 'POST' && path === '/logout') {
      q('DELETE FROM sessions WHERE token = ?').run(sha(tokenOf(req)))
      res.setHeader('Set-Cookie', cookie('', 0, req))
      return { me: null }
    }

    if (method === 'PUT' && path === '/snapshot') {
      q(
        `INSERT INTO snapshots (user_id, timetable, gaps, updated) VALUES (?, ?, ?, ?)
         ON CONFLICT (user_id) DO UPDATE SET timetable = excluded.timetable, gaps = excluded.gaps, updated = excluded.updated`,
      ).run(me.id, JSON.stringify(cleanTimetable(body.timetable)), JSON.stringify(cleanGaps(body.gaps)), Date.now())
      return { ok: true }
    }

    if (path === '/friends') {
      if (method === 'GET') return friendLists(me.id)
      if (method === 'POST') {
        const other = q('SELECT * FROM users WHERE username = ?').get(text(body.username, 30).toLowerCase().replace(/^@/, ''))
        if (!other) fail(404, 'No one has that username. Check the spelling.')
        if (other.id === me.id) fail(400, 'That is your own username.')
        const existing = link(me.id, other.id)
        if (existing?.accepted) fail(409, `You are already friends with ${other.name}.`)
        // Asking someone who already asked you counts as saying yes.
        if (existing?.requester === other.id) accept(other.id, me.id)
        else if (!existing) q('INSERT INTO friendships (requester, addressee) VALUES (?, ?)').run(me.id, other.id)
        return friendLists(me.id)
      }
    }

    const match = /^\/friends\/(\d{1,12})(\/accept|\/sharing)?$/.exec(path)
    if (match) {
      const other = Number(match[1])
      const action = match[2]

      if (method === 'POST' && action === '/accept') {
        const pending = link(me.id, other)
        if (!pending || pending.accepted || pending.requester !== other) fail(404, 'That request is no longer there.')
        accept(other, me.id)
        return friendLists(me.id)
      }

      if (method === 'PUT' && action === '/sharing') {
        mustBeFriends(me.id, other)
        if (typeof body.timetable !== 'boolean' || typeof body.gaps !== 'boolean') fail(400, 'Choose what to share.')
        // Only ever changes what the signed-in student shows.
        q('UPDATE shares SET timetable = ?, gaps = ? WHERE owner = ? AND viewer = ?').run(Number(body.timetable), Number(body.gaps), me.id, other)
        return friendLists(me.id)
      }

      if (method === 'DELETE' && !action) {
        q('DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)').run(me.id, other, other, me.id)
        q('DELETE FROM shares WHERE (owner = ? AND viewer = ?) OR (owner = ? AND viewer = ?)').run(me.id, other, other, me.id)
        return friendLists(me.id)
      }

      if (method === 'GET' && !action) {
        mustBeFriends(me.id, other)
        const allowed = shareFrom(other, me.id)
        const user = q('SELECT * FROM users WHERE id = ?').get(other)
        const snapshot = q('SELECT * FROM snapshots WHERE user_id = ?').get(other)
        return {
          ...publicUser(user),
          updated: snapshot?.updated ?? null,
          allowed,
          timetable: allowed.timetable && snapshot ? JSON.parse(snapshot.timetable) : null,
          gaps: allowed.gaps && snapshot ? JSON.parse(snapshot.gaps) : null,
        }
      }
    }

    fail(404, 'Not found.')
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0
      const chunks = []
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_BODY) reject(new HttpError(413, 'That is too much data to share.'))
        else chunks.push(chunk)
      })
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}') ?? {})
        } catch {
          reject(new HttpError(400, 'The request was not readable.'))
        }
      })
      req.on('error', reject)
    })
  }

  /** Handles a request whose path has already had "/api" removed. */
  return async function api(req, res) {
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    try {
      const path = new URL(req.url, 'http://local').pathname
      let body = {}
      if (req.method !== 'GET') {
        // Another website cannot send this header without permission, which blocks forged requests.
        if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'Send JSON.')
        body = await readBody(req)
      }
      res.end(JSON.stringify(route(req, res, path, body)))
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      if (status === 500) console.error(error)
      res.statusCode = status
      res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong on the server. Try again.' : error.message }))
    }
  }
}
