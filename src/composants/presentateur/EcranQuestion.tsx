import { Fragment, useEffect, useRef } from 'react'
import Photo from '../Photo'
import ZonesEcran from './ZonesEcran'
import ContenuAjuste from './ContenuAjuste'
import { aPropositions, DUREE_DISCUSSION, estSondage, finDiscussion, lettre, type EtatSession } from '../../lib/session'
import { QuestionExerciceProjetee } from '../exercices/ExerciceProjete'
import { estExercice } from '../../lib/exercices'
import { useTexte } from '../../lib/adresse'
import { dureeEffective, lireDate, useSecondesRestantes } from '../../lib/horloge'
import { sons } from '../../lib/sons'
import HorlogeRonde, { HorlogeAjout } from '../HorlogeRonde'
import { useScene } from '../scene/Scene'

interface Props {
  etat: EtatSession
  secondes: number | null
  /** Question ouverte à réponses multiples : nombre total de réponses reçues (null = pas encore connu). */
  totalReponses?: number | null
  /** Heure du serveur − heure de l'ordinateur, en ms (pour vider l'horloge sans à-coups). */
  decalage?: number
  /** Clic sur l'horloge : 30 secondes de plus (null = pas de compte à rebours, ou aperçu). */
  onAjouter?: (() => void) | null
  occupe?: boolean
}

// Part de la largeur donnée à la photo de la question quand elle est à côté des propositions, selon la disposition (0 = la plus aérée).
const LARGEUR_PHOTO = ['w-[42%]', 'w-[34%]', 'w-[28%]']

export default function EcranQuestion({ etat, secondes, totalReponses = null, decalage = 0, onAjouter = null, occupe }: Props) {
  const t = useTexte()
  const question = etat.question!
  const qcm = aPropositions(question.type) // QCM ou sondage : les propositions s'affichent
  const image = question.image ?? null
  const imagesChoix = qcm ? question.images_choix ?? null : null
  const aEnonce = question.enonce.trim().length > 0
  const nbChoix = question.choix?.length ?? 0
  const exercice = estExercice(question.type) && question.exercice ? <QuestionExerciceProjetee type={question.type} contenu={question.exercice} /> : null
  const multiples = question.type === 'ouverte' && (question.max_reponses ?? 1) > 1

  // QCM à deux votes. Pendant la discussion, la question reste à l'écran et l'horloge n'est qu'un repère (rien ne se ferme).
  const discussion = question.phase === 'discussion'
  const secondesDiscussion = useSecondesRestantes(finDiscussion(question), decalage)
  const etiquettePhase = question.phase ? { vote1: ' · Premier vote', discussion: ' · Discussion', vote2: ' · Deuxième vote' }[question.phase] : ''

  // --- Scène vivante : le sable de l'horloge, et une lumière par personne qui a répondu (sans dire qui, ni quoi) ---
  const { moteur } = useScene()
  const horloge = useRef<HTMLDivElement>(null)
  const places = useRef<HTMLDivElement>(null)
  const attendus = Math.max(etat.nb_participants, question.nb_reponses)
  const refAttendus = useRef(attendus)
  refAttendus.current = attendus
  const fin = question.fin_reponses_le
  const refDecalage = useRef(decalage)
  refDecalage.current = decalage

  useEffect(() => {
    if (!moteur) return
    // Les grains du décompte éclatent, puis l'horloge se forme.
    moteur.assombrir(0)
    moteur.disperser(2000)
    moteur.onde(window.innerWidth / 2, window.innerHeight / 2, 1000, 12)
    sons.depart()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moteur, question.id, question.phase])

  // Le sable suit la fin des réponses ; du temps ajouté en cours de question le remplit un peu, sans rejouer l'arrivée.
  const sablierDe = useRef('')
  useEffect(() => {
    if (!moteur) return
    const cle = `${question.id}${question.phase ?? ''}`
    const attente = sablierDe.current === cle ? 0 : 900
    const m = window.setTimeout(() => {
      sablierDe.current = cle
      const el = horloge.current?.querySelector('[data-horloge]')
      if (!el || !fin) return
      const total = dureeEffective(question) * 1000
      const partir = lireDate(fin)
      moteur.definirSablier({ el, part: () => Math.min(1, Math.max(0, (partir - (Date.now() + refDecalage.current)) / total)) })
    }, attente)
    return () => {
      window.clearTimeout(m)
      moteur.definirSablier(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moteur, question.id, fin])

  // Une place par personne dans la salle ; une lumière s'y pose à chaque réponse.
  const premiere = useRef(true)
  useEffect(() => {
    const el = places.current
    if (!moteur || !el) return
    const rayon = () => Math.max(2.5, Math.min(el.clientHeight * 0.42, (el.clientWidth / Math.max(1, refAttendus.current)) * 0.36))
    const ou = (i: number, r: DOMRect): [number, number] => {
      const pas = Math.min(r.height * 1.25, r.width / Math.max(1, refAttendus.current))
      // Discussion : les lumières se rapprochent deux par deux, comme les personnes dans la salle.
      const duo = discussion ? pas * (i % 2 === 0 ? 0.16 : -0.16) : 0
      return [r.left + pas * (i + 0.5) + duo, r.top + r.height / 2]
    }
    moteur.definirAlveoles({ el, ou, total: attendus, rayon })
    for (const id of moteur.identifiants()) if (!id.startsWith('reponse-') || Number(id.slice(8)) >= question.nb_reponses) moteur.retirer(id)
    for (let i = 0; i < question.nb_reponses; i++) {
      const id = `reponse-${i}`
      const ancre = { el, ou: (r: DOMRect) => ou(i, r) }
      if (moteur.existe(id)) moteur.envoyer(id, ancre, { rayon: rayon() })
      else if (premiere.current) moteur.poser(id, ancre, { rayon: rayon() })
      else
        moteur.lancer(id, ancre, {
          rayon: rayon(),
          impact: () => {
            const [x, y] = ou(i, el.getBoundingClientRect())
            moteur.onde(x, y, 55, 3)
            sons.tintement(i)
            if (i + 1 < refAttendus.current) return
            // Tout le monde a répondu : une vague traverse la salle.
            sons.complet()
            for (let j = 0; j <= i; j++) window.setTimeout(() => moteur.regler(`reponse-${j}`, { saut: 420 }), 250 + j * 22)
          },
        })
    }
    premiere.current = false
  }, [moteur, question.id, question.nb_reponses, attendus, discussion])
  useEffect(() => () => moteur?.definirAlveoles(null), [moteur])

  const complet = !multiples && etat.nb_participants > 1 && question.nb_reponses >= etat.nb_participants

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
                  <li key={i} className={`${moteur ? 'entree-cote' : 'fondu-doux'} flex items-center gap-[1.4vw] rounded-carte border-2 border-pVoileTrait bg-pVoile px-[1.4vw] py-[1.6vh]`} style={{ animationDelay: `${moteur ? 450 + i * 80 : i * 60}ms` }}>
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
                Question {question.ordre} sur {etat.nb_questions}{etiquettePhase}
              </p>
              {aEnonce && <h1 data-texte-principal className="[overflow-wrap:anywhere] text-[0.95em] leading-tight">{moteur ? <MotsPoses texte={question.enonce} /> : question.enonce}</h1>}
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
                  : discussion
                    ? t("Défends ton choix, écoute celui de l'autre : on revote juste après", "Défendez votre choix, écoutez celui de l'autre : on revote juste après")
                    : question.phase === 'vote1'
                      ? t('Réponds sur ton téléphone, sans en parler', 'Répondez sur votre téléphone, sans en parler')
                      : question.phase === 'vote2'
                        ? t("Revote sur ton téléphone : change d'avis ou garde le même", "Revotez sur votre téléphone : changez d'avis ou gardez le même")
                        : t('Réponds sur ton téléphone', 'Répondez sur votre téléphone')}
              </p>
            </div>
            {/* Horloge ronde dans une zone stable de l'en-tête (même temps que la régie et les téléphones). */}
            <div ref={horloge} className={`shrink-0 ${moteur && !discussion ? 'horloge-sable' : ''}`}>
              {discussion ? (
                <HorlogeRonde secondes={secondesDiscussion || null} duree={DUREE_DISCUSSION} taille="min(16vh, 10vw)" />
              ) : (
                <HorlogeAjout key={`${question.id}${question.phase ?? ''}`} onAjouter={onAjouter} occupe={occupe} secondes={secondes} duree={dureeEffective(question)} taille="min(16vh, 10vw)" />
              )}
            </div>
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
              ) : discussion ? (
                'Discutez deux par deux'
              ) : complet ? (
                'Tout le monde a répondu'
              ) : (
                <>
                  {question.nb_reponses} / {etat.nb_participants} réponses
                </>
              )}
            </p>
            {/* Barre de participation : seulement avec un nombre de participants connu (jamais un chiffre inventé). */}
            {moteur && etat.nb_participants > 0 ? (
              <div ref={places} aria-hidden="true" data-ignorer-debordement className="h-[2.8vh] min-w-0 flex-1" />
            ) : !multiples && etat.nb_participants > 0 && (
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

// Énoncé : les mots se posent l'un après l'autre (0,9 s en tout au plus), puis plus rien ne bouge pendant la lecture.
function MotsPoses({ texte }: { texte: string }) {
  const mots = texte.split(' ')
  const pas = Math.min(45, 600 / mots.length)
  return (
    <>
      {mots.map((m, i) => (
        <Fragment key={i}>
          <span className="mot-pose" style={{ animationDelay: `${120 + i * pas}ms` }}>
            {m}
          </span>
          {i < mots.length - 1 ? ' ' : ''}
        </Fragment>
      ))}
    </>
  )
}
