import { MenuActions } from '../MenuActions'

// En-tête d'une question ou d'un atelier dans l'éditeur.
// Ordinateur : boutons visibles (Monter, Descendre, Dupliquer, Supprimer).
// Téléphone et tablette : les mêmes actions dans le menu « Actions de la question », pour que le champ principal remonte.
// Supprimer ne supprime rien directement : l'éditeur affiche toujours sa confirmation.

const PETIT_BOUTON =
  'min-h-[44px] rounded-pilule border-2 border-vert bg-blanc px-4 text-base font-semibold text-vert transition-colors hover:bg-vert hover:text-blanc disabled:opacity-40 disabled:hover:bg-blanc disabled:hover:text-vert'
const BOUTON_FLECHE = PETIT_BOUTON.replace('px-4', 'w-11 px-0 text-xl')

export default function EnTeteElement({
  genre,
  numero,
  total,
  detail,
  onMonter,
  onDescendre,
  onDupliquer,
  onSupprimer,
  onReplier,
  premier = numero === 1,
  dernier = numero === total,
}: {
  genre: 'question' | 'atelier'
  numero: number
  total: number
  /** Type de la question (ou nature de l'atelier), affiché sous le numéro. */
  detail: string
  onMonter: () => void
  onDescendre: () => void
  onDupliquer: () => void
  onSupprimer: () => void
  onReplier?: () => void
  /** Tout au début ou à la fin du déroulé (avec des slides, ce n'est pas la première ni la dernière question). */
  premier?: boolean
  dernier?: boolean
}) {
  const nom = genre === 'atelier' ? 'Atelier' : 'Question'
  const article = genre === 'atelier' ? "l'atelier" : 'la question'
  return (
    <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-stretch lg:gap-2">
      <h3 className="min-w-0 text-lg leading-snug sm:text-xl">
        {nom} {numero} <span className="font-normal">sur {total}</span>
        <span className="block font-texte text-sm font-normal text-gris sm:inline sm:text-base sm:text-vertFonce">
          <span className="hidden sm:inline"> · </span>
          {detail}
        </span>
      </h3>

      <MenuActions
        className="lg:hidden"
        libelleBouton={genre === 'atelier' ? "Actions de l'atelier" : 'Actions de la question'}
        disabled={false}
        focusApresChoix
        actions={[
          { libelle: 'Monter', onChoisir: onMonter, desactive: premier },
          { libelle: 'Descendre', onChoisir: onDescendre, desactive: dernier },
          { libelle: 'Dupliquer', onChoisir: onDupliquer },
          { libelle: 'Supprimer…', onChoisir: onSupprimer, separee: true },
        ]}
      />

      <div className="hidden flex-wrap gap-2 lg:flex">
        <button type="button" className={BOUTON_FLECHE} onClick={onMonter} disabled={premier} aria-label={`Monter ${article} ${numero}`} title="Monter">
          <span aria-hidden>↑</span>
        </button>
        <button type="button" className={BOUTON_FLECHE} onClick={onDescendre} disabled={dernier} aria-label={`Descendre ${article} ${numero}`} title="Descendre">
          <span aria-hidden>↓</span>
        </button>
        <button type="button" className={PETIT_BOUTON} onClick={onDupliquer}>
          Dupliquer
        </button>
        <button type="button" className={PETIT_BOUTON} onClick={onSupprimer}>
          Supprimer
        </button>
        {onReplier && (
          <button type="button" className={PETIT_BOUTON} onClick={onReplier} aria-expanded="true">
            Replier
          </button>
        )}
      </div>
    </div>
  )
}
