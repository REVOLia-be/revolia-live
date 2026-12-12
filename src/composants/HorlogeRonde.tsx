import { dernieresSecondes, partRestante, texteHorloge } from '../lib/horloge'

// Horloge ronde du décompte (choix de JF, 13/12/2026) : un cadran rond, une piste discrète et un arc
// qui part de midi et se vide au rythme du temps qui reste. Les secondes sont au centre.
// Un seul composant pour le téléphone, la projection et la régie : seule la taille change.
//
// Le composant N'A PAS d'horloge à lui : il affiche les secondes calculées par useSecondesRestantes
// (heure du serveur, src/lib/horloge.ts), comme avant. Ouvrir ou recharger une vue ne le remet donc pas à zéro,
// et le passage à zéro ne déclenche rien ici (la fermeture de la question reste gérée par la régie et la projection).
//
// Couleurs : variables --horloge-* de theme.css (violet sur le téléphone, lilas sur la scène encre,
// accent de la charte sur une projection claire). Mouvement : l'arc glisse en continu d'une seconde à l'autre ;
// si l'ordinateur demande moins d'animations, il avance par crans, avec la même valeur affichée.

interface Props {
  /** Secondes restantes (null = pas de minuterie : rien n'est affiché). */
  secondes: number | null
  /** Durée réelle de la question, en secondes (voir dureeEffective). */
  duree: number
  /** Diamètre, en unité CSS : « 60px » (téléphone), « 15vh » (projection), « 76px » (régie). */
  taille: string
  className?: string
}

export default function HorlogeRonde({ secondes, duree, taille, className = '' }: Props) {
  if (secondes === null) return null
  const { valeur, unite } = texteHorloge(secondes)
  // L'arc vise la fin de la seconde en cours (l'affichage arrondit au-dessus) : il glisse pendant 1 s vers cette valeur.
  const part = partRestante(Math.max(0, secondes - 1), duree)
  const alerte = dernieresSecondes(secondes, duree)
  const long = valeur.length > 2
  return (
    <div
      role="timer"
      data-horloge
      data-alerte={alerte || undefined}
      className={`horloge relative shrink-0 rounded-pilule ${className}`}
      style={{ width: taille, height: taille, ['--taille-horloge' as string]: taille }}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true" className="absolute inset-0 h-full w-full -rotate-90">
        <circle cx="50" cy="50" r="44" fill="none" strokeWidth="8" className="horloge-piste" />
        {part > 0 && (
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray="100 100"
            strokeDashoffset={100 - part * 100}
            className="horloge-arc"
          />
        )}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center font-titre !font-extrabold leading-none tabular-nums">
        <span className="sr-only">Temps restant : </span>
        <span style={{ fontSize: `calc(var(--taille-horloge) * ${long ? 0.27 : 0.38})` }}>{valeur}</span>
        {unite && (
          <span aria-hidden="true" className="mt-[0.06em] font-texte font-semibold" style={{ fontSize: 'max(11px, calc(var(--taille-horloge) * 0.15))' }}>
            {unite}
          </span>
        )}
        <span className="sr-only">{unite ? (secondes > 1 ? ' secondes' : ' seconde') : ''}</span>
      </span>
    </div>
  )
}
