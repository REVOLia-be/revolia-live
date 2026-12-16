import type { ReactNode } from 'react'
import LogosEnTete from './LogosEnTete'
import { useModeProjection } from '../lib/projection'
import { useCharteCourante } from './HabillageCharte'

// Écran projeté : plein écran, très grande typographie lisible à 10 m.
// Deux modes (src/lib/projection.ts) : « encre » (fond encre, texte blanc) par défaut pour REVOLia,
// « clair » (fond clair, texte foncé ≥ 7:1) par défaut quand une charte partenaire est appliquée.
// Le choix fait dans la régie (« Écran clair / Écran foncé ») est mémorisé sur cet ordinateur et l'emporte sur le défaut.
// Toutes les couleurs viennent des variables --projete-* de theme.css (couleurs Tailwind « p… »).
// `haut` : bandeau fixe en haut (jauge de la salle).
// `plein` : écran en zones fixes (la page ne défile jamais, chaque zone se partage la hauteur).
// Utilisé par tous les écrans de la séance. `bas` : barre de commandes discrète de la projection (src/pages/Projection.tsx),
// posée dans la scène pour recevoir les mêmes couleurs projetées.
// La taille du texte suit la plus petite des deux dimensions (largeur ou hauteur) pour que tout tienne à 1366×768 comme à 1920×1080.
export default function MiseEnPagePresentateur({
  children,
  haut,
  bas,
  plein = false,
}: {
  children: ReactNode
  haut?: ReactNode
  bas?: ReactNode
  plein?: boolean
}) {
  const { charte } = useCharteCourante()
  const mode = useModeProjection(!!charte)
  return (
    <div
      data-projection={mode}
      className={`ecran-projete flex w-screen flex-col bg-pFond text-pTexte ${plein ? 'h-dvh overflow-hidden' : 'min-h-dvh'}`}
    >
      <div className="flex shrink-0 items-center gap-[2vw] px-[5vw] pt-[2vh]">
        <LogosEnTete variante={mode === 'clair' ? 'vif' : 'clair'} cadre="projete" className="h-[max(1.25rem,3vh)] opacity-90" />
      </div>
      {haut && <div className="shrink-0 px-[5vw] pt-[1.5vh]">{haut}</div>}
      <main
        className={`flex w-full flex-1 flex-col px-[5vw] py-[2vh] leading-tight ${plein ? 'min-h-0 overflow-hidden text-[clamp(1.75rem,min(3.5vw,5.2vh),4rem)]' : 'justify-center text-[clamp(2rem,3.5vw,4rem)]'}`}
      >
        {children}
      </main>
      {bas}
    </div>
  )
}
