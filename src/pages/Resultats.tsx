import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import AccesRefuse from '../composants/AccesRefuse'
import BilanApresSession from '../composants/apres/BilanApresSession'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import EspaceFormateur from '../composants/EspaceFormateur'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import DetailExercice from '../composants/exercices/DetailExercice'
import { estExercice, type ContenuExercice } from '../lib/exercices'
import Photo from '../composants/Photo'
import { Coche } from '../composants/Pictos'
import { appelerRpc } from '../lib/api'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import { exporterSession } from '../lib/exporter'
import { aPropositions, estSondage, lettre, type ResultatsQuestion, type TypeQuestion } from '../lib/session'
import { supabase } from '../lib/supabase'
import { useTitreOnglet } from '../lib/titreOnglet'

// RÉSULTATS d'une session : tout relire au calme, question par question. Lecture seule : rien ici ne relance la session.
// Mêmes chiffres que l'écran projeté (fonction `resultats_question`), donc seulement les questions fermées.
// Jamais de classement ni de total par personne. Les pseudos (réponses libres, rendus) sont masqués à l'ouverture :
// avec un seul écran, cette page peut être ouverte alors que le projecteur est encore allumé.

interface QuestionPosee {
  id: string
  ordre: number
  type: TypeQuestion
  enonce: string
  choix: string[] | null
  images_choix: string[] | null
  image_question: string | null
  exercice: ContenuExercice | null
  libelle_min: string | null
  libelle_max: string | null
  ouverte_le: string | null
  fermee_le: string | null
}
interface Texte {
  id: string
  texte: string
  pseudo: string
  coupDeCoeur?: boolean
}
interface Etape {
  id: string
  question_id: string
  ordre: number
  titre: string
  rendu_attendu: boolean
}
interface Donnees {
  titre: string
  terminee: boolean
  creeLe: string
  nbParticipants: number
  questions: QuestionPosee[]
  resultats: Record<string, ResultatsQuestion>
  /** Auteur de chaque réponse libre, par identifiant de réponse. */
  auteurs: Record<string, string>
  etapes: Etape[]
  /** Rendus d'atelier, par identifiant d'étape. */
  rendus: Record<string, Texte[]>
  /** Nombre de personnes ayant terminé, par question « atelier ». */
  termines: Record<string, number>
}

const formatDate = new Intl.DateTimeFormat('fr-BE', {
  timeZone: 'Europe/Brussels',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

const NOMS_TYPES: Record<TypeQuestion, string> = {
  qcm: 'Choix multiple',
  qcm_multiple: 'Choix multiple, plusieurs réponses',
  sondage: 'Sondage',
  sondage_multiple: 'Sondage, plusieurs choix',
  trous: 'Phrases à trous',
  relier: 'Relier',
  classer: 'Classer',
  erreur: "Chasse à l'erreur",
  ordre: "Remettre dans l'ordre",
  estimer: 'Estimer',
  nuage: 'Nuage de mots',
  ouverte: 'Question ouverte',
  echelle: 'Échelle',
  atelier: 'Atelier',
}

// Une lecture Supabase, erreur lancée.
async function lire<T>(requete: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await requete
  if (error) throw error
  return data as T
}

/** Renvoie null si la session n'existe plus ou n'appartient pas à ce formateur. */
async function chargerResultats(sessionId: string): Promise<Donnees | null> {
  const [session, questions, etapes, rendus, progressions] = await Promise.all([
    lire<{ titre: string; etat: string; cree_le: string; participants: { count: number }[] } | null>(
      supabase.from('sessions').select('titre, etat, cree_le, participants(count)').eq('id', sessionId).maybeSingle(),
    ),
    lire<QuestionPosee[]>(
      supabase
        .from('questions_session')
        .select('id, ordre, type, enonce, choix, images_choix, image_question, exercice, libelle_min, libelle_max, ouverte_le, fermee_le')
        .eq('session_id', sessionId)
        .order('ordre'),
    ),
    lire<Etape[]>(
      supabase.from('etapes_session').select('id, question_id, ordre, titre, rendu_attendu').eq('session_id', sessionId).order('ordre'),
    ),
    lire<{ id: string; etape_id: string; texte: string; participants: { pseudo: string } | null }[]>(
      supabase.from('rendus_atelier').select('id, etape_id, texte, participants!rendus_atelier_participant_id_fkey(pseudo)').eq('session_id', sessionId).order('cree_le'),
    ),
    lire<{ question_id: string }[]>(
      supabase.from('progression_atelier').select('question_id').eq('session_id', sessionId).eq('termine', true),
    ),
  ])
  // Les questions ne sont lisibles que par le formateur qui anime : sans elles, il n'y a rien à montrer.
  if (!session || questions.length === 0) return null

  const fermees = questions.filter((q) => q.fermee_le && q.type !== 'atelier')
  const [details, reponsesLibres] = await Promise.all([
    Promise.all(fermees.map((q) => appelerRpc<ResultatsQuestion>('resultats_question', { p_question: q.id }))),
    Promise.all(
      fermees
        .filter((q) => q.type === 'ouverte')
        .map((q) => lire<{ id: string; participants: { pseudo: string } | null }[]>(supabase.from('reponses').select('id, participants!reponses_participant_id_fkey(pseudo)').eq('question_id', q.id))),
    ),
  ])

  const parEtape: Record<string, Texte[]> = {}
  for (const r of rendus) (parEtape[r.etape_id] ??= []).push({ id: r.id, texte: r.texte, pseudo: r.participants?.pseudo ?? '' })
  const termines: Record<string, number> = {}
  for (const p of progressions) termines[p.question_id] = (termines[p.question_id] ?? 0) + 1

  return {
    titre: session.titre,
    terminee: session.etat === 'terminee',
    creeLe: session.cree_le,
    nbParticipants: session.participants[0]?.count ?? 0,
    questions,
    resultats: Object.fromEntries(fermees.map((q, i) => [q.id, details[i]])),
    auteurs: Object.fromEntries(reponsesLibres.flat().map((r) => [r.id, r.participants?.pseudo ?? ''])),
    etapes,
    rendus: parEtape,
    termines,
  }
}

export default function Resultats() {
  const formateur = useFormateur()
  const { sessionId } = useParams()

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
      <PageResultats key={sessionId} sessionId={sessionId!} />
    </EspaceFormateur>
  )
}

function PageResultats({ sessionId }: { sessionId: string }) {
  const [donnees, setDonnees] = useState<Donnees | null | undefined>(undefined)
  const [erreur, setErreur] = useState<string | null>(null)
  const [pseudos, setPseudos] = useState(false)
  const [exportEnCours, setExportEnCours] = useState(false)
  const [erreurExport, setErreurExport] = useState<string | null>(null)
  useTitreOnglet('Résultats', donnees?.titre)

  const charger = useCallback(async () => {
    setErreur(null)
    try {
      setDonnees(await chargerResultats(sessionId))
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [sessionId])
  useEffect(() => {
    void charger()
  }, [charger])

  async function exporter(titre: string) {
    setExportEnCours(true)
    setErreurExport(null)
    try {
      await exporterSession(sessionId, titre)
    } catch (e) {
      setErreurExport(`L'export n'a pas abouti. ${messageErreur(e)}`)
    } finally {
      setExportEnCours(false)
    }
  }

  const retour = (
    <Link to="/formateur/sessions" className="inline-flex min-h-[44px] items-center self-start font-semibold underline underline-offset-4">
      ← Mes sessions
    </Link>
  )

  if (erreur || !donnees) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        {retour}
        {erreur ? (
          <Carte className="flex flex-col gap-3">
            <p className="text-lg font-semibold">Impossible de charger les résultats.</p>
            <p>{erreur}</p>
            <Bouton type="button" className="sm:w-auto sm:self-start" onClick={() => void charger()}>
              Réessayer
            </Bouton>
          </Carte>
        ) : donnees === undefined ? (
          <p className="text-lg">Un instant…</p>
        ) : (
          <Carte>
            <p className="text-lg font-semibold">Cette session est introuvable.</p>
            <p>Elle a peut-être été supprimée, ou elle a été lancée avec un autre compte.</p>
          </Carte>
        )}
      </main>
    )
  }

  const d = donnees
  const avecTextes = d.questions.some((q) => (q.type === 'ouverte' && (d.resultats[q.id]?.reponses ?? []).length > 0)) || Object.keys(d.rendus).length > 0
  const avecAtelier = d.questions.some((q) => q.type === 'atelier')

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      {retour}
      <div>
        <p className="surtitre text-gris">Résultats</p>
        <h1 className="break-words text-3xl leading-tight sm:text-4xl">{d.titre}</h1>
        <p className="mt-1 text-gris">
          {formatDate.format(new Date(d.creeLe))} · {pluriel(d.nbParticipants, 'participant')}
        </p>
      </div>

      {!d.terminee && (
        <p className="rounded-champ bg-selectionDoux px-4 py-3">
          Cette session est encore en cours : seules les questions déjà fermées ont des résultats.{' '}
          <button type="button" onClick={() => void charger()} className="min-h-[44px] font-semibold underline underline-offset-4">
            Actualiser
          </button>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Bouton type="button" variante="secondaire" className="!min-h-[48px] !w-auto !text-base" onClick={() => void exporter(d.titre)} disabled={exportEnCours}>
          {exportEnCours ? 'Export en cours…' : 'Exporter (CSV)'}
        </Bouton>
        {avecTextes && (
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 font-semibold">
            <input type="checkbox" checked={pseudos} onChange={(e) => setPseudos(e.target.checked)} className="h-5 w-5 accent-vert" />
            Afficher les pseudos
          </label>
        )}
      </div>
      {avecAtelier && <p className="-mt-2 text-sm text-gris">Les textes rendus pendant l'atelier se lisent ici. Ils ne sont pas dans l'export.</p>}
      {erreurExport && (
        <p role="alert" className="rounded-champ border border-trait bg-blanc px-4 py-3 font-semibold">
          {erreurExport}
        </p>
      )}

      <BilanApresSession sessionId={sessionId} />

      <ol className="flex flex-col gap-4">
        {d.questions.map((q) => (
          <li key={q.id}>
            <CarteQuestion q={q} d={d} pseudos={pseudos} />
          </li>
        ))}
      </ol>
    </main>
  )
}

function CarteQuestion({ q, d, pseudos }: { q: QuestionPosee; d: Donnees; pseudos: boolean }) {
  const r = d.resultats[q.id]
  return (
    <Carte className="flex flex-col gap-4 !p-5">
      <div className="flex items-start gap-4">
        {q.image_question && <Photo chemin={q.image_question} alt="Photo de la question" className="h-16 w-20 shrink-0 rounded-champ" />}
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gris">
            {q.ordre}. {NOMS_TYPES[q.type]}
          </p>
          <h2 className="text-xl leading-snug [overflow-wrap:anywhere]">{q.enonce.trim() || 'Question en photo'}</h2>
        </div>
      </div>
      {!q.fermee_le ? (
        <p className="text-gris">{q.ouverte_le && !d.terminee ? 'Question en cours.' : d.terminee ? "Cette question n'a pas été posée." : 'Pas encore posée.'}</p>
      ) : q.type === 'atelier' ? (
        <ResultatsAtelier q={q} d={d} pseudos={pseudos} />
      ) : !r || r.nb_reponses === 0 ? (
        <p className="text-gris">Personne n'a répondu.</p>
      ) : (
        <>
          {estExercice(q.type) && q.exercice ? <DetailExercice type={q.type} contenu={q.exercice} resultats={r} /> : aPropositions(q.type) ? <Repartition q={q} r={r} /> : q.type === 'echelle' ? <Echelle q={q} r={r} /> : q.type === 'nuage' ? <Mots r={r} /> : <Ouvertes r={r} auteurs={d.auteurs} pseudos={pseudos} />}
        </>
      )}
      {q.fermee_le && r?.explication?.trim() && (
        <p className="rounded-champ bg-brume px-4 py-3 [overflow-wrap:anywhere]">
          <strong>Pourquoi ?</strong> {r.explication}
        </p>
      )}
    </Carte>
  )
}

function Resume({ children }: { children: ReactNode }) {
  return <p className="font-semibold">{children}</p>
}

/** Une ligne de répartition : le libellé, une barre, le nombre et la part. */
function Barre({ nombre, total, bonne = false, children }: { nombre: number; total: number; bonne?: boolean; children: ReactNode }) {
  const part = total > 0 ? Math.round((nombre / total) * 100) : 0
  return (
    <li className={`flex items-center gap-4 rounded-champ border px-4 py-3 ${bonne ? 'border-reussite bg-juste' : 'border-trait'}`}>
      <div className="min-w-0 flex-1">
        {children}
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-pilule bg-trait">
          <div className={`h-full rounded-pilule ${bonne ? 'bg-reussite' : 'bg-vert'}`} style={{ width: `${part}%` }} />
        </div>
      </div>
      <p className="w-14 shrink-0 text-right leading-tight tabular-nums">
        <span className="block text-lg font-bold">{nombre}</span>
        <span className="block text-sm text-gris">{part} %</span>
      </p>
    </li>
  )
}

function Repartition({ q, r }: { q: QuestionPosee; r: ResultatsQuestion }) {
  const total = r.nb_reponses
  const avant = r.revote?.nb_avant ? r.revote : null // QCM à deux votes
  const bonnes = estSondage(q.type) ? [] : q.type === 'qcm_multiple' ? (r.bonnes_reponses ?? []) : [r.bonne_reponse]
  return (
    <>
      <Resume>
        {pluriel(total, 'réponse')}
        {!estSondage(q.type) && r.taux_reussite != null && (q.type === 'qcm_multiple' ? `, ${r.taux_reussite} % ont trouvé toutes les bonnes réponses` : `, ${r.taux_reussite} % de bonnes réponses`)}
        {q.type === 'sondage_multiple' && ' (plusieurs choix possibles)'}
      </Resume>
      {avant && (
        <p>
          Avant la discussion : {avant.taux_avant ?? 0} % de bonnes réponses. {pluriel(avant.nb_passes_juste, 'personne')} {avant.nb_passes_juste > 1 ? 'sont passées' : 'est passée'} à la bonne réponse.
          Sans aucun doute : {avant.nb_certains_avant} avant, {avant.nb_certains_apres} après.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {(q.choix ?? []).map((texte, i) => {
          const bonne = bonnes.includes(i)
          return (
            <Barre key={i} nombre={r.repartition?.[i] ?? 0} total={total} bonne={bonne}>
              <div className="flex items-center gap-3">
                {q.images_choix?.[i] && <Photo chemin={q.images_choix[i]} alt={`Proposition ${lettre(i)}`} ajuste="cover" className="h-12 w-12 shrink-0 rounded-champ" />}
                <div className="min-w-0">
                  {bonne && (
                    <span className="flex items-center gap-1.5 text-sm font-bold text-reussite">
                      <Coche taille={16} /> Bonne réponse
                    </span>
                  )}
                  <span className={`[overflow-wrap:anywhere] ${bonne ? 'font-bold' : ''}`}>{texte.trim() || `Photo ${lettre(i)}`}</span>
                  {avant && <span className="block text-sm text-gris">Premier vote : {avant.repartition_avant[i] ?? 0}</span>}
                </div>
              </div>
            </Barre>
          )
        })}
      </ul>
    </>
  )
}

function Echelle({ q, r }: { q: QuestionPosee; r: ResultatsQuestion }) {
  return (
    <>
      <Resume>
        {pluriel(r.nb_reponses, 'réponse')}
        {r.moyenne != null && `, ${String(r.moyenne).replace('.', ',')} sur 5 en moyenne`}
      </Resume>
      <ul className="flex flex-col gap-2">
        {(r.repartition ?? []).map((nombre, i) => {
          const libelle = i === 0 ? q.libelle_min : i === 4 ? q.libelle_max : null
          return (
            <Barre key={i} nombre={nombre} total={r.nb_reponses}>
              <span className="font-bold">{i + 1}</span>
              {libelle && <span className="text-gris"> · {libelle}</span>}
            </Barre>
          )
        })}
      </ul>
    </>
  )
}

function Mots({ r }: { r: ResultatsQuestion }) {
  return (
    <>
      <Resume>{pluriel(r.nb_reponses, 'réponse')}</Resume>
      <ul className="flex flex-wrap gap-2">
        {(r.mots ?? []).map((m) => (
          <li key={m.mot} className="rounded-pilule bg-selectionDoux px-4 py-1.5 [overflow-wrap:anywhere]">
            <span className="font-semibold">{m.mot}</span>
            {m.nombre > 1 && <span className="text-gris"> × {m.nombre}</span>}
          </li>
        ))}
      </ul>
    </>
  )
}

function Ouvertes({ r, auteurs, pseudos }: { r: ResultatsQuestion; auteurs: Record<string, string>; pseudos: boolean }) {
  const visibles = r.reponses ?? []
  const masquees = r.nb_reponses - visibles.length
  return (
    <>
      <Resume>
        {pluriel(r.nb_reponses, 'réponse')}
        {r.nb_participants_ayant_repondu != null && ` de ${pluriel(r.nb_participants_ayant_repondu, 'personne')}`}
      </Resume>
      <ListeTextes textes={visibles.map((x) => ({ id: x.id, texte: x.texte, pseudo: auteurs[x.id] ?? '', coupDeCoeur: x.coup_de_coeur }))} pseudos={pseudos} />
      {masquees > 0 && (
        <p className="text-sm text-gris">
          {masquees > 1 ? `${masquees} réponses que tu as masquées ne sont pas montrées ici. Elles restent` : "1 réponse que tu as masquée n'est pas montrée ici. Elle reste"} dans l'export.
        </p>
      )}
    </>
  )
}

function ResultatsAtelier({ q, d, pseudos }: { q: QuestionPosee; d: Donnees; pseudos: boolean }) {
  const termines = d.termines[q.id] ?? 0
  const etapes = d.etapes.filter((e) => e.question_id === q.id && (e.rendu_attendu || d.rendus[e.id]))
  return (
    <>
      <Resume>
        {pluriel(termines, 'personne')} sur {d.nbParticipants} {termines > 1 ? 'ont' : 'a'} fait tout l'atelier
      </Resume>
      {etapes.length === 0 && <p className="text-gris">Aucun texte n'était demandé pendant cet atelier.</p>}
      {etapes.map((e) => {
        const rendus = d.rendus[e.id] ?? []
        return (
          <section key={e.id} className="flex flex-col gap-2 border-t border-trait pt-4">
            <h3 className="text-lg leading-snug [overflow-wrap:anywhere]">
              Étape {e.ordre} : {e.titre}
            </h3>
            <p className="text-sm text-gris">{rendus.length === 0 ? "Personne n'a envoyé de texte." : pluriel(rendus.length, 'texte')}</p>
            <ListeTextes textes={rendus} pseudos={pseudos} />
          </section>
        )
      })}
    </>
  )
}

function ListeTextes({ textes, pseudos }: { textes: Texte[]; pseudos: boolean }) {
  if (textes.length === 0) return null
  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {textes.map((t) => (
        <li key={t.id} className={`flex flex-col gap-1 rounded-champ border px-4 py-3 ${t.coupDeCoeur ? 'border-vert bg-selectionDoux' : 'border-trait'}`}>
          {t.coupDeCoeur && <span className="text-sm font-bold text-vert">Coup de cœur</span>}
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{t.texte}</p>
          {pseudos && t.pseudo && <p className="text-sm font-semibold text-gris">{t.pseudo}</p>}
        </li>
      ))}
    </ul>
  )
}
