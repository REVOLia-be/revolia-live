// Estimer, sur l'écran projeté : l'échelle pendant le temps de réponse, puis une lumière par estimation
// et la vraie valeur. Les lumières sont toutes identiques : personne n'est reconnaissable.
import { avecUnite, formaterNombre, type ContenuEstimer } from '../../lib/exercices'
import type { ResultatsQuestion } from '../../lib/session'

const LARGEUR = 1000
// Aussi bas que possible : la place gagnée va au texte.
const HAUTEUR_MIN = 96
const HAUTEUR_MAX = 190
const MARGE = 24
const COLONNES = 37
const RAYON = 12
const DUREE_POSE_MS = 1800

const position = ({ min, max }: ContenuEstimer, v: number) => MARGE + ((LARGEUR - 2 * MARGE) * (v - min)) / (max - min)

function Bornes({ contenu }: { contenu: ContenuEstimer }) {
  return (
    <p className="flex justify-between text-[0.7em] font-bold tabular-nums text-pAccent">
      <span>{formaterNombre(contenu.min)}</span>
      <span>{formaterNombre(contenu.max)}</span>
    </p>
  )
}

export function QuestionEstimerProjetee({ contenu }: { contenu: ContenuEstimer }) {
  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-[1.4vh]">
      <p className="text-center leading-tight">
        <strong aria-hidden className="block font-titre text-[3.4em] !font-extrabold leading-none text-pAccent">?</strong>
        {contenu.unite && <span className="mt-[1.2vh] block text-[0.85em] font-semibold [overflow-wrap:anywhere]">{contenu.unite}</span>}
      </p>
      <div aria-hidden className="mt-[1vh] flex h-[1.1em] items-center justify-between">
        {Array.from({ length: 21 }, (_, i) => (
          <span key={i} className={`w-[4px] rounded-pilule bg-pMarque ${i % 10 === 0 ? 'h-full' : i % 5 === 0 ? 'h-[65%]' : 'h-[35%]'}`} />
        ))}
      </div>
      <Bornes contenu={contenu} />
    </div>
  )
}

export function ResultatsEstimerProjetes({ contenu, resultats }: { contenu: ContenuEstimer; resultats: ResultatsQuestion }) {
  const bonne = resultats.solution?.[0]
  if (bonne === undefined) return null
  const estimations = resultats.estimations ?? []
  const n = estimations.length
  const proches = resultats.nb_parfaits ?? 0

  // Les estimations voisines s'empilent dans une même colonne.
  const piles = new Map<number, number>()
  const points = estimations.map((v) => {
    const colonne = Math.round(((v - contenu.min) / (contenu.max - contenu.min)) * (COLONNES - 1))
    const etage = piles.get(colonne) ?? 0
    piles.set(colonne, etage + 1)
    return { x: MARGE + ((LARGEUR - 2 * MARGE) * colonne) / (COLONNES - 1), etage }
  })
  const etages = Math.max(1, ...piles.values())
  const hauteur = Math.max(HAUTEUR_MIN, Math.min(HAUTEUR_MAX, 24 + etages * 2.2 * RAYON))
  const rayon = Math.min(RAYON, (hauteur - 16) / (2.2 * etages))
  const pas = Math.min(90, DUREE_POSE_MS / Math.max(1, n))
  const delaiReponse = n === 0 ? 0 : n * pas + 700

  const x = position(contenu, bonne)
  const gauche = position(contenu, Math.max(contenu.min, bonne - contenu.marge))
  const droite = position(contenu, Math.min(contenu.max, bonne + contenu.marge))
  const part = (100 * x) / LARGEUR

  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-[1vh]">
      <p className="text-[0.62em] font-semibold text-pAccent">
        {n === 0
          ? "Personne n'a répondu cette fois."
          : `${proches} estimation${proches > 1 ? 's' : ''} sur ${n} ${contenu.marge > 0 ? `à ${formaterNombre(contenu.marge)} près de la réponse` : 'pile sur la réponse'}`}
      </p>
      <div className="entree-fondu relative h-[2.1em]" style={{ animationDelay: `${delaiReponse}ms` }}>
        <p
          data-texte-principal
          className="absolute bottom-0 whitespace-nowrap rounded-[0.35em] bg-pPastille px-[0.5em] py-[0.12em] font-titre text-[1.15em] !font-extrabold leading-tight text-pSurPastille"
// Aligné à gauche en début d'échelle, centré au milieu, à droite à la fin : l'étiquette ne sort jamais.
          style={{ left: `${part}%`, translate: `-${part}% 0` }}
        >
          <span className="sr-only">La réponse : </span>
          {avecUnite(bonne, contenu.unite)}
        </p>
      </div>
      <svg viewBox={`0 0 ${LARGEUR} ${hauteur}`} className="block h-auto w-full text-pAccent" role="img" aria-label={n > 0 ? `${n} estimations, de ${formaterNombre(estimations[0])} à ${formaterNombre(estimations[n - 1])}` : 'Aucune estimation'}>
        <g className="entree-fondu" style={{ animationDelay: `${delaiReponse}ms` }}>
          <rect x={gauche - RAYON} y={0} width={droite - gauche + 2 * RAYON} height={hauteur - 4} rx={8} className="fill-pBonne" />
          <rect x={x - 3} y={0} width={6} height={hauteur - 4} className="fill-pMarque" />
        </g>
        <rect x={0} y={hauteur - 4} width={LARGEUR} height={4} rx={2} className="fill-pMarque" />
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={hauteur - 10 - rayon - p.etage * 2.2 * rayon} r={rayon} fill="currentColor" className="entree-fondu" style={{ animationDelay: `${i * pas}ms` }} />
        ))}
      </svg>
      <Bornes contenu={contenu} />
      {n >= 3 && typeof resultats.mediane === 'number' && (
        <p className="entree-fondu text-[0.62em] font-semibold" style={{ animationDelay: `${delaiReponse + 500}ms` }}>
          La moitié de la salle a répondu {formaterNombre(resultats.mediane)} ou moins.
        </p>
      )}
    </div>
  )
}
