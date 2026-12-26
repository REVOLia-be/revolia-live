import { useCallback, useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import BandeauReprise from '../composants/BandeauReprise'
import AccesRefuse from '../composants/AccesRefuse'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import CarteQuiz, { GrilleQuiz, MenuActions, resumerQuestions, type DonneesCarteQuiz } from '../composants/CarteQuiz'
import EspaceFormateur from '../composants/EspaceFormateur'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import RappelAccueil from '../composants/RappelAccueil'
import SelecteurVue, { usePreferenceVue } from '../composants/SelecteurVue'
import PanneauLancement from '../composants/edition/PanneauLancement'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import { useNomsChartes } from '../lib/useNomsChartes'
import { creerDemonstration } from '../lib/demonstrations'
import { creerQuizVide, dupliquerQuiz } from '../lib/quiz'
import { supabase } from '../lib/supabase'

type LigneQuiz = DonneesCarteQuiz

export default function MesQuiz() {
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
  // Première connexion après une invitation : on commence par la prise en main.
  if (formateur.nouveau) return <Navigate to="/formateur/bien-demarrer" replace />
  return <ListeQuiz formateurId={formateur.id} estAdmin={formateur.est_admin} />
}

function ListeQuiz({ formateurId, estAdmin }: { formateurId: string; estAdmin: boolean }) {
  const [quiz, setQuiz] = useState<LigneQuiz[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [creation, setCreation] = useState(false)
  const [vue, setVue] = usePreferenceVue('revolia-live:vue-quiz:mes-quiz', 'liste')
  const [filtre, setFiltre] = useState('')
  const [tri, setTri] = useState<Tri>('recent')
  const [occupe, setOccupe] = useState<string | null>(null)
  const navigate = useNavigate()
  const nomsChartes = useNomsChartes()

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('quiz')
      .select('id, titre, description, code, mode_competition, charte_id, modifie_le, cree_le, questions(type, image_question, ordre)')
      .eq('formateur_id', formateurId) // un admin voit tous les quiz : ici, seulement les siens
      .order('cree_le', { ascending: false })
    if (error) {
      setErreur(messageErreur(error))
      return
    }
    setErreur(null)
    setQuiz(
      (data ?? []).map(
        (q: {
          id: string
          titre: string
          description: string | null
          code?: string | null
          mode_competition?: boolean | null
          charte_id?: string | null
          modifie_le: string | null
          cree_le: string
          questions: { type: string; image_question: string | null; ordre: number }[]
        }) => ({
          id: q.id,
          titre: q.titre,
          description: q.description,
          code: q.code ?? null,
          mode_competition: Boolean(q.mode_competition),
          charte_id: q.charte_id ?? null,
          modifie_le: q.modifie_le ?? q.cree_le,
          ...resumerQuestions(q.questions),
        }),
      ),
    )
  }, [formateurId])

  useEffect(() => {
    void charger()
  }, [charger])

  const avecCharte = (q: LigneQuiz): LigneQuiz => ({ ...q, charte_nom: q.charte_id ? (nomsChartes.get(q.charte_id) ?? null) : null })

  async function dupliquerCarte(q: LigneQuiz) {
    setOccupe(q.id)
    setErreur(null)
    try {
      await dupliquerQuiz(q.id, formateurId)
      await charger()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(null)
    }
  }

  async function supprimerCarte(q: LigneQuiz) {
    setOccupe(q.id)
    setErreur(null)
    const { error } = await supabase.from('quiz').delete().eq('id', q.id)
    if (error) setErreur(messageErreur(error))
    else await charger()
    setOccupe(null)
  }

  async function creerNouveau(atelier = false) {
    setCreation(true)
    setErreur(null)
    try {
      navigate(`/formateur/quiz/${await creerQuizVide(formateurId)}${atelier ? '?atelier' : ''}`)
    } catch (e) {
      setErreur(messageErreur(e))
      setCreation(false)
    }
  }

  async function creerDemo() {
    setCreation(true)
    setErreur(null)
    try {
      await creerDemonstration(formateurId)
      await charger()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setCreation(false)
    }
  }

  // Recherche et tri : faits dans le navigateur sur la liste déjà chargée (aucune requête en plus).
  const recherche = normaliser(filtre)
  const visibles = quiz
    ? quiz
        .filter((q) => !recherche || normaliser(`${q.titre} ${q.description ?? ''} ${q.code ?? ''}`).includes(recherche))
        .sort((a, b) =>
          tri === 'titre'
            ? a.titre.localeCompare(b.titre, 'fr-BE', { sensitivity: 'base' })
            : (b.modifie_le ?? '').localeCompare(a.modifie_le ?? ''),
        )
    : null

  return (
    <EspaceFormateur rubrique="quiz" estAdmin={estAdmin}>
    <main className={`mx-auto flex w-full flex-col gap-6 ${vue === 'cartes' ? 'max-w-7xl' : 'max-w-5xl'}`}>
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto min-w-[14rem] flex-1">
          <p className="surtitre text-gris">Espace formateur</p>
          <h1 className="text-4xl">Mes présentations</h1>
          <p className="mt-1 text-base text-gris">Prépare tes présentations ici, puis lance-les devant ton groupe.</p>
        </div>
        <div className="flex flex-col gap-1 sm:items-end">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={creerDemo}
              disabled={creation}
              className="min-h-[44px] px-2 text-base font-semibold text-vertFonce underline underline-offset-4 disabled:text-gris"
            >
              {creation ? 'Création…' : 'Démonstration'}
            </button>
            <Bouton type="button" variante="secondaire" onClick={() => void creerNouveau()} disabled={creation} className="!w-auto min-h-[44px] px-5 !text-base">
              + Nouvelle présentation
            </Bouton>
            <Bouton type="button" variante="secondaire" onClick={() => void creerNouveau(true)} disabled={creation} aria-describedby="aide-atelier" className="!w-auto min-h-[44px] px-5 !text-base">
              + Nouvel atelier
            </Bouton>
          </div>
          <p id="aide-atelier" className="text-sm text-gris">
            Atelier : un exercice que chacun fait à son rythme.
          </p>
        </div>
      </div>

      <RappelAccueil />
      <BandeauReprise />

      {quiz && quiz.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-sm font-semibold text-gris">
            Rechercher
            <input
              type="search"
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
              placeholder="Titre, description ou code"
              className="min-h-[44px] rounded-champ border border-trait bg-blanc px-4 text-base font-normal text-vertFonce placeholder:text-gris"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold text-gris">
            Trier
            <select
              value={tri}
              onChange={(e) => setTri(e.target.value as Tri)}
              className="min-h-[44px] rounded-champ border border-trait bg-blanc px-3 text-base font-normal text-vertFonce"
            >
              <option value="recent">Modifiées récemment</option>
              <option value="titre">Titre (A → Z)</option>
            </select>
          </label>
          <div className="self-end">
            <SelecteurVue vue={vue} onChange={setVue} />
          </div>
        </div>
      )}

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}

      {quiz === null && !erreur && <p className="text-lg">Un instant…</p>}
      {quiz?.length === 0 && (
        <Carte>
          <p className="text-lg">Tu n'as pas encore de présentation. Crée une nouvelle présentation, ou la démonstration pour essayer.</p>
        </Carte>
      )}
      {quiz && quiz.length > 0 && visibles?.length === 0 && (
        <p className="text-lg">Aucune présentation ne correspond à « {filtre.trim()} ».</p>
      )}
      {visibles && visibles.length > 0 && vue === 'liste' && (
        <ul className="flex flex-col gap-3">
          {visibles.map((q) => (
            <LigneListeQuiz key={q.id} quiz={avecCharte(q)} formateurId={formateurId} onChange={charger} onErreur={setErreur} />
          ))}
        </ul>
      )}
      {visibles && visibles.length > 0 && vue === 'cartes' && (
        <GrilleQuiz>
          {visibles.map((q) => (
            <CarteQuiz
              key={q.id}
              quiz={avecCharte(q)}
              lancement
              occupe={occupe === q.id}
              action={{ libelle: 'Modifier', onChoisir: () => navigate(`/formateur/quiz/${q.id}`) }}
              menu={[{ libelle: 'Dupliquer', onChoisir: () => void dupliquerCarte(q) }]}
              onSupprimer={() => supprimerCarte(q)}
            />
          ))}
        </GrilleQuiz>
      )}
    </main>
    </EspaceFormateur>
  )
}

type Tri = 'recent' | 'titre'

/** Minuscules et sans accents, pour que « reunion » trouve « Réunion ». */
function normaliser(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr-BE')
    .trim()
}

function LigneListeQuiz({
  quiz,
  formateurId,
  onChange,
  onErreur,
}: {
  quiz: LigneQuiz
  formateurId: string
  onChange: () => Promise<void>
  onErreur: (m: string | null) => void
}) {
  const navigate = useNavigate()
  const [occupe, setOccupe] = useState(false)
  const [confirmer, setConfirmer] = useState(false)

  async function dupliquer() {
    setOccupe(true)
    onErreur(null)
    try {
      await dupliquerQuiz(quiz.id, formateurId)
      await onChange()
    } catch (e) {
      onErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  async function supprimer() {
    setOccupe(true)
    onErreur(null)
    const { error } = await supabase.from('quiz').delete().eq('id', quiz.id)
    if (error) onErreur(messageErreur(error))
    else await onChange()
    setOccupe(false)
    setConfirmer(false)
  }

  const [panneau, setPanneau] = useState(false)
  const [details, setDetails] = useState(false)
  const date = dateCourte(quiz.modifie_le)

  return (
    <li className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <h2 className="break-words font-titre text-xl font-extrabold leading-snug">
            {quiz.titre}
          </h2>
          <p className="text-sm text-gris">
            {quiz.nb_questions} question{quiz.nb_questions > 1 ? 's' : ''}
            {quiz.code && (
              <>
                {' · '}Code <span data-testid="code-liste" className="font-bold tracking-widest text-vertFonce">{quiz.code}</span>
              </>
            )}
            {quiz.mode_competition && <> · Compétition</>}
            {quiz.charte_nom && <> · Charte {quiz.charte_nom}</>}
            {date && <> · Modifiée le {date}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Bouton
            type="button"
            className="!w-auto min-h-[44px] px-5 !text-base"
            aria-expanded={panneau}
            onClick={() => setPanneau((p) => !p)}
            disabled={occupe}
          >
            Lancer
          </Bouton>
          <Bouton
            type="button"
            variante="secondaire"
            className="!w-auto min-h-[44px] px-5 !text-base"
            onClick={() => navigate(`/formateur/quiz/${quiz.id}`)}
            disabled={occupe}
          >
            Modifier
          </Bouton>
          <MenuActions
            libelleBouton={`Autres actions pour « ${quiz.titre} »`}
            disabled={occupe}
            actions={[
              ...(quiz.description ? [{ libelle: details ? 'Masquer la description' : 'Voir la description', onChoisir: () => setDetails((d) => !d) }] : []),
              { libelle: 'Dupliquer', onChoisir: () => void dupliquer() },
              { libelle: 'Supprimer', onChoisir: () => setConfirmer(true) },
            ]}
          />
        </div>
      </div>
      {details && quiz.description && <p className="text-base text-gris">{quiz.description}</p>}

      {panneau && (
        <div className="rounded-champ border border-trait bg-fond p-4">
          <PanneauLancement quizId={quiz.id} libelle="Lancer maintenant" />
        </div>
      )}

      {confirmer && (
        <div className="flex flex-col gap-3 rounded-champ border border-trait bg-fond p-4">
          <p className="text-lg font-semibold">
            Supprimer « {quiz.titre} » et ses questions ? Cette action est définitive.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Bouton type="button" onClick={supprimer} disabled={occupe}>
              Oui, supprimer
            </Bouton>
            <Bouton type="button" variante="secondaire" onClick={() => setConfirmer(false)} disabled={occupe} autoFocus>
              Non, garder
            </Bouton>
          </div>
        </div>
      )}
    </li>
  )
}

function dateCourte(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('fr-BE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}
