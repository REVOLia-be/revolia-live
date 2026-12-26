// QCM à deux votes sur le téléphone : on choisit, puis on dit à quel point on y croit. Toucher la certitude envoie le vote.
import { useState } from 'react'
import BarreValidation from './BarreValidation'
import { GrilleChoixPhotos } from './PhotosParticipant'
import { useTexte } from '../lib/adresse'
import { CERTITUDES, lettre, type QuestionCourante, type VoteCertain } from '../lib/session'

export default function VoteEnDeuxTemps({
  question,
  premierVote,
  bloque,
  envoi,
  onVoter,
  onBrouillon,
}: {
  question: QuestionCourante
  /** Deuxième vote : le choix fait au premier (null = n'avait pas voté). */
  premierVote: number | null
  bloque: boolean
  envoi: boolean
  onVoter: (vote: VoteCertain) => void
  /** Choix sans certitude : il part tout seul à la fin du temps. */
  onBrouillon: (vote: VoteCertain) => void
}) {
  const t = useTexte()
  const [choix, setChoix] = useState<number | null>(null)
  const deuxieme = question.phase === 'vote2'
  function choisir(i: number) {
    setChoix(i)
    onBrouillon({ choix: i, certitude: null })
  }
  return (
    <>
      <p className="text-lg font-bold text-vertFonce">
        {deuxieme ? 'Deuxième vote' : 'Premier vote'}
        <span className="block text-sm font-semibold text-discret">
          {!deuxieme
            ? t('Réponds sans en parler. On discute après.', 'Répondez sans en parler. On discute après.')
            : premierVote === null
              ? t('Choisis ta réponse.', 'Choisissez votre réponse.')
              : t("Change d'avis ou garde le même, comme tu veux.", "Changez d'avis ou gardez le même, comme vous voulez.")}
        </span>
      </p>
      {question.images_choix ? (
        <>
          <GrilleChoixPhotos choix={question.choix ?? []} images={question.images_choix} multiple choisis={choix === null ? [] : [choix]} bloque={bloque} onChoisir={choisir} />
          {premierVote !== null && (
            <p className="text-base font-semibold text-discret">
              {t('Ton premier vote', 'Votre premier vote')} : {lettre(premierVote)}
            </p>
          )}
        </>
      ) : (
        <div role="radiogroup" aria-label="Propositions" className="flex flex-col gap-3">
          {(question.choix ?? []).map((texte, i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={choix === i}
              disabled={bloque}
              onClick={() => choisir(i)}
              className={`flex min-h-[64px] w-full items-center gap-4 rounded-champ border-2 px-4 py-3 text-left text-lg font-semibold text-vertFonce transition-colors disabled:opacity-60 ${
                choix === i ? 'border-vert bg-selectionDoux' : 'border-contourChoix bg-blanc hover:border-vert'
              }`}
            >
              <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] font-titre text-lg !font-extrabold ${choix === i ? 'bg-vert text-surVert' : 'bg-selectionDoux'}`}>
                {lettre(i)}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {texte}
                {premierVote === i && <span className="block text-sm font-semibold text-discret">{t('Ton premier vote', 'Votre premier vote')}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      <BarreValidation>
        <p id="titre-certitude" className="mb-2 text-center text-base font-semibold text-vertFonce">
          {envoi
            ? 'Envoi…'
            : choix === null
              ? t("Choisis d'abord une réponse", "Choisissez d'abord une réponse")
              : t('À quel point y crois-tu ? Touche pour envoyer.', 'À quel point y croyez-vous ? Touchez pour envoyer.')}
        </p>
        <div role="group" aria-labelledby="titre-certitude" className="grid grid-cols-3 gap-2">
          {CERTITUDES.map((nom, i) => (
            <button
              key={nom}
              type="button"
              disabled={bloque || choix === null}
              onClick={() => choix !== null && onVoter({ choix, certitude: i + 1 })}
              className="flex min-h-[60px] items-center justify-center rounded-champ border-2 border-vert bg-vert px-2 py-1.5 text-center text-base font-bold leading-tight text-surVert transition-colors disabled:border-trait disabled:bg-fond disabled:text-discret"
            >
              {nom}
            </button>
          ))}
        </div>
      </BarreValidation>
    </>
  )
}
