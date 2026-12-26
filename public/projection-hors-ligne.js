// Projection rechargée sans connexion (docs/SPEC-SLIDES.md).
// Actif seulement sur les adresses /presenter/… : ni les participants, ni l'éditeur, ni les connecteurs ne passent par ici.
// Ce fichier ne garde rien : la page dépose elle-même ses fichiers dans « revolia-page » (src/lib/pageHorsLigne.ts).
const CACHE = 'revolia-page'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return // Supabase : jamais intercepté
  if (e.request.mode === 'navigate') {
    if (url.pathname.startsWith('/presenter/')) e.respondWith(page(e.request))
  } else if (/^\/(assets|fonts|marque|mascotte)\//.test(url.pathname)) e.respondWith(fichier(e.request, url))
})

const garde = async (adresse) => (await caches.open(CACHE)).match(adresse)

// Le réseau d'abord ; la copie s'il ne répond pas en 4 secondes ou si le site est en panne.
async function page(requete) {
  const reseau = fetch(requete).then((r) => {
    if (r.status >= 500) throw new Error('site en panne')
    return r
  })
  const attente = new Promise((_, non) => setTimeout(() => non(new Error('trop long')), 4000))
  try {
    return await Promise.race([reseau, attente])
  } catch {
    return (await garde('/')) ?? reseau
  }
}

// /assets : le nom change à chaque version, la copie est donc toujours la bonne. Le reste : le réseau d'abord.
async function fichier(requete, url) {
  if (url.pathname.startsWith('/assets/')) return (await garde(url.pathname)) ?? fetch(requete)
  try {
    return await fetch(requete)
  } catch (e) {
    const copie = await garde(url.pathname)
    if (copie) return copie
    throw e
  }
}
