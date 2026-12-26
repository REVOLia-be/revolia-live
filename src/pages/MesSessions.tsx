import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import AccesRefuse from '../composants/AccesRefuse'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import { MenuActions, type ActionMenu } from '../composants/MenuActions'
import EspaceFormateur from '../composants/EspaceFormateur'
import Fenetre from '../composants/Fenetre'
import LiensReprise from '../composants/LiensReprise'
import Mascotte from '../composants/Mascotte'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { appelerRpc } from '../lib/api'
import { useFormateur } from '../lib/auth'
import { exporterSession } from '../lib/exporter'
import { messageErreur } from '../lib/erreurs'
import { reprises } from '../lib/modeAnimation'
import { supabase } from '../lib/supabase'

// QUIZ LANCÉS (les sessions) : retrouver une occurrence (date, heure, participants), reprendre la régie d'une session en cours,
// consulter une session terminée (résultats, projection, export). Sélectionner une ligne n'ouvre que des DÉTAILS de lecture :
// rien ne se lance, rien ne se termine. Une session terminée s'archive (réversible) ou, pour un administrateur, s'efface (définitif).
// Le statut est celui de la base (jamais déduit de la date ni du nombre de participants).

interface LigneSession {
  id: string
  titre: string
  code: string
  etat: 'attente' | 'question' | 'resultats' | 'bilan' | 'terminee'
  cree_le: string
  terminee_le: string | null
  quiz_id: string | null
  nb_participants: number | null
  archivee_le: string | null // rangée hors de la liste, sans rien effacer
}

const LIBELLES_ETAT: Record<LigneSession['etat'], string> = {
  attente: 'Pas encore commencée',
  question: 'En cours',
  resultats: 'En cours',
  bilan: 'Bilan affiché',
  terminee: 'Terminée',
}

const enCours = (s: LigneSession) => s.etat !== 'terminee'

// Heure de Bruxelles, quel que soit l'ordinateur.
const FUSEAU = 'Europe/Brussels'
const formatCourt = new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const formatCourtAnnee = new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const formatLong = new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const anneeBruxelles = (d: Date) => new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, year: 'numeric' }).format(d)

function dateCourte(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return (anneeBruxelles(d) === anneeBruxelles(new Date()) ? formatCourt : formatCourtAnnee).format(d)
}
function dateLongue(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : formatLong.format(d)
}

/** Minuscules et sans accents, pour que « securite » trouve « Sécurité ». */
function normaliser(texte: string): string {
  return texte.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr-BE').trim()
}

export default function MesSessions() {
  const formateur = useFormateur()

  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') return <AccesRefuse email={formateur.email} />
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton type="button" onClick={() => window.location.reload()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="sessions" estAdmin={formateur.est_admin}>
      <ListeSessions estAdmin={formateur.est_admin} />
    </EspaceFormateur>
  )
}

const classeLien =
  'inline-flex min-h-[44px] items-center justify-center rounded-champ bg-bouton px-5 font-titre text-base font-extrabold text-surBouton transition-colors hover:bg-boutonSurvol'
const classeLienSecondaire =
  'inline-flex min-h-[44px] items-center justify-center rounded-champ border-2 border-boutonContour bg-boutonSecondaire px-5 font-titre text-base font-extrabold text-boutonContour transition-colors hover:border-bouton hover:bg-bouton hover:text-surBouton'

/** Statut : « En cours » ressort (violet doux), « Terminée » reste neutre. Jamais de rouge. */
function PastilleEtat({ etat }: { etat: LigneSession['etat'] }) {
  const style =
    etat === 'question' || etat === 'resultats' || etat === 'bilan'
      ? 'bg-selectionDoux text-vertFonce'
      : etat === 'attente'
        ? 'border border-trait text-gris'
        : 'bg-brume text-gris'
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-pilule px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      {etat !== 'terminee' && <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-vert" />}
      {LIBELLES_ETAT[etat] ?? etat}
    </span>
  )
}

type Filtre = 'toutes' | 'en_cours' | 'terminees' | 'archivees'
type Tri = 'recentes' | 'anciennes' | 'titre'
const LIMITE = 1000 // plafond d'une lecture : au-delà, la liste ne montre que les plus récentes (et le dit)

function ListeSessions({ estAdmin }: { estAdmin: boolean }) {
  const navigate = useNavigate()
  const [sessions, setSessions] = useState<LigneSession[] | null>(null)
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [exportEnCours, setExportEnCours] = useState<string | null>(null)
  const [aTerminer, setATerminer] = useState<string | null>(null) // session en attente de confirmation
  const [finEnCours, setFinEnCours] = useState<string | null>(null)
  const [rangementEnCours, setRangementEnCours] = useState(false)
  const [message, setMessage] = useState<{ texte: string; annuler?: LigneSession } | null>(null) // ce qui vient d'être fait
  const [aEffacer, setAEffacer] = useState<LigneSession | null>(null) // administrateur : confirmation ouverte
  const [recherche, setRecherche] = useState('')
  const [filtre, setFiltre] = useState<Filtre>('toutes')
  const [activesOuvertes, setActivesOuvertes] = useState(false) // téléphone : bloc « sessions en cours » replié par défaut
  const [tri, setTri] = useState<Tri>('recentes')
  const [detail, setDetail] = useState<string | null>(null)
  const declencheur = useRef<HTMLElement | null>(null) // élément à re-focaliser à la fermeture du panneau

  const charger = useCallback(async () => {
    setErreurChargement(null)
    const { data, error } = await supabase
      .from('sessions')
      .select('id, titre, code, etat, cree_le, terminee_le, quiz_id, archivee_le, participants(count)')
      .order('cree_le', { ascending: false })
      .limit(LIMITE)
    if (error) {
      setErreurChargement(messageErreur(error))
      return
    }
    setSessions(
      ((data ?? []) as (Omit<LigneSession, 'nb_participants'> & { participants?: { count: number }[] })[]).map((l) => ({
        ...l,
        nb_participants: l.participants?.[0]?.count ?? null,
      })),
    )
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  async function exporter(session: LigneSession) {
    setExportEnCours(session.id)
    setErreur(null)
    try {
      await exporterSession(session.id, session.titre)
    } catch (e) {
      setErreur(`L'export n'a pas abouti. ${messageErreur(e)}`)
    } finally {
      setExportEnCours(null)
    }
  }

  async function terminer(session: LigneSession) {
    setFinEnCours(session.id)
    setErreur(null)
    try {
      await appelerRpc('archiver_session', { p_session: session.id })
      const maintenant = new Date().toISOString()
      setSessions((liste) => (liste ?? []).map((x) => (x.id === session.id ? { ...x, etat: 'terminee', terminee_le: maintenant } : x)))
      setATerminer(null)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setFinEnCours(null)
    }
  }

  /** Archiver ou restaurer : réversible, donc sans confirmation. */
  async function ranger(session: LigneSession, archiver: boolean) {
    setRangementEnCours(true)
    setErreur(null)
    setMessage(null)
    try {
      await appelerRpc('ranger_session', { p_session: session.id, p_archivee: archiver })
      const archivee_le = archiver ? new Date().toISOString() : null
      setSessions((liste) => (liste ?? []).map((x) => (x.id === session.id ? { ...x, archivee_le } : x)))
      if (detail === session.id) setDetail(null)
      setMessage(archiver ? { texte: `« ${session.titre} » est archivée.`, annuler: session } : { texte: `« ${session.titre} » est de retour dans la liste.` })
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setRangementEnCours(false)
    }
  }
  function effacee(session: LigneSession) {
    setSessions((liste) => (liste ?? []).filter((x) => x.id !== session.id))
    if (detail === session.id) setDetail(null)
    setAEffacer(null)
    setMessage({ texte: `La session « ${session.titre} » du ${dateCourte(session.cree_le)} est effacée.` })
  }

  function ouvrirDetail(id: string, depuis: HTMLElement | null) {
    declencheur.current = depuis
    setDetail(id)
  }
  /** Ouvre les détails de la session, directement sur la question « Terminer cette session ? ». */
  function demanderFin(s: LigneSession, depuis: HTMLElement | null) {
    ouvrirDetail(s.id, depuis)
    setATerminer(s.id)
  }
  function fermerDetail() {
    setDetail(null)
    setATerminer(null)
    const el = declencheur.current
    window.setTimeout(() => el?.focus(), 0)
  }

  const q = normaliser(recherche)
  const nonArchivees = (sessions ?? []).filter((s) => !s.archivee_le)
  const archivees = (sessions ?? []).filter((s) => s.archivee_le)
  const base = filtre === 'archivees' ? archivees : nonArchivees
  const visibles = base
    .filter((s) => (filtre === 'toutes' || filtre === 'archivees' ? true : filtre === 'en_cours' ? enCours(s) : !enCours(s)))
    .filter((s) => !q || normaliser(`${s.titre} ${s.code}`).includes(q))
    .sort((a, b) =>
      tri === 'titre'
        ? a.titre.localeCompare(b.titre, 'fr-BE', { sensitivity: 'base' }) || b.cree_le.localeCompare(a.cree_le)
        : tri === 'anciennes'
          ? a.cree_le.localeCompare(b.cree_le)
          : b.cree_le.localeCompare(a.cree_le),
    )
  const actives = (sessions ?? []).filter(enCours)
  const choisie = sessions?.find((s) => s.id === detail) ?? null
  const tronquee = (sessions?.length ?? 0) >= LIMITE

  const actionsMenu = (s: LigneSession): ActionMenu[] => [
    { libelle: 'Voir les détails', onChoisir: () => ouvrirDetail(s.id, document.getElementById(`ligne-${s.id}`)) },
    { libelle: 'Voir les résultats', onChoisir: () => navigate(`/formateur/resultats/${s.id}`) },
    ...(enCours(s)
      ? reprises(s.id).map((r) => ({ libelle: r.libelle, onChoisir: () => void window.open(r.adresse, r.fenetre) }))
      : [{ libelle: 'Voir la projection', onChoisir: () => void window.open(`/presenter/${s.id}`, `revolia-projection-${s.id}`) }]),
    { libelle: exportEnCours === s.id ? 'Export en cours…' : 'Exporter (CSV)', onChoisir: () => void exporter(s) },
    ...(enCours(s)
      ? [
          {
            libelle: 'Terminer la session…',
            onChoisir: () => demanderFin(s, document.getElementById(`ligne-${s.id}`)),
          },
          { libelle: 'Archiver (une fois terminée)', onChoisir: () => {}, desactive: true, separee: true },
          ...(estAdmin ? [{ libelle: 'Effacer (une fois terminée)', onChoisir: () => {}, desactive: true }] : []),
        ]
      : [
          { libelle: s.archivee_le ? 'Restaurer' : 'Archiver', onChoisir: () => void ranger(s, !s.archivee_le), separee: true },
          ...(estAdmin ? [{ libelle: 'Effacer…', onChoisir: () => setAEffacer(s) }] : []),
        ]),
  ]

  const actionPrincipale = (s: LigneSession) =>
    enCours(s) ? (
      <Link to={reprises(s.id)[0].adresse} className={classeLien} onClick={(e) => e.stopPropagation()}>
        {reprises(s.id)[0].libelle}
      </Link>
    ) : (
      <Link to={`/formateur/resultats/${s.id}`} className={classeLienSecondaire} onClick={(e) => e.stopPropagation()}>
        Consulter
      </Link>
    )

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <p className="surtitre text-gris">Espace formateur</p>
        <h1 className="text-4xl">Mes sessions</h1>
        <p className="mt-1 text-base text-gris">Chaque lancement d'une présentation crée une session. Reprends celle qui est en cours, ou relis les résultats des autres.</p>
      </div>

      {/* Sessions non terminées : accès rapide, en dehors des filtres de la liste.
          Ordinateur : toujours dépliées (les trois plus récentes). Téléphone : une ligne compacte, à déplier. */}
      {actives.length > 0 && (
        <section aria-labelledby="t-actives" className="flex flex-col gap-3 rounded-carte border-2 border-vert bg-selectionDoux p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id="t-actives" className="flex items-center gap-2 font-titre text-lg font-extrabold leading-snug">
                <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-vert" />
                {actives.length} session{actives.length > 1 ? 's' : ''} en cours
              </h2>
              <p className="text-sm text-gris">Accès rapide, en dehors des filtres ci-dessous.</p>
            </div>
            <button
              type="button"
              aria-expanded={activesOuvertes}
              aria-controls="liste-actives"
              onClick={() => setActivesOuvertes((o) => !o)}
              className="min-h-[44px] shrink-0 rounded-champ border-2 border-boutonContour bg-blanc px-4 text-base font-semibold text-boutonContour lg:hidden"
            >
              {activesOuvertes ? 'Masquer' : 'Afficher'}
            </button>
          </div>
          <ul id="liste-actives" className={`${activesOuvertes ? 'flex' : 'hidden'} flex-col gap-3 lg:flex`}>
            {(activesOuvertes ? actives : actives.slice(0, 3)).map((s, i) => (
              <li key={s.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-trait pt-3 ${i >= 3 ? 'lg:hidden' : ''}`}>
                <PastilleEtat etat={s.etat} />
                <div className="min-w-0 flex-1 basis-56">
                  <p className="break-words font-titre text-lg font-extrabold leading-snug sm:text-xl">{s.titre}</p>
                  <p className="text-sm text-gris">
                    {dateCourte(s.cree_le)}
                    {s.nb_participants != null && ` · ${s.nb_participants} participant${s.nb_participants > 1 ? 's' : ''}`}
                    {' · '}Code <span className="font-bold tracking-widest text-vertFonce">{s.code}</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <LiensReprise sessionId={s.id} classePrincipale={classeLien} classeSecondaire={classeLienSecondaire} />
                  <button type="button" onClick={(e) => demanderFin(s, e.currentTarget)} className="min-h-[44px] text-base font-semibold underline underline-offset-4">
                    Terminer la session…
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {actives.length > 3 && (
            <button type="button" onClick={() => setFiltre('en_cours')} className="hidden min-h-[44px] self-start text-sm font-semibold underline underline-offset-4 lg:block">
              Voir les {actives.length} sessions en cours dans la liste
            </button>
          )}
        </section>
      )}

      {sessions && sessions.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-sm font-semibold text-gris">
            Rechercher
            <input
              type="search"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Titre ou code"
              className="min-h-[44px] rounded-champ border border-trait bg-blanc px-4 text-base font-normal text-vertFonce placeholder:text-gris"
            />
          </label>
          <div role="group" aria-label="Afficher" className="inline-flex rounded-champ bg-blanc p-1 ring-1 ring-trait">
            {(
              [
                ['toutes', 'Toutes'],
                ['en_cours', 'En cours'],
                ['terminees', 'Terminées'],
                ['archivees', 'Archivées'],
              ] as [Filtre, string][]
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                aria-pressed={filtre === v}
                onClick={() => {
                  setFiltre(v)
                  setMessage(null)
                }}
                className={`min-h-[40px] rounded-champ px-3 text-sm font-semibold transition-colors sm:px-4 ${filtre === v ? 'bg-selectionDoux text-vertFonce' : 'text-gris hover:text-vertFonce'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-sm font-semibold text-gris">
            Trier
            <select
              value={tri}
              onChange={(e) => setTri(e.target.value as Tri)}
              className="min-h-[44px] rounded-champ border border-trait bg-blanc px-3 text-base font-normal text-vertFonce"
            >
              <option value="recentes">Plus récentes</option>
              <option value="anciennes">Plus anciennes</option>
              <option value="titre">Titre (A → Z)</option>
            </select>
          </label>
        </div>
      )}

      {erreur && (
        <p role="alert" className="rounded-champ border border-trait bg-blanc px-4 py-3 text-base font-semibold">
          {erreur}
        </p>
      )}

      {message && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 rounded-champ border border-trait bg-blanc px-4 py-1 text-base">
          <p className="py-2 font-semibold [overflow-wrap:anywhere]">{message.texte}</p>
          {message.annuler && (
            <button type="button" onClick={() => void ranger(message.annuler!, false)} disabled={rangementEnCours} className="min-h-[44px] font-semibold underline underline-offset-4">
              Annuler
            </button>
          )}
        </div>
      )}

      {erreurChargement && (
        <Carte className="flex flex-col gap-3">
          <p className="text-lg font-semibold">Impossible de charger tes sessions.</p>
          <p className="text-base">{erreurChargement}</p>
          <Bouton type="button" className="sm:w-auto" onClick={() => void charger()}>
            Réessayer
          </Bouton>
        </Carte>
      )}
      {sessions === null && !erreurChargement && <p className="text-lg">Un instant…</p>}
      {sessions?.length === 0 && (
        <Carte className="flex items-center gap-4">
          <Mascotte etat="attente" taille={88} />
          <p className="text-lg">
            Tu n'as pas encore lancé de session. Lance une présentation depuis <Link to="/formateur" className="font-semibold underline underline-offset-4">Mes présentations</Link>.
          </p>
        </Carte>
      )}

      {sessions && sessions.length > 0 && (
        <div className={`flex flex-col gap-5 ${choisie ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start' : ''}`}>
          <div className="flex min-w-0 flex-col gap-2">
            <p role="status" className="text-sm text-gris">
              {visibles.length} session{visibles.length > 1 ? 's' : ''}
              {q || filtre === 'en_cours' || filtre === 'terminees' ? ` sur ${base.length}` : ''}
              {tronquee ? ` (parmi les ${LIMITE} plus récentes)` : ''}
            </p>
            {filtre === 'archivees' && archivees.length > 0 && (
              <p className="text-sm text-gris">Leurs résultats restent consultables. Archiver ne prolonge pas la conservation : toute session est effacée 90 jours après son lancement.</p>
            )}
            {base.length === 0 ? (
              <Carte>
                <p className="text-lg">
                  {filtre === 'archivees'
                    ? 'Aucune session archivée. Pour ranger une session terminée ici, choisis « Archiver » dans son menu « … ».'
                    : 'Toutes tes sessions sont archivées. Retrouve-les avec le filtre « Archivées ».'}
                </p>
              </Carte>
            ) : visibles.length === 0 ? (
              <Carte>
                <p className="text-lg">
                  Aucune session ne correspond{q ? ` à « ${recherche.trim()} »` : ''}
                  {filtre === 'en_cours' ? ' parmi les sessions en cours' : filtre === 'terminees' ? ' parmi les sessions terminées' : ''}.
                </p>
              </Carte>
            ) : (
              <>
                {/* Ordinateur : tableau. */}
                <div className="hidden rounded-carte border border-trait bg-blanc md:block">
                  <table className="w-full text-left text-base">
                    <thead className="text-sm text-gris [&_th:first-child]:rounded-tl-carte [&_th:last-child]:rounded-tr-carte [&_th]:bg-brume">
                      <tr>
                        <th scope="col" className="px-4 py-3 font-semibold">Présentation</th>
                        <th scope="col" className="px-3 py-3 font-semibold">Date et heure</th>
                        <th scope="col" className="px-3 py-3 text-right font-semibold">Participants</th>
                        <th scope="col" className="px-3 py-3 font-semibold">Statut</th>
                        <th scope="col" className="px-4 py-3 text-right font-semibold">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibles.map((s) => (
                        <tr
                          key={s.id}
                          onClick={(e) => ouvrirDetail(s.id, document.getElementById(`ligne-${s.id}`) ?? (e.currentTarget as HTMLElement))}
                          className={`cursor-pointer border-t border-trait transition-colors [&>td:first-child]:last:rounded-bl-carte [&>td:last-child]:last:rounded-br-carte ${detail === s.id ? '[&>td]:bg-selectionDoux' : '[&>td]:hover:bg-brume'}`}
                        >
                          <td className="px-4 py-3">
                            <button
                              id={`ligne-${s.id}`}
                              type="button"
                              aria-expanded={detail === s.id}
                              aria-controls="details-session"
                              onClick={(e) => {
                                e.stopPropagation()
                                ouvrirDetail(s.id, e.currentTarget)
                              }}
                              className="break-words text-left font-titre text-lg font-extrabold leading-snug hover:underline"
                            >
                              {s.titre}
                            </button>
                            <span className="block text-xs text-gris">
                              Code <span className="font-bold tracking-widest">{s.code}</span>
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3">{dateCourte(s.cree_le)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{s.nb_participants ?? '—'}</td>
                          <td className="px-3 py-3">
                            <PastilleEtat etat={s.etat} />
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                              {!choisie && actionPrincipale(s)}
                              <MenuActions libelleBouton={`Autres actions pour « ${s.titre} »`} disabled={finEnCours !== null || rangementEnCours} actions={actionsMenu(s)} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Téléphone : lignes empilées. */}
                <ul className="flex flex-col gap-3 md:hidden">
                  {visibles.map((s) => (
                    <li key={s.id} className={`flex flex-col gap-3 rounded-carte border bg-blanc px-4 py-3 ${detail === s.id ? 'border-vert' : 'border-trait'}`}>
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={(e) => ouvrirDetail(s.id, e.currentTarget)}
                            className="break-words text-left font-titre text-lg font-extrabold leading-snug"
                          >
                            {s.titre}
                          </button>
                          <p className="text-sm text-gris">
                            {dateCourte(s.cree_le)}
                            {s.nb_participants != null && ` · ${s.nb_participants} participant${s.nb_participants > 1 ? 's' : ''}`}
                          </p>
                        </div>
                        <PastilleEtat etat={s.etat} />
                      </div>
                      <div className="flex items-center gap-2">
                        {actionPrincipale(s)}
                        <MenuActions libelleBouton={`Autres actions pour « ${s.titre} »`} disabled={finEnCours !== null || rangementEnCours} actions={actionsMenu(s)} />
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {choisie && (
            <PanneauDetails
              session={choisie}
              onFermer={fermerDetail}
              exportEnCours={exportEnCours === choisie.id}
              onExporter={() => void exporter(choisie)}
              confirmationFin={aTerminer === choisie.id}
              finEnCours={finEnCours === choisie.id}
              onDemanderFin={() => setATerminer(choisie.id)}
              onAnnulerFin={() => setATerminer(null)}
              onTerminer={() => void terminer(choisie)}
            />
          )}
        </div>
      )}

      {aEffacer && <ConfirmerEffacement session={aEffacer} onFermer={() => setAEffacer(null)} onEffacee={() => effacee(aEffacer)} />}
    </main>
  )
}

/** Administrateur : dit exactement ce qui disparaît avant l'effacement définitif. Le serveur vérifie le droit une seconde fois. */
function ConfirmerEffacement({ session: s, onFermer, onEffacee }: { session: LigneSession; onFermer: () => void; onEffacee: () => void }) {
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const n = s.nb_participants

  async function effacer() {
    setEnvoi(true)
    setErreur(null)
    try {
      await appelerRpc('effacer_session', { p_session: s.id })
      onEffacee()
    } catch (e) {
      setErreur(messageErreur(e))
      setEnvoi(false)
    }
  }

  return (
    <Fenetre
      titre="Effacer cette session ?"
      surtitre={`${s.titre} · ${dateCourte(s.cree_le)}`}
      onFermer={() => !envoi && onFermer()}
      pied={
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <Bouton type="button" className="min-h-[48px] !text-base sm:!w-auto" onClick={() => void effacer()} disabled={envoi}>
            {envoi ? 'Un instant…' : 'Effacer définitivement'}
          </Bouton>
          <Bouton type="button" variante="secondaire" className="min-h-[48px] !text-base sm:!w-auto" onClick={onFermer} disabled={envoi}>
            Annuler
          </Bouton>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-base">
        <p>Seront effacés, sans retour possible :</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{n ? `${n} participant${n > 1 ? 's' : ''} et toutes les réponses` : 'les participants et les réponses'} ;</li>
          <li>les résultats, la projection et l'export ;</li>
          <li>les rapports déjà envoyés : leur lien ne fonctionnera plus.</li>
        </ul>
        <p>La présentation d'origine et les chiffres de la page Statistiques sont conservés.</p>
        <p className="text-gris">Pour garder une trace, exporte d'abord la session (CSV){s.archivee_le ? '' : ', ou archive-la'}.</p>
        {erreur && (
          <p role="alert" className="rounded-champ border border-trait px-4 py-3 font-semibold">
            {erreur}
          </p>
        )}
      </div>
    </Fenetre>
  )
}

function PanneauDetails({
  session: s,
  onFermer,
  exportEnCours,
  onExporter,
  confirmationFin,
  finEnCours,
  onDemanderFin,
  onAnnulerFin,
  onTerminer,
}: {
  session: LigneSession
  onFermer: () => void
  exportEnCours: boolean
  onExporter: () => void
  confirmationFin: boolean
  finEnCours: boolean
  onDemanderFin: () => void
  onAnnulerFin: () => void
  onTerminer: () => void
}) {
  const titre = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titre.current?.focus()
  }, [s.id])

  return (
    <>
      {/* Petite largeur : panneau par-dessus la liste, avec un voile. */}
      <div aria-hidden className="fixed inset-0 z-30 bg-voile lg:hidden" onClick={onFermer} />
      <aside
        id="details-session"
        aria-labelledby="t-details"
        onKeyDown={(e) => {
          if (e.key === 'Escape') onFermer()
        }}
        className="fixed inset-x-0 bottom-0 z-40 max-h-[85dvh] overflow-y-auto rounded-t-carte bg-blanc p-5 shadow-xl lg:sticky lg:inset-auto lg:top-6 lg:z-auto lg:max-h-none lg:rounded-carte lg:border lg:border-trait lg:shadow-none"
      >
        <div className="flex items-start justify-between gap-3">
          <p className="font-titre text-lg font-extrabold">Détails de la session</p>
          <button type="button" onClick={onFermer} aria-label="Fermer les détails" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-champ text-gris hover:bg-brume hover:text-vertFonce">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <h2 id="t-details" ref={titre} tabIndex={-1} className="mt-2 break-words text-2xl leading-tight outline-none">
          {s.titre}
        </h2>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <PastilleEtat etat={s.etat} />
          {s.archivee_le && <span className="text-sm text-gris">Archivée le {dateCourte(s.archivee_le)}</span>}
        </div>
        <dl className="mt-4 divide-y divide-trait rounded-champ border border-trait text-sm">
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="whitespace-nowrap font-semibold">Lancée le</dt>
            <dd className="text-right">{dateLongue(s.cree_le)}</dd>
          </div>
          {s.terminee_le && (
            <div className="flex justify-between gap-3 px-3 py-2">
              <dt className="whitespace-nowrap font-semibold">Terminée le</dt>
              <dd className="text-right">{dateLongue(s.terminee_le)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="whitespace-nowrap font-semibold">Code</dt>
            <dd className="font-bold tracking-widest">{s.code}</dd>
          </div>
          <div className="flex justify-between gap-3 px-3 py-2">
            <dt className="whitespace-nowrap font-semibold">Participants</dt>
            <dd className="tabular-nums">{s.nb_participants ?? '—'}</dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-col gap-2">
          {enCours(s) ? (
            <LiensReprise sessionId={s.id} classePrincipale={classeLien} classeSecondaire={classeLienSecondaire} />
          ) : (
            <>
              <Link to={`/formateur/resultats/${s.id}`} className={classeLien}>
                Voir les résultats
              </Link>
              <a href={`/presenter/${s.id}`} target={`revolia-projection-${s.id}`} className={classeLienSecondaire}>
                Voir la projection
              </a>
            </>
          )}
          <button type="button" onClick={onExporter} disabled={exportEnCours} className={`${classeLienSecondaire} disabled:border-filet disabled:text-gris`}>
            {exportEnCours ? 'Export en cours…' : 'Exporter (CSV)'}
          </button>
          {!enCours(s) && (
            <Link to={`/formateur/regie/${s.id}`} className="inline-flex min-h-[44px] items-center justify-center text-sm font-semibold underline underline-offset-4">
              Ouvrir dans la régie
            </Link>
          )}
        </div>
        {!enCours(s) && <p className="mt-3 rounded-champ bg-brume px-3 py-2 text-sm">Consulter cette session ne la relance pas.</p>}

        {s.quiz_id && (
          <p className="mt-3 text-sm">
            <Link to={`/formateur/quiz/${s.quiz_id}`} className="font-semibold underline underline-offset-4">
              Modifier la présentation d'origine
            </Link>
            <span className="block text-gris">Les questions de cette session ont été copiées au lancement : modifier la présentation ne change pas ses réponses ni ses résultats.</span>
          </p>
        )}

        {enCours(s) && (
          <div className="mt-4 border-t border-trait pt-4">
            {confirmationFin ? (
              <div role="alertdialog" aria-label="Confirmer la fin de la session" className="flex flex-col gap-3">
                <p className="text-base font-semibold">
                  Terminer cette session ? Les participants ne pourront plus y répondre. Ses résultats et son export restent disponibles.
                </p>
                <div className="flex flex-col gap-2">
                  <Bouton type="button" className="min-h-[48px] !text-base" onClick={onTerminer} disabled={finEnCours}>
                    {finEnCours ? 'Un instant…' : 'Oui, terminer'}
                  </Bouton>
                  <Bouton type="button" variante="secondaire" className="min-h-[48px] !text-base" onClick={onAnnulerFin} disabled={finEnCours} autoFocus>
                    Non, garder
                  </Bouton>
                </div>
              </div>
            ) : (
              <button type="button" onClick={onDemanderFin} className="min-h-[44px] text-sm font-semibold underline underline-offset-4">
                Terminer la session…
              </button>
            )}
          </div>
        )}
      </aside>
    </>
  )
}
