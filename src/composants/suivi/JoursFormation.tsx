import { horaire, jourLong } from '../../lib/suiviVues'
import type { FormationInscription } from '../../lib/suivi'
import { BlocDate } from './Elements'

// Une formation telle que la voit une personne qui s'inscrit : titre, organisme et jours. Jamais de lieu,
// de lien de réunion ni de nom d'autres personnes : cette page est ouverte à toute personne qui a le lien.
export default function JoursFormation({ formation: f }: { formation: FormationInscription }) {
  return (
    <section aria-label="La formation" className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc p-4 sm:p-5">
      <div>
        <h2 className="text-2xl leading-tight [overflow-wrap:anywhere]">{f.titre}</h2>
        <p className="text-base text-gris">Organisée par {f.organisme}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {f.jours.map((j, i) => (
          <li key={i} className="flex items-center gap-3">
            <BlocDate iso={j.debut} />
            <div className="min-w-0 text-base [overflow-wrap:anywhere]">
              <p className="font-semibold">{jourLong(j.debut)}</p>
              <p className="text-gris">
                {horaire(j)}
                {f.jours.length > 1 && j.titre !== f.titre && ` · ${j.titre}`}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
