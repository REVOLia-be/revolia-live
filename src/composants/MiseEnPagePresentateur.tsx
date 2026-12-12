import type { ReactNode } from 'react'
import LogosEnTete from './LogosEnTete'
import { changerModeProjection, useModeProjection } from '../lib/projection'
import { useCharteCourante } from './HabillageCharte'

// Écran projeté : plein écran, très grande typographie lisible à 10 m.
// Deux modes (src/lib/projection.ts) : « encre » (fond encre, texte blanc) par défaut pour REVOLia,
// « clair » (fond clair, texte foncé ≥ 7:1) par défaut quand une charte partenaire est appliquée.
// Le choix fait au bouton est mémorisé sur cet ordinateur et l'emporte sur le défaut.
// Toutes les couleurs viennent des variables --projete-* de theme.css (couleurs Tailwind « p… »).
// `haut` : bandeau fixe en haut (jauge de la salle).
// `plein` : écran en zones fixes (la page ne défile jamais, chaque zone se partage la hauteur).
// Utilisé par tous les écrans de la séance : le bouton de pilotage reste dans un pied de page fixe (voir ZonesEcran).
// La taille du texte suit la plus petite des deux dimensions (largeur ou hauteur) pour que tout tienne à 1366×768 comme à 1920×1080.
export default function MiseEnPagePresentateur({
  children,
  haut,
  plein = false,
}: {
  children: ReactNode
  haut?: ReactNode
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
        <BoutonModeProjection avecCharte={!!charte} />
      </div>
      {haut && <div className="shrink-0 px-[5vw] pt-[1.5vh]">{haut}</div>}
      <main
        className={`flex w-full flex-1 flex-col px-[5vw] py-[2vh] leading-tight ${plein ? 'min-h-0 overflow-hidden text-[clamp(1.75rem,min(3.5vw,5.2vh),4rem)]' : 'justify-center text-[clamp(2rem,3.5vw,4rem)]'}`}
      >
        {children}
      </main>
    </div>
  )
}

/** Petit bouton discret : passe l'écran projeté en clair ou en foncé (encre) selon la salle (mémorisé sur cet ordinateur). */
function BoutonModeProjection({ avecCharte }: { avecCharte: boolean }) {
  const mode = useModeProjection(avecCharte)
  const vers = mode === 'clair' ? 'fonce' : 'clair'
  return (
    <button
      type="button"
      onClick={() => changerModeProjection(vers)}
      title="Choisis selon la salle : clair si la salle est éclairée, foncé si elle est très sombre."
      className="ml-auto mr-[12vw] flex min-h-[44px] shrink-0 items-center gap-2 rounded-pilule px-3 text-[max(14px,1.8vh)] font-semibold text-pTexte underline opacity-80 hover:opacity-100"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="h-[1.2em] w-[1.2em]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {vers === 'fonce' ? (
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
      {vers === 'fonce' ? 'Écran foncé' : 'Écran clair'}
    </button>
  )
}
