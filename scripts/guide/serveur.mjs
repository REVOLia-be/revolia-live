// Faux Supabase local pour les captures du guide : connexion minimale, relais vers PostgREST, et temps réel minimal
// (chaque écriture réveille tous les abonnés, qui rappellent etat_session). Aucun lien avec la vraie base.
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocketServer } from 'ws'
import jwt from 'jsonwebtoken'
import pg from 'pg'

const SECRET = 'secret-du-banc-de-demonstration-revolia-live-32c'
const db = new pg.Pool({ host: '127.0.0.1', database: 'revolia_guide', user: 'postgres', password: 'banc' })
const LECTURES = new Set(['etat_session', 'infos_session', 'resultats_question', 'suivi_atelier', 'export_session'])

function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24
  const claims = { sub: user.id, role: 'authenticated', aud: 'authenticated', exp, email: user.email ?? '', is_anonymous: !!user.is_anonymous }
  return {
    access_token: jwt.sign(claims, SECRET), token_type: 'bearer', expires_in: 3600 * 24, expires_at: exp,
    refresh_token: 'r-' + user.id,
    user: { id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email ?? '', is_anonymous: !!user.is_anonymous,
            app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
  }
}
async function utilisateur(id) {
  const r = await db.query('select id, email, is_anonymous from auth.users where id = $1', [id])
  return r.rows[0]
}
const cors = {
  'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS,HEAD',
  'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range, content-profile, x-total-count',
}
function json(res, code, corps) {
  res.writeHead(code, { ...cors, 'content-type': 'application/json' })
  res.end(corps === undefined ? '' : JSON.stringify(corps))
}
const lire = (req) => new Promise((ok) => { const b = []; req.on('data', (c) => b.push(c)); req.on('end', () => ok(Buffer.concat(b))) })

const serveur = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
    const url = new URL(req.url, 'http://x')
    if (url.pathname === '/auth/v1/signup') {
      const id = randomUUID()
      await db.query('insert into auth.users (id, email, is_anonymous) values ($1, null, true)', [id])
      return json(res, 200, session({ id, is_anonymous: true }))
    }
    if (url.pathname === '/auth/v1/token') {
      const corps = JSON.parse((await lire(req)).toString() || '{}')
      const u = await utilisateur(String(corps.refresh_token ?? '').slice(2))
      return u ? json(res, 200, session(u)) : json(res, 400, { error: 'invalid_grant' })
    }
    if (url.pathname === '/auth/v1/user') {
      const t = (req.headers.authorization ?? '').replace('Bearer ', '')
      const u = await utilisateur(jwt.verify(t, SECRET).sub)
      return json(res, 200, session(u).user)
    }
    if (url.pathname === '/auth/v1/logout') { res.writeHead(204, cors); return res.end() }
    if (url.pathname === '/demo/session') return json(res, 200, session(await utilisateur(url.searchParams.get('id'))))
    if (url.pathname === '/demo/reveil') { reveiller(); return json(res, 200, { ok: true }) }
    if (url.pathname.startsWith('/rest/v1/')) {
      const corps = await lire(req)
      const entetes = { ...req.headers }; delete entetes.host
      const cible = http.request({ host: '127.0.0.1', port: 3000, path: req.url.slice('/rest/v1'.length), method: req.method, headers: entetes }, (r) => {
        res.writeHead(r.statusCode, { ...r.headers, ...cors })
        r.pipe(res)
        const fn = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)/)?.[1]
        if (fn && !LECTURES.has(fn) && r.statusCode < 300) r.on('end', () => setTimeout(reveiller, 30))
      })
      cible.end(corps)
      return
    }
    json(res, 404, { message: 'inconnu ' + url.pathname })
  } catch (e) { json(res, 500, { message: String(e) }) }
})

// --- Temps réel minimal (protocole Phoenix, vsn 1.0.0 et 2.0.0) ---
const canaux = new Set() // { ws, topic, joinRef, ids, v2 }
let prochainId = 1
function envoyer(ws, v2, joinRef, ref, topic, event, payload) {
  ws.send(JSON.stringify(v2 ? [joinRef, ref, topic, event, payload] : { join_ref: joinRef, ref, topic, event, payload }))
}
function reveiller() {
  for (const c of canaux) {
    if (c.ws.readyState !== 1 || c.bindings.length === 0) continue
    for (const b of c.bindings) {
      envoyer(c.ws, c.v2, null, null, c.topic, 'postgres_changes', {
        ids: [b.id], data: { schema: b.schema, table: b.table, commit_timestamp: new Date().toISOString(), type: b.event === '*' ? 'UPDATE' : b.event, record: {}, old_record: {}, columns: [], errors: null },
      })
    }
  }
}
const wss = new WebSocketServer({ noServer: true })
serveur.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/realtime/v1/websocket')) return socket.destroy()
  const v2 = new URL(req.url, 'http://x').searchParams.get('vsn') === '2.0.0'
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.on('message', (brut) => {
      let m
      try { m = JSON.parse(brut.toString()) } catch { return }
      const [joinRef, ref, topic, event, payload] = Array.isArray(m) ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload]
      if (event === 'phx_join') {
        const bindings = (payload?.config?.postgres_changes ?? []).map((b) => ({ ...b, id: prochainId++ }))
        canaux.add({ ws, topic, joinRef, bindings, v2 })
        envoyer(ws, v2, joinRef, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: bindings } })
      } else if (event === 'phx_leave') {
        for (const c of canaux) if (c.ws === ws && c.topic === topic) canaux.delete(c)
        envoyer(ws, v2, joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} })
      } else {
        envoyer(ws, v2, joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} })
      }
    })
    ws.on('close', () => { for (const c of canaux) if (c.ws === ws) canaux.delete(c) })
  })
})
serveur.listen(54321, () => console.log('faux supabase sur :54321'))
