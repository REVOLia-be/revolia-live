import { useState, type ReactNode } from 'react'
import { MenuActions, type ActionMenu } from './MenuActions'
import Bouton from './Bouton'
import Photo from './Photo'
import PanneauLancement from './edition/PanneauLancement'

// Carte d'un quiz (vue galerie), partagée entre « Mes présentations » et l'administration.
// Seuls les boutons de la carte se prennent au clavier : la carte elle-même n'est pas un lien.

export interface DonneesCarteQuiz {
  id: string
  titre: string
  description: string | null
  nb_questions: number
  types: string[] // types présents, dans l'ordre de première apparition
  image: string | null // chemin de la première photo dans le bucket « quiz-images »
  modifie_le: string | null
  code?: string | null // code permanent du quiz
  mode_competition?: boolean
  charte_id?: string | null // charte graphique (null = REVOLia)
  charte_nom?: string | null // nom de la charte si ≠ REVOLia
}

interface QuestionResumee {
  type: string
  image_question: string | null
  ordre: number
}

const LIBELLES_TYPES: Record<string, string> = {
  qcm: 'QCM',
  qcm_multiple: 'QCM multiple',
  trous: 'Phrases à trous',
  relier: 'Relier',
  classer: 'Classer',
  erreur: "Chasse à l'erreur",
  ordre: "Remettre dans l'ordre",
  estimer: 'Estimer',
  sondage: 'Sondage',
  sondage_multiple: 'Sondage multiple',
  nuage: 'Nuage',
  ouverte: 'Ouverte',
  echelle: 'Échelle',
}

// Transforme les questions d'un select imbriqué en infos de carte.
export function resumerQuestions(questions: QuestionResumee[] | null | undefined) {
  const triees = [...(questions ?? [])].sort((a, b) => a.ordre - b.ordre)
  const types: string[] = []
  for (const q of triees) if (!types.includes(q.type)) types.push(q.type)
  return {
    nb_questions: triees.length,
    types,
    image: triees.find((q) => q.image_question)?.image_question ?? null,
  }
}

function dateCourte(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`
}

function initiales(titre: string): string {
  const mots = titre
    .split(/[\s'’:,.\-–—«»"]+/)
    .filter((m) => /[\p{L}\p{N}]/u.test(m))
    .filter((m) => m.length > 2 || /\d/.test(m))
  const choisis = (mots.length ? mots : titre.split(/\s+/).filter(Boolean)).slice(0, 2)
  const texte = choisis.map((m) => Array.from(m)[0]).join('')
  return (texte || '?').toLocaleUpperCase('fr-BE')
}

export function GrilleQuiz({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{children}</ul>
}

// Menu « … » : composant partagé (quiz, question, session).
export { MenuActions, type ActionMenu } from './MenuActions'

export default function CarteQuiz({
  quiz,
  auteur,
  action,
  menu,
  lancement = false,
  occupe = false,
  onSupprimer,
}: {
  quiz: DonneesCarteQuiz
  auteur?: string // côté administration : nom de l'auteur
  action?: { libelle: string; onChoisir: () => void } // action visible à côté de « Lancer » (ex. Modifier) ou action principale côté administration
  menu: ActionMenu[] // actions du menu « … » ; « Supprimer » est ajoutée par la carte avec sa confirmation
  lancement?: boolean // côté formateur : l'action principale est « Lancer » (panneau de lancement)
  occupe?: boolean
  onSupprimer: () => Promise<void>
}) {
  const [confirmer, setConfirmer] = useState(false)
  const [panneau, setPanneau] = useState(false)
  const date = dateCourte(quiz.modifie_le)
  const idPanneau = `lancement-${quiz.id}`

  async function supprimer() {
    try {
      await onSupprimer()
    } finally {
      setConfirmer(false)
    }
  }

  return (
    <li className="flex min-w-0 flex-col rounded-carte border border-trait bg-blanc">
      <div className="h-28 overflow-hidden rounded-t-carte">
        {quiz.image ? (
          <Photo chemin={quiz.image} alt="" ajuste="cover" className="h-full w-full" />
        ) : (
          <div aria-hidden className="flex h-full w-full items-center justify-center bg-fond text-vertFonce">
            <span className="font-titre text-4xl font-black tracking-wide">{initiales(quiz.titre)}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="break-words font-titre text-xl font-extrabold leading-snug">
            {quiz.titre}
          </h2>
          {quiz.description && (
            <p className="line-clamp-2 break-words text-sm text-gris" title={quiz.description}>
              {quiz.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
          <span className="font-semibold">
            {quiz.nb_questions} question{quiz.nb_questions > 1 ? 's' : ''}
          </span>
          {quiz.mode_competition && (
            <span className="rounded-pilule bg-vertFonce px-2.5 py-0.5 text-xs font-semibold text-blanc">Compétition</span>
          )}
          {quiz.charte_nom && (
            <span className="rounded-pilule bg-selectionDoux px-2.5 py-0.5 text-xs font-semibold text-vertFonce">Charte : {quiz.charte_nom}</span>
          )}
          {quiz.types.map((t) => (
            <span key={t} className="rounded-pilule border border-trait px-2.5 py-0.5 text-xs font-semibold text-gris">
              {LIBELLES_TYPES[t] ?? t}
            </span>
          ))}
        </div>

        {quiz.code && (
          <p className="text-sm">
            Code <span data-testid="code-carte" className="font-bold tracking-widest text-vertFonce">{quiz.code}</span>
          </p>
        )}

        <p className="text-sm text-gris">
          {auteur && <>Auteur : {auteur}<br /></>}
          {date ? `Modifiée le ${date}` : 'Jamais modifiée'}
        </p>

        <div className="mt-auto flex items-center gap-2 pt-1">
          {lancement && (
            <Bouton
              type="button"
              className="min-h-[44px] flex-1 px-4 text-base"
              aria-expanded={panneau}
              aria-controls={idPanneau}
              onClick={() => setPanneau((p) => !p)}
              disabled={occupe}
            >
              Lancer
            </Bouton>
          )}
          {action && (
              <Bouton type="button" variante="secondaire" className="min-h-[44px] flex-1 px-4 text-base" onClick={action.onChoisir} disabled={occupe}>
                {action.libelle}
              </Bouton>
          )}
          <MenuActions
            libelleBouton={`Autres actions pour « ${quiz.titre} »`}
            disabled={occupe}
            actions={[...menu, { libelle: 'Supprimer', onChoisir: () => setConfirmer(true) }]}
          />
        </div>

        {lancement && panneau && (
          <div id={idPanneau} className="rounded-champ border border-trait bg-fond p-4">
            <PanneauLancement quizId={quiz.id} libelle="Lancer maintenant" />
          </div>
        )}

        {confirmer && (
          <div className="flex flex-col gap-3 rounded-champ border border-trait bg-fond p-4">
            <p className="text-base font-semibold">
              Supprimer « {quiz.titre} »{auteur ? `, la présentation de ${auteur},` : ''} et {auteur ? 'toutes ses questions' : 'ses questions'} ? Cette action est définitive.
            </p>
            <div className="flex flex-col gap-2">
              <Bouton type="button" className="min-h-[44px] text-base" onClick={supprimer} disabled={occupe}>
                Oui, supprimer
              </Bouton>
              <Bouton type="button" variante="secondaire" className="min-h-[44px] text-base" onClick={() => setConfirmer(false)} disabled={occupe} autoFocus>
                Non, garder
              </Bouton>
            </div>
          </div>
        )}
      </div>
    </li>
  )
}
