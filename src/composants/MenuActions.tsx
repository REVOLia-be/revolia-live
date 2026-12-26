import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

// Menu « … » partagé (quiz, question, session) : s'ouvre au clic ou à Entrée/Espace, flèches haut/bas pour naviguer,
// Échap pour fermer (le focus revient au bouton). Ouvrir le menu ne déclenche jamais rien : seul le choix d'une ligne agit.

export interface ActionMenu {
  libelle: string
  onChoisir: () => void
  /** Ligne visible mais grisée (par exemple « Monter » pour la première question). */
  desactive?: boolean
  /** Action destructrice (Supprimer…) : séparée des autres par un trait. Sa confirmation reste gérée par l'appelant. */
  separee?: boolean
}

export function MenuActions({
  libelleBouton,
  actions,
  disabled,
  focusApresChoix = false,
  className = '',
  texte,
}: {
  libelleBouton: string
  actions: ActionMenu[]
  disabled: boolean
  /** Rendre le focus au bouton « … » après un choix (actions qui restent sur place : Monter, Dupliquer…). */
  focusApresChoix?: boolean
  className?: string
  /** Libellé visible à côté des points (sinon le bouton ne montre que « … », son nom reste lu par les lecteurs d'écran). */
  texte?: string
}) {
  const [ouvert, setOuvert] = useState(false)
  const racine = useRef<HTMLDivElement>(null)
  const bouton = useRef<HTMLButtonElement>(null)
  const items = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!ouvert) return
    items.current.find((b) => b && !b.disabled)?.focus()
    function dehors(e: PointerEvent) {
      if (racine.current && !racine.current.contains(e.target as Node)) setOuvert(false)
    }
    document.addEventListener('pointerdown', dehors)
    return () => document.removeEventListener('pointerdown', dehors)
  }, [ouvert])

  // Menu aligné à droite de son bouton, sauf s'il sortait de l'écran (bouton à gauche, sur téléphone) : alors à gauche.
  const menu = useRef<HTMLDivElement>(null)
  // De même, il s'ouvre vers le haut quand il dépasserait le bas de l'écran et que la place existe au-dessus.
  const [aGauche, setAGauche] = useState(false)
  const [versLeHaut, setVersLeHaut] = useState(false)
  useLayoutEffect(() => {
    if (!ouvert) {
      setAGauche(false)
      setVersLeHaut(false)
      return
    }
    const cadre = menu.current?.getBoundingClientRect()
    const haut = bouton.current?.getBoundingClientRect().top ?? 0
    if (!cadre) return
    if (cadre.left < 8) setAGauche(true)
    // 72 px : la barre du haut, sur téléphone, reste par-dessus la page.
    if (cadre.bottom > window.innerHeight - 8 && haut - cadre.height > 72) setVersLeHaut(true)
  }, [ouvert])

  function fermer(rendreLeFocus: boolean) {
    setOuvert(false)
    if (rendreLeFocus) bouton.current?.focus()
  }

  function touche(e: KeyboardEvent<HTMLDivElement>) {
    const liste = items.current.filter((b): b is HTMLButtonElement => Boolean(b) && !b!.disabled)
    const i = liste.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      fermer(true)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      liste[(i + 1) % liste.length]?.focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      liste[(i - 1 + liste.length) % liste.length]?.focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      liste[0]?.focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      liste[liste.length - 1]?.focus()
    } else if (e.key === 'Tab') {
      setOuvert(false)
    }
  }

  return (
    <div ref={racine} className={`relative ${className}`} onKeyDown={ouvert ? touche : undefined}>
      <button
        ref={bouton}
        type="button"
        aria-label={libelleBouton}
        title={libelleBouton}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        disabled={disabled}
        onClick={() => setOuvert((o) => !o)}
        className={`flex h-[44px] ${texte ? 'gap-2 px-3 text-base font-semibold' : 'w-[44px]'} shrink-0 items-center justify-center rounded-champ border bg-blanc text-vertFonce transition-colors hover:border-vert hover:text-vert disabled:text-inactif ${
          ouvert ? 'border-vert' : 'border-trait'
        }`}
      >
        <svg width={20} height={20} viewBox="0 0 24 24" fill="currentColor" aria-hidden className="block">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
        {texte && <span aria-hidden>{texte}</span>}
      </button>
      {ouvert && (
        <div
          ref={menu}
          role="menu"
          aria-label={libelleBouton}
          className={`absolute ${aGauche ? 'left-0' : 'right-0'} ${versLeHaut ? 'bottom-full mb-1' : 'top-full mt-1'} z-30 flex min-w-[14rem] max-w-[calc(100vw-2rem)] flex-col rounded-champ border border-trait bg-blanc py-1 shadow-lg`}
        >
          {actions.map((a, i) => (
            <button
              key={a.libelle}
              ref={(el) => {
                items.current[i] = el
              }}
              type="button"
              role="menuitem"
              disabled={a.desactive}
              onClick={() => {
                fermer(focusApresChoix)
                a.onChoisir()
              }}
              className={`min-h-[44px] px-4 text-left text-base font-semibold text-vertFonce hover:bg-selectionDoux focus-visible:bg-selectionDoux disabled:text-inactif disabled:hover:bg-transparent ${
                a.separee ? 'mt-1 border-t border-trait' : ''
              }`}
            >
              {a.libelle}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
