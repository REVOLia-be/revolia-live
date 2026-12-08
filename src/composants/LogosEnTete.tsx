// En-tête des écrans de salle : logo REVOLia seul (rendu habituel) ou « REVOLia × logo de l'organisateur ».
// Contrat : docs/SPEC-LOGO-ORGANISATEUR.md.
//
//   <LogosEnTete variante="vif" className="h-6" />   (même réglages que <LogoMarque>)
//
// Le logo de l'organisateur n'apparaît que sans charte (la charte REVOLia est la charte par défaut) : sans organisateur,
// ou avec une charte, ce composant rend EXACTEMENT <LogoMarque> (aucune différence de mise en page).
// L'organisateur vient de HabillageSession (même cache que la charte), exposé par <FournisseurOrganisateur>.
//
// Hauteurs : la classe `h-…` de `className` donne la hauteur du logo REVOLia ; le logo de l'organisateur (et la croix, à 70 %)
// reprend cette même classe, puis `zoom` applique la taille choisie (taille/100). Comme dans LogoMarque, la largeur maximale
// est exprimée avant zoom (division par le facteur) pour que le logo agrandi ne déborde jamais.
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useCharteCourante } from './HabillageCharte'
import LogoMarque, { type CadreLogo } from './LogoMarque'
import type { OrganisateurSession } from '../lib/charte'

const Contexte = createContext<OrganisateurSession | null>(null)

/** Branche le logo de l'organisateur sur un sous-arbre (HabillageSession, aperçu de l'éditeur). */
export function FournisseurOrganisateur({ organisateur, children }: { organisateur: OrganisateurSession | null; children: ReactNode }) {
  return <Contexte.Provider value={organisateur}>{children}</Contexte.Provider>
}

/** Logo de l'organisateur de la session courante (null = aucun). */
export function useOrganisateurCourant(): OrganisateurSession | null {
  return useContext(Contexte)
}

// Largeur maximale du logo de l'organisateur (avant zoom) : écran projeté / téléphone.
const LARGEUR_MAX = { projete: '35vw', telephone: 'min(55vw, 14rem)' }

/** Seules les classes de hauteur (`h-6`, `h-[10vh]`, `md:h-11`…) sont reprises pour le logo de l'organisateur. */
const classesHauteur = (className: string) =>
  className
    .split(/\s+/)
    .filter((c) => /^([a-z0-9-]+:)*h-/.test(c))
    .join(' ')

export default function LogosEnTete({
  variante,
  cadre = variante === 'clair' ? 'projete' : 'telephone',
  className = '',
}: {
  variante: 'clair' | 'vif'
  cadre?: CadreLogo
  className?: string
}) {
  const { charte } = useCharteCourante()
  const organisateur = useOrganisateurCourant()
  const [casse, setCasse] = useState<string | null>(null)

  const sombre = variante === 'clair'
  const adapte = organisateur ? (sombre ? organisateur.logo_fonce : organisateur.logo_clair) : null
  const source = adapte ?? organisateur?.logo_clair ?? null
  if (charte || !organisateur || !source || casse === source) return <LogoMarque variante={variante} cadre={cadre} className={className} />

  const facteur = Math.max(0.75, Math.min(2.5, (organisateur.taille || 100) / 100))
  const h = classesHauteur(className)
  const zoom = { zoom: facteur, maxWidth: `calc(${LARGEUR_MAX[cadre]} / ${facteur})` }
  // Écran projeté sans version « fond foncé » : le logo clair est posé sur une pastille blanche.
  const pastille = sombre && !adapte
  const image = (
    <img
      src={source}
      alt="Logo de l’organisateur"
      className="block h-full w-auto max-w-full"
      style={{ objectFit: 'contain' }}
      onError={() => setCasse(source)}
    />
  )

  return (
    <span className="inline-flex max-w-full items-center">
      <span className="flex shrink-0 items-center">
        <LogoMarque variante={variante} cadre={cadre} className={className} />
      </span>
      <span aria-hidden className={`flex shrink-0 items-center opacity-60 ${h}`} style={{ zoom: 0.7 }}>
        <svg viewBox="-3 0 16 10" className="block h-full" style={{ aspectRatio: '16 / 10' }} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
          <path d="M2.5 2.5l5 5M7.5 2.5l-5 5" />
        </svg>
      </span>
      {pastille ? (
        <span
          className={`flex min-w-0 items-center rounded-champ bg-blanc ${h}`}
          style={{ ...zoom, padding: 'max(0.15rem, 0.4vh) max(0.4rem, 1vh)' }}
        >
          {image}
        </span>
      ) : (
        <span className={`flex min-w-0 items-center ${h}`} style={zoom}>
          {image}
        </span>
      )}
    </span>
  )
}
