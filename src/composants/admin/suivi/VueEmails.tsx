import type { EmailAdmin } from '../../../lib/suivi'
import { BOUTON_LEGER, Choix } from '../../suivi/Elements'
import { emailsADecider, dateHeure, type Pilotage } from './commun'
import { PastilleEmail } from './Pastilles'
import { resumeSeances } from './VueEnsemble'

type Liste = 'a_valider' | 'programmes' | 'historique'

export function etatEmail(e: EmailAdmin): string {
  switch (e.statut) {
    case 'a_valider':
      return e.bloque ? 'Ne peut pas partir' : 'À valider'
    case 'programme':
      return e.bloque ? 'Ne peut pas partir' : `Partira seul ${dateHeure(e.envoyer_apres)}`
    case 'en_cours':
      return 'Envoi en cours'
    case 'envoye':
      return `Envoyé ${dateHeure(e.quand)}`
    case 'erreur':
      return `Pas parti (${dateHeure(e.quand)})`
    case 'ecarte':
      return `Pas envoyé, à ta demande (${dateHeure(e.quand)})`
  }
}

export default function VueEmails({
  emails,
  lire,
  changer,
  pilotage,
  onReglages,
}: {
  emails: EmailAdmin[]
  lire: (cle: string) => string
  changer: (valeurs: Record<string, string | null>) => void
  pilotage: Pilotage
  onReglages: () => void
}) {
  const listes: Record<Liste, EmailAdmin[]> = {
    a_valider: emailsADecider(emails),
    programmes: emails.filter((e) => e.statut === 'programme' || e.statut === 'en_cours'),
    historique: emails.filter((e) => e.statut === 'envoye' || e.statut === 'ecarte'),
  }
  const demandee = lire('liste') as Liste
  const liste: Liste = demandee in listes ? demandee : 'a_valider'
  const vides: Record<Liste, string> = {
    a_valider: 'Aucun email n’attend ta validation.',
    programmes: 'Aucun email programmé. Seuls les envois en mode « Automatique » et les emails aux formateurs en ont.',
    historique: 'Aucun email envoyé pour l’instant.',
  }

  return (
    <section aria-label="Emails" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Choix
          libelle="Emails affichés"
          valeur={liste}
          onChange={(v) => changer({ liste: v === 'a_valider' ? null : v })}
          options={[
            { cle: 'a_valider', libelle: 'À valider', nombre: listes.a_valider.length },
            { cle: 'programmes', libelle: 'Programmés', nombre: listes.programmes.length },
            { cle: 'historique', libelle: 'Historique' },
          ]}
        />
        <button type="button" className={BOUTON_LEGER} onClick={onReglages}>
          Réglages des emails
        </button>
      </div>
      {listes[liste].length === 0 ? (
        <p className="rounded-carte border border-trait bg-blanc p-5 text-base">{vides[liste]}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc">
          {listes[liste].map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => pilotage.ouvrir({ email: e.id })}
                className="grid w-full gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-selectionDoux sm:px-5 lg:grid-cols-[12rem_minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-center"
              >
                <span>
                  <PastilleEmail type={e.type} />
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{e.organisme ?? 'Organisme inconnu'}</span>
                  <span className="block text-sm text-gris [overflow-wrap:anywhere]">
                    {e.contact ?? 'Sans nom'}
                    {e.email && ` · ${e.email}`}
                    {Boolean(e.injoignables) && ` · ${e.injoignables} adresse${e.injoignables! > 1 ? 's' : ''} qui ne marche${e.injoignables! > 1 ? 'nt' : ''} pas`}
                  </span>
                </span>
                <span className="min-w-0 text-sm text-gris [overflow-wrap:anywhere]">{resumeSeances(e)}</span>
                <span className="text-sm font-semibold lg:text-right">{e.statut === 'a_valider' && !e.bloque ? <span className="text-vert underline underline-offset-4">Relire</span> : etatEmail(e)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {liste === 'historique' && listes.historique.length > 0 && <p className="text-sm text-gris">Les 50 derniers emails traités.</p>}
    </section>
  )
}
