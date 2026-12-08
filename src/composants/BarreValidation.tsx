import { useEffect, type ReactNode } from 'react'

// Barre du bouton Valider / Envoyer sur le téléphone du participant.
// Elle reste collée en bas de l'écran tant que le formulaire dépasse (longues propositions),
// et remonte au-dessus du clavier quand on écrit (variable --clavier, voir useHauteurClavier).
// Le bouton reste à la fin du formulaire : on choisit d'abord, on valide ensuite, sous le pouce.
export default function BarreValidation({ children }: { children: ReactNode }) {
  useHauteurClavier()
  return (
    <div
      className="sticky z-10 -mx-4 border-t-2 border-trait bg-blanc px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3"
      style={{ bottom: 'var(--clavier, 0px)' }}
    >
      {children}
    </div>
  )
}

// Mesure la place prise par le clavier (surtout sur iPhone, où la page ne rétrécit pas quand il s'ouvre)
// et la range dans la variable CSS --clavier. Sur Android, la page rétrécit déjà : la valeur reste à 0.
function useHauteurClavier() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const racine = document.documentElement
    const mesurer = () => {
      const cache = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
      racine.style.setProperty('--clavier', `${cache}px`)
    }
    mesurer()
    vv.addEventListener('resize', mesurer)
    vv.addEventListener('scroll', mesurer)
    return () => {
      vv.removeEventListener('resize', mesurer)
      vv.removeEventListener('scroll', mesurer)
      racine.style.removeProperty('--clavier')
    }
  }, [])
}
