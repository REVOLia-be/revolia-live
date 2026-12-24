import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import EspaceFormateur from '../composants/EspaceFormateur'
import Fenetre from '../composants/Fenetre'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import CalendrierMois from '../composants/suivi/CalendrierMois'
import { BlocDate, BOUTON, BOUTON_LEGER, Choix, Ligne, Lignes } from '../composants/suivi/Elements'
import FenetreAgenda from '../composants/suivi/FenetreAgenda'
import MesJours from '../composants/suivi/MesJours'
import Participants, { quitterSaisie } from '../composants/suivi/Participants'
import { useParametres } from '../composants/suivi/useParametres'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import {
  AGENDAS_FORMATEUR,
  cleMois,
  delai,
  horaire,
  jourLong,
  libelleMois,
  LIBELLES_STATUT,
  lirePlanning,
  PARTICIPANTS_FORMATEUR,
  participantsPrevus,
  type PlanningFormateur,
  type SeanceFormateur,
} from '../lib/suivi'

// « Mon planning » : les formations confirmées attribuées au formateur connecté, la synchronisation avec son agenda,
// et les jours qu'il indique libres ou réservés à REVOLia.
// Le compte est relié à la fiche « Formateurs » de Notion par l'adresse email. Voir docs/SPEC-SUIVI-CLIENT.md.

export default function MonPlanning() {
  const formateur = useFormateur()

  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Accès refusé</h1>
        <p className="text-lg">Ce compte n'est pas encore autorisé comme formateur.</p>
        <p className="text-lg">Demande à JF de t'ajouter, puis reconnecte-toi.</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="planning" estAdmin={formateur.est_admin}>
      <Planning />
    </EspaceFormateur>
  )
}

const lieu = (s: SeanceFormateur) => (s.en_ligne ? 'En ligne' : s.lieu || 'Lieu à confirmer')
const finie = (s: SeanceFormateur, maintenant: number) =>
  s.statut === 'realisee' || (s.statut === 'annulee' && s.debut !== null && Date.parse(s.fin ?? s.debut) < maintenant)

type Vue = 'liste' | 'calendrier' | 'passees' | 'jours'
const VUES: { cle: Vue; libelle: string }[] = [
  { cle: 'liste', libelle: 'À venir' },
  { cle: 'calendrier', libelle: 'Calendrier' },
  { cle: 'passees', libelle: 'Passées' },
  { cle: 'jours', libelle: 'Mes jours' },
]

function Planning() {
  const [page, setPage] = useState<PlanningFormateur | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [synchro, setSynchro] = useState(false)
  const [saisie, setSaisie] = useState(false)
  const { lire, changer, fermerFiche } = useParametres()

  const charger = useCallback(async () => {
    setErreur(null)
    try {
      setPage(await lirePlanning())
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])
  useEffect(() => {
    void charger()
  }, [charger])

  if (!page) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col items-start gap-4">
        <h1 className="text-3xl">Mon planning</h1>
        {erreur ? (
          <>
            <p role="alert" className="text-lg">
              {erreur}
            </p>
            <button type="button" className={BOUTON} onClick={() => void charger()}>
              Réessayer
            </button>
          </>
        ) : (
          <p className="text-lg">Un instant…</p>
        )}
      </main>
    )
  }

  const maintenant = Date.parse(page.maintenant)
  const aVenir = page.seances.filter((s) => !finie(s, maintenant))
  const passees = page.seances.filter((s) => finie(s, maintenant)).reverse()
  const vue = VUES.find((v) => v.cle === lire('vue'))?.cle ?? 'liste'
  const mois = /^\d{4}-(0[1-9]|1[0-2])$/.test(lire('mois')) ? lire('mois') : cleMois(aVenir.find((s) => s.debut)?.debut ?? maintenant)
  const ouverte = page.seances.find((s) => s.id === lire('seance'))
  const fermer = () => quitterSaisie(saisie) && fermerFiche(['seance'])
  const ouvrir = (id: string) => changer({ seance: id }, true)

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl">Mon planning</h1>
          <p className="mt-1 text-base text-gris">Les formations confirmées que tu donnes pour REVOLia.</p>
        </div>
        {page.relie && (
          <button type="button" className={BOUTON} onClick={() => setSynchro(true)}>
            Synchroniser mon agenda
          </button>
        )}
      </div>

      {!page.relie ? (
        <section className="flex flex-col gap-2 rounded-carte border border-trait bg-blanc p-5 text-base">
          <h2 className="text-xl">Ton planning n’est pas encore relié</h2>
          <p>
            Aucune fiche de formateur ne porte l’adresse <b className="font-semibold [overflow-wrap:anywhere]">{page.email}</b>.
          </p>
          <p>Demande à JF de mettre cette adresse dans ta fiche « Formateurs ». Ton planning apparaîtra ici dans les 15 minutes.</p>
        </section>
      ) : (
        <>
          <Choix
            libelle="Affichage"
            valeur={vue}
            onChange={(v) => changer({ vue: v === 'liste' ? null : v })}
            options={VUES}
          />
          {vue === 'jours' ? (
            <MesJours seances={page.seances} maintenant={maintenant} />
          ) : vue === 'calendrier' ? (
            <CalendrierMois
              mois={mois}
              onMois={(m) => changer({ mois: m })}
              maintenant={maintenant}
              onOuvrir={ouvrir}
              evenements={page.seances.map((s) => ({ ...s, ton: s.statut === 'annulee' ? 'barre' : s.statut === 'realisee' ? 'passe' : 'plein' }))}
            />
          ) : (
            <Liste
              seances={vue === 'passees' ? passees : aVenir}
              maintenant={maintenant}
              vide={vue === 'passees' ? 'Aucune formation passée pour le moment.' : 'Aucune formation à venir. Dès qu’une formation confirmée te sera attribuée, elle apparaîtra ici.'}
              onOuvrir={ouvrir}
            />
          )}
          {page.mis_a_jour_le && vue !== 'jours' && (
            <p className="text-sm text-gris">
              Informations mises à jour le{' '}
              {new Date(page.mis_a_jour_le).toLocaleString('fr-BE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })}.
            </p>
          )}
        </>
      )}

      {ouverte && (
        <Fenetre
          key={ouverte.id}
          titre={ouverte.titre}
          surtitre={<Statut seance={ouverte} maintenant={maintenant} />}
          fermerDehors={!saisie}
          onFermer={fermer}
          pied={
            <div className="flex justify-end">
              <button type="button" className={BOUTON_LEGER} onClick={fermer}>
                Fermer
              </button>
            </div>
          }
        >
          <Lignes>
            {ouverte.organisme && <Ligne terme="Organisme">{ouverte.organisme}</Ligne>}
            <Ligne terme="Date">{jourLong(ouverte.debut)}</Ligne>
            <Ligne terme="Horaire">{horaire(ouverte)}</Ligne>
            <Ligne terme="Lieu">{lieu(ouverte)}</Ligne>
            {/* Nombre inconnu : on ne l'invente pas (comme dans les rappels par email). */}
            {ouverte.participants_prevus !== null && <Ligne terme="Participants">{participantsPrevus(ouverte.participants_prevus)}</Ligne>}
          </Lignes>
          {ouverte.statut !== 'annulee' && (
            <div className="mt-5">
              <Participants tu seance={ouverte.id} acces={PARTICIPANTS_FORMATEUR} onSaisie={setSaisie} />
            </div>
          )}
        </Fenetre>
      )}
      {synchro && <FenetreAgenda tu acces={AGENDAS_FORMATEUR} onFermer={() => setSynchro(false)} />}
    </main>
  )
}

function Statut({ seance: s, maintenant }: { seance: SeanceFormateur; maintenant: number }) {
  if (s.statut === 'annulee') return <span className="inline-block rounded-pilule bg-annulation px-3 py-1 text-sm font-semibold text-blanc">Annulée</span>
  if (s.statut === 'realisee') return <span className="inline-block rounded-pilule bg-neutre px-3 py-1 text-sm font-semibold">{LIBELLES_STATUT.realisee}</span>
  const quand = delai(s.debut, maintenant)
  return quand ? <span className="inline-block rounded-pilule bg-selectionDoux px-3 py-1 text-sm font-semibold">{quand}</span> : null
}

function Liste({ seances, maintenant, vide, onOuvrir }: { seances: SeanceFormateur[]; maintenant: number; vide: string; onOuvrir: (id: string) => void }) {
  if (seances.length === 0) return <p className="rounded-carte border border-trait bg-blanc p-5 text-base">{vide}</p>
  // Un titre par mois, comme sur la page des organismes.
  const groupes = new Map<string, SeanceFormateur[]>()
  for (const s of seances) {
    const mois = s.debut ? cleMois(s.debut) : ''
    groupes.set(mois, [...(groupes.get(mois) ?? []), s])
  }
  return (
    <div className="flex flex-col gap-5">
      {[...groupes].map(([mois, liste]) => (
        <section key={mois} aria-label={mois ? libelleMois(mois) : 'Date à confirmer'} className="flex flex-col gap-2">
          <h2 className="text-lg">{mois ? libelleMois(mois) : 'Date à confirmer'}</h2>
          <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc">
            {liste.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => onOuvrir(s.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-selectionDoux">
                  <BlocDate iso={s.debut} attenue={s.statut !== 'confirmee'} />
                  <span className="min-w-0 flex-1">
                    <span className="sr-only">{jourLong(s.debut)}, </span>
                    <span className={`block text-base font-semibold leading-snug [overflow-wrap:anywhere] ${s.statut === 'annulee' ? 'text-gris line-through' : ''}`}>{s.titre}</span>
                    <span className="mt-0.5 block text-sm text-gris [overflow-wrap:anywhere]">{[s.organisme, horaire(s), lieu(s)].filter(Boolean).join(' · ')}</span>
                    <span className="mt-1.5 block sm:hidden">
                      <Statut seance={s} maintenant={maintenant} />
                    </span>
                  </span>
                  <span className="hidden shrink-0 sm:block">
                    <Statut seance={s} maintenant={maintenant} />
                  </span>
                  <span aria-hidden className="text-xl text-gris">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
