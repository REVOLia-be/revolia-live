import { LIBELLES_ALERTES, LIBELLES_EMAIL, type Alerte, type EmailAdmin } from '../../../lib/suivi'
import { type LigneSeance } from './commun'

const PASTILLE = 'inline-block whitespace-nowrap rounded-pilule px-2.5 py-0.5 text-sm font-semibold'

// Statut Notion. Le rouge est réservé aux annulations (demande de JF, 22/12/2026).
export function PastilleStatut({ seance: s }: { seance: LigneSeance }) {
  const style = s.annulee ? 'bg-annulation text-blanc' : s.statut_client ? 'bg-juste text-encre' : 'border border-dashed border-gris text-encre'
  return <span className={`${PASTILLE} ${style}`}>{s.statut_notion || 'Sans statut'}</span>
}

export function Manques({ alertes }: { alertes: Alerte[] }) {
  if (alertes.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="À compléter">
      {alertes.map((a) => (
        <li key={a} className={`${PASTILLE} bg-soleil text-encre`}>
          {LIBELLES_ALERTES[a] ?? a}
        </li>
      ))}
    </ul>
  )
}

export const PastilleEmail = ({ type }: { type: EmailAdmin['type'] }) => (
  <span className={`${PASTILLE} ${type.endsWith('annulation') ? 'bg-annulation text-blanc' : 'bg-selectionDoux text-encre'}`}>{LIBELLES_EMAIL[type]}</span>
)
