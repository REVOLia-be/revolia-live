// Logo de la marque. Par défaut REVOLia (fichiers dans public/marque) ; sous <HabillageCharte> avec une charte active,
// c'est le logo de la charte (aucune mention REVOLia).
// « clair » : pour fonds foncés (écran projeté en mode foncé) ; « vif » : pour fonds blancs (téléphone, écran projeté en mode clair).
// `cadre` règle la taille d'un logo de charte : « projete » (écran projeté) ou « telephone » ; par défaut, déduit de la variante.
// Un seul logo fourni : posé sur une pastille lisible (blanche sous « clair », couleur du fond de la charte sous « vif »).
import { useCharteCourante } from './HabillageCharte'

// Quand une charte est active, son logo est agrandi : facteur de base (écran projeté / téléphone) × taille_logo/100.
// `zoom` agit sur la mise en page (contrairement à transform) ; la largeur max est exprimée avant zoom (division par le facteur)
// pour que le logo agrandi ne déborde jamais de l'en-tête : 45 vw sur l'écran projeté, 60 % de la largeur sur téléphone.
export type CadreLogo = 'projete' | 'telephone'
const FACTEUR_BASE = { projete: 1.6, telephone: 1.3 }
const LARGEUR_MAX = { projete: '45vw', telephone: '60%' }

const FICHIERS = {
  clair: '/marque/logo-blanc.svg',
  vif: '/marque/logo-vert-vif.svg',
}

export default function LogoMarque({
  variante,
  cadre = variante === 'clair' ? 'projete' : 'telephone',
  className = '',
}: {
  variante: 'clair' | 'vif'
  cadre?: CadreLogo
  className?: string
}) {
  const { charte } = useCharteCourante()
  if (!charte) return <img src={FICHIERS[variante]} alt="REVOLia" className={`block w-auto ${className}`} />

  const facteur = FACTEUR_BASE[cadre] * ((charte.taille_logo || 100) / 100)
  const reglage = { zoom: facteur, maxWidth: `calc(${LARGEUR_MAX[cadre]} / ${facteur})`, objectFit: 'contain' as const }
  const sombre = variante === 'clair'
  const adapte = sombre ? charte.logo_fonce : charte.logo_clair
  const autre = sombre ? charte.logo_clair : charte.logo_fonce
  if (adapte) return <img src={adapte} alt={charte.nom} className={`block w-auto ${className}`} style={reglage} />
  if (autre) {
    // Pastille : blanche pour poser un logo « fond clair » sur l'écran projeté, couleur de fond de la charte pour un logo « fond foncé » sur blanc.
    return (
      <span
        className={`inline-flex items-center rounded-champ px-3 py-1.5 ${sombre ? 'bg-blanc' : 'bg-bleuViolet'}`}
        style={{ lineHeight: 0, zoom: facteur, maxWidth: `calc(${LARGEUR_MAX[cadre]} / ${facteur})` }}
      >
        <img src={autre} alt={charte.nom} className={`block w-auto max-w-full ${className}`} style={{ objectFit: 'contain' }} />
      </span>
    )
  }
  return <span className="font-titre text-xl">{charte.nom}</span>
}
