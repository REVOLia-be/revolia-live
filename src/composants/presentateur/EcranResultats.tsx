import { useEffect, useRef, useState } from 'react'
import Photo from '../Photo'
import Mascotte from '../Mascotte'
import { Ampoule, Coche } from '../Pictos'
import { Etincelle } from './elementsCelebration'
import ZonesEcran from './ZonesEcran'
import ContenuAjuste from './ContenuAjuste'
import ResultatsLibres from './ResultatsLibres'
import CarteIdees from './CarteIdees'
import MomentCelebration, { DELAI_BANDEAU_MS } from './MomentCelebration'
import { dejaJoue, marquerJoue, mouvementReduit } from './elementsCelebration'
import { useRevelation } from './useRevelation'
import type { CarteIdeesSession } from '../../lib/idees'
import { aPropositions, estSondage, lettre, type EtatSession } from '../../lib/session'

interface Props {
  etat: EtatSession
  /** Carte des idées d'une question ouverte : remplace le mur de réponses quand le formateur la projette. */
  carte?: CarteIdeesSession
}

// Moment de célébration choisi par le formateur. Une fois la mise en scène jouée (voir MomentCelebration),
// le message reste en bandeau élégant au-dessus des résultats. Le bandeau occupe sa place dès le début :
// la mise en page ne bouge pas quand il apparaît.
function BandeauCelebration({ texte, anime }: { texte: string; anime: boolean }) {
  return (
    <p
      role="status"
      className={`celeb-banniere ${anime ? 'celeb-banniere-anime' : ''} flex shrink-0 items-center gap-[1.2vw] rounded-carte px-[1.6vw] py-[1.1vh] text-pTexte`}
      style={{ ['--celeb-delai' as string]: `${mouvementReduit() ? 0 : DELAI_BANDEAU_MS}ms` }}
    >
      <Etincelle className="h-[1.1em] w-[1.1em] shrink-0 text-pAccent" />
      <span data-texte-principal className="min-w-0 font-titre text-[0.78em] leading-tight [overflow-wrap:anywhere]">{texte}</span>
    </p>
  )
}

function BlocPourquoiProjete({ texte, dessous, cache = false }: { texte: string; dessous: boolean; cache?: boolean }) {
  // Carte à part du tableau des votes : fond de carte, contour de la marque. Mascotte en clin d'œil (REVOLia seulement :
  // le composant ne rend rien sous une charte partenaire).
  return (
    <section className={`${cache ? 'invisible' : 'fondu-doux'} mb-[0.25em] flex shrink-0 flex-col rounded-carte border-2 border-pMarque bg-pCarte p-[1.4vw] text-pSurCarte ${dessous ? 'w-full' : 'w-[40%] self-center'}`}>
      <div className="mb-[0.8vh] flex shrink-0 items-center justify-between gap-[1vw]">
        <h2 className="flex items-center gap-[0.8vw] text-[0.8em] leading-tight text-pSurCarte">
          <span className="flex h-[1.3em] w-[1.3em] shrink-0 items-center justify-center rounded-pilule bg-pPastille text-pSurPastille">
            <Ampoule taille={28} className="h-[70%] w-[70%]" />
          </span>
          Pourquoi ?
        </h2>
        {!dessous && <Mascotte etat="clin-oeil" taille="2.6em" className="-my-[0.4em] shrink-0" />}
      </div>
      <p data-texte-principal className="text-[0.62em] leading-snug [overflow-wrap:anywhere]">{texte}</p>
    </section>
  )
}

export default function EcranResultats({ etat, carte }: Props) {
  const question = etat.question!
  const resultats = etat.resultats

  // Les barres partent de zéro puis grandissent (transition CSS).
  const [affiche, setAffiche] = useState(false)
  useEffect(() => {
    const minuteur = window.setTimeout(() => setAffiche(true), 100)
    return () => window.clearTimeout(minuteur)
  }, [])

  // La mise en scène se joue une seule fois par question (clé : id de la question), jamais à cause d'un simple rechargement de l'état.
  const refResultats = useRef<HTMLDivElement>(null)
  const cleCelebration = `${etat.session_id}:${question.id}`
  const [jouer] = useState(() => !mouvementReduit() && !dejaJoue(cleCelebration))
  const celebre = Boolean(etat.celebration)
  useEffect(() => {
    if (celebre) marquerJoue(cleCelebration)
  }, [celebre, cleCelebration])

  const aEnonce = question.enonce.trim().length > 0
  const imagesChoix = question.images_choix ?? null
  const explication = resultats?.explication?.trim() ?? ''
  const repartition = resultats?.repartition ?? []
  const total = resultats?.nb_reponses ?? 0
  const multiple = question.type === 'qcm_multiple'
  // Sondage : la répartition seulement, aucune proposition mise en avant (pas de bonne réponse).
  const sondage = estSondage(question.type)
  // Personnes ayant trouvé toutes les bonnes réponses (QCM multiple) : déduit du taux de réussite en %.
  const nbExacts = multiple ? Math.round(((resultats?.taux_reussite ?? 0) * total) / 100) : 0
  const nbBonnesChoix = multiple ? (resultats?.bonnes_reponses ?? []).length : 0

  // Révélation (scène vivante) : les réponses tombent une par une, un silence, puis la bonne réponse s'allume.
  // Tant qu'elle n'est pas révélée, rien dans la page ne la trahit : ni la place, ni la graisse, ni le résumé.
  const bonnes = sondage ? [] : multiple ? (resultats?.bonnes_reponses ?? []) : resultats?.bonne_reponse !== undefined ? [resultats.bonne_reponse] : []
  const { phase, comptes, vise, lumieres } = useRevelation({
    cle: cleCelebration,
    question: question.id,
    zone: refResultats,
    repartition: aPropositions(question.type) ? repartition : null,
    bonnes,
    reponses: total,
  })
  const revelee = phase === 'fini'
  // QCM revoté : le pourcentage du premier vote apparaît devant celui du deuxième, une fois la réponse révélée.
  const revote = question.phase === 'vote2' && resultats?.revote?.nb_avant ? resultats.revote : null
  const classeRevelee = revelee ? 'fondu-doux' : 'invisible'

  return (
    <ZonesEcran code={etat.code}>
      {celebre && revelee && jouer && <MomentCelebration texte={etat.celebration!} cibleRef={refResultats} />}
      <div ref={refResultats} className="flex min-h-0 flex-1 flex-col">
      <ContenuAjuste cle={`resultats-${question.id}${carte?.projetee ? '-carte' : ''}`} niveaux={3} plancherEm={0.6}>
        {(niveau) => {
          // Niveau 0 : « Pourquoi ? » à droite des résultats. Niveau 1 : sous les résultats, en pleine largeur.
          // Niveau 2 : en plus, propositions sur deux colonnes et sans la ligne « Question N sur M ».
          const dessous = niveau >= 1
          const compact = niveau >= 2
          const rangee = dessous ? 'flex flex-col gap-[2vh]' : 'flex items-start gap-[3vw]'
          return (
            <>
              <div className="flex shrink-0 items-center gap-[2vw]">
                {question.image && (
                  <Photo
                    chemin={question.image}
                    alt="Photo de la question"
                    fond="projete"
                    className={`shrink-0 rounded-champ border-2 border-pTrait ${compact ? 'h-[2.6em] w-[3.4em]' : 'h-[3.4em] w-[4.4em]'}`}
                  />
                )}
                <div className="min-w-0">
                  {(!compact || !aEnonce) && (
                    <p className="font-titre [font-size:max(0.45em,14px)] !font-extrabold uppercase tracking-[0.08em] text-pAccent">
                      Question {question.ordre} sur {etat.nb_questions}
                      {multiple && ` · ${nbBonnesChoix} bonnes réponses`}
                      {sondage && ' · Sondage'}
                    </p>
                  )}
                  {aEnonce ? (
                    <h1 data-texte-principal className="text-[0.95em] leading-tight [overflow-wrap:anywhere]">{question.enonce}</h1>
                  ) : (
                    <h1 className="sr-only">Question {question.ordre} sur {etat.nb_questions}</h1>
                  )}
                  {/* Résumé calculé par le produit (aucun chiffre inventé), sous la question qui reste le contexte. */}
                  {aPropositions(question.type) && resultats && (
                    <p className={`mt-[0.6vh] text-[0.62em] font-semibold text-pAccent ${classeRevelee}`}>
                      {total === 0
                      ? "Personne n'a répondu cette fois."
                      : sondage
                        ? `${total} personne${total > 1 ? 's ont' : ' a'} répondu${question.type === 'sondage_multiple' ? ' (plusieurs choix possibles)' : ''}`
                        : multiple
                        ? `${nbExacts} personne${nbExacts > 1 ? 's' : ''} sur ${total} ${nbExacts > 1 ? 'ont' : 'a'} trouvé toutes les bonnes réponses`
                        : `${repartition[resultats.bonne_reponse ?? 0] ?? 0} personne${(repartition[resultats.bonne_reponse ?? 0] ?? 0) > 1 ? 's' : ''} sur ${total} ${(repartition[resultats.bonne_reponse ?? 0] ?? 0) > 1 ? 'ont' : 'a'} choisi la bonne réponse${revote ? ` · ${revote.taux_avant ?? 0} % avant la discussion, ${resultats.taux_reussite ?? 0} % après` : ''}`}
                    </p>
                  )}
                </div>
              </div>

              {/* Le bandeau garde sa place dès le début ; son animation ne part qu'une fois la réponse révélée. */}
              {etat.celebration && (
                <div key={revelee ? 'revele' : 'attente'} className={`shrink-0 ${revelee ? '' : 'invisible'}`}>
                  <BandeauCelebration texte={etat.celebration} anime={jouer} />
                </div>
              )}

              {aPropositions(question.type) && resultats ? (
                <>
                  {/* Le libellé est AU-DESSUS de la barre : toujours dans la couleur du texte projeté, quel que soit le remplissage.
                      La barre ne sert qu'à mesurer. Bonne réponse : ✓, texte en gras, barre verte ; les autres restent neutres (pas de rouge). */}
                  <div className={`min-h-0 flex-1 ${rangee}`}>
                    {/* Centrage par marges automatiques : si ça déborde, rien n'est poussé hors de la zone. */}
                    <ul className={`min-w-0 flex-1 self-stretch ${compact && (question.choix?.length ?? 0) > 2 ? 'grid grid-cols-2 content-center gap-x-[2.5vw] gap-y-[1vh]' : 'flex flex-col gap-[1vh]'}`}>
                      {(question.choix ?? []).map((texte, i) => {
                        const nombre = comptes ? (comptes[i] ?? 0) : (repartition[i] ?? 0)
                        const part = total > 0 ? (nombre / total) * 100 : 0
                        const bonne = revelee && bonnes.includes(i)
                        return (
                          <li
                            key={i}
                            data-rangee={i}
                            className={`relative flex items-center gap-[1.2vw] rounded-carte border-2 px-[1.2vw] py-[1vh] ${compact ? '' : 'first:mt-auto last:mb-auto'} ${
                              bonne ? 'rangee-bonne border-pMarque bg-pBonne' : vise === i ? 'border-pTexte bg-pVoile' : 'border-pVoileTrait bg-pVoile'
                            }`}
                          >
                            {(!sondage || imagesChoix) && (
                              <span
                                className={`flex h-[1.4em] w-[1.4em] shrink-0 items-center justify-center rounded-[0.3em] bg-pPastille font-titre !font-extrabold text-pSurPastille ${bonne ? 'halo-bonne-reponse' : ''}`}
                              >
                                {lettre(i)}
                              </span>
                            )}
                            {imagesChoix?.[i] && (
                              <Photo
                                chemin={imagesChoix[i]}
                                alt={`Proposition ${lettre(i)}`}
                                fond="projete"
                                ajuste="cover"
                                className={`h-[1.9em] w-[1.9em] shrink-0 rounded-champ border-2 ${bonne ? 'border-pMarque' : 'border-pTrait'}`}
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              {bonne && (
                                /* Posé sur le bord de la carte : il n'ajoute pas de hauteur, donc rien ne bouge quand il apparaît. */
                                <span className="fondu-doux absolute right-[calc(8.1em+2.4vw)] top-0 z-10 inline-flex -translate-y-1/2 items-center gap-[0.3em] rounded-pilule bg-pPastille px-[0.6em] py-[0.1em] text-[0.42em] font-bold text-pSurPastille">
                                  <Coche taille={24} className="h-[1em] w-[1em] shrink-0" />
                                  Bonne réponse
                                </span>
                              )}
                              <p className={`text-[0.6em] leading-tight ${bonnes.length > 0 ? 'font-semibold' : 'font-normal'}`}>
                                <span data-texte-principal className="[overflow-wrap:anywhere]">{imagesChoix && !texte.trim() ? `Photo ${lettre(i)}` : texte}</span>
                              </p>
                              {total > 0 && (
                              <div data-piste={i} className={`mt-[0.6vh] h-[0.4em] overflow-hidden rounded-pilule ${lumieres ? '' : 'bg-pPiste'}`}>
                                {!lumieres && <div
                                  className={`h-full rounded-pilule transition-[width] duration-1000 ease-out ${bonne ? 'bg-pMarque' : 'bg-pBarre'}`}
                                  style={{ width: affiche ? `${part}%` : '0%' }}
                                />}
                              </div>
                              )}
                            </div>
                            {total > 0 && (
                              <p className="flex w-[3.4em] shrink-0 flex-col items-end leading-none tabular-nums">
                                <span className={bonne ? 'font-bold' : ''}>{nombre}</span>
                                <span className="mt-[0.15em] whitespace-nowrap text-[0.5em] font-semibold text-pAccent">
                                  {revote && (
                                    <span className={classeRevelee}>
                                      <span className="sr-only">avant la discussion : </span>
                                      {Math.round(((revote.repartition_avant[i] ?? 0) / revote.nb_avant) * 100)} %<span aria-hidden> → </span>
                                      <span className="sr-only">, après : </span>
                                    </span>
                                  )}
                                  {Math.round(part)} %
                                </span>
                              </p>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                    {explication && <BlocPourquoiProjete key={revelee ? 'revele' : 'attente'} texte={explication} dessous={dessous} cache={!revelee} />}
                  </div>
                </>
              ) : resultats && revelee && carte?.attente ? null : resultats && revelee && carte?.projetee ? (
                <CarteIdees question={question.id} version={carte.version} idees={carte.idees} resultats={resultats} />
              ) : resultats && revelee ? (
                <div className={`min-h-0 flex-1 ${rangee}`}>
                  <div className="flex min-h-0 min-w-0 flex-1 flex-col self-stretch">
                    {/* Le mur de cartes (question ouverte) occupe toute la place restante et s'y ajuste lui-même. */}
                    <div className={question.type === 'ouverte' ? 'flex min-h-0 flex-1 flex-col' : 'my-auto'}>
                      <ResultatsLibres question={question} resultats={resultats} dense={dessous} />
                    </div>
                  </div>
                  {explication && <BlocPourquoiProjete texte={explication} dessous={dessous} />}
                </div>
              ) : null}
            </>
          )
        }}
      </ContenuAjuste>
      </div>
    </ZonesEcran>
  )
}
