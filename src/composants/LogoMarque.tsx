// Logo de la marque. Par défaut REVOLia (fichiers dans public/marque) ; sous <HabillageCharte> avec une charte active,
// c'est le logo de la charte (aucune mention REVOLia).
// « clair » : pour fonds foncés (écran présentateur) ; « vif » : pour fonds blancs.
// Un seul logo fourni : posé sur une pastille lisible (blanche sous « clair », couleur du fond de la charte sous « vif »).
import { useCharteCourante } from './HabillageCharte'

const FICHIERS = {
  clair: '/marque/logo-blanc.svg',
  vif: '/marque/logo-vert-vif.svg',
}

export default function LogoMarque({ variante, className = '' }: { variante: 'clair' | 'vif'; className?: string }) {
  const { charte } = useCharteCourante()
  if (!charte) return <img src={FICHIERS[variante]} alt="REVOLia" className={`block w-auto ${className}`} />

  const sombre = variante === 'clair'
  const adapte = sombre ? charte.logo_fonce : charte.logo_clair
  const autre = sombre ? charte.logo_clair : charte.logo_fonce
  if (adapte) return <img src={adapte} alt={charte.nom} className={`block w-auto ${className}`} />
  if (autre) {
    // Pastille : blanche pour poser un logo « fond clair » sur l'écran projeté, couleur de fond de la charte pour un logo « fond foncé » sur blanc.
    return (
      <span
        className={`inline-flex items-center rounded-champ px-3 py-1.5 ${sombre ? 'bg-blanc' : 'bg-bleuViolet'}`}
        style={{ lineHeight: 0 }}
      >
        <img src={autre} alt={charte.nom} className={`block w-auto ${className}`} />
      </span>
    )
  }
  return <span className="font-titre text-xl">{charte.nom}</span>
}
