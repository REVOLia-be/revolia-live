import { cleJour, cleMois, horaire, jourCourt, libelleMois, moisVoisin, semainesDuMois } from '../../lib/suiviVues'
import { BOUTON_LEGER } from './Elements'

export interface EvenementCalendrier {
  id: string
  titre: string
  sousTitre?: string
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  /** plein : confirmée ; contour : pas encore confirmée ; passe : réalisée ; barre : annulée. */
  ton: 'plein' | 'contour' | 'passe' | 'barre'
}

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
const TONS = {
  plein: 'bg-vert text-surVert print:border print:border-vert print:bg-blanc print:text-encre',
  contour: 'border border-dashed border-vert bg-blanc text-vertFonce',
  passe: 'bg-neutre text-gris',
  barre: 'border border-annulation bg-blanc text-gris',
}
const POINTS = { plein: 'bg-vert', contour: 'border-2 border-vert bg-blanc', passe: 'bg-gris', barre: 'border-2 border-annulation bg-blanc' }

// Calendrier d'un mois. Ordinateur : les séances dans les cases. Téléphone : des points, et la liste du mois dessous.
export default function CalendrierMois({
  mois,
  onMois,
  evenements,
  maintenant,
  onOuvrir,
}: {
  mois: string
  onMois: (mois: string) => void
  evenements: EvenementCalendrier[]
  maintenant: number
  onOuvrir: (id: string) => void
}) {
  const parJour = new Map<string, EvenementCalendrier[]>()
  for (const e of evenements) {
    if (!e.debut) continue
    const cle = cleJour(e.debut)
    parJour.set(cle, [...(parJour.get(cle) ?? []), e])
  }
  const aujourdhui = cleJour(maintenant)
  const duMois = evenements.filter((e) => e.debut && cleMois(e.debut) === mois).sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? ''))
  const heure = (e: EvenementCalendrier) => (e.horaire_a_confirmer ? '' : horaire(e).split(' ')[0].replace(/^À$/, ''))

  return (
    <section aria-label="Calendrier" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${BOUTON_LEGER} w-11 !px-0 print:hidden`} aria-label="Mois précédent" onClick={() => onMois(moisVoisin(mois, -1))}>
          ‹
        </button>
        <h3 aria-live="polite" className="min-w-[10.5rem] text-center text-xl">
          {libelleMois(mois)}
        </h3>
        <button type="button" className={`${BOUTON_LEGER} w-11 !px-0 print:hidden`} aria-label="Mois suivant" onClick={() => onMois(moisVoisin(mois, 1))}>
          ›
        </button>
        {mois !== cleMois(maintenant) && (
          <button type="button" className={`${BOUTON_LEGER} print:hidden`} onClick={() => onMois(cleMois(maintenant))}>
            Ce mois-ci
          </button>
        )}
      </div>

      <table className="w-full table-fixed border-separate border-spacing-0 overflow-hidden rounded-carte border border-trait bg-blanc">
        <thead>
          <tr>
            {JOURS.map((j) => (
              <th key={j} scope="col" className="border-b border-trait py-2 text-center text-sm font-semibold text-gris">
                <abbr title={j} className="no-underline">
                  {j.slice(0, 3)}.
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semainesDuMois(mois).map((semaine, i) => (
            <tr key={semaine[0]}>
              {semaine.map((jour, j) => {
                const liste = parJour.get(jour) ?? []
                const dedans = jour.startsWith(mois)
                return (
                  <td
                    key={jour}
                    className={`h-14 align-top md:h-28 ${i > 0 ? 'border-t border-trait' : ''} ${j > 0 ? 'border-l border-trait' : ''} ${dedans ? '' : 'bg-fond'}`}
                  >
                    <div className="flex flex-col gap-1 p-1 md:p-1.5">
                      <span
                        aria-current={jour === aujourdhui ? 'date' : undefined}
                        className={`flex h-6 min-w-[1.5rem] items-center justify-center self-center rounded-pilule px-1 text-sm tabular-nums md:self-start ${
                          jour === aujourdhui ? 'bg-encre font-semibold text-blanc' : 'text-gris'
                        }`}
                      >
                        {Number(jour.slice(8))}
                      </span>
                      <span aria-hidden className="flex justify-center gap-0.5 md:hidden">
                        {liste.slice(0, 3).map((e) => (
                          <span key={e.id} className={`h-2 w-2 rounded-full ${POINTS[e.ton]}`} />
                        ))}
                      </span>
                      {liste.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onOuvrir(e.id)}
                          title={[e.ton === 'barre' && 'Annulée', horaire(e), e.titre, e.sousTitre].filter(Boolean).join(' · ')}
                          className={`hidden w-full rounded-lg px-2 py-1 text-left text-xs font-semibold leading-tight md:block ${TONS[e.ton]}`}
                        >
                          {e.ton === 'barre' && <span className="block text-annulation">Annulée</span>}
                          <span className="block tabular-nums">{heure(e)}</span>
                          <span className={`line-clamp-2 ${e.ton === 'barre' ? 'line-through' : ''}`}>{e.sousTitre ?? e.titre}</span>
                        </button>
                      ))}
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {duMois.length === 0 ? (
        <p className="text-base text-gris">Aucune séance ce mois-ci.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-trait rounded-carte border border-trait bg-blanc md:hidden">
          {duMois.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => onOuvrir(e.id)} className="flex min-h-[56px] w-full items-center gap-3 px-4 py-2 text-left">
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${POINTS[e.ton]}`} />
                <span className="min-w-0">
                  <span className={`block font-semibold leading-snug [overflow-wrap:anywhere] ${e.ton === 'barre' ? 'line-through' : ''}`}>{e.titre}</span>
                  <span className="block text-sm text-gris">
                    {e.ton === 'barre' && <strong className="text-annulation">Annulée · </strong>}
                    {jourCourt(e.debut)} · {horaire(e)}
                    {e.sousTitre && ` · ${e.sousTitre}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
