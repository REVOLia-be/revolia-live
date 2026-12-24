// Lien reçu par email pour entrer dans l'espace formateur : /formateur/entrer#jeton=…&suite=…
// (gabarits : supabase/templates/). Fonctions pures, testées par scripts/test-emails-connexion.mjs.
const ESPACE = '/formateur'

export interface LienConnexion {
  jeton: string
  /** Page de l'application à ouvrir une fois connecté. */
  suite: string
}

export function lireLienConnexion(hash: string, origine: string): LienConnexion {
  const contenu = hash.replace(/^#/, '')
  // « suite » est en dernier et contient une adresse entière : tout ce qui suit lui appartient.
  const place = contenu.indexOf('&suite=')
  const debut = place < 0 ? contenu : contenu.slice(0, place)
  const jeton = new URLSearchParams(debut).get('jeton')?.trim() ?? ''
  return { jeton, suite: pageSure(place < 0 ? '' : contenu.slice(place + 7), origine) }
}

// Seulement une page de notre site : un lien trafiqué ne peut pas envoyer la personne ailleurs.
function pageSure(brute: string, origine: string): string {
  try {
    const url = new URL(/^https?:\/\//i.test(brute) ? brute : decodeURIComponent(brute))
    return url.origin === origine ? url.pathname.replace(/^\/+/, '/') + url.search : ESPACE
  } catch {
    return ESPACE
  }
}
