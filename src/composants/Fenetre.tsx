import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'

// Fenêtre de détail, sur l'élément <dialog> du navigateur : le clavier reste dedans, Échap ferme,
// et le focus revient à l'élément qui l'a ouverte. Une seule à la fois : jamais de fenêtre sur une fenêtre.
//   centre : une décision ou une lecture courte ;  volet : une fiche, à droite (plein écran sur téléphone).
export default function Fenetre({
  titre,
  surtitre,
  onFermer,
  variante = 'centre',
  large = false,
  fermerDehors = true,
  pied,
  children,
}: {
  titre: string
  surtitre?: ReactNode
  onFermer: () => void
  variante?: 'centre' | 'volet'
  large?: boolean
  /** Clic à côté de la fenêtre : à refuser quand une saisie serait perdue. */
  fermerDehors?: boolean
  /** Actions, toujours visibles en bas. */
  pied?: ReactNode
  children: ReactNode
}) {
  const dialogue = useRef<HTMLDialogElement>(null)
  const entete = useRef<HTMLHeadingElement>(null)
  const appuiDehors = useRef(false)
  const id = useId()

  // useLayoutEffect : au remplacement d'une fiche par une autre, l'ancienne rend le focus avant que la nouvelle ne le prenne.
  useLayoutEffect(() => {
    const d = dialogue.current
    if (!d) return
    d.showModal()
    entete.current?.focus()
    return () => d.close()
  }, [])

  const forme =
    variante === 'volet'
      ? 'my-0 ml-auto mr-0 h-dvh max-h-none w-full max-w-none sm:max-w-xl sm:rounded-l-carte'
      : `m-auto max-h-dvh w-full max-w-none max-sm:h-dvh sm:max-h-[88dvh] sm:rounded-carte ${large ? 'sm:h-[88dvh] sm:max-w-3xl' : 'sm:max-w-xl'}`

  return (
    <dialog
      ref={dialogue}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        onFermer()
      }}
      // Certains navigateurs ferment d'office au second Échap : la page doit le savoir, sinon la fiche ne se rouvrirait plus.
      onClose={() => {
        if (!dialogue.current?.open) onFermer()
      }}
      // Le clic doit commencer et finir dehors : sélectionner du texte en débordant ne ferme rien.
      onPointerDown={(e) => {
        appuiDehors.current = e.target === dialogue.current
      }}
      onClick={(e) => {
        if (fermerDehors && appuiDehors.current && e.target === dialogue.current) onFermer()
      }}
      className={`fenetre fenetre-${variante} overflow-hidden bg-blanc p-0 text-encre shadow-2xl ${forme}`}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        <header className="flex items-start justify-between gap-3 border-b border-trait px-5 py-4 sm:px-6">
          <div className="min-w-0">
            {surtitre && <div className="text-sm font-semibold text-gris">{surtitre}</div>}
            <h2 id={id} ref={entete} tabIndex={-1} className="text-xl leading-snug outline-none [overflow-wrap:anywhere] sm:text-2xl">
              {titre}
            </h2>
          </div>
          <button
            type="button"
            onClick={onFermer}
            aria-label="Fermer"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-champ text-gris hover:bg-neutre hover:text-encre"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div tabIndex={0} role="region" aria-label="Contenu de la fenêtre" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {pied && <footer className="border-t border-trait px-5 py-3 sm:px-6">{pied}</footer>}
      </div>
    </dialog>
  )
}
