// Relais Cloudflare Pages : https://quiz.revolia.be/mcp → connecteur MCP chez Supabase.
// Seules les adresses listées dans public/_routes.json passent par ici ; le reste du site
// est servi normalement, sans fonction.
const CIBLE = 'https://igwnzxyraxxyaprdkkvu.supabase.co/functions/v1/mcp'
// https://quiz.revolia.be/mcp-administration → connecteur d'administration, réservé à l'administrateur (fonction mcp-administration).
const CIBLE_ADMINISTRATION = `${CIBLE}-administration`
// https://suivi.revolia.be/agenda/<jeton>.ics → planning lu par un agenda (fonction suivi-agenda).
const AGENDA = 'https://igwnzxyraxxyaprdkkvu.supabase.co/functions/v1/suivi-agenda'

export async function onRequest({ request, next }) {
  const url = new URL(request.url)
  if (url.pathname.startsWith('/agenda/')) {
    const jeton = url.pathname.match(/^\/agenda\/([0-9a-f]{64})\.ics$/)?.[1]
    if (!jeton || !['GET', 'HEAD'].includes(request.method)) return new Response('Cette adresse d’agenda n’existe pas.', { status: 404 })
    // Le jeton passe dans un en-tête, pas dans l'adresse : il ne s'écrit pas dans les journaux de Supabase.
    const r = await fetch(AGENDA, { method: request.method, headers: { 'x-agenda-jeton': jeton } })
    return new Response(r.body, { status: r.status, headers: r.headers })
  }
  let suite = null
  let cible = CIBLE
  if (url.pathname === '/mcp-administration' || url.pathname.startsWith('/mcp-administration/')) {
    cible = CIBLE_ADMINISTRATION
    suite = url.pathname.slice('/mcp-administration'.length)
  } else if (url.pathname === '/.well-known/oauth-protected-resource/mcp-administration') {
    cible = CIBLE_ADMINISTRATION
    suite = '/.well-known/oauth-protected-resource'
  } else if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) {
    suite = url.pathname.slice('/mcp'.length)
  } else if (url.pathname.startsWith('/.well-known/oauth-protected-resource')) {
    // Forme « racine » des métadonnées (RFC 9728) : /.well-known/oauth-protected-resource/mcp
    suite = '/.well-known/oauth-protected-resource'
  }
  if (suite === null) return next()

  const entetes = new Headers(request.headers)
  entetes.delete('host')
  entetes.set('x-revolia-proxy', '1')
  const avecCorps = !['GET', 'HEAD'].includes(request.method)
  const reponse = await fetch(cible + suite + url.search, {
    method: request.method,
    headers: entetes,
    body: avecCorps ? request.body : undefined,
    duplex: avecCorps ? 'half' : undefined,
    redirect: 'manual',
  })
  return new Response(reponse.body, { status: reponse.status, statusText: reponse.statusText, headers: reponse.headers })
}
