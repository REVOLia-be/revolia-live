// Mascotte REVOLia : le caméléon vert choisi par JF (planche de référence, ligne verte).
// Un seul endroit pour la mascotte : remplacer un fichier dans public/mascotte/ suffit à la changer partout
// (mêmes noms, trois largeurs : 160, 320 et 640 px, WebP transparent). Voir public/mascotte/LISEZMOI.md.
//
// ASSETS PROVISOIRES : déclinaisons générées à partir de la planche (fond retiré automatiquement, recadrage commun).
// Elles ne sont pas les fichiers définitifs ; ne pas les présenter comme finaux.
//
// Règles (brief §6) :
// - la mascotte accompagne, elle ne transmet jamais seule un état (toujours un texte à côté) : image décorative, alt vide ;
// - elle n'annonce jamais un résultat avant sa révélation ;
// - une charte partenaire (CEFORA…) n'affiche pas la mascotte REVOLia : le composant ne rend rien sous une charte ;
// - l'animation ne déforme pas le personnage (translation douce seulement, coupée si « moins d'animations »).
import { useCharteCourante } from './HabillageCharte'

export type EtatMascotte =
  | 'neutre'
  | 'bienvenue'
  | 'attente'
  | 'reflexion'
  | 'bravo'
  | 'encouragement'
  | 'clin-oeil'
  | 'celebration'

/** Proportion largeur / hauteur des fichiers (canevas commun à toutes les expressions). */
const RATIO = 1716 / 1387
const LARGEURS = [160, 320, 640] as const

const fichier = (etat: EtatMascotte, l: number) => `/mascotte/mascotte-verte-${etat}-${l}.webp`

export default function Mascotte({
  etat,
  taille,
  className = '',
  anime = false,
  forcer = false,
}: {
  etat: EtatMascotte
  /** Largeur affichée, en pixels (nombre) ou en unité CSS (« 18vh »). */
  taille: number | string
  className?: string
  /** Petite entrée en douceur, jouée une fois (jamais en boucle derrière un texte). */
  anime?: boolean
  /** Afficher même sous une charte partenaire (aperçus de l'éditeur uniquement). */
  forcer?: boolean
}) {
  const { charte } = useCharteCourante()
  if (charte && !forcer) return null
  const largeur = typeof taille === 'number' ? `${taille}px` : taille
  return (
    <img
      src={fichier(etat, 320)}
      srcSet={LARGEURS.map((l) => `${fichier(etat, l)} ${l}w`).join(', ')}
      sizes={largeur}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      data-mascotte={etat}
      className={`pointer-events-none block h-auto max-w-none select-none ${anime ? 'mascotte-entree' : ''} ${className}`}
      style={{ width: largeur, aspectRatio: String(RATIO) }}
    />
  )
}
