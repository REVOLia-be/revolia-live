import { useEffect, useState } from 'react'
import type { HabillageDonnees } from './charte'
import type { DiapoSession } from './diapos/deroule'
import type { PositionPartagee } from './diapos/useDiaporama'
import type { EtatSession, ParticipantListe } from './session'

// Copie de secours de la projection, gardée dans le navigateur du formateur : si la page est rechargée sans connexion,
// la session et ses slides reviennent où elles en étaient. Dès que le serveur répond, c'est lui qui fait foi.
//
// Contenu privé : effacé à la fin de la session, à la déconnexion, au changement de compte et après 7 jours.
// Rien n'est bloquant : sans stockage (navigation privée…), la projection marche comme avant.

const CACHE = 'revolia-secours'
const PROPRIETAIRE = 'revolia-secours-formateur'
const AGE_MAX_MS = 7 * 24 * 3600 * 1000
/** Temps laissé au serveur avant de montrer la copie. */
const PATIENCE_MS = 3000

export interface CopieDiaporama {
  fichier: string
  diapos: DiapoSession[]
  partagee: PositionPartagee | null
  /** Vrai si le serveur n'a pas encore reçu cette position (coupure pendant les slides). */
  aEnvoyer: boolean
  fermees: number[]
  ateliers: number[]
}
export interface CopieSession {
  etat: EtatSession
  participants: ParticipantListe[]
  decalage: number
  diaporama: CopieDiaporama | null
}

type Nom = 'session' | 'habillage' | 'support'
const adresse = (sessionId: string, nom: Nom) => `/secours/${sessionId}/${nom}`
const DATE = 'x-garde-le'

// Une écriture à la fois : la dernière demandée est toujours la dernière écrite.
let file: Promise<unknown> = Promise.resolve()
function enFile(tache: () => Promise<unknown>): Promise<void> {
  const suite = file.then(tache).then(
    () => {},
    () => {},
  )
  file = suite
  return suite
}

function ecrire(sessionId: string, nom: Nom, contenu: string) {
  return enFile(async () => (await caches.open(CACHE)).put(adresse(sessionId, nom), new Response(contenu, { headers: { [DATE]: String(Date.now()) } })))
}
async function lire(sessionId: string, nom: Nom): Promise<string | null> {
  try {
    const r = await caches.match(adresse(sessionId, nom), { cacheName: CACHE })
    return r && Date.now() - Number(r.headers.get(DATE)) < AGE_MAX_MS ? await r.text() : null
  } catch {
    return null
  }
}

export const garderSession = (sessionId: string, copie: CopieSession) => ecrire(sessionId, 'session', JSON.stringify(copie))
export const garderHabillage = (sessionId: string, h: HabillageDonnees) => ecrire(sessionId, 'habillage', JSON.stringify(h))
export const garderSupport = (sessionId: string, html: string) => ecrire(sessionId, 'support', html)
export const lireSupport = (sessionId: string) => lire(sessionId, 'support')

export function effacerSecours(sessionId: string) {
  return enFile(async () => {
    const cache = await caches.open(CACHE)
    await Promise.all((['session', 'habillage', 'support'] as const).map((n) => cache.delete(adresse(sessionId, n))))
  })
}
export const effacerTousLesSecours = () => enFile(() => caches.delete(CACHE))

/** À l'ouverture de la projection par un formateur reconnu : efface les copies d'un autre compte et les anciennes. */
export function rangerSecours(formateurId: string) {
  return enFile(async () => {
    const avant = localStorage.getItem(PROPRIETAIRE)
    localStorage.setItem(PROPRIETAIRE, formateurId)
    if (avant && avant !== formateurId) return caches.delete(CACHE)
    const cache = await caches.open(CACHE)
    for (const cle of await cache.keys()) {
      const r = await cache.match(cle)
      if (r && Date.now() - Number(r.headers.get(DATE)) >= AGE_MAX_MS) await cache.delete(cle)
    }
  })
}

// Le délai part de l'ouverture de l'écran, une seule fois pour toutes les lectures (charte, session, slides).
const ouvertures = new Map<string, number>()
async function patienter(sessionId: string) {
  let debut = ouvertures.get(sessionId) ?? 0
  if (Date.now() - debut > 30_000) ouvertures.set(sessionId, (debut = Date.now()))
  const reste = debut + PATIENCE_MS - Date.now()
  if (navigator.onLine && reste > 0) await new Promise((ok) => window.setTimeout(ok, reste))
}

async function lireApresPatience<T>(sessionId: string, nom: Nom): Promise<T | null> {
  await patienter(sessionId)
  const texte = await lire(sessionId, nom)
  try {
    return texte ? (JSON.parse(texte) as T) : null
  } catch {
    return null
  }
}

/** La copie, une fois le délai passé. À n'utiliser que si le serveur n'a toujours rien donné. */
export const secoursSession = (sessionId: string) => lireApresPatience<CopieSession>(sessionId, 'session')
export const secoursHabillage = (sessionId: string) => lireApresPatience<HabillageDonnees>(sessionId, 'habillage')

/** Vrai quand le délai est passé et qu'une copie de cette session existe. */
export function useSecoursPret(sessionId: string | undefined): boolean {
  const [pret, setPret] = useState<string | null>(null)
  useEffect(() => {
    if (!sessionId) return
    let actif = true
    void secoursSession(sessionId).then((c) => actif && c && setPret(sessionId))
    return () => {
      actif = false
    }
  }, [sessionId])
  return Boolean(sessionId) && pret === sessionId
}
