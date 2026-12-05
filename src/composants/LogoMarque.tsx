// Logo de la marque. Par défaut REVOLia (fichiers dans public/marque) ; sous <HabillageCharte> avec une charte active,
// c'est le logo de la charte (aucune mention REVOLia).
// « clair » : pour fonds foncés (écran présentateur) ; « vif » : pour fonds blancs.
// Un seul logo fourni : posé sur une pastille lisible (blanche sous « clair », couleur du fond de la charte sous « vif »).
import { useCharteCourante } from './HabillageCharte'

// Quand une charte est active, son logo est agrandi : facteur de base (écran projeté / téléphone) × taille_logo/100.
// `zoom` agit sur la mise en page (contrairement à transform) ; la largeur max est exprimée avant zoom (division par le facteur)
// pour que le logo agrandi ne déborde jamais de l'en-tête : 45 vw sur l'écran projeté, 60 % de la largeur sur téléphone.
const FACTEUR_BASE = { clair: 1.6, vif: 1.3 }
const LARGEUR_MAX = { clair: '45vw', vif: '60%' }

const FICHIERS = {
  clair: '/marque/logo-blanc.svg',
  vif: '/marque/logo-vert-vif.svg',
}

export default function LogoMarque({ variante, className = '' }: { variante: 'clair' | 'vif'; className?: string }) {
  const { charte } = useCharteCourante()
  if (!charte) return <img src={FICHIERS[variante]} alt="REVOLia" className={`block w-auto ${className}`} />

  const facteur = FACTEUR_BASE[variante] * ((charte.taille_logo || 100) / 100)
  const reglage = { zoom: facteur, maxWidth: `calc(${LARGEUR_MAX[variante]} / ${facteur})`, objectFit: 'contain' as const }
  const sombre = variante === 'clair'
  const adapte = sombre ? charte.logo_fonce : charte.logo_clair
  const autre = sombre ? charte.logo_clair : charte.logo_fonce
  if (adapte) return <img src={adapte} alt={charte.nom} className={`block w-auto ${className}`} style={reglage} />
  if (autre) {
    // Pastille : blanche pour poser un logo « fond clair » sur l'écran projeté, couleur de fond de la charte pour un logo « fond foncé » sur blanc.
    return (
      <span
        className={`inline-flex items-center rounded-champ px-3 py-1.5 ${sombre ? 'bg-blanc' : 'bg-bleuViolet'}`}
        style={{ lineHeight: 0, zoom: facteur, maxWidth: `calc(${LARGEUR_MAX[variante]} / ${facteur})` }}
      >
        <img src={autre} alt={charte.nom} className={`block w-auto max-w-full ${className}`} style={{ objectFit: 'contain' }} />
      </span>
    )
  }
  return <span className="font-titre text-xl">{charte.nom}</span>
}
