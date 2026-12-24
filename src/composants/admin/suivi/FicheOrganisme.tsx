import { useState } from 'react'
import { reglerParticipantsIA } from '../../../lib/administrationIA'
import { messageErreur } from '../../../lib/erreurs'
import {
  ADRESSE_SUIVI,
  arreterAgendasContact,
  deconnecterContact,
  demanderLien,
  horaire,
  jourCourt,
  reglerContact,
  reglerEmailsParticipants,
  reglerInscriptions,
  reglerOrganisme,
  type ContactAdmin,
  type EmailAdmin,
  type ModeEmail,
  type OrganismeAdmin,
} from '../../../lib/suivi'
import Fenetre from '../../Fenetre'
import { MenuActions, type ActionMenu } from '../../MenuActions'
import { Avis } from '../../suivi/Elements'
import AjouterContact from '../ContactsSuivi'
import Interrupteur from '../Interrupteur'
import { dateHeure, MODES, nomOrganisme, useAction, type LigneSeance, type Pilotage } from './commun'
import { Manques, PastilleEmail, PastilleStatut } from './Pastilles'
import { etatEmail } from './VueEmails'

// Fiche d'un organisme : qui peut se connecter, page client, emails, et ses séances.
export default function FicheOrganisme({
  organisme: o,
  seances,
  emails,
  seanceDepart,
  inscriptions,
  emailsParticipants,
  participantsIA,
  pilotage,
}: {
  organisme: OrganismeAdmin
  seances: LigneSeance[]
  emails: EmailAdmin[]
  /** Séance d'où vient la demande d'ajouter une personne. */
  seanceDepart?: string
  /** Null : réglage pas encore lu. */
  inscriptions: boolean | null
  emailsParticipants: ModeEmail
  /** Claude ou ChatGPT peuvent-ils lire et compléter ses listes ? Null : pas encore lu. */
  participantsIA: boolean | null
  pilotage: Pilotage
}) {
  const { occupe, erreur, info, agir } = useAction(pilotage.recharger)
  return (
    // Un clic à côté ne ferme pas : la saisie d'un nouveau contact serait perdue.
    <Fenetre variante="volet" titre={nomOrganisme(o)} surtitre="Organisme" fermerDehors={false} onFermer={pilotage.fermer}>
      <div className="flex flex-col gap-6">
        {info && <Avis>{info}</Avis>}
        {erreur && <Avis erreur>{erreur}</Avis>}

        <section aria-label="Page client et emails" className="flex flex-col gap-3">
          <Interrupteur
            actif={o.suivi_client}
            disabled={occupe}
            libelle="Page client"
            aide={o.suivi_client ? 'Ses contacts voient ses séances confirmées.' : 'Ni page ni email : ses séances ne sont visibles qu’ici.'}
            onChange={(v) => void agir(() => reglerOrganisme(o.id, v, o.mode_email === 'jamais' && v ? 'a_valider' : o.mode_email))}
          />
          {o.suivi_client && (
            <label className="flex flex-col gap-1">
              <span className="text-base font-semibold">Confirmations et rappels</span>
              <select
                className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base"
                value={o.mode_email}
                disabled={occupe}
                onChange={(e) => {
                  const mode = e.target.value as ModeEmail
                  void agir(() => reglerOrganisme(o.id, true, mode))
                }}
              >
                {MODES.map((m) => (
                  <option key={m.valeur} value={m.valeur}>
                    {m.libelle}
                  </option>
                ))}
              </select>
              {o.mode_email === 'jamais' ? (
                <span className="text-base font-semibold">Cet organisme ne reçoit aucun email, pas même une annulation. Préviens-le toi-même.</span>
              ) : (
                <span className="text-sm text-gris">
                  {o.mode_email === 'automatique' && 'Les emails partent entre 8 h et 19 h, les rappels en semaine. '}
                  Une modification ou une annulation attend toujours ta validation.
                </span>
              )}
            </label>
          )}
        </section>

        {inscriptions !== null && (
          <section aria-label="Inscriptions" className="flex flex-col gap-3">
            <Interrupteur
              actif={inscriptions}
              disabled={occupe}
              libelle="Inscriptions dans REVOLia Live"
              aide={
                inscriptions
                  ? 'La liste des participants se remplit dans la fiche de chaque séance : par toi, par le formateur et par l’organisme s’il a une page client.'
                  : 'L’organisme gère ses inscrits ailleurs. Une liste déjà remplie est gardée, mais cachée.'
              }
              onChange={(v) => void agir(() => reglerInscriptions(o.id, v))}
            />
            {inscriptions && (
              <label className="flex flex-col gap-1">
                <span className="text-base font-semibold">Emails aux participants</span>
                <select
                  className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base"
                  value={emailsParticipants}
                  disabled={occupe}
                  onChange={(e) => {
                    const mode = e.target.value as ModeEmail
                    void agir(() => reglerEmailsParticipants(o.id, mode))
                  }}
                >
                  <option value="jamais">Jamais : l’organisme s’en charge</option>
                  <option value="a_valider">À valider : un clic par séance</option>
                  <option value="automatique">Automatique : inscriptions et rappels partent seuls</option>
                </select>
                <span className="text-sm text-gris">
                  {emailsParticipants === 'jamais'
                    ? 'Aucun email ne part vers les participants.'
                    : 'Une confirmation une heure après l’inscription, un rappel 7 jours et 2 jours avant (avec le lien de réunion). Un changement ou une annulation attend toujours ta validation.'}
                </span>
              </label>
            )}
            {inscriptions && participantsIA !== null && (
              <Interrupteur
                actif={participantsIA}
                disabled={occupe}
                libelle="Participants accessibles à l’IA"
                aide={
                  !participantsIA
                    ? 'Claude et ChatGPT ne peuvent ni lire ni compléter ses listes.'
                    : emailsParticipants === 'automatique'
                      ? 'Depuis ton connecteur d’administration : lire ses listes. Ajouter ou corriger quelqu’un se fait ici, car les emails partent seuls.'
                      : 'Depuis ton connecteur d’administration : lire et compléter ses listes. Ces données passent alors par Claude ou ChatGPT.'
                }
                onChange={(v) => void agir(() => reglerParticipantsIA(o.id, v))}
              />
            )}
          </section>
        )}

        {o.suivi_client && (
          <section aria-labelledby="t-personnes" className="flex flex-col gap-2">
            <h3 id="t-personnes" className="text-lg">
              Personnes qui peuvent se connecter
            </h3>
            {o.contacts.length === 0 ? (
              <p className="text-base">Personne pour l’instant.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
                {o.contacts.map((c) => (
                  <Personne key={c.id} contact={c} occupe={occupe} agir={agir} />
                ))}
              </ul>
            )}
            <p className="text-sm text-gris">
              Chacune tape son email sur {ADRESSE_SUIVI.replace(/^https:\/\//, '')} et reçoit un lien valable 15 minutes.
            </p>
            <AjouterContact
              organisme={o}
              occupe={occupe}
              seanceDepart={seanceDepart}
              apres={async (b) => {
                await agir(() => pilotage.apresContact(b, true))
              }}
            />
          </section>
        )}

        <section aria-labelledby="t-seances-o" className="flex flex-col gap-2">
          <h3 id="t-seances-o" className="text-lg">
            Séances à venir
          </h3>
          {seances.length === 0 ? (
            <p className="text-base text-gris">Aucune séance à venir.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-champ border border-trait">
              {seances.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => pilotage.ouvrir({ seance: s.id })} className="flex w-full flex-col gap-1 px-4 py-2.5 text-left hover:bg-brume">
                    <span className={`font-semibold leading-snug [overflow-wrap:anywhere] ${s.annulee ? 'text-gris line-through' : ''}`}>{s.titre}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gris">
                      {jourCourt(s.debut)} · {horaire(s)}
                      <PastilleStatut seance={s} />
                    </span>
                    {s.aCompleter && <Manques alertes={s.manques} />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {emails.length > 0 && (
          <section aria-labelledby="t-emails-o" className="flex flex-col gap-2">
            <h3 id="t-emails-o" className="text-lg">
              Emails
            </h3>
            <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-champ border border-trait">
              {emails.map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => pilotage.ouvrir({ email: e.id })} className="flex min-h-[48px] w-full flex-wrap items-center justify-between gap-2 px-4 py-2 text-left hover:bg-brume">
                    <span className="flex flex-wrap items-center gap-2">
                      <PastilleEmail type={e.type} /> {e.contact}
                    </span>
                    <span className="text-sm text-gris">{etatEmail(e)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Fenetre>
  )
}

function Personne({ contact: c, occupe, agir }: { contact: ContactAdmin; occupe: boolean; agir: (action: () => Promise<string | void>) => Promise<boolean> }) {
  const [envoi, setEnvoi] = useState<string | null>(null)
  async function envoyerLien() {
    setEnvoi('Envoi…')
    try {
      await demanderLien(c.email ?? '')
      setEnvoi('Si cette personne peut se connecter, elle vient de recevoir son lien (valable 15 minutes).')
    } catch (e) {
      setEnvoi(messageErreur(e))
    }
  }
  const etat = c.acces_coupe
    ? 'Accès coupé'
    : [
        c.derniere_visite_le ? `Dernière visite ${dateHeure(c.derniere_visite_le)}` : 'Aucune visite pour l’instant',
        c.connexions_actives > 0 && `${c.connexions_actives} appareil${c.connexions_actives > 1 ? 's' : ''} connecté${c.connexions_actives > 1 ? 's' : ''}`,
        c.agendas_actifs > 0 &&
          `${c.agendas_actifs} agenda${c.agendas_actifs > 1 ? 's' : ''} synchronisé${c.agendas_actifs > 1 ? 's' : ''} (${c.agenda_lu_le ? `dernière lecture ${dateHeure(c.agenda_lu_le)}` : 'pas encore lu'})`,
      ]
        .filter(Boolean)
        .join(' · ')
  const actions: ActionMenu[] = [
    { libelle: 'Voir sa page', onChoisir: () => window.open(`/admin/suivi/apercu/${c.id}`, '_blank', 'noopener') },
    ...(c.acces_coupe ? [] : [{ libelle: 'Lui envoyer un lien de connexion', onChoisir: () => void envoyerLien() }]),
    ...(!c.acces_coupe && c.connexions_actives > 0 ? [{ libelle: 'Déconnecter ses appareils', onChoisir: () => void agir(() => deconnecterContact(c.id)) }] : []),
    ...(c.agendas_actifs > 0 ? [{ libelle: 'Arrêter ses agendas synchronisés', onChoisir: () => void agir(() => arreterAgendasContact(c.id)) }] : []),
    { libelle: c.acces_coupe ? 'Rendre l’accès' : 'Couper l’accès', separee: true, onChoisir: () => void agir(() => reglerContact(c.id, c.acces_coupe)) },
  ]
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 px-4 py-3">
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className="font-semibold">{c.nom || 'Sans nom'}</p>
        <p className="text-sm text-gris">{c.email ?? 'Pas d’email dans Notion : ne peut pas se connecter'}</p>
        {c.email && <p className="text-sm text-gris">{etat}</p>}
      </div>
      {c.email && <MenuActions libelleBouton={`Actions pour ${c.nom || c.email}`} disabled={occupe || envoi === 'Envoi…'} focusApresChoix actions={actions} />}
      {envoi && (
        <p role="status" className="w-full pt-1 text-sm font-semibold">
          {envoi}
        </p>
      )}
    </li>
  )
}
