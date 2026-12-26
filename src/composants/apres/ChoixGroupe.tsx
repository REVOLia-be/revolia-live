import type { GroupesApres } from '../../lib/apres'

const heure = new Intl.DateTimeFormat('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })

// Quel groupe est dans la salle ? Toutes les séances du jour sont montrées, y compris celles des organismes exclus :
// on choisit le vrai groupe, et le serveur en tire les conséquences.
export default function ChoixGroupe({ groupes, valeur, onChange, titre = 'Quel groupe est dans la salle ?', disabled = false }: { groupes: GroupesApres; valeur: string | null; onChange: (id: string | null) => void; titre?: string; disabled?: boolean }) {
  const options = [
    ...groupes.seances.map((s) => ({
      id: s.id as string | null,
      titre: s.organisme ?? 'Organisme inconnu',
      aide: `${s.horaire_a_confirmer ? '' : `${heure.format(new Date(s.debut))} · `}${s.titre}. ${s.autorise ? 'Fiche et 3 exercices proposés.' : 'Rien n’est proposé aux participants.'}`,
    })),
    { id: null, titre: 'Aucun de ces groupes', aide: 'Rien n’est proposé aux participants.' },
  ]
  return (
    <fieldset className="flex flex-col gap-1" disabled={disabled}>
      <legend className="mb-1 text-lg font-semibold">{titre}</legend>
      {options.map((o) => (
        <label key={o.id ?? 'aucun'} className="flex min-h-[44px] items-start gap-3 py-1 text-lg">
          <input type="radio" name="groupe-apres" checked={valeur === o.id} onChange={() => onChange(o.id)} className="mt-1 h-6 w-6 shrink-0 accent-vert" />
          <span>
            <span className="font-semibold">{o.titre}</span>
            <span className="block text-base">{o.aide}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
