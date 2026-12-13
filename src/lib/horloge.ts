import { useEffect, useState } from 'react'

// Le serveur envoie des dates avec 6 chiffres après la seconde ; certains navigateurs n'en acceptent que 3.
export function lireDate(texte: string): number {
  return Date.parse(texte.replace(/(\.\d{3})\d+/, '$1'))
}

// Secondes restantes avant `fin`, selon l'horloge du SERVEUR (heure du téléphone + décalage mesuré).
// Renvoie null s'il n'y a pas de fin. Se met à jour 4 fois par seconde.
// Aperçu de l'éditeur (fenêtre isolée /formateur/apercu) : l'horloge est figée, aucun compte à rebours ne tourne.
let horlogeFigee: number | null = null
export function figerHorloge(instant: number) {
  horlogeFigee = instant
}
const maintenantMs = () => horlogeFigee ?? Date.now()

export function useSecondesRestantes(fin: string | null | undefined, decalage: number): number | null {
  const [, rafraichir] = useState(0)
  useEffect(() => {
    if (!fin || horlogeFigee !== null) return
    const minuteur = window.setInterval(() => rafraichir((n) => n + 1), 250)
    return () => window.clearInterval(minuteur)
  }, [fin])

  if (!fin) return null
  return Math.max(0, Math.ceil((lireDate(fin) - (maintenantMs() + decalage)) / 1000))
}

// --- Horloge ronde (calculs d'affichage, sans état : testés par scripts/test-horloge.mjs) ---------------

/**
 * Durée réelle de la question, en secondes : écart entre l'ouverture et la fin des réponses fixées par le serveur
 * (c'est ce temps-là que l'arc représente) ; à défaut, la durée réglée dans le quiz. Toujours ≥ 1.
 */
export function dureeEffective(q: { duree_secondes?: number | null; ouverte_le?: string | null; fin_reponses_le?: string | null }): number {
  if (q.ouverte_le && q.fin_reponses_le) {
    const ecart = Math.round((lireDate(q.fin_reponses_le) - lireDate(q.ouverte_le)) / 1000)
    if (Number.isFinite(ecart) && ecart > 0) return ecart
  }
  return Math.max(1, Math.round(q.duree_secondes ?? 0) || 1)
}

/** Part du temps qui reste (0 à 1), bornée : jamais d'arc négatif ni plus grand que le cadran. */
export function partRestante(secondes: number | null, duree: number): number {
  if (secondes === null || !Number.isFinite(secondes) || !(duree > 0)) return 0
  return Math.min(1, Math.max(0, secondes / duree))
}

/** Texte au centre du cadran : « 24 » sous 100 secondes, « 1:45 » au-delà (l'unité « s » n'est ajoutée qu'au premier). */
export function texteHorloge(secondes: number): { valeur: string; unite: string | null } {
  const s = Math.max(0, Math.floor(secondes))
  if (s < 100) return { valeur: String(s), unite: 's' }
  return { valeur: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, unite: null }
}

/** Dernières secondes : alerte discrète (5 s, ou 3 s pour une question très courte). Jamais à zéro. */
export function dernieresSecondes(secondes: number | null, duree: number): boolean {
  if (secondes === null || secondes <= 0) return false
  return secondes <= (duree >= 15 ? 5 : 3)
}
