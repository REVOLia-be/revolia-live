import { useEffect, useRef } from 'react'
import type { PositionPartagee } from './diapos/useDiaporama'

// Petit canal entre la régie et la projection ouvertes sur LE MÊME ordinateur (même navigateur).
//
// Depuis le 16/12/2026, la projection pilote aussi (mode « un seul écran ») : ces réglages vont donc dans les deux sens.
// Il ne transporte QUE des réglages d'affichage qui vivaient déjà dans la page de l'écran projeté
// (écran noir, page du mur de réponses, section du bilan) et des signes de vie. Il ne transporte
// jamais l'état de la session : celui-ci vient toujours du serveur (etat_session + temps réel),
// pour la régie comme pour la projection et les téléphones.
//
// Sans ce canal (navigateur ancien, régie sur un autre ordinateur), la session fonctionne normalement :
// seuls ces réglages d'affichage ne suivent pas.

export type MessageProjection =
  /** Régie → projection : réglages d'affichage du moment. */
  | { type: 'affichage'; noir: boolean; bilan: number | null }
  /** Régie → projection : faire défiler le mur de réponses. */
  | { type: 'mur-page'; sens: 1 | -1 }
  /** Projection → régie : une projection (ou l'aperçu) vient de s'ouvrir, elle demande les réglages. */
  | { type: 'demande' }
  /** Projection → régie : nombre de pages du mur de réponses (1 = tout tient). */
  | { type: 'mur'; pages: number; page: number }
  /** Projection → régie : écran noir basculé depuis la projection (touche B). */
  | { type: 'noir'; actif: boolean }
  /** Projection → régie : section du bilan choisie depuis la projection (barre de commandes ou télécommande). */
  | { type: 'bilan'; indice: number | null }
  /** Régie → projection : la question va s'ouvrir, jouer le décompte 3, 2, 1. */
  | { type: 'decompte' }
  /** Projection → régie : une révélation est en cours (« Suivant » la termine d'abord). */
  | { type: 'animation'; enCours: boolean }
  /** Régie → projection : terminer l'animation en cours. */
  | { type: 'passer' }
  /** Slide montrée (dans les deux sens) : l'autre fenêtre suit sans attendre le serveur. */
  | ({ type: 'diapo' } & PositionPartagee)
  /** Grand QR code par-dessus une slide (dans les deux sens). */
  | { type: 'qr'; actif: boolean }
  /** Signes de vie (toutes les 4 s). `vivante` : les animations de la projection sont actives. */
  | { type: 'projection-active'; vivante?: boolean }
  | { type: 'projection-fermee' }
  | { type: 'regie-active' }

export interface Envoi {
  envoyer: (m: MessageProjection) => void
}

/** Ouvre le canal de la session ; `surMessage` reçoit les messages des AUTRES fenêtres. */
export function useCanalProjection(sessionId: string, surMessage: (m: MessageProjection) => void): Envoi {
  const canal = useRef<BroadcastChannel | null>(null)
  const rappel = useRef(surMessage)
  rappel.current = surMessage

  useEffect(() => {
    if (!sessionId || typeof BroadcastChannel === 'undefined') return
    const c = new BroadcastChannel(`revolia-live:projection:${sessionId}`)
    c.onmessage = (e: MessageEvent<MessageProjection>) => {
      if (e.data && typeof e.data === 'object' && 'type' in e.data) rappel.current(e.data)
    }
    canal.current = c
    return () => {
      canal.current = null
      c.close()
    }
  }, [sessionId])

  const envoi = useRef<Envoi>({
    envoyer: (m) => {
      try {
        canal.current?.postMessage(m)
      } catch {
        /* fenêtre en cours de fermeture : sans importance */
      }
    },
  })
  return envoi.current
}
