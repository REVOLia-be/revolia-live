import type { ReactNode } from 'react'
import { delai, horaire, jourCourt, seanceAnnulee, type EmailAdmin, type InscriptionsAdmin, type OrganismeAdmin } from '../../../lib/suivi'
import { BlocDate, LIEN } from '../../suivi/Elements'
import { modeCourt, nomOrganisme, type LigneSeance, type Pilotage } from './commun'
import { EtatListe, Manques, PastilleEmail, PastilleStatut } from './Pastilles'

// Vue d'ensemble : ce qui attend une décision à gauche, ce qui arrive à droite. Chaque ligne ouvre sa fiche.

const LIGNE = 'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-brume sm:px-5'

export default function VueEnsemble({
  emails: lus,
  seances,
  organismes,
  listes,
  maintenant,
  pilotage,
  onVue,
}: {
  /** null : la liste des emails n'a pas pu être lue. */
  emails: EmailAdmin[] | null
  seances: LigneSeance[]
  organismes: OrganismeAdmin[]
  listes: InscriptionsAdmin['seances']
  maintenant: number
  pilotage: Pilotage
  onVue: (vue: string, filtre?: string) => void
}) {
  const emails = lus ?? []
  const aCompleter = seances.filter((s) => s.aCompleter)
  const prochaines = seances.filter((s) => !s.annulee && s.debut)
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-5">
        <Bloc titre="Emails à valider" nombre={emails.length} reste={emails.length - 5} onTout={() => onVue('emails')} vide={lus ? 'Aucun email n’attend ta validation.' : 'La liste des emails n’a pas pu être lue. Recharge la page dans un instant.'}>
          {emails.slice(0, 5).map((e) => (
            <li key={e.id}>
              <button type="button" className={`${LIGNE} flex-wrap justify-between`} onClick={() => pilotage.ouvrir({ email: e.id })}>
                <span className="min-w-0 flex-1 basis-60">
                  <span className="flex flex-wrap items-center gap-2">
                    <PastilleEmail type={e.type} />
                    <span className="font-semibold [overflow-wrap:anywhere]">{e.organisme ?? 'Organisme inconnu'}</span>
                  </span>
                  <span className="mt-1 block text-sm text-gris [overflow-wrap:anywhere]">
                    {e.contact ?? 'Sans nom'} · {resumeSeances(e)}
                  </span>
                  {(e.bloque || e.statut === 'erreur') && <span className="mt-1 block text-sm font-semibold">{e.bloque ? 'Ne peut pas partir pour l’instant' : 'L’envoi a échoué'}</span>}
                </span>
                <span className="self-center font-semibold text-vert underline underline-offset-4">Relire</span>
              </button>
            </li>
          ))}
        </Bloc>

        <Bloc
          titre="Séances à compléter"
          nombre={aCompleter.length}
          reste={aCompleter.length - 5}
          onTout={() => onVue('seances', 'a_completer')}
          vide="Toutes les séances confirmées sont complètes."
        >
          {aCompleter.slice(0, 5).map((s) => (
            <li key={s.id}>
              <button type="button" className={LIGNE} onClick={() => pilotage.ouvrir({ seance: s.id })}>
                <BlocDate iso={s.debut} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{s.titre}</span>
                  <span className="mb-1.5 block text-sm text-gris [overflow-wrap:anywhere]">{nomOrganisme(s.organisme)}</span>
                  <Manques alertes={s.manques} />
                </span>
              </button>
            </li>
          ))}
        </Bloc>
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Bloc titre="Prochaines séances" reste={prochaines.length - 6} onTout={() => onVue('seances')} vide="Aucune séance à venir.">
          {prochaines.slice(0, 6).map((s) => (
            <li key={s.id}>
              <button type="button" className={LIGNE} onClick={() => pilotage.ouvrir({ seance: s.id })}>
                <BlocDate iso={s.debut} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{s.titre}</span>
                  <span className="block text-sm text-gris [overflow-wrap:anywhere]">{nomOrganisme(s.organisme)}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="text-gris">
                      {[delai(s.debut, maintenant), horaire(s)].filter(Boolean).join(' · ')}
                    </span>
                    {!s.statut_client && <PastilleStatut seance={s} />}
                    <EtatListe liste={listes[s.id]} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </Bloc>

        <Bloc titre="Organismes" reste={organismes.length - 6} onTout={() => onVue('organismes')} vide="Aucun organisme pour l’instant.">
          {organismes.slice(0, 6).map((o) => {
            const aVenir = o.seances.filter((s) => !seanceAnnulee(s)).length
            return (
            <li key={o.id}>
              <button type="button" className={`${LIGNE} items-center justify-between`} onClick={() => pilotage.ouvrir({ organisme: o.id })}>
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug [overflow-wrap:anywhere]">{nomOrganisme(o)}</span>
                  <span className="block text-sm text-gris">
                    {aVenir} séance{aVenir > 1 ? 's' : ''} à venir
                    {o.suivi_client && ` · ${o.contacts.length === 0 ? 'aucun contact' : `${o.contacts.length} contact${o.contacts.length > 1 ? 's' : ''}`}`}
                  </span>
                </span>
                <span className="shrink-0 text-right text-sm text-gris">{o.suivi_client ? <>Emails : {modeCourt(o).toLowerCase()}</> : 'Pas de page client'}</span>
              </button>
            </li>
            )
          })}
        </Bloc>
      </div>
    </div>
  )
}

export function resumeSeances(e: EmailAdmin): string {
  const s = e.seances ?? []
  if (s.length === 0) return 'Séance introuvable'
  if (s.length > 1) return `${s.length} séances à partir du ${jourCourt(s[0].debut)}`
  return `${jourCourt(s[0].debut)} · ${s[0].titre}`
}

function Bloc({
  titre,
  nombre,
  reste,
  onTout,
  vide,
  children,
}: {
  titre: string
  nombre?: number
  reste: number
  onTout: () => void
  vide: string
  children: ReactNode[]
}) {
  return (
    <section aria-label={titre} className="overflow-hidden rounded-carte border border-trait bg-blanc">
      <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-trait px-4 sm:px-5">
        <h2 className="text-xl">
          {titre}
          {nombre !== undefined && nombre > 0 && <span className="ml-2 font-texte text-base font-semibold tabular-nums text-gris">{nombre}</span>}
        </h2>
        {children.length > 0 && (
          <button type="button" className={`${LIEN} shrink-0`} onClick={onTout} aria-label={`Tout voir : ${titre}`}>
            {reste > 0 ? `Voir les ${children.length + reste}` : 'Tout voir'}
          </button>
        )}
      </div>
      {children.length === 0 ? <p className="px-5 py-4 text-base text-gris">{vide}</p> : <ul className="divide-y divide-trait">{children}</ul>}
    </section>
  )
}
