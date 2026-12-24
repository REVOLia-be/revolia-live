import { useMasquage } from '../../lib/masquage'

// Bouton « Masquer » de l'écran projeté : visible seulement quand la souris est dessus, et jamais quand le curseur
// a disparu (voir `.masquable` dans src/index.css). Son parent porte la classe `masquable`.
// Hors du parcours au clavier : la télécommande ne doit jamais tomber dessus (au clavier, on masque depuis la régie).

const DELAI_MS = 800
let dernierClic = 0

export default function BoutonMasquer({ onMasquer, quoi, className }: { onMasquer: () => void; quoi: string; className: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={`Masquer ${quoi}`}
      onClick={(e) => {
        e.stopPropagation()
        // L'élément suivant prend aussitôt la place sous la souris : un double clic ne doit pas le masquer aussi.
        const maintenant = Date.now()
        if (maintenant - dernierClic < DELAI_MS) return
        dernierClic = maintenant
        onMasquer()
      }}
      className={`bouton-masquer absolute z-10 select-none whitespace-nowrap bg-pPastille font-semibold leading-none text-pSurPastille ${className}`}
    >
      Masquer
    </button>
  )
}

/** Un pseudo projeté : « Masquer » au survol. Masqué, il est remplacé par « Participant » (classement, podium). */
export function PseudoProjete({ pseudo, className = '' }: { pseudo: string; className?: string }) {
  const { pseudoMasque, masquerPseudo } = useMasquage()
  const masque = pseudoMasque(pseudo)
  return (
    <span className={`masquable relative inline-flex min-w-0 max-w-full align-top ${className}`}>
      <span className="min-w-0 truncate">{masque ? 'Participant' : pseudo}</span>
      {!masque && masquerPseudo && (
        <BoutonMasquer onMasquer={() => masquerPseudo(pseudo)} quoi="ce pseudo" className="left-0 top-0 h-full min-w-full rounded-pilule px-[0.4em]" />
      )}
    </span>
  )
}
