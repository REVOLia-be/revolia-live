// Garde sur l'ordinateur les fichiers de la projection (page, styles, polices, logos), pour qu'elle se recharge sans connexion.
// public/projection-hors-ligne.js les ressort. Aucune donnée de session ici : voir secours.ts.

const CACHE = 'revolia-page'
let fait = false

export async function garderPage(): Promise<void> {
  if (fait || !import.meta.env.PROD || !('serviceWorker' in navigator) || !('caches' in window)) return
  fait = true
  try {
    await navigator.serviceWorker.register('/projection-hors-ligne.js', { scope: '/presenter/' })
    const cache = await caches.open(CACHE)
    const html = await telecharger('/')
    const adresses = new Set(cheminsDans(await html.clone().text()))
    for (const e of performance.getEntriesByType('resource')) {
      const url = new URL(e.name)
      if (url.origin === location.origin && /^\/(fonts|marque|mascotte)\//.test(url.pathname)) adresses.add(url.pathname)
    }
    const garder = async (chemin: string) => {
      const connu = chemin.startsWith('/assets/') ? await cache.match(chemin) : undefined
      const reponse = connu ?? (await telecharger(chemin))
      if (!connu) await cache.put(chemin, reponse.clone())
      return reponse
    }
    // Les polices ne sont citées que dans les feuilles de style.
    for (const css of [...adresses].filter((a) => a.endsWith('.css'))) cheminsDans(await (await garder(css)).text()).forEach((a) => adresses.add(a))
    await Promise.all([...adresses].map(garder))
    await cache.put('/', html) // en dernier : la page gardée a toujours tous ses fichiers
    for (const r of await cache.keys()) {
      const chemin = new URL(r.url).pathname
      if (chemin !== '/' && !adresses.has(chemin)) await cache.delete(r) // versions précédentes
    }
  } catch {
    fait = false // connexion faible ou navigation privée : prochain essai à la prochaine ouverture
  }
}

const cheminsDans = (texte: string) => texte.match(/\/(?:assets|fonts|marque|mascotte)\/[\w./-]+\.\w+/g) ?? []

async function telecharger(chemin: string): Promise<Response> {
  const r = await fetch(chemin)
  // Un fichier disparu est remplacé par la page d'accueil du site : ne pas le garder sous son nom.
  const estPage = r.headers.get('content-type')?.includes('text/html') ?? false
  if (!r.ok || estPage !== (chemin === '/')) throw new Error('fichier absent')
  return r
}
