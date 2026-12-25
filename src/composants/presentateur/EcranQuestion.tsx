import Photo from '../Photo'
import ZonesEcran from './ZonesEcran'
import ContenuAjuste from './ContenuAjuste'
import { aPropositions, estSondage, lettre, type EtatSession } from '../../lib/session'
import { QuestionExerciceProjetee } from '../exercices/ExerciceProjete'
import { estExercice } from '../../lib/exercices'
import { useTexte } from '../../lib/adresse'
import { dureeEffective } from '../../lib/horloge'
import HorlogeRonde from '../HorlogeRonde'

interface Props {
  etat: EtatSession
  secondes: number | null
  /** Question ouverte à réponses multiples : nombre total de réponses reçues (null = pas encore connu). */
  totalReponses?: number | null
}

// Part de la largeur donnée à la photo de la question quand elle est à côté des propositions, selon la disposition (0 = la plus aérée).
const LARGEUR_PHOTO = ['w-[42%]', 'w-[34%]', 'w-[28%]']

export default function EcranQuestion({ etat, secondes, totalReponses = null }: Props) {
  const t = useTexte()
  const question = etat.question!
  const qcm = aPropositions(question.type) // QCM ou sondage : les propositions s'affichent
  const image = question.image ?? null
  const imagesChoix = qcm ? question.images_choix ?? null : null
  const aEnonce = question.enonce.trim().length > 0
  const nbChoix = question.choix?.length ?? 0
  const exercice = estExercice(question.type) && question.exercice ? <QuestionExerciceProjetee type={question.type} contenu={question.exercice} /> : null
  const multiples = question.type === 'ouverte' && (question.max_reponses ?? 1) > 1

  return (
    <ZonesEcran code={etat.code}>
      <ContenuAjuste cle={`question-${question.id}`} niveaux={image || imagesChoix ? 3 : 2} plancherEm={0.75}>
        {(niveau) => {
          // Niveau 0 : une colonne jusqu'à 3 propositions, deux au-delà. Niveau 1 : toujours deux colonnes.
          // (Avec photos : le niveau réduit la place de la photo de la question au profit des propositions.)
          const deuxColonnes = niveau >= 1 || nbChoix > 3
          const photoQuestion = image ? (
            <Photo
              chemin={image}
              alt="Photo de la question"
              fond="projete"
              className={`min-h-0 self-stretch rounded-carte border-2 border-pTrait ${imagesChoix || (qcm && nbChoix > 0) || exercice ? `shrink-0 ${LARGEUR_PHOTO[Math.min(niveau, 2)]}` : 'w-full flex-1'}`}
            />
          ) : null
          // Propositions en photos : grille de vignettes (lettre, photo, légende), les rangées se partagent la hauteur.
          const colonnes = image ? (nbChoix <= 4 ? 2 : 3) : nbChoix <= 4 ? Math.max(nbChoix, 1) : 3
          const grillePhotos = imagesChoix ? (
            <ul
              className="grid min-h-0 min-w-0 flex-1 gap-[1.5vh] [grid-auto-rows:minmax(0,1fr)]"
              style={{ gridTemplateColumns: `repeat(${colonnes}, minmax(0, 1fr))` }}
            >
              {imagesChoix.map((chemin, i) => (
                <li key={i} className="flex min-h-0 min-w-0 flex-col gap-[0.6vh] rounded-carte border-2 border-pTrait p-[0.8vh]">
                  <div className="relative min-h-0 flex-1">
                    <Photo chemin={chemin} alt={`Proposition ${lettre(i)}`} fond="projete" className="absolute inset-0 rounded-champ" />
                    <span className="absolute left-[0.6vh] top-[0.6vh] flex h-[1.5em] w-[1.5em] items-center justify-center rounded-pilule bg-pPastille text-[0.8em] font-bold text-pSurPastille">
                      {lettre(i)}
                    </span>
                  </div>
                  {(question.choix?.[i] ?? '').trim() && (
                    <span data-texte-principal className="shrink-0 text-center text-[0.6em] leading-tight [overflow-wrap:anywhere]">
                      {question.choix?.[i]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null
          const listeTexte =
            exercice ? exercice : qcm && !imagesChoix ? (
              <ul className={`grid shrink-0 gap-[1.5vh] ${deuxColonnes && !image ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {(question.choix ?? []).map((texte, i) => (
                  <li key={i} className="entree-douce flex items-center gap-[1.4vw] rounded-carte border-2 border-pVoileTrait bg-pVoile px-[1.4vw] py-[1.6vh]" style={{ animationDelay: `${i * 60}ms` }}>
                    {/* Sondage : un avis, pas de lettre (le téléphone n'en affiche pas non plus). */}
                    {!estSondage(question.type) && (
                      <span className="flex h-[1.6em] w-[1.6em] shrink-0 items-center justify-center rounded-[0.35em] bg-pPastille font-titre !font-extrabold text-pSurPastille">
                        {lettre(i)}
                      </span>
                    )}
                    <span data-texte-principal className="min-w-0 text-[0.75em] leading-tight [overflow-wrap:anywhere]">{texte}</span>
                  </li>
                ))}
              </ul>
            ) : null
          return (
            <>
          <div className="flex shrink-0 items-center justify-between gap-[3vw]">
            <div className="min-w-0">
              <p className="mb-[0.6vh] font-titre [font-size:max(0.45em,14px)] !font-extrabold uppercase tracking-[0.08em] text-pAccent">
                Question {question.ordre} sur {etat.nb_questions}
              </p>
              {aEnonce && <h1 data-texte-principal className="[overflow-wrap:anywhere] text-[0.95em] leading-tight">{question.enonce}</h1>}
              {!aEnonce && <h1 className="sr-only">Question {question.ordre} sur {etat.nb_questions}</h1>}
              <p className="mt-[0.5vh] [font-size:max(0.5em,14px)]">
                {estSondage(question.type) ? (
                  <>
                    <strong className="font-bold text-pAccent">
                      {question.type === 'sondage_multiple' ? 'Sondage · plusieurs choix possibles' : 'Sondage'}
                    </strong>
                    {' · '}
                  </>
                ) : question.type === 'qcm_multiple' ? (
                  <>
                    <strong className="font-bold text-pAccent">
                      {question.nb_bonnes ? `${question.nb_bonnes} bonnes réponses` : 'Plusieurs réponses possibles'}
                    </strong>
                    {' · '}
                  </>
                ) : null}
                {multiples
                  ? t(`Réponds sur ton téléphone (jusqu'à ${question.max_reponses} réponses)`, `Répondez sur votre téléphone (jusqu'à ${question.max_reponses} réponses)`)
                  : t('Réponds sur ton téléphone', 'Répondez sur votre téléphone')}
              </p>
            </div>
            {/* Horloge ronde dans une zone stable de l'en-tête (même temps que la régie et les téléphones). */}
            <HorlogeRonde key={question.id} secondes={secondes} duree={dureeEffective(question)} taille="min(16vh, 10vw)" />
          </div>

          {image || imagesChoix ? (
            <div className="flex min-h-0 flex-1 gap-[2.5vw]">
              {photoQuestion}
              {grillePhotos}
              {image && !imagesChoix && listeTexte && <div className="flex min-w-0 flex-1 flex-col justify-center">{listeTexte}</div>}
            </div>
          ) : (
            listeTexte
          )}

          <div className="flex shrink-0 items-center gap-[2vw] pb-[0.6vh]">
            <p className="shrink-0 text-[0.7em] font-semibold tabular-nums">
              {multiples ? (
                <>
                  {question.nb_reponses} personne{question.nb_reponses > 1 ? 's ont' : ' a'} répondu
                  {totalReponses !== null && (
                    <>
                      {' · '}
                      {totalReponses} réponse{totalReponses > 1 ? 's' : ''}
                    </>
                  )}
                </>
              ) : (
                <>
                  {question.nb_reponses} / {etat.nb_participants} réponses
                </>
              )}
            </p>
            {/* Barre de participation : seulement avec un nombre de participants connu (jamais un chiffre inventé). */}
            {!multiples && etat.nb_participants > 0 && (
              <div aria-hidden="true" className="h-[1.2vh] min-w-0 flex-1 overflow-hidden rounded-pilule bg-pPiste">
                <div
                  className="h-full rounded-pilule bg-pJauge transition-[width] duration-500 ease-out"
                  style={{ width: `${Math.min(100, (question.nb_reponses / etat.nb_participants) * 100)}%` }}
                />
              </div>
            )}
          </div>
            </>
          )
        }}
      </ContenuAjuste>
    </ZonesEcran>
  )
}
