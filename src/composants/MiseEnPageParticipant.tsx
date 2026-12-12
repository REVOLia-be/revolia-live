import type { ReactNode } from 'react'
import LogosEnTete from './LogosEnTete'

// `haut` : bandeau collé en haut de l'écran (jauge de la salle, indicateur de connexion).
export default function MiseEnPageParticipant({ children, haut }: { children: ReactNode; haut?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-blanc text-vertFonce">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <LogosEnTete variante="vif" className="h-6" />
      </div>
      {haut && <div className="sticky top-0 z-10 border-b border-trait bg-blanc"><div className="mx-auto w-full max-w-md px-5 pb-3 pt-3">{haut}</div></div>}
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6">
        {children}
      </main>
    </div>
  )
}
