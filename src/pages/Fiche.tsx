import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import CorrectionExercice from '../composants/exercices/CorrectionExercice'
import SaisieExercice from '../composants/exercices/SaisieExercice'
import HabillageCharte from '../composants/HabillageCharte'
import Mascotte from '../composants/Mascotte'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { Coche } from '../composants/Pictos'
import { useTexte } from '../lib/adresse'
import { arreterFiche, fichierAgenda, inscrireFiche, jourExercice, lireFiche, POINTS, repondreFiche, type Fiche, type Point } from '../lib/apres'
import { messageErreur } from '../lib/erreurs'
import { elementsJustes } from '../lib/exercices'
import { confirmerNewsletter } from '../lib/rapport'
import type { QuestionCourante } from '../lib/session'

// La fiche du participant et ses trois exercices : page sans connexion, ouverte par le jeton secret du lien.
//   /fiche/:jeton          la fiche
//   /fiche/:jeton/1 à 3    un exercice
//   /fiche/:jeton/arret    ne plus recevoir d'emails

const carte = 'rounded-carte border border-trait bg-blanc px-[18px] py-4'

export default function PageFiche() {
  const { jeton = '', numero } = useParams()
  const [fiche, setFiche] = useState<Fiche | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const recharger = () =>
    lireFiche(jeton).then(
      (f) => {
        setFiche(f)
        setErreur(null)
      },
      (e) => setErreur(messageErreur(e)),
    )
  useEffect(() => {
    if (numero !== 'arret') void recharger()
    window.scrollTo(0, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jeton, numero])

  if (numero === 'arret') return <Arret jeton={jeton} />
  if (erreur) {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Cette fiche ne s’ouvre pas</h1>
        <p role="alert" className="text-lg">{erreur}</p>
        <Bouton type="button" variante="secondaire" onClick={() => void recharger()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  if (!fiche) {
    return (
      <MiseEnPageParticipant>
        <p role="status" className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  const n = Number(numero)
  const props = { jeton, fiche, onFiche: setFiche, recharger }
  return (
    <HabillageCharte charte={fiche.charte} zone="telephone">
      <MiseEnPageParticipant centre={false}>
        {n === 1 || n === 2 || n === 3 ? <Exercice key={n} {...props} numero={n} /> : <MaFiche {...props} />}
      </MiseEnPageParticipant>
    </HabillageCharte>
  )
}

interface Props {
  jeton: string
  fiche: Fiche
  onFiche: (f: Fiche) => void
  recharger: () => Promise<void>
}

function PremiereAction({ fiche, children }: { fiche: Fiche; children?: ReactNode }) {
  const t = useTexte()
  return (
    <section aria-label={t('Ta première action', 'Votre première action')} className="rounded-carte bg-vertFonce px-[18px] py-5 text-blanc">
      <p className="text-base">{t('Ta première action', 'Votre première action')}</p>
      <p className="mt-1 font-titre text-2xl font-extrabold leading-tight [overflow-wrap:anywhere]">{fiche.action}</p>
      {children}
    </section>
  )
}

function CopierPrompt({ texte }: { texte: string }) {
  const [etat, setEtat] = useState<'pret' | 'copie' | 'echec'>('pret')
  async function copier() {
    try {
      await navigator.clipboard.writeText(texte)
      setEtat('copie')
    } catch {
      setEtat('echec')
    }
  }
  return (
    <>
      <p className="whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]">« {texte} »</p>
      <button type="button" onClick={() => void copier()} className="mt-1 min-h-[56px] text-base font-semibold text-vert underline underline-offset-4">
        {etat === 'copie' ? 'Prompt copié' : 'Copier le prompt'}
      </button>
      <span role="status" className="block text-base">{etat === 'echec' && 'La copie est bloquée ici : appuie longuement sur le texte pour le copier.'}</span>
    </>
  )
}

// --- La fiche ----------------------------------------------------------------------------------
function MaFiche({ jeton, fiche, recharger }: Props) {
  const t = useTexte()
  const date = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' })
  const commencee = fiche.exercices.some((e) => e.disponible)
  return (
    <>
      <div>
        <h1 className="text-[34px] leading-tight">{t('Ta fiche', 'Votre fiche')}</h1>
        <p className="text-base text-discret">{fiche.titre} · {date.format(new Date(fiche.date))}</p>
      </div>
      <PremiereAction fiche={fiche} />
      {(fiche.inscrit || commencee) && <MesExercices jeton={jeton} fiche={fiche} />}
      {!fiche.inscrit && !fiche.exercices.every((e) => e.fait) && <Inscription jeton={jeton} fiche={fiche} apres={recharger} />}
      <section aria-labelledby="t-essentiel" className={carte}>
        <h2 id="t-essentiel" className="mb-2 text-xl">L’essentiel</h2>
        <ul className="flex flex-col gap-2 text-lg leading-snug">
          {fiche.essentiel.map((e, i) => (
            <li key={i} className="[overflow-wrap:anywhere]">{e}</li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="t-prompt" className={carte}>
        <h2 id="t-prompt" className="mb-2 text-xl">Le prompt du jour</h2>
        <CopierPrompt texte={fiche.prompt} />
      </section>
      <CopierLien />
      <p className="text-sm text-discret">
        {t('Ta fiche reste disponible jusqu’au', 'Votre fiche reste disponible jusqu’au')} {date.format(new Date(fiche.expire_le))}.
        {fiche.inscrit && fiche.exercices.some((e) => !e.fait) && (
          <>
            {' '}
            <Link to={`/fiche/${jeton}/arret`} className="font-semibold text-vert underline">Arrêter les emails</Link>
          </>
        )}
      </p>
    </>
  )
}

function CopierLien() {
  const [copie, setCopie] = useState(false)
  return (
    <Bouton
      type="button"
      variante="secondaire"
      onClick={() => void navigator.clipboard?.writeText(window.location.href).then(() => setCopie(true), () => {})}
    >
      {copie ? 'Lien copié' : 'Copier le lien de ma fiche'}
    </Bouton>
  )
}

function MesExercices({ jeton, fiche }: { jeton: string; fiche: Fiche }) {
  const t = useTexte()
  return (
    <section aria-labelledby="t-exercices" className={carte}>
      <h2 id="t-exercices" className="text-xl">{t('Tes 3 exercices', 'Vos 3 exercices')}</h2>
      {fiche.inscrit && fiche.exercices.some((e) => !e.fait) && <p role="status" className="mt-1 text-base text-discret">{t('C’est noté. Un email t’attend à chaque date.', 'C’est noté. Un email vous attend à chaque date.')}</p>}
      <ol className="mt-2 flex flex-col divide-y divide-trait">
        {fiche.exercices.map((e) => (
          <li key={e.numero} className="flex min-h-[56px] items-center justify-between gap-3 py-2 text-lg">
            <span className="first-letter:uppercase">{jourExercice(e.date)}</span>
            {e.fait ? (
              <Link to={`/fiche/${jeton}/${e.numero}`} className="flex min-h-[44px] items-center gap-2 font-semibold text-reussite">
                <Coche taille={20} /> Fait
              </Link>
            ) : e.disponible ? (
              <Link to={`/fiche/${jeton}/${e.numero}`} className="flex min-h-[44px] items-center font-semibold text-vert underline underline-offset-4">Commencer</Link>
            ) : (
              <span className="text-base text-discret">3 minutes</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

function Inscription({ jeton, fiche, apres }: { jeton: string; fiche: Fiche; apres: () => Promise<void> }) {
  const t = useTexte()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const jours = fiche.exercices.map((e) => jourExercice(e.date))

  async function inscrire(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim()) return setErreur(t('Écris ton adresse email.', 'Écrivez votre adresse email.'))
    setEnvoi(true)
    setErreur(null)
    try {
      const suivant = await inscrireFiche(jeton, email.trim())
      if (suivant !== jeton) navigate(`/fiche/${suivant}`, { replace: true })
      else await apres()
    } catch (x) {
      setErreur(messageErreur(x))
    }
    setEnvoi(false)
  }
  function agenda() {
    const adresse = `${window.location.origin}/fiche/${jeton}`
    const url = URL.createObjectURL(new Blob([fichierAgenda(fiche, adresse)], { type: 'text/calendar' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'revolia-3-exercices.ics'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <section aria-labelledby="t-continue" className="flex flex-col gap-3 rounded-carte bg-selectionDoux px-[18px] py-5">
      <h2 id="t-continue" className="text-2xl leading-tight">{t('Continue 7 jours', 'Continuez 7 jours')}</h2>
      <p className="text-lg leading-snug">3 exercices de 3 minutes : {jours[0]}, {jours[1]} et {jours[2]}.</p>
      {fiche.email_possible ? (
        <form onSubmit={inscrire} noValidate className="flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-base font-semibold">
            {t('Ton adresse email', 'Votre adresse email')}
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              disabled={envoi}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom@exemple.be"
              className="h-14 w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg font-normal placeholder:text-discret"
            />
          </label>
          {erreur && <p role="alert" className="text-base font-semibold">{erreur}</p>}
          <Bouton type="submit" disabled={envoi}>{envoi ? 'Un instant…' : 'Recevoir les 3 exercices'}</Bouton>
          <p className="text-sm leading-relaxed">
            {t(
              'Ton email sert à t’envoyer ta fiche et ces 3 exercices, rien d’autre. Il est effacé 30 jours après le dernier. Tu arrêtes quand tu veux, en un clic.',
              'Votre email sert à vous envoyer votre fiche et ces 3 exercices, rien d’autre. Il est effacé 30 jours après le dernier. Vous arrêtez quand vous voulez, en un clic.',
            )}{' '}
            <a href={fiche.url_confidentialite ?? '#'} target="_blank" rel="noopener noreferrer" className="font-semibold text-vert underline">Confidentialité</a>
          </p>
        </form>
      ) : null}
      <button type="button" onClick={agenda} className="min-h-[56px] text-left text-base font-semibold text-vert underline underline-offset-4">
        {fiche.email_possible ? 'Sans email : ajouter les dates à mon agenda' : 'Ajouter les dates à mon agenda'}
      </button>
    </section>
  )
}

// --- Les exercices -----------------------------------------------------------------------------
function Exercice({ jeton, fiche, onFiche, numero }: Props & { numero: 1 | 2 | 3 }) {
  const t = useTexte()
  const [erreur, setErreur] = useState<string | null>(null)
  const e = fiche.exercices[numero - 1]
  const suivant = fiche.exercices.find((x) => x.numero > numero && !x.fait)
  const versFiche = (
    <Link to={`/fiche/${jeton}`} className="inline-flex min-h-[44px] items-center self-start text-base font-semibold text-vert underline underline-offset-4">
      Voir ma fiche
    </Link>
  )
  const surtitre = <p className="text-base text-discret">Exercice {numero} sur 3</p>

  async function repondre(valeur: Parameters<typeof repondreFiche>[2]): Promise<boolean> {
    setErreur(null)
    try {
      onFiche(await repondreFiche(jeton, numero, valeur))
      window.scrollTo(0, 0)
      return true
    } catch (x) {
      setErreur(messageErreur(x))
      return false
    }
  }
  const alerte = erreur && <p role="alert" className="text-base font-semibold">{erreur}</p>
  const prochain = suivant && <p className="text-center text-base text-discret">Prochain exercice : {jourExercice(suivant.date)}</p>

  if (!e.disponible) {
    return (
      <>
        <div>
          {surtitre}
          <h1 className="mt-1 text-3xl leading-tight">Rendez-vous {jourExercice(e.date)}</h1>
        </div>
        <p className="text-lg">{t('Cet exercice s’ouvre ce jour-là. Laisse passer un peu de temps : c’est ce qui aide à retenir.', 'Cet exercice s’ouvre ce jour-là. Laissez passer un peu de temps : c’est ce qui aide à retenir.')}</p>
        {versFiche}
      </>
    )
  }

  if (numero === 1 && fiche.jour1) {
    const j = fiche.jour1
    if (!e.fait || !j.solution || !j.reponse) {
      return (
        <>
          <div>
            {surtitre}
            <h1 className="mt-1 text-3xl leading-tight [overflow-wrap:anywhere]">{j.enonce}</h1>
          </div>
          <SaisieExercice question={{ type: j.type, exercice: j.exercice } as QuestionCourante} bloque={false} onBrouillon={() => {}} onValider={repondre} />
          {alerte}
        </>
      )
    }
    const tout = elementsJustes(j.type, j.exercice, j.solution, j.reponse).every(Boolean)
    return (
      <>
        <Mascotte etat={tout ? 'bravo' : 'clin-oeil'} taille={128} />
        <div>
          <h1 className="text-3xl leading-tight">Voilà, c’est rafraîchi.</h1>
          <p className="mt-1 text-lg text-discret [overflow-wrap:anywhere]">{j.enonce}</p>
        </div>
        <CorrectionExercice type={j.type} contenu={j.exercice} solution={j.solution} corrections={j.corrections} reponse={j.reponse} />
        {j.explication && (
          <section aria-labelledby="t-pourquoi" className={carte}>
            <h2 id="t-pourquoi" className="mb-1 text-xl">Pourquoi ?</h2>
            <p className="whitespace-pre-line text-lg leading-relaxed [overflow-wrap:anywhere]">{j.explication}</p>
          </section>
        )}
        <PremiereAction fiche={fiche} />
        {prochain}
        {versFiche}
      </>
    )
  }

  if (numero === 2 && fiche.jour3) {
    const j = fiche.jour3
    if (e.fait) {
      return (
        <>
          <Mascotte etat="bravo" taille={128} />
          <h1 className="text-3xl leading-tight">{t('Bien joué, tu l’as essayé pour de vrai.', 'Bien joué, vous l’avez essayé pour de vrai.')}</h1>
          <p className="text-lg">{t('Garde ce prompt sous la main : il est sur ta fiche.', 'Gardez ce prompt sous la main : il est sur votre fiche.')}</p>
          {prochain}
          {versFiche}
        </>
      )
    }
    return (
      <>
        <div>
          {surtitre}
          <h1 className="mt-1 text-3xl leading-tight [overflow-wrap:anywhere]">{j.titre}</h1>
          <p className="mt-2 text-lg [overflow-wrap:anywhere]">{j.intro}</p>
        </div>
        <section className={carte}>
          <h2 className="mb-1 text-xl">1. {t('Prépare', 'Préparez')}</h2>
          <p className="text-lg">{t('Retire les noms et les chiffres confidentiels.', 'Retirez les noms et les chiffres confidentiels.')}</p>
        </section>
        <section className={carte}>
          <h2 className="mb-1 text-xl">2. {t('Copie ce prompt', 'Copiez ce prompt')}</h2>
          <CopierPrompt texte={j.prompt} />
        </section>
        <section className={carte}>
          <h2 className="mb-1 text-xl">3. {t('Compare', 'Comparez')}</h2>
          <p className="text-lg">{t('Qu’est-ce que tu gardes ? Qu’est-ce que tu changes ?', 'Qu’est-ce que vous gardez ? Qu’est-ce que vous changez ?')}</p>
        </section>
        {alerte}
        <Bouton type="button" onClick={() => void repondre(null)}>C’est fait</Bouton>
        <Link to={`/fiche/${jeton}`} className="min-h-[56px] text-base font-semibold text-vert underline underline-offset-4">Pas aujourd’hui</Link>
      </>
    )
  }

  return <PointFinal jeton={jeton} fiche={fiche} repondre={repondre} alerte={alerte} surtitre={surtitre} versFiche={versFiche} />
}

function PointFinal({ jeton, fiche, repondre, alerte, surtitre, versFiche }: { jeton: string; fiche: Fiche; repondre: (v: Point) => Promise<boolean>; alerte: ReactNode; surtitre: ReactNode; versFiche: ReactNode }) {
  const t = useTexte()
  const [choix, setChoix] = useState<Point | null>(fiche.point)
  const [nouvelles, setNouvelles] = useState<'pret' | 'envoi' | 'oui' | 'echec'>(fiche.nouvelles?.inscrit ? 'oui' : 'pret')
  const date = new Intl.DateTimeFormat('fr-BE', { dateStyle: 'long', timeZone: 'Europe/Brussels' })

  if (!fiche.point) {
    return (
      <>
        <div>
          {surtitre}
          <h1 className="mt-1 text-3xl leading-tight">{t('Une semaine après, où en es-tu ?', 'Une semaine après, où en êtes-vous ?')}</h1>
        </div>
        <section className={carte}>
          <p className="text-base text-discret">{t('Tu voulais essayer', 'Vous vouliez essayer')}</p>
          <p className="font-titre text-xl font-extrabold [overflow-wrap:anywhere]">{fiche.action}</p>
        </section>
        <div role="radiogroup" aria-label={t('Où en es-tu ?', 'Où en êtes-vous ?')} className="flex flex-col gap-2.5">
          {POINTS.map((p) => (
            <button
              key={p.valeur}
              type="button"
              role="radio"
              aria-checked={choix === p.valeur}
              onClick={() => setChoix(p.valeur)}
              className={`flex min-h-[60px] items-center justify-between rounded-champ border-2 px-4 text-left text-lg font-semibold ${choix === p.valeur ? 'border-vert bg-selectionDoux' : 'border-contourChoix bg-blanc'}`}
            >
              {p.libelle}
              {choix === p.valeur && <Coche taille={22} className="text-vert" />}
            </button>
          ))}
        </div>
        {alerte}
        <Bouton type="button" disabled={!choix} onClick={() => choix && void repondre(choix)}>Terminer</Bouton>
      </>
    )
  }

  async function accepter() {
    setNouvelles('envoi')
    const r = await confirmerNewsletter(jeton)
    setNouvelles(r === 'confirme' || r === 'deja' ? 'oui' : 'echec')
  }
  return (
    <>
      <Mascotte etat={fiche.point === 'pas_encore' ? 'encouragement' : 'celebration'} taille={144} />
      <h1 className="text-3xl leading-tight">
        {fiche.point === 'pas_encore' ? t('Pas de souci, ta fiche t’attend.', 'Pas de souci, votre fiche vous attend.') : t('Bravo, tu as essayé !', 'Bravo, vous avez essayé !')}
      </h1>
      <p className="text-lg">
        {fiche.point === 'pas_encore' ? t('Choisis dix minutes cette semaine pour essayer. Ta fiche', 'Choisissez dix minutes cette semaine pour essayer. Votre fiche') : t('C’était le dernier exercice. Ta fiche', 'C’était le dernier exercice. Votre fiche')} reste disponible jusqu’au {date.format(new Date(fiche.expire_le))}.
      </p>
      {versFiche}
      {fiche.nouvelles && (
        <section aria-labelledby="t-nouvelles" className="flex flex-col gap-3 border-t border-trait pt-5">
          <h2 id="t-nouvelles" className="text-2xl">Et après ?</h2>
          {nouvelles === 'oui' ? (
            <p role="status" className="flex items-center gap-2 text-lg font-semibold text-reussite">
              <Coche taille={22} /> C’est noté, à bientôt par email.
            </p>
          ) : (
            <>
              <p className="text-lg">{t('Reçois de temps en temps les conseils et les formations de REVOLia par email.', 'Recevez de temps en temps les conseils et les formations de REVOLia par email.')}</p>
              <Bouton type="button" variante="secondaire" disabled={nouvelles === 'envoi'} onClick={() => void accepter()}>
                {nouvelles === 'envoi' ? 'Un instant…' : 'Oui, ça m’intéresse'}
              </Bouton>
              {nouvelles === 'echec' && <p role="alert" className="text-base font-semibold">L’inscription n’a pas abouti. Réessaie dans un instant.</p>}
              <p className="text-base text-discret">{t('Sinon, c’est fini : tu ne reçois plus rien.', 'Sinon, c’est fini : vous ne recevez plus rien.')}</p>
            </>
          )}
        </section>
      )}
    </>
  )
}

// --- Arrêter en un clic ------------------------------------------------------------------------
function Arret({ jeton }: { jeton: string }) {
  const [etat, setEtat] = useState<'envoi' | 'fait' | string>('envoi')
  const arreter = () => {
    setEtat('envoi')
    arreterFiche(jeton).then(
      () => setEtat('fait'),
      (e) => setEtat(messageErreur(e)),
    )
  }
  useEffect(arreter, [jeton])
  if (etat === 'envoi') {
    return (
      <MiseEnPageParticipant>
        <p role="status" className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (etat !== 'fait') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Les emails ne sont pas encore arrêtés</h1>
        <p role="alert" className="text-lg">{etat}</p>
        <Bouton type="button" onClick={arreter}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <MiseEnPageParticipant>
      <h1 className="text-3xl leading-tight">C’est arrêté</h1>
      <p role="status" className="text-lg">Plus aucun email ne partira et l’adresse est effacée. La fiche et les exercices restent disponibles.</p>
      <Link to={`/fiche/${jeton}`} className="min-h-[56px] text-lg font-semibold text-vert underline underline-offset-4">Voir ma fiche</Link>
    </MiseEnPageParticipant>
  )
}
