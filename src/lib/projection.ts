// Mode de l'écran projeté : « clair » ou « foncé » (scène encre, défaut REVOLia depuis le 12/12/2026).
// Décision de JF du 08/12/2026 (retour terrain : texte blanc sur vert illisible sur certains projecteurs) :
// l'écran projeté passe sur fond blanc cassé teinté vert, texte bleu violet ; le vert ne porte plus jamais de texte.
// Le mode foncé reste disponible en un clic (salle très sombre). Le choix est mémorisé sur cet ordinateur.
//
// Règle de lisibilité : tout texte projeté a un contraste d'au moins 7:1 (niveau AAA).
// Un projecteur dans une salle éclairée divise ce contraste par deux à trois : 7:1 garde une marge.
// Les couleurs viennent de src/theme.css (variables --projete-*) ; ce fichier calcule celles d'une charte.
import { useSyncExternalStore } from 'react'
import { contraste, estHex, luminance, suggererTeinte, type CouleursCharte } from './charte'

export type ModeProjection = 'clair' | 'fonce'

/** Contraste minimal de tout texte de l'écran projeté (niveau AAA). */
export const CONTRASTE_MIN_PROJETE = 7
/** Contraste minimal d'un élément graphique sans texte (contours, barres) sur le fond projeté. */
export const CONTRASTE_MIN_GRAPHIQUE = 3

const CLE = 'revolia-live:projection'

/** Choix mémorisé sur cet ordinateur (null = jamais choisi : le mode par défaut s'applique). */
function lire(): ModeProjection | null {
  try {
    const v = window.localStorage.getItem(CLE)
    return v === 'fonce' || v === 'clair' ? v : null
  } catch {
    return null
  }
}

let choix: ModeProjection | null = typeof window === 'undefined' ? null : lire()
const abonnes = new Set<() => void>()

// La régie et la projection sont deux fenêtres : un choix fait dans la régie s'applique aussitôt à la projection
// (l'évènement « storage » prévient les autres fenêtres du même ordinateur).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== CLE) return
    choix = lire()
    abonnes.forEach((f) => f())
  })
}

export function changerModeProjection(nouveau: ModeProjection) {
  choix = nouveau
  try {
    window.localStorage.setItem(CLE, nouveau)
  } catch {
    /* navigation privée : le choix vaut pour cette page seulement */
  }
  abonnes.forEach((f) => f())
}

/** Aperçu de l'éditeur : impose un mode pour cette fenêtre seulement (rien n'est mémorisé sur l'ordinateur). */
export function imposerModeProjectionLocal(mode: ModeProjection) {
  choix = mode
  abonnes.forEach((f) => f())
}

/**
 * Mode courant de l'écran projeté (se met à jour quand le formateur clique sur le bouton).
 * Sans choix mémorisé : scène encre pour REVOLia (refonte du 12/12/2026), mode clair pour une charte partenaire
 * (ses couleurs claires sont contrôlées à 7:1 ; son mode foncé n'a pas ce contrôle).
 */
export function useModeProjection(avecCharte = false): ModeProjection {
  const memorise = useSyncExternalStore(
    (f) => {
      abonnes.add(f)
      return () => abonnes.delete(f)
    },
    () => choix,
    () => null,
  )
  return memorise ?? (avecCharte ? 'clair' : 'fonce')
}

// --- Couleurs du mode clair pour une charte -----------------------------------------------------

/** Mélange une couleur avec du blanc (part = proportion de la couleur), comme color-mix en CSS. */
function teinteSurBlanc(hex: string, part: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * part + 255 * (1 - part)).toString(16).padStart(2, '0'))
      .join('')
  )
}

export interface CouleursProjeteesClaires {
  fond: string
  texte: string
  accent: string
  trait: string
}

/**
 * Couleurs du mode clair pour une charte : fond = 5 % de la couleur principale sur blanc (comme REVOLia),
 * texte = la plus foncée de ses couleurs (fond ou foncée), accent = la couleur foncée si elle tient 7:1.
 * Si une couleur ne tient pas le contraste, on la fonce juste assez. Les contours et barres prennent la principale
 * si elle se voit sur le fond (3:1), sinon l'accent.
 */
export function couleursProjeteesClaires(c: CouleursCharte): CouleursProjeteesClaires | null {
  if (!estHex(c.principale) || !estHex(c.foncee) || !estHex(c.fond)) return null
  const fond = teinteSurBlanc(c.principale, 0.05)
  const assurer = (couleur: string) =>
    contraste(couleur, fond) >= CONTRASTE_MIN_PROJETE ? couleur : suggererTeinte(couleur, fond, CONTRASTE_MIN_PROJETE, 'fg') ?? '#131323'
  const plusFoncee = luminance(c.fond) <= luminance(c.foncee) ? c.fond : c.foncee
  const texte = assurer(plusFoncee)
  const accent = contraste(c.foncee, fond) >= CONTRASTE_MIN_PROJETE ? c.foncee : texte
  const trait = contraste(c.principale, fond) >= CONTRASTE_MIN_GRAPHIQUE ? c.principale : accent
  return { fond, texte, accent, trait }
}

/** Variables CSS posées par HabillageCharte (zone projetée) : lues par .ecran-projete en mode clair (theme.css). */
export function variablesProjeteesCharte(c: CouleursCharte): Record<string, string> {
  const v = couleursProjeteesClaires(c)
  if (!v) return {}
  return {
    '--charte-projete-fond': v.fond,
    '--charte-projete-texte': v.texte,
    '--charte-projete-accent': v.accent,
    '--charte-projete-trait': v.trait,
  }
}

// --- Contrôle (console des chartes, et garde-fou pour REVOLia) ---------------------------------

export interface ControleProjection {
  libelle: string
  fg: string
  bg: string
  ratio: number
  min: number
  bon: boolean
}

/** Les paires texte/fond de l'écran projeté en mode clair, avec leur contraste. Toutes doivent être « bon ». */
export function controlesProjectionClaire(c: CouleursCharte): ControleProjection[] {
  const v = couleursProjeteesClaires(c)
  if (!v) return []
  const paires: [string, string, string, number][] = [
    ['Questions et propositions', v.texte, v.fond, CONTRASTE_MIN_PROJETE],
    ['Petits titres, minuteur, pourcentages', v.accent, v.fond, CONTRASTE_MIN_PROJETE],
    ['Lettres A B C, badge « Bonne réponse », boutons', '#ffffff', v.accent, CONTRASTE_MIN_PROJETE],
    ['Contours et barres', v.trait, v.fond, CONTRASTE_MIN_GRAPHIQUE],
  ]
  return paires.map(([libelle, fg, bg, min]) => {
    const ratio = contraste(fg, bg)
    return { libelle, fg, bg, ratio, min, bon: ratio >= min }
  })
}
