import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import LogoMarque from '../composants/LogoMarque'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { appelerRpc } from '../lib/api'
import { useFormateur } from '../lib/auth'
import { exporterSession } from '../lib/exporter'
import { messageErreur } from '../lib/erreurs'
import { supabase } from '../lib/supabase'

interface LigneSession {
  id: string
  titre: string
  code: string
  etat: 'attente' | 'question' | 'resultats' | 'bilan' | 'terminee'
  cree_le: string
  terminee_le: string | null
  nb_participants?: number | null
}

const LIBELLES_ETAT: Record<LigneSession['etat'], string> = {
  attente: 'Pas encore commencée',
  question: 'En cours',
  resultats: 'En cours',
  bilan: 'Terminée',
  terminee: 'Terminée',
}

const formatDate = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })

function dateLisible(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : formatDate.format(d)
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
        <Bouton type="button" onClick={() => window.location.reload()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  return <ListeSessions />
}

const classeLien =
  'flex min-h-[44px] items-center justify-center rounded-champ bg-bouton px-5 font-titre text-base font-extrabold text-surBouton transition-colors hover:bg-boutonSurvol'

/** Statut de la session : « En cours » ressort (violet doux), « Terminée » reste neutre. */
function PastilleEtat({ etat }: { etat: LigneSession['etat'] }) {
  const libelle = LIBELLES_ETAT[etat] ?? etat
  const style =
    etat === 'question' || etat === 'resultats'
      ? 'bg-selectionDoux text-vertFonce'
      : etat === 'attente'
        ? 'border border-trait text-gris'
        : 'bg-fond text-gris'
  return <span className={`rounded-pilule px-2.5 py-0.5 text-xs font-semibold ${style}`}>{libelle}</span>
}

function ListeSessions() {
  const [sessions, setSessions] = useState<LigneSession[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [exportEnCours, setExportEnCours] = useState<string | null>(null)
  const [aArchiver, setAArchiver] = useState<string | null>(null) // session en attente de confirmation
  const [archivageEnCours, setArchivageEnCours] = useState<string | null>(null)

  useEffect(() => {
    let actif = true
    void (async () => {
      const { data, error } = await supabase
        .from('sessions')
        .select('id, titre, code, etat, cree_le, terminee_le, participants(count)')
        .order('cree_le', { ascending: false })
      if (!actif) return
      if (error) setErreur(messageErreur(error))
      else
        setSessions(
          ((data ?? []) as (LigneSession & { participants?: { count: number }[] })[]).map((l) => ({
            ...l,
            nb_participants: l.participants?.[0]?.count ?? null,
          })),
        )
    })()
    return () => {
      actif = false
    }
  }, [])

  async function exporter(session: LigneSession) {
    setExportEnCours(session.id)
    setErreur(null)
    try {
      await exporterSession(session.id, session.titre)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setExportEnCours(null)
    }
  }

  async function archiver(session: LigneSession) {
    setArchivageEnCours(session.id)
    setErreur(null)
    try {
      await appelerRpc('archiver_session', { p_session: session.id })
      const maintenant = new Date().toISOString()
      setSessions((liste) => (liste ?? []).map((x) => (x.id === session.id ? { ...x, etat: 'terminee', terminee_le: maintenant } : x)))
      setAArchiver(null)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setArchivageEnCours(null)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 px-4 py-8">
      <nav aria-label="Espace formateur" className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-trait pb-4 text-base">
        <div className="w-full sm:mr-auto sm:w-auto">
          <LogoMarque variante="vif" className="h-6" />
        </div>
        <Link to="/formateur" className="inline-flex min-h-[44px] items-center text-gris underline-offset-4 hover:text-vertFonce hover:underline">
          ← Mes quiz
        </Link>
      </nav>
      <div>
        <p className="surtitre text-gris">Espace formateur</p>
        <h1 className="text-4xl">Mes sessions passées</h1>
      </div>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}

      {sessions === null && !erreur && <p className="text-lg">Un instant…</p>}
      {sessions?.length === 0 && (
        <Carte>
          <p className="text-lg">Tu n'as pas encore lancé de session. Lance un quiz depuis « Mes quiz ».</p>
        </Carte>
      )}

      {sessions && sessions.length > 0 && (
        <ul className="flex flex-col gap-3">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc px-5 py-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1 basis-60">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-titre text-xl font-extrabold" title={s.titre}>
                      {s.titre}
                    </h2>
                    <PastilleEtat etat={s.etat} />
                  </div>
                  <p className="text-sm text-gris">
                    {dateLisible(s.cree_le)}
                    {s.terminee_le && s.terminee_le.slice(0, 10) !== s.cree_le.slice(0, 10) ? ` → ${dateLisible(s.terminee_le)}` : ''}
                    {' · '}Code <span className="font-bold tracking-widest text-vertFonce">{s.code}</span>
                    {s.nb_participants != null ? ` · ${s.nb_participants} participant${s.nb_participants > 1 ? 's' : ''}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/formateur/regie/${s.id}`} className={classeLien}>
                    {s.etat === 'terminee' ? 'Consulter' : 'Ouvrir la régie'}
                  </Link>
                  <a href={`/presenter/${s.id}`} target={`revolia-projection-${s.id}`} className={classeLien}>
                    Voir la projection
                  </a>
                  <Bouton
                    type="button"
                    variante="secondaire"
                    className="!w-auto min-h-[44px] px-5 !text-base"
                    onClick={() => exporter(s)}
                    disabled={exportEnCours !== null}
                  >
                    {exportEnCours === s.id ? 'Export en cours…' : 'Exporter (CSV)'}
                  </Bouton>
                  {s.etat !== 'terminee' && (
                    <button
                      type="button"
                      onClick={() => setAArchiver(s.id)}
                      disabled={archivageEnCours !== null}
                      className="min-h-[44px] px-2 text-base font-semibold text-vertFonce underline underline-offset-4 disabled:text-gris"
                    >
                      Archiver
                    </button>
                  )}
                </div>
              </div>
              {aArchiver === s.id && (
                <div role="alertdialog" aria-label="Confirmer l'archivage" className="flex flex-col gap-3 rounded-champ border border-trait bg-fond p-4">
                  <p className="text-lg font-semibold">
                    Archiver cette session ? Elle sera terminée : les participants ne pourront plus y répondre. Ses résultats et son export restent disponibles.
                  </p>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Bouton type="button" onClick={() => void archiver(s)} disabled={archivageEnCours !== null}>
                      {archivageEnCours === s.id ? 'Archivage…' : 'Oui, archiver'}
                    </Bouton>
                    <Bouton type="button" variante="secondaire" onClick={() => setAArchiver(null)} disabled={archivageEnCours !== null} autoFocus>
                      Non, garder
                    </Bouton>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
