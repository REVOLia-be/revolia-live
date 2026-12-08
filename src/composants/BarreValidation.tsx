import type { ReactNode } from 'react'

// Barre du bouton Valider sur le téléphone du participant (choix multiples).
// Elle reste collée en bas de l'écran tant que les propositions dépassent :
// on choisit d'abord, on valide ensuite, sous le pouce, sans devoir faire défiler.
export default function BarreValidation({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 border-t-2 border-trait bg-blanc px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
      {children}
    </div>
  )
}
