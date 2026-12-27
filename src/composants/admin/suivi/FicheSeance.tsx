import { useState } from 'react'
import { contactsActifs, horaire, jourLong, PARTICIPANTS_ADMIN, participantsPrevus, statutTexte, type Alerte, type FormateurAdmin, type InscriptionsAdmin } from '../../../lib/suivi'
import { reglerApresSeance } from '../../../lib/apres'
import Fenetre from '../../Fenetre'
import Interrupteur from '../Interrupteur'
import { LienExterne } from '../../Pictos'
import { Avis, BOUTON_LEGER, Ligne, Lignes, LIEN } from '../../suivi/Elements'
import Participants, { quitterSaisie } from '../../suivi/Participants'
import { ActionsContact } from '../ContactsSuivi'
import { lienNotion, nomOrganisme, useAction, type LigneSeance, type Pilotage } from './commun'
import ChoixFormateur from './ChoixFormateur'
import { Manques, PastilleStatut } from './Pastilles'

// Où corriger ce qui manque.
const CONSEILS: Partial<Record<Alerte, string>> = {
  organisme_manquant: 'Dans Notion, relie la commande à un organisme de formation.',
  organisme_a_verifier: 'Dans Notion, garde un seul organisme de formation sur la commande.',
  date_manquante: 'Dans Notion, encode la date de la formation.',
  horaire_manquant: 'Dans Notion, encode l’heure de début et l’heure de fin.',
  lieu_a_confirmer: 'Dans Notion, encode le lieu (ou choisis « En ligne »).',
}

export default function FicheSeance({
  seance: s,
  formateurs,
  inscriptions,
  reunion,
  apres,
  pilotage,
}: {
  seance: LigneSeance
  formateurs: FormateurAdmin[]
  /** Les inscriptions de cet organisme se font dans l'application. */
  inscriptions: boolean
  /** Null : séance passée, annulée, ou inscriptions pas gérées ici. */
  reunion: InscriptionsAdmin['seances'][string] | null
  /** Exercices après la formation : organisme autorisé, formation activée. Null : pas encore lu. */
  apres: { organisme: boolean; seance: boolean } | null
  pilotage: Pilotage
}) {
  const [saisie, setSaisie] = useState(false)
  const { occupe, erreur, info, agir } = useAction(pilotage.recharger)
  const o = s.organisme
  const conseils = s.manques.map((a) => CONSEILS[a]).filter(Boolean)
  const actifs = contactsActifs(o, s)
  // Sans contact, la solution se trouve dans l'encadré qui signale le manque.
  const dansEncadre = !s.annulee && s.manques.includes('contact_manquant') && actifs.length === 0
  const actions = o && (
    <div className="flex flex-col gap-1">
      <ActionsContact
        organisme={o}
        seance={s}
        occupe={occupe}
        changer={async (action, ajout) => {
          await agir(async () => pilotage.apresContact(await action(), ajout))
        }}
      />
      {!s.annulee && (
        <button type="button" className={`${LIEN} self-start`} disabled={occupe} onClick={() => pilotage.ouvrir({ organisme: o.id, ajout: s.id })}>
          {actifs.length === 0 ? 'Choisir une autre personne' : 'Ajouter une personne'}
        </button>
      )}
    </div>
  )
  return (
    <Fenetre
      variante="volet"
      titre={s.titre || 'Séance sans titre'}
      surtitre={
        <span className="mb-1.5 flex flex-wrap items-center gap-2">
          <PastilleStatut seance={s} />
          <span>{s.visible ? `Le client voit : ${statutTexte({ ...s, statut: s.statut_client! }).toLowerCase()}` : 'Invisible pour le client'}</span>
        </span>
      }
      fermerDehors={!saisie}
      onFermer={() => quitterSaisie(saisie) && pilotage.fermer()}
      pied={
        <div className="flex flex-wrap items-center gap-2">
          <a className={`${BOUTON_LEGER} max-sm:flex-1`} href={lienNotion(s.notion_id)} target="_blank" rel="noopener noreferrer">
            Ouvrir dans Notion
            <LienExterne taille={16} />
          </a>
          {o && (
            <button type="button" className={`${BOUTON_LEGER} max-sm:flex-1`} onClick={() => quitterSaisie(saisie) && pilotage.ouvrir({ organisme: o.id })}>
              Voir l’organisme
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        {!s.annulee && s.manques.length > 0 && (
          <section aria-label="À compléter" className="flex flex-col gap-2 rounded-champ border-2 border-soleil p-4">
            <h3 className="text-lg">À compléter</h3>
            <Manques alertes={s.manques} />
            {dansEncadre && actions}
            {conseils.map((c) => (
              <p key={c} className="text-base">
                {c}
              </p>
            ))}
            {conseils.length > 0 && <p className="text-sm text-gris">L’application relit Notion toutes les 15 minutes, ou tout de suite avec « Synchroniser ».</p>}
          </section>
        )}

        <Lignes>
          <Ligne terme="Organisme">{nomOrganisme(o)}</Ligne>
          {s.sequence && <Ligne terme="Parcours">{s.sequence}</Ligne>}
          <Ligne terme="Date">{jourLong(s.debut)}</Ligne>
          <Ligne terme="Horaire">{horaire(s)}</Ligne>
          <Ligne terme="Lieu">{s.en_ligne ? 'En ligne' : (s.lieu ?? 'Lieu à confirmer')}</Ligne>
          {reunion?.en_ligne && (
            <Ligne terme="Lien de réunion">
              {reunion.lien ? (
                <>
                  <a className="underline underline-offset-4 [overflow-wrap:anywhere]" href={reunion.lien} target="_blank" rel="noopener noreferrer">
                    {reunion.lien}
                  </a>
                  {!reunion.lien_connu && <span className="block text-sm font-semibold">Service pas reconnu : le rappel J-2 attendra ta validation. Vérifie l’adresse.</span>}
                </>
              ) : (
                'Manquant : à mettre dans Notion, champ « url Zoom » (aussi pour Teams, Meet ou Circle)'
              )}
            </Ligne>
          )}
          <Ligne terme="Participants">{participantsPrevus(s.participants_prevus)}</Ligne>
          <Ligne terme="Bon de commande">{s.numero_po ?? '—'}</Ligne>
          <Ligne terme="Inscriptions">{s.inscriptions_par === 'client' ? 'Gérées par le client' : s.inscriptions_par === 'revolia' ? 'Gérées par REVOLia' : '—'}</Ligne>
        </Lignes>

        <ChoixFormateur seance={s} formateurs={formateurs} pilotage={pilotage} />

        {o && (
          <section aria-label="Contact suivi" className="flex flex-col gap-1">
            <h3 className="text-lg">Contact suivi</h3>
            {!o.suivi_client ? (
              <p className="text-base text-gris">Cet organisme n’a pas de page client : personne n’est prévenu.</p>
            ) : (
              <>
                {s.contacts.length === 0 ? (
                  <p className="text-base">Aucun contact : personne n’est prévenu pour cette séance.</p>
                ) : (
                  <ul className="text-base">
                    {s.contacts.map((c) => (
                      <li key={c.id} className="[overflow-wrap:anywhere]">
                        <b className="font-semibold">{c.nom}</b> · {c.email ?? 'pas d’email dans Notion'}
                        {!actifs.includes(c) && <b className="font-semibold"> · accès coupé</b>}
                      </li>
                    ))}
                  </ul>
                )}
                {s.contacts.length > 0 && actifs.length === 0 && <p className="text-base">Personne n’est prévenu pour cette séance.</p>}
                {!dansEncadre && actions}
              </>
            )}
          </section>
        )}
        {apres && o && !s.annulee && (
          <Interrupteur
            actif={apres.organisme && apres.seance}
            disabled={occupe || !apres.organisme}
            libelle="Exercices après cette formation"
            aide={
              !apres.organisme
                ? `${o.nom} est exclu : aucune de ses formations ne peut être activée. Réglage dans la fiche de l’organisme.`
                : apres.seance
                  ? 'Fiche et 3 exercices proposés en fin de session, si le formateur a préparé sa présentation.'
                  : 'Éteint : rien n’est proposé aux participants. Sur plusieurs jours, active seulement le dernier.'
            }
            onChange={(v) => {
              if (v || window.confirm('Éteindre les exercices pour cette formation ?\n\nLes envois prévus sont annulés et les adresses des inscrits sont effacées.')) void agir(() => reglerApresSeance(s.id, v))
            }}
          />
        )}
        {inscriptions && !s.annulee && <Participants tu seance={s.id} acces={PARTICIPANTS_ADMIN} onSaisie={setSaisie} onChangement={() => void pilotage.recharger()} />}
        {occupe && <p className="text-base">Enregistrement dans Notion…</p>}
        {info && <Avis>{info}</Avis>}
        {erreur && <Avis erreur>{erreur}</Avis>}
      </div>
    </Fenetre>
  )
}
