import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import BlocPourquoi from '../composants/BlocPourquoi'
import BandeauParticipant from '../composants/BandeauParticipant'
import Bouton from '../composants/Bouton'
import HorlogeRonde from '../composants/HorlogeRonde'
import JaugeCollective from '../composants/JaugeCollective'
import Mascotte from '../composants/Mascotte'
import { useCharteCourante } from '../composants/HabillageCharte'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import BarreValidation from '../composants/BarreValidation'
import { Ampoule, Coche, Fleche, Personne } from '../composants/Pictos'
import { appelerRpc } from '../lib/api'
import { assurerConnexionAnonyme } from '../lib/auth'
import EcranChargement from '../composants/EcranChargement'
import EcranPasCommence, { estPasEncoreCommence, estPeutEtreTermine } from '../composants/EcranPasCommence'
import { codeErreur, estErreurReseau, messageErreur } from '../lib/erreurs'
import { dureeEffective, useSecondesRestantes } from '../lib/horloge'
import { lireSalle, oublierSalle } from '../lib/memoire'
import { couleurPersonnelle } from '../lib/constellation'
import { useAttenteRevelation } from '../lib/revelation'
import { usePrechargement } from '../lib/photos'
import { useTexte } from '../lib/adresse'
import { supabase } from '../lib/supabase'
import EncartApres from '../composants/apres/EncartApres'
import { lireEtatApres } from '../lib/apres'
import EncartRapport from '../composants/rapport/EncartRapport'
import EcranAtelierParticipant from '../composants/atelier/EcranAtelierParticipant'
import { GrilleChoixPhotos, PhotoQuestion, TuileResultat } from '../composants/PhotosParticipant'
import VoteEnDeuxTemps from '../composants/VoteEnDeuxTemps'
import SaisieExercice from '../composants/exercices/SaisieExercice'
import CorrectionExercice from '../composants/exercices/CorrectionExercice'
import { estExercice, formaterContribution, formaterNombre, libelleReponseExercice, type ReponseExercice } from '../lib/exercices'
import { formaterScore, lettre, useEtatSession, type EtatSession, type MonClassement, type MonScore, type NomMention, type VoteCertain } from '../lib/session'

// Étape 1 : s'assurer qu'on est connecté et retrouver la session ACTUELLE du code.
// On interroge toujours le serveur : si la session mémorisée dans le navigateur n'est plus la session actuelle
// (ancienne formation, même code), on l'oublie et on repasse par « Rejoindre » (nouveau pseudo).
export default function Jouer() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const [pret, setPret] = useState<{ sessionId: string } | { erreur: string } | { attente: true; termine: boolean } | null>(null)
  const [essai, setEssai] = useState(0)
  const reessayer = useCallback(() => setEssai((n) => n + 1), [])

  useEffect(() => {
    let actif = true
    ;(async () => {
      const memorisee = lireSalle(code)
      try {
        await assurerConnexionAnonyme()
        let sessionId: string
        try {
          const infos = await appelerRpc<{ session_id: string }>('infos_session', { p_code: code })
          sessionId = infos.session_id
        } catch (e) {
          // Coupure de réseau pendant un rechargement : on garde la session mémorisée, la reprise se fera toute seule.
          if (memorisee && estErreurReseau(e)) sessionId = memorisee.sessionId
          else throw e
        }
        if (!actif) return
        if (memorisee && memorisee.sessionId !== sessionId) {
          oublierSalle(code)
          navigate(`/rejoindre/${encodeURIComponent(code)}`, { replace: true })
          return
        }
        setPret({ sessionId })
      } catch (e) {
        if (!actif) return
        if (estPasEncoreCommence(codeErreur(e))) setPret({ attente: true, termine: estPeutEtreTermine(e) })
        else setPret({ erreur: messageErreur(e) })
      }
    })()
    return () => {
      actif = false
    }
  }, [code, essai, navigate])

  if (pret && 'attente' in pret) return <EcranPasCommence onReessayer={reessayer} peutEtreTermine={pret.termine} />
  if (pret && 'erreur' in pret) {
    return <EcranProbleme message={pret.erreur} onRetour={() => navigate('/')} />
  }
  if (!pret) {
    return <EcranChargement />
  }
  return <Partie sessionId={pret.sessionId} code={code} />
}

// Connexion : encart calme pendant la coupure (l'application réessaie réellement toute seule : canal temps réel,
// retour du réseau, rechargement de secours régulier), puis « Connexion rétablie » quelques secondes au retour.
// Rien ne clignote ; le petit anneau de reconnexion ne tourne que si l'appareil accepte les animations.
function IndicateurConnexion({ perdue }: { perdue: boolean }) {
  const t = useTexte()
  const [retablie, setRetablie] = useState(false)
  const avant = useRef(perdue)
  useEffect(() => {
    if (avant.current && !perdue) {
      setRetablie(true)
      const minuteur = window.setTimeout(() => setRetablie(false), 4000)
      avant.current = perdue
      return () => window.clearTimeout(minuteur)
    }
    if (perdue) setRetablie(false)
    avant.current = perdue
  }, [perdue])

  if (perdue) {
    return (
      <div role="status" data-testid="connexion-perdue" className="mt-2 flex items-start gap-3 rounded-champ border-2 border-vert bg-selectionDoux px-4 py-3 text-vertFonce">
        <span aria-hidden className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-pilule border-[3px] border-vert border-t-transparent motion-safe:animate-spin" />
        <p className="min-w-0 text-base leading-snug">
          <strong className="block text-lg">Connexion interrompue</strong>
          {t(
            'Reconnexion en cours… Garde cette page ouverte ; tu pourras répondre dès le retour du réseau.',
            'Reconnexion en cours… Gardez cette page ouverte ; vous pourrez répondre dès le retour du réseau.',
          )}
        </p>
      </div>
    )
  }
  if (retablie) {
    return (
      <p role="status" className="mt-2 flex items-center gap-3 rounded-champ border-2 border-trait bg-blanc px-4 py-2 text-base font-semibold text-vertFonce">
        <Coche taille={20} />
        Connexion rétablie
      </p>
    )
  }
  return null
}

function EcranProbleme({ message, onRetour }: { message: string; onRetour: () => void }) {
  const t = useTexte()
  return (
    <MiseEnPageParticipant>
      <Mascotte etat="reflexion" taille={132} anime />
      <h1 className="text-3xl">{t("On n'arrive pas à t'afficher la session", "On n'arrive pas à vous afficher la session")}</h1>
      <p className="text-lg">{message}</p>
      <Bouton type="button" onClick={onRetour}>
        Rejoindre avec le code
      </Bouton>
    </MiseEnPageParticipant>
  )
}

function EcranExclu({ onRevenir }: { onRevenir: () => void }) {
  const t = useTexte()
  return (
    <MiseEnPageParticipant>
      <Mascotte etat="reflexion" taille={132} anime />
      <h1 className="text-3xl">{t("Le formateur t'a retiré de la salle", 'Le formateur vous a retiré de la salle')}</h1>
      <p className="text-lg">{t('Tu peux revenir avec un autre pseudo.', 'Vous pouvez revenir avec un autre pseudo.')}</p>
      <Bouton type="button" onClick={onRevenir}>
        Choisir un autre pseudo
      </Bouton>
    </MiseEnPageParticipant>
  )
}

// Étape 2 : suivre l'état de la session et afficher l'écran qui correspond.
function Partie({ sessionId, code }: { sessionId: string; code: string }) {
  const navigate = useNavigate()
  const { etat, decalage, erreur, exclu, connexionPerdue, recharger } = useEtatSession(sessionId)
  const enQuestion = etat?.etat === 'question'
  const secondes = useSecondesRestantes(enQuestion ? etat?.question?.fin_reponses_le : undefined, decalage)
  const attenteRevelation = useAttenteRevelation(etat)
  // Les photos de la question sont demandées dès que l'état arrive : elles sont déjà là quand l'écran s'affiche.
  usePrechargement(etat?.question?.image, etat?.question?.images_choix)

  // Retiré par le formateur : on le dit, au lieu de laisser le dernier écran affiché.
  if (exclu && (etat || lireSalle(code))) {
    return (
      <EcranExclu
        onRevenir={() => {
          oublierSalle(code)
          navigate(`/rejoindre/${encodeURIComponent(code)}`)
        }}
      />
    )
  }
  if (!etat) {
    if (erreur) return <EcranProbleme message={erreur} onRetour={() => navigate(`/rejoindre/${code}`)} />
    return <EcranChargement />
  }
  return (
    <VueParticipant etat={etat} decalage={decalage} secondes={secondes} recharger={recharger} connexionPerdue={connexionPerdue} attenteRevelation={attenteRevelation} />
  )
}

/**
 * Écran du participant pour un état donné (sans réseau ici : l'état arrive d'en haut).
 * Réutilisé par l'aperçu de l'éditeur (/formateur/apercu), avec un état de démonstration et les appels au serveur bloqués.
 */
export function VueParticipant({
  etat,
  decalage,
  secondes,
  recharger,
  connexionPerdue,
  attenteRevelation = false,
}: {
  etat: EtatSession
  decalage: number
  secondes: number | null
  recharger: () => void
  connexionPerdue: boolean
  /** L'écran projeté n'a pas encore révélé la réponse : le téléphone patiente avec la salle. */
  attenteRevelation?: boolean
}) {
  const enQuestion = etat.etat === 'question'
  // Atelier en cours : écran à son rythme, plein écran (barre d'étapes, pied de page fixe), sans jauge ni compte à rebours.
  const estAtelier = etat.question?.type === 'atelier' && (etat.etat === 'question' || etat.etat === 'resultats')
  if (estAtelier && etat.etat === 'question') {
    return <EcranAtelierParticipant key={etat.question!.id} etat={etat} recharger={recharger} connexionPerdue={connexionPerdue} />
  }

  const messageConnexion = <IndicateurConnexion perdue={connexionPerdue} />

  // Le formateur montre une slide, ou annonce la question : rien à faire sur le téléphone.
  if (etat.sur_diapos && (etat.etat === 'attente' || etat.etat === 'resultats')) {
    return (
      <MiseEnPageParticipant
        centre={false}
        bandeau={<BandeauParticipant surtitre={`Code ${etat.code}`} titre={etat.titre?.trim() || 'La session'} />}
      >
        {messageConnexion}
        <EcranDiapos etat={etat} />
      </MiseEnPageParticipant>
    )
  }

  // Salle d'attente : en-tête d'accueil (nom du quiz), sans jauge ni progression (rien n'a encore commencé).
  if (etat.etat === 'attente') {
    return (
      <MiseEnPageParticipant
        centre={false}
        bandeau={<BandeauParticipant surtitre={`Code ${etat.code}`} titre={etat.titre?.trim() || 'La session'} />}
      >
        {messageConnexion}
        <Ecran etat={etat} decalage={decalage} recharger={recharger} connexionPerdue={connexionPerdue} />
      </MiseEnPageParticipant>
    )
  }

  // Bandeau fixe : progression « Question N / total » à gauche, horloge ronde à droite, jauge de la salle dessous.
  const enBilan = etat.etat === 'bilan' || etat.etat === 'terminee'
  const numero = enBilan ? etat.nb_questions : etat.question?.ordre
  const horloge =
    enQuestion && etat.question && etat.question.phase !== 'discussion' ? (
      <HorlogeRonde key={etat.question.id} secondes={secondes} duree={dureeEffective(etat.question)} taille="60px" />
    ) : null
  const haut = estAtelier ? undefined : (
    <>
      {numero !== undefined && etat.nb_questions > 0 && (
        <div className="mb-3 flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <span className="surtitre text-vert">
              Question {numero} <span className="text-discret">sur {etat.nb_questions}</span>
            </span>
            <div
              role="progressbar"
              aria-label={`Question ${numero} sur ${etat.nb_questions}`}
              aria-valuemin={1}
              aria-valuemax={etat.nb_questions}
              aria-valuenow={numero}
              className="mt-2.5 flex gap-1"
            >
              {Array.from({ length: etat.nb_questions }, (_, i) => (
                <i key={i} className={`h-1.5 flex-1 rounded-pilule ${i < numero ? 'bg-vert' : 'bg-trait'}`} />
              ))}
            </div>
          </div>
          {horloge}
        </div>
      )}
      <div className="flex items-center gap-3">
        <span className="shrink-0 text-sm font-semibold text-discret">La salle</span>
        <div className="flex-1">
          <JaugeCollective jauge={etat.jauge} variante="fine" />
        </div>
        {numero === undefined && horloge}
      </div>
      {messageConnexion}
    </>
  )

  return (
    <MiseEnPageParticipant haut={haut} centre={etat.etat !== 'question'}>
      {attenteRevelation ? (
        <EcranRevelation id={etat.moi?.participant_id ?? ''} />
      ) : (
        <Ecran etat={etat} decalage={decalage} recharger={recharger} connexionPerdue={connexionPerdue} />
      )}
    </MiseEnPageParticipant>
  )
}

/** Lumière du participant : la même couleur que la sienne à côté de son prénom sur l'écran projeté. Décorative. */
function MaLumiere({ id, className = '' }: { id: string; className?: string }) {
  return <span aria-hidden className={`ma-lumiere ${className}`} style={{ ['--ma-lumiere' as string]: `var(--lumiere-${couleurPersonnelle(id) + 1})` }} />
}

function EcranRevelation({ id }: { id: string }) {
  const t = useTexte()
  return (
    <div role="status" className="flex flex-col items-center gap-8 text-center">
      <MaLumiere id={id} className="ma-lumiere-attend" />
      <div>
        <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>
        <p className="mt-2 text-lg">La réponse arrive.</p>
      </div>
    </div>
  )
}

function EcranDiapos({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-8 text-center">
      <MaLumiere id={etat.moi?.participant_id ?? ''} />
      <div>
        <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>
        {etat.nb_questions > 0 && (
          <p className="mt-2 text-lg">{t('Garde cette page ouverte : la prochaine question arrivera ici.', 'Gardez cette page ouverte : la prochaine question arrivera ici.')}</p>
        )}
      </div>
    </div>
  )
}

function Ecran({
  etat,
  decalage,
  recharger,
  connexionPerdue,
}: {
  etat: EtatSession
  decalage: number
  recharger: () => void
  connexionPerdue: boolean
}) {
  const t = useTexte()
  const pseudo = etat.moi?.pseudo ?? ''

  if (etat.etat === 'attente') {
    return (
      <>
        <Mascotte etat="bienvenue" taille={150} anime className="self-center" />
        <h2 className="text-[34px] leading-[1.05] [overflow-wrap:anywhere]">
          {t('Tu es dans la salle', 'Vous êtes dans la salle')}, {pseudo.replace(/-/g, '\u2011')}.
        </h2>
        <p role="status" className="self-start rounded-pilule border-2 border-vert px-4 py-1.5 font-titre text-lg !font-extrabold text-vert">
          En attente du formateur
        </p>
        {etat.moi && (
          <p className="flex items-center gap-4 text-lg font-semibold">
            <MaLumiere id={etat.moi.participant_id} className="ma-lumiere-petite" />
            {t("Voici ta lumière. Cherche-la sur l'écran.", "Voici votre lumière. Cherchez-la sur l'écran.")}
          </p>
        )}
        <p className="text-lg text-discret">
          {t('Garde cette page ouverte. La question arrive ici.', 'Gardez cette page ouverte. La question arrive ici.')}
        </p>
        {etat.competition && <p className="text-lg font-semibold">Session avec points : les premiers pseudos seront affichés.</p>}
      </>
    )
  }

  if (etat.etat === 'question' && etat.question) {
    if (etat.question.phase === 'discussion') return <EcranDiscussion etat={etat} />
    // key : un nouvel écran (et un nouvel état local) à chaque nouvelle question, et au deuxième vote
    return <EcranQuestion key={`${etat.question.id}${etat.question.phase === 'vote2' ? ':2' : ''}`} etat={etat} decalage={decalage} recharger={recharger} connexionPerdue={connexionPerdue} />
  }

  if (etat.etat === 'resultats' && etat.question) {
    if (etat.question.type === 'atelier') {
      return (
        <>
          <h1 className="text-3xl">L'atelier est terminé</h1>
          <p className="text-lg">{t("Regarde l'écran : on reprend ensemble.", "Regardez l'écran : on reprend ensemble.")}</p>
        </>
      )
    }
    // Sondage : pas de bonne réponse, donc l'écran « Merci ! » (comme une échelle ou un nuage).
    const resultatsQuestion =
      estExercice(etat.question.type) ? <EcranResultatsExercice etat={etat} /> : etat.question.type === 'qcm_multiple' ? <EcranResultatsMultiple etat={etat} /> : etat.question.type === 'qcm' ? <EcranResultats etat={etat} /> : <EcranResultatsLibre etat={etat} />
    return (
      <>
        {resultatsQuestion}
        <BlocCompetition etat={etat} />
      </>
    )
  }

  if (etat.etat === 'bilan' || etat.etat === 'terminee') {
    return <EcranBilanParticipant etat={etat} />
  }

  // Résultats sans question (ne devrait pas arriver) : on attend gentiment.
  return (
    <>
      <h1 className="text-3xl">Un instant…</h1>
      <p className="text-lg">{t("Regarde l'écran.", "Regardez l'écran.")}</p>
    </>
  )
}

function EcranQuestion({
  etat,
  decalage,
  recharger,
  connexionPerdue,
}: {
  etat: EtatSession
  decalage: number
  recharger: () => void
  connexionPerdue: boolean
}) {
  const t = useTexte()
  const question = etat.question!
  const secondes = useSecondesRestantes(question.fin_reponses_le, decalage)
  const [envoyee, setEnvoyee] = useState(false)
  const [rappel, setRappel] = useState<string | null>(null) // « Tu as répondu : … »
  const [envoi, setEnvoi] = useState(false)
  // Proposition touchée (QCM simple, sondage) : mise en avant pendant l'envoi. Couleur d'action, jamais la couleur « réussite ».
  const [choisi, setChoisi] = useState<number | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const blocErreur = useRef<HTMLParagraphElement>(null)
  // Pas de réseau : les boutons sont grisés (la réponse ne partirait pas).
  const bloque = envoi || connexionPerdue

  // Quand un envoi échoue, on amène le message à l'écran (il est affiché juste sous la question).
  useEffect(() => {
    if (erreur) blocErreur.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [erreur])

  const aRepondu = envoyee || etat.a_repondu === true
  const tempsEcoule = secondes === 0

  // Après un rechargement, le serveur dit « déjà répondu » mais le résumé « Tu as répondu… » était perdu :
  // on relit SA propre réponse (lecture seule, autorisée pour sa ligne uniquement). Rien n'est renvoyé,
  // et la bonne réponse n'est pas concernée (est_correcte n'est pas lu).
  const participantId = etat.moi?.participant_id
  useEffect(() => {
    if (!etat.a_repondu || rappel !== null || !participantId) return
    if (question.type === 'atelier') return
    let actif = true
    void supabase
      .from('reponses')
      .select('valeur')
      .eq('question_id', question.id)
      .eq('participant_id', participantId)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        const valeur = data?.valeur as number | ReponseExercice | string | null | undefined
        if (actif && valeur != null) setRappel(libelleReponse(question, valeur))
      })
    return () => {
      actif = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.a_repondu, question.id, participantId, rappel])

  const maxReponses = question.type === 'ouverte' ? Math.max(1, question.max_reponses ?? 1) : 1
  // Réponse que le réseau n'a pas laissé partir : elle est renvoyée toute seule (le serveur n'en garde qu'une par personne).
  const [enAttente, setEnAttente] = useState<Reponse | null>(null)
  useEffect(() => {
    if (enAttente === null || envoi || aRepondu || connexionPerdue) return
    const minuteur = window.setTimeout(() => void repondre(enAttente), 1500)
    return () => window.clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enAttente, envoi, aRepondu, connexionPerdue])

  async function repondre(valeur: Reponse): Promise<boolean> {
    if (envoi) return false
    setEnvoi(true)
    setErreur(null)
    try {
      await appelerRpc('repondre', { p_question: question.id, p_valeur: valeur })
      setRappel(libelleReponse(question, valeur))
      setEnvoyee(true)
      return true
    } catch (e) {
      if (codeErreur(e) === '23505') {
        setEnvoyee(true) // déjà répondu (par exemple avant une coupure) : tout va bien
        return true
      } else if (estErreurReseau(e) && maxReponses === 1) {
        setEnAttente(valeur)
        recharger()
        return false
      } else {
        setEnAttente(null)
        setErreur(messageErreur(e))
        recharger()
        return false
      }
    } finally {
      setEnvoi(false)
    }
  }

  // Fin du temps : si une réponse était prête (texte tapé, cases cochées) mais pas encore envoyée,
  // on l'envoie automatiquement (le serveur accepte encore 2 secondes après la fin).
  const brouillon = useRef<Exclude<Reponse, number> | null>(null)
  const envoiAutomatique = useRef(false)
  useEffect(() => {
    if (!tempsEcoule) envoiAutomatique.current = false // le formateur a ajouté du temps
    if (!tempsEcoule || aRepondu || envoiAutomatique.current || brouillon.current === null) return
    envoiAutomatique.current = true
    void repondre(brouillon.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempsEcoule, aRepondu])
  const garderBrouillon = (valeur: Exclude<Reponse, number>) => {
    const vide = typeof valeur === 'string' ? !valeur.trim() : Array.isArray(valeur) && valeur.length === 0
    brouillon.current = vide ? null : valeur
  }

  // Question ouverte à réponses multiples : envoi une par une, la liste « Tes réponses » se remplit.
  if (maxReponses > 1) {
    return (
      <ReponsesMultiples
        question={question}
        max={maxReponses}
        serveur={etat.mes_reponses ?? []}
        termineParServeur={etat.a_repondu === true}
        tempsEcoule={tempsEcoule}
        bloque={bloque}
        envoi={envoi}
        erreur={erreur}
        blocErreur={blocErreur}
        setErreur={setErreur}
        recharger={recharger}
        setEnvoi={setEnvoi}
      />
    )
  }

  if (aRepondu) {
    return (
      <>
        {/* Seulement pour une réponse envoyée à l'instant : après un rechargement, rien ne repart. */}
        {envoyee && <MaLumiere id={participantId ?? ''} className="ma-lumiere-part" />}
        <Mascotte etat="attente" taille={140} anime />
        <h1 className="flex items-center gap-3 text-3xl">
          <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pilule bg-vert text-surVert">
            <Coche taille={26} trace />
          </span>
          Réponse envoyée
        </h1>
        {rappel && (
          <p className="whitespace-pre-line rounded-champ border-2 border-vert bg-selectionDoux px-4 py-3 text-lg font-semibold [overflow-wrap:anywhere]">
            <span className="block text-sm font-semibold text-discret">{t('Tu as répondu', 'Vous avez répondu')}</span>
            {rappel}
          </p>
        )}
        <p className="text-lg">
          {question.phase === 'vote1'
            ? 'On en discute juste après, puis on revote. La bonne réponse vient à la fin.'
            : t("Regarde l'écran pour découvrir les résultats.", "Regardez l'écran pour découvrir les résultats.")}
        </p>
      </>
    )
  }

  if (tempsEcoule && envoi && enAttente === null) {
    return <h1 className="text-3xl">{t('On envoie ta réponse…', 'On envoie votre réponse…')}</h1>
  }

  const premierVote = question.phase === 'vote2' ? etat.mon_premier_vote ?? null : null
  // Deuxième vote pas envoyé à temps : le premier compte toujours.
  if (tempsEcoule && premierVote !== null) {
    return (
      <>
        <Mascotte etat="attente" taille={140} anime />
        <h1 className="text-3xl">{t('Ton premier vote est gardé', 'Votre premier vote est gardé')}</h1>
        <RappelVote texte={libelleReponse(question, premierVote)} />
      </>
    )
  }

  if (tempsEcoule) {
    return (
      <>
        <Mascotte etat="encouragement" taille={140} anime />
        <h1 className="text-3xl">Le temps est écoulé</h1>
        <p className="text-lg">
          {t(
            "Pas de souci, ça arrive à tout le monde. Regarde l'écran et tu seras prêt pour la prochaine !",
            "Pas de souci, ça arrive à tout le monde. Regardez l'écran et rendez-vous à la prochaine question !",
          )}
        </p>
      </>
    )
  }

  return (
    <>
      {question.image && <PhotoQuestion chemin={question.image} />}
      {question.enonce.trim() ? (
        <h1 className={`entree-douce leading-tight [overflow-wrap:anywhere] ${estExercice(question.type) ? 'text-2xl' : tailleEnonce(question.enonce)}`}>{question.enonce}</h1>
      ) : (
        <h1 className="sr-only">Question {question.ordre}</h1>
      )}
      {erreur && (
        <p ref={blocErreur} role="alert" className="rounded-champ border-2 border-vertFonce bg-fond px-4 py-3 text-lg font-semibold leading-snug text-vertFonce">
          {erreur}
        </p>
      )}
      {enAttente !== null && !erreur && (
        <p role="status" className="rounded-champ border-2 border-vert bg-selectionDoux px-4 py-3 text-lg font-semibold leading-snug text-vertFonce [overflow-wrap:anywhere]">
          {t("Ta réponse n'est pas encore partie. On la renvoie dès que le réseau revient.", "Votre réponse n'est pas encore partie. On la renvoie dès que le réseau revient.")}
          <span className="block text-base font-normal">{libelleReponse(question, enAttente)}</span>
        </p>
      )}
      {question.phase && <VoteEnDeuxTemps question={question} premierVote={premierVote} bloque={bloque} envoi={envoi} onVoter={repondre} onBrouillon={garderBrouillon} />}
      {!question.phase && (question.type === 'qcm' || question.type === 'sondage') && question.images_choix && (
        <GrilleChoixPhotos choix={question.choix ?? []} images={question.images_choix} bloque={bloque} onChoisir={(i) => repondre(i)} />
      )}
      {!question.phase && (question.type === 'qcm' || question.type === 'sondage') && !question.images_choix && (
        <div className="flex flex-col gap-3" role={question.type === 'sondage' ? 'radiogroup' : undefined} aria-label={question.type === 'sondage' ? 'Propositions' : undefined}>
          {question.type === 'sondage' ? (
            <p className="text-lg font-bold text-vertFonce">
              {t('Choisis une réponse', 'Choisissez une réponse')}
              <span className="block text-sm font-semibold text-discret">{t('Elle part dès que tu la touches.', 'Elle part dès que vous la touchez.')}</span>
            </p>
          ) : (
            <p className="text-sm font-semibold text-discret">{t('Touche une réponse : elle part tout de suite.', 'Touchez une réponse : elle part tout de suite.')}</p>
          )}
          {(question.choix ?? []).map((texte, i) => {
            const enCours = choisi === i && envoi
            const radio = question.type === 'sondage'
            return (
              <button
                key={i}
                type="button"
                role={radio ? 'radio' : undefined}
                aria-checked={radio ? choisi === i : undefined}
                disabled={bloque}
                aria-busy={enCours || undefined}
                onClick={async () => {
                  setChoisi(i)
                  if (!(await repondre(i))) setChoisi(null)
                }}
                className={`flex min-h-[64px] w-full items-center gap-4 rounded-champ border-2 px-4 py-3 text-left text-lg font-semibold text-vertFonce transition-colors ${
                  enCours
                    ? 'border-vert bg-selectionDoux'
                    : 'border-contourChoix bg-blanc hover:border-vert active:border-vert active:bg-selectionDoux disabled:opacity-50'
                }`}
              >
                {radio ? (
                  // Sondage : un avis, pas de lettre à retrouver à l'écran. Rond de sélection (jamais la couleur « réussite »).
                  <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-pilule border-[3px] ${choisi === i ? 'border-vert' : 'border-vertFonce'} bg-blanc`}>
                    {choisi === i && <span className="h-3.5 w-3.5 rounded-pilule bg-vert" />}
                  </span>
                ) : (
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] font-titre text-lg !font-extrabold ${
                      enCours ? 'bg-vert text-surVert' : 'bg-selectionDoux text-vertFonce'
                    }`}
                  >
                    {lettre(i)}
                  </span>
                )}
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{texte}</span>
                {enCours && <span className="shrink-0 text-sm font-bold">Envoi…</span>}
              </button>
            )
          })}
        </div>
      )}
      {(question.type === 'qcm_multiple' || question.type === 'sondage_multiple') && (
        <ChoixMultiples question={question} bloque={bloque} onValider={repondre} onBrouillon={garderBrouillon} />
      )}
      {estExercice(question.type) && <SaisieExercice question={question} bloque={bloque} onValider={repondre} onBrouillon={garderBrouillon} />}
      {question.type === 'echelle' && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => {
              const touche = choisi === n
              return (
                <button
                  key={n}
                  type="button"
                  disabled={bloque}
                  aria-pressed={touche}
                  aria-busy={(touche && envoi) || undefined}
                  aria-label={`${n} sur 5`}
                  onClick={async () => {
                    setChoisi(n)
                    if (!(await repondre(n))) setChoisi(null)
                  }}
                  className={`flex min-h-[72px] items-center justify-center rounded-champ border-2 font-titre text-3xl !font-extrabold text-vertFonce transition-colors ${
                    touche ? 'border-[3px] border-vert bg-selectionDoux' : 'border-contourChoix bg-blanc hover:border-vert active:border-vert active:bg-selectionDoux disabled:opacity-50'
                  }`}
                >
                  {n}
                </button>
              )
            })}
          </div>
          <div className="flex justify-between gap-4 text-sm font-semibold">
            <span className="max-w-[45%]">{question.libelle_min}</span>
            <span className="max-w-[45%] text-right">{question.libelle_max}</span>
          </div>
          {choisi !== null && envoi && <p role="status" className="text-center text-base font-semibold">Envoi…</p>}
        </div>
      )}
      {question.type === 'nuage' && (
        <ChampTexte
          maximum={30}
          ligneUnique
          indication="Un mot ou une courte expression"
          envoi={bloque}
          enCours={envoi}
          onEnvoyer={repondre}
          onBrouillon={garderBrouillon}
        />
      )}
      {question.type === 'ouverte' && (
        <ChampTexte maximum={280} indication={t('Écris ta réponse', 'Écrivez votre réponse')} envoi={bloque} enCours={envoi} onEnvoyer={repondre} onBrouillon={garderBrouillon} />
      )}
    </>
  )
}

/** Ce qu'une personne peut envoyer : un indice, une liste d'indices, un texte ou un vote avec sa certitude. */
type Reponse = number | ReponseExercice | string | VoteCertain

function RappelVote({ texte }: { texte: string }) {
  const t = useTexte()
  return (
    <p className="rounded-champ border-2 border-vert bg-selectionDoux px-4 py-3 text-lg font-semibold [overflow-wrap:anywhere]">
      <span className="block text-sm font-semibold text-discret">{t('Ton premier vote', 'Votre premier vote')}</span>
      {texte}
    </p>
  )
}

// Entre les deux votes : le téléphone s'efface, la discussion se passe entre les personnes.
function EcranDiscussion({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const vote = etat.mon_premier_vote ?? null
  return (
    <>
      <h1 className="entree-douce text-[32px] leading-tight">{t('Parle avec la personne à côté de toi', 'Parlez avec la personne à côté de vous')}</h1>
      {vote !== null && <RappelVote texte={libelleReponse(etat.question!, vote)} />}
      <p className="text-lg">
        {vote !== null
          ? t('Explique pourquoi tu as choisi cette réponse, puis écoute la sienne.', 'Expliquez pourquoi vous avez choisi cette réponse, puis écoutez la sienne.')
          : t("Demande-lui ce qu'elle a choisi, et pourquoi. Tu voteras juste après.", "Demandez-lui ce qu'elle a choisi, et pourquoi. Vous voterez juste après.")}
      </p>
      <p className="flex items-center gap-2 pt-1.5 text-sm font-semibold text-discret">
        <Fleche />
        {t('Garde cette page ouverte : le deuxième vote arrive ici.', 'Gardez cette page ouverte : le deuxième vote arrive ici.')}
      </p>
    </>
  )
}

// Taille de la question sur le téléphone : grande pour une question courte, plus sobre pour une longue
// (jamais sous 22 px ; on laisse la page défiler plutôt que de rendre le texte illisible).
function tailleEnonce(texte: string): string {
  const n = texte.trim().length
  if (n <= 70) return 'text-[30px]'
  if (n <= 130) return 'text-[26px]'
  return 'text-[22px] leading-snug'
}

// Rappel lisible de ce que la personne a envoyé.
function libelleReponse(question: NonNullable<EtatSession['question']>, valeur: Reponse): string {
  if (typeof valeur === 'object' && !Array.isArray(valeur)) return libelleReponse(question, valeur.choix) // vote avec certitude
  if (estExercice(question.type)) return question.exercice && Array.isArray(valeur) ? libelleReponseExercice(question.type, question.exercice, valeur) : ''
  // Proposition en photo sans légende : « A » seulement (pas de tiret orphelin).
  // Sondage sans photo : le texte seul (aucune lettre n'est affichée, ni ici ni à l'écran).
  const sansLettre = (question.type === 'sondage' || question.type === 'sondage_multiple') && !question.images_choix
  const nom = (i: number) =>
    question.choix?.[i]?.trim()
      ? sansLettre
        ? question.choix[i]
        : `${lettre(i)} — ${question.choix[i]}`
      : question.images_choix
        ? `Photo ${lettre(i)}`
        : lettre(i)
  if ((question.type === 'qcm_multiple' || question.type === 'sondage_multiple') && Array.isArray(valeur)) {
    return (valeur as number[]).slice().sort((a, b) => a - b).map(nom).join(' ; ')
  }
  if (typeof valeur === 'number' && (question.type === 'qcm' || question.type === 'sondage')) return nom(valeur)
  if (question.type === 'echelle') return `${valeur} sur 5`
  return `« ${valeur} »`
}

// Moment de célébration choisi par le formateur : encart qui entre en douceur, coche qui se trace et une onde légère
// (une seule fois ; en mode « moins d'animations », simple fondu).
function EncartCelebration({ texte }: { texte: string }) {
  return (
    <p role="status" className="celeb-tel flex items-center gap-3 rounded-champ border-2 border-vert bg-selectionDoux px-4 py-3 text-lg font-bold leading-snug text-vertFonce [overflow-wrap:anywhere]">
      <span aria-hidden className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-pilule bg-vert text-blanc">
        <span className="celeb-onde absolute inset-0 rounded-pilule border-2 border-vert" />
        <Coche taille={22} trace />
      </span>
      <span className="min-w-0">{texte}</span>
    </p>
  )
}

// Une ligne « choix » : la réponse de la personne ou la bonne réponse (icône + libellé, jamais la couleur seule).
function LigneChoix({ lettreChoix, texte, bonne, aussiMienne = false }: { lettreChoix: string; texte: string; bonne?: boolean; aussiMienne?: boolean }) {
  const t = useTexte()
  return (
    <div
      className={`entree-douce flex min-h-[60px] items-center gap-3 rounded-champ px-3 py-2 text-base font-semibold leading-tight ${
        bonne ? 'bg-reussite text-surReussite' : 'border-2 border-vert bg-selectionDoux'
      }`}
    >
      <span
        className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] font-titre !font-extrabold ${bonne ? 'bg-blanc text-reussite' : 'bg-vertFonce text-blanc'}`}
      >
        {lettreChoix}
      </span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{texte}</span>
      <span
        className={`ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pilule px-2 py-0.5 text-xs font-bold ${
          bonne ? 'bg-blanc text-reussite' : 'border-[1.5px] border-vertFonce bg-blanc'
        }`}
      >
        {bonne ? <Coche taille={14} /> : <Personne />}
        {bonne ? (
          aussiMienne ? (
            <span className="text-center leading-tight">
              Bonne réponse
              <br />
              {t('ta réponse', 'votre réponse')}
            </span>
          ) : (
            'Bonne réponse'
          )
        ) : (
          t('Ta réponse', 'Votre réponse')
        )}
      </span>
    </div>
  )
}

function Attente({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const dernier = (etat.question?.ordre ?? 0) >= etat.nb_questions
  return (
    <p className="flex items-center gap-2 pt-1.5 text-sm font-semibold text-discret">
      <Fleche />
      {dernier
        ? t("Regarde l'écran : le bilan arrive.", "Regardez l'écran : le bilan arrive.")
        : t("Regarde l'écran : la question suivante arrive.", "Regardez l'écran : la question suivante arrive.")}
    </p>
  )
}

// Titre du résultat : pictogramme + mot (+ contribution). Jamais de rouge.
// `merci` : avis reçu (sondage, échelle, nuage, ouverte) : coche dans une pastille violette, jamais la couleur « réussite ».
function Statut({ pastille, titre, sous, tracee = false }: { pastille: 'coche' | 'merci' | 'ampoule'; titre: string; sous?: ReactNode; tracee?: boolean }) {
  return (
    <div className="flex items-center gap-3.5">
      <span
        className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-pilule ${pastille === 'coche' ? 'bg-reussite text-surReussite' : pastille === 'merci' ? 'bg-vert text-surVert' : 'bg-vertFonce text-blanc'}`}
      >
        {pastille === 'ampoule' ? <Ampoule taille={28} /> : <Coche taille={30} trace={tracee} />}
      </span>
      <div>
        <h1 className="text-[32px] leading-tight">{titre}</h1>
        {sous && <div className="mt-0.5 text-lg font-semibold text-discret">{sous}</div>}
      </div>
    </div>
  )
}

function EcranResultats({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const question = etat.question!
  const resultats = etat.resultats
  if (!resultats || resultats.bonne_reponse === undefined) {
    return <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>
  }

  const idxBonne = resultats.bonne_reponse
  const contribution = resultats.ma_contribution ?? 0
  const aRepondu = resultats.ma_reponse !== null && resultats.ma_reponse !== undefined
  const juste = aRepondu && resultats.est_correcte === true
  const maReponse = typeof resultats.ma_reponse === 'number' ? resultats.ma_reponse : null

  // QCM revoté : ce que la discussion a changé pour cette personne.
  const premier = resultats.mon_premier_vote ?? null
  let parcours: string | null = null
  if (premier !== null && maReponse !== null) {
    if (juste && premier === idxBonne) parcours = t('Tu as gardé ton avis, et tu avais raison.', 'Vous avez gardé votre avis, et vous aviez raison.')
    else if (juste) parcours = t("Tu as changé d'avis, et tu as bien fait.", "Vous avez changé d'avis, et vous avez bien fait.")
    else if (premier === idxBonne) parcours = t("Ton premier vote était le bon : ose le défendre la prochaine fois.", "Votre premier vote était le bon : osez le défendre la prochaine fois.")
  }

  // Jamais de rouge : une mauvaise réponse reste un encouragement.
  return (
    <>
      <Mascotte etat={juste ? 'bravo' : 'encouragement'} taille={132} anime />
      {juste ? (
        <Statut pastille="coche" tracee titre="Bien vu !" sous={`+${contribution} pour la salle`} />
      ) : aRepondu ? (
        <Statut pastille="ampoule" titre="Pas tout à fait" sous={`+${contribution} pour la salle quand même`} />
      ) : (
        <Statut pastille="ampoule" titre="Pas eu le temps" sous="Pas grave, à la prochaine question !" />
      )}
      {parcours && <p className="rounded-champ bg-selectionDoux px-4 py-3 text-lg font-semibold leading-snug text-vertFonce">{parcours}</p>}
      {question.images_choix ? (
        <div className="grid grid-cols-2 gap-3">
          {aRepondu && !juste && maReponse !== null && question.images_choix[maReponse] && (
            <TuileResultat i={maReponse} chemin={question.images_choix[maReponse]} legende={question.choix?.[maReponse] ?? ''} bonne={false} mienne />
          )}
          {question.images_choix[idxBonne] && (
            <TuileResultat i={idxBonne} chemin={question.images_choix[idxBonne]} legende={question.choix?.[idxBonne] ?? ''} bonne mienne={juste} />
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {aRepondu && !juste && maReponse !== null && (
            <LigneChoix lettreChoix={lettre(maReponse)} texte={question.choix?.[maReponse] ?? ''} />
          )}
          <LigneChoix lettreChoix={lettre(idxBonne)} texte={question.choix?.[idxBonne] ?? ''} bonne aussiMienne={juste} />
        </div>
      )}
      {etat.celebration && <EncartCelebration texte={etat.celebration} />}
      <BlocPourquoi texte={resultats.explication} />
      <Attente etat={etat} />
    </>
  )
}

// QCM à plusieurs bonnes réponses : cases à cocher (icône + style, jamais la couleur seule) puis « Valider ».
function ChoixMultiples({
  question,
  bloque,
  onValider,
  onBrouillon,
}: {
  question: NonNullable<EtatSession['question']>
  bloque: boolean
  onValider: (indices: number[]) => void
  /** Cases cochées, pour les envoyer automatiquement quand le temps se termine. */
  onBrouillon?: (indices: number[]) => void
}) {
  const t = useTexte()
  const [choisis, setChoisis] = useState<number[]>([])
  const [envoye, setEnvoye] = useState(false) // pas de double envoi
  const attendu = question.nb_bonnes ?? null
  const bonNombre = choisis.length > 0 && (attendu === null || choisis.length === attendu)

  function basculer(i: number) {
    const suivants = choisis.includes(i) ? choisis.filter((x) => x !== i) : [...choisis, i]
    setChoisis(suivants)
    onBrouillon?.([...suivants].sort((a, b) => a - b))
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!bonNombre || bloque || envoye) return
        setEnvoye(true)
        onValider([...choisis].sort((a, b) => a - b))
      }}
    >
      <p className="text-lg font-bold text-vertFonce">{attendu !== null
          ? t(`Choisis ${attendu} réponses, puis valide`, `Choisissez ${attendu} réponses, puis validez`)
          : question.type === 'sondage_multiple'
            ? 'Plusieurs choix possibles'
            : 'Plusieurs réponses possibles'}</p>
      {question.images_choix && (
        <GrilleChoixPhotos choix={question.choix ?? []} images={question.images_choix} multiple choisis={choisis} bloque={bloque || envoye} onChoisir={basculer} />
      )}
      {!question.images_choix && (
      <div role="group" aria-label="Propositions" className="flex flex-col gap-3">
        {(question.choix ?? []).map((texte, i) => {
          const coche = choisis.includes(i)
          return (
            <button
              key={i}
              type="button"
              role="checkbox"
              aria-checked={coche}
              disabled={bloque || envoye}
              onClick={() => basculer(i)}
              className={`flex min-h-[64px] w-full items-center gap-4 rounded-champ border-2 px-4 py-3 text-left text-lg font-semibold text-vertFonce transition-colors disabled:opacity-50 ${
                coche ? 'border-vert bg-selectionDoux' : 'border-contourChoix bg-blanc hover:border-vert'
              }`}
            >
              <span
                aria-hidden
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border-[3px] ${
                  coche ? 'border-vert bg-vert text-surVert' : 'border-vertFonce bg-blanc'
                }`}
              >
                {coche && <Coche taille={24} />}
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{texte}</span>
              {coche && <span className="shrink-0 text-sm font-bold">Choisie</span>}
            </button>
          )
        })}
      </div>
      )}
      <BarreValidation>
        <p role="status" className="mb-2 text-center text-base font-semibold text-discret">
          {attendu !== null ? `${choisis.length} / ${attendu} choisie${choisis.length > 1 ? 's' : ''}` : `${choisis.length} choisie${choisis.length > 1 ? 's' : ''}`}
        </p>
        <Bouton type="submit" disabled={!bonNombre || bloque || envoye}>
          Valider
        </Bouton>
      </BarreValidation>
    </form>
  )
}

// Ligne d'une proposition dans les résultats d'un QCM à plusieurs bonnes réponses.
function LigneMultiple({ lettreChoix, texte, bonne, mienne }: { lettreChoix: string; texte: string; bonne: boolean; mienne: boolean }) {
  const t = useTexte()
  return (
    <div
      className={`flex min-h-[60px] items-center gap-3 rounded-champ px-3 py-2 text-base font-semibold leading-tight ${
        bonne ? 'bg-reussite text-surReussite' : mienne ? 'border-2 border-vert bg-selectionDoux' : 'border-2 border-dashed border-trait text-vertFonce'
      }`}
    >
      <span className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[9px] font-titre !font-extrabold ${bonne ? 'bg-blanc text-reussite' : 'bg-vertFonce text-blanc'}`}>
        {lettreChoix}
      </span>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{texte}</span>
      {(bonne || mienne) && (
        <span className="ml-auto flex shrink-0 flex-col items-end gap-1">
          {bonne && (
            <span className="flex items-center gap-1 whitespace-nowrap rounded-pilule bg-blanc px-2 py-0.5 text-xs font-bold text-reussite">
              <Coche taille={14} />
              Bonne réponse
            </span>
          )}
          {mienne && (
            <span
              className={`flex items-center gap-1 whitespace-nowrap rounded-pilule px-2 py-0.5 text-xs font-bold ${
                bonne ? 'bg-blanc text-vertFonce' : 'border-[1.5px] border-vertFonce bg-blanc'
              }`}
            >
              <Personne />
              {t('Ta réponse', 'Votre réponse')}
            </span>
          )}
        </span>
      )}
    </div>
  )
}

function EcranResultatsMultiple({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const question = etat.question!
  const resultats = etat.resultats
  if (!resultats || !resultats.bonnes_reponses) return <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>

  const bonnes = resultats.bonnes_reponses
  const mes = Array.isArray(resultats.ma_reponse) ? (resultats.ma_reponse as number[]) : []
  const aRepondu = Array.isArray(resultats.ma_reponse)
  const exact = aRepondu && resultats.est_correcte === true
  const presque = aRepondu && !exact && resultats.presque === true
  const contribution = resultats.ma_contribution ?? (exact ? 2 : 1)

  return (
    <>
      <Mascotte etat={exact ? 'bravo' : 'encouragement'} taille={132} anime />
      {exact ? (
        <Statut pastille="coche" tracee titre="Bien vu !" sous={`+${contribution} pour la salle`} />
      ) : presque ? (
        <Statut
          pastille="ampoule"
          titre="Presque !"
          sous={
            <>
              <p>{t('Tu as trouvé une partie des bonnes réponses', 'Vous avez trouvé une partie des bonnes réponses')}</p>
              <p className="mt-0.5">+{contribution} pour la salle</p>
            </>
          }
        />
      ) : aRepondu ? (
        <Statut pastille="ampoule" titre="Pas tout à fait" sous={`+${contribution} pour la salle quand même`} />
      ) : (
        <Statut pastille="ampoule" titre="Pas eu le temps" sous="Pas grave, à la prochaine question !" />
      )}
      {question.images_choix ? (
        <div className="grid grid-cols-2 gap-3">
          {question.images_choix.map((chemin, i) => (
            <TuileResultat key={i} i={i} chemin={chemin} legende={question.choix?.[i] ?? ''} bonne={bonnes.includes(i)} mienne={mes.includes(i)} />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {(question.choix ?? []).map((texte, i) => (
            <LigneMultiple key={i} lettreChoix={lettre(i)} texte={texte} bonne={bonnes.includes(i)} mienne={mes.includes(i)} />
          ))}
        </div>
      )}
      {etat.celebration && <EncartCelebration texte={etat.celebration} />}
      <BlocPourquoi texte={resultats.explication} />
      <Attente etat={etat} />
    </>
  )
}

// Exercices : la part juste compte, on la nomme toujours (« 4 sur 5 »).
function EcranResultatsExercice({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const question = etat.question!
  const resultats = etat.resultats
  if (!resultats?.solution || !question.exercice || !estExercice(question.type)) return <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>

  const detail = resultats.mon_detail ?? null
  const justes = detail?.filter(Boolean).length ?? 0
  const exact = detail !== null && justes === detail.length
  const contribution = formaterContribution(resultats.ma_contribution ?? 1)
  // Estimation : on nomme la distance, pas « 0 sur 1 ».
  const estimation = question.type === 'estimer' && Array.isArray(resultats.ma_reponse) && typeof resultats.ma_reponse[0] === 'number' ? resultats.ma_reponse[0] : null
  const distance = estimation === null ? null : Math.abs(estimation - resultats.solution[0])

  return (
    <>
      <Mascotte etat={exact ? 'bravo' : 'encouragement'} taille={132} anime />
      {exact ? (
        <Statut pastille="coche" tracee titre={distance === null ? 'Tout est juste !' : distance === 0 ? 'Pile dessus !' : 'Tout près !'} sous={`+${contribution} pour la salle`} />
      ) : distance !== null ? (
        <Statut pastille="ampoule" titre={`À ${formaterNombre(distance)} de la réponse`} sous={`+${contribution} pour la salle`} />
      ) : detail && justes > 0 ? (
        <Statut pastille="ampoule" titre={`${justes} sur ${detail.length}`} sous={`+${contribution} pour la salle`} />
      ) : detail ? (
        <Statut pastille="ampoule" titre="Pas tout à fait" sous={`+${contribution} pour la salle quand même`} />
      ) : (
        <Statut pastille="ampoule" titre="Pas eu le temps" sous="Pas grave, à la prochaine question !" />
      )}
      <CorrectionExercice
        type={question.type}
        contenu={question.exercice}
        solution={resultats.solution}
        corrections={resultats.corrections}
        reponse={Array.isArray(resultats.ma_reponse) ? resultats.ma_reponse : null}
      />
      {etat.celebration && <EncartCelebration texte={etat.celebration} />}
      <BlocPourquoi texte={resultats.explication} />
      <Attente etat={etat} />
    </>
  )
}

// Champ de saisie avec compteur de caractères et bouton d'envoi (nuage et question ouverte).
// Le bouton est sur la même ligne que le champ, comme dans une messagerie : quand le clavier s'ouvre,
// le téléphone fait défiler jusqu'au champ, donc le bouton reste visible (même sur iPhone).
// La touche « Envoyer » du clavier envoie aussi (enterKeyHint), et le brouillon est remonté
// pour un envoi automatique à la fin du temps (onBrouillon).
function ChampTexte({
  maximum,
  ligneUnique = false,
  indication,
  envoi,
  enCours = false,
  onEnvoyer,
  onBrouillon,
  vider = false,
}: {
  maximum: number
  ligneUnique?: boolean
  indication: string
  envoi: boolean
  /** Envoi réellement en cours (le bouton affiche « Envoi… ») ; `envoi` peut aussi venir d'une connexion perdue. */
  enCours?: boolean
  onEnvoyer: (texte: string) => void | boolean | Promise<boolean | void>
  /** Texte en cours de saisie, pour l'envoyer automatiquement quand le temps se termine. */
  onBrouillon?: (texte: string) => void
  /** Vide le champ après un envoi réussi (réponses multiples). */
  vider?: boolean
}) {
  const [texte, setTexte] = useState('')
  const vide = texte.trim().length === 0
  const formulaire = useRef<HTMLFormElement>(null)
  const classes =
    'min-w-0 flex-1 rounded-champ border-2 border-vert bg-blanc px-4 py-3 text-xl text-vertFonce placeholder:text-discret'

  function changer(valeur: string) {
    setTexte(valeur)
    onBrouillon?.(valeur)
  }

  return (
    <form
      ref={formulaire}
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        if (vide || envoi) return
        const ok = await onEnvoyer(texte.trim())
        if (vider && ok !== false) changer('')
      }}
    >
      <label className="text-lg" htmlFor="saisie">
        {indication}
      </label>
      <div className="flex items-end gap-3">
        {ligneUnique ? (
          <input
            id="saisie"
            type="text"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={maximum}
            value={texte}
            onChange={(e) => changer(e.target.value)}
            className={`${classes} min-h-[64px]`}
          />
        ) : (
          <textarea
            id="saisie"
            rows={3}
            enterKeyHint="send"
            maxLength={maximum}
            value={texte}
            onChange={(e) => changer(e.target.value)}
            onKeyDown={(e) => {
              // Touche « Envoyer » du clavier : on envoie au lieu d'aller à la ligne.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                formulaire.current?.requestSubmit()
              }
            }}
            className={`${classes} resize-none`}
          />
        )}
        <button
          type="submit"
          disabled={envoi || vide}
          aria-busy={enCours || undefined}
          className={`mb-1 flex min-h-[56px] shrink-0 items-center gap-1 rounded-champ px-5 font-titre text-lg !font-extrabold transition-colors ${
            enCours ? 'cursor-wait bg-bouton text-surBouton opacity-80' : 'bg-bouton text-surBouton hover:bg-boutonSurvol disabled:cursor-not-allowed disabled:bg-filet disabled:text-gris'
          }`}
        >
          {enCours ? (
            'Envoi…'
          ) : (
            <>
              Envoyer
              <Fleche taille={20} />
            </>
          )}
        </button>
      </div>
      <p className="text-right text-sm font-semibold tabular-nums">
        {texte.length} / {maximum} caractères
      </p>
    </form>
  )
}

// Question ouverte avec plusieurs réponses possibles : consigne, champ vidé après chaque envoi,
// liste « Tes réponses », compteur « n / N », « J'ai terminé », message final au maximum.
// L'état vient du serveur (`mes_reponses`) : après un rechargement, on reprend là où on s'était arrêté.
function ReponsesMultiples({
  question,
  max,
  serveur,
  termineParServeur,
  tempsEcoule,
  bloque,
  envoi,
  erreur,
  blocErreur,
  setErreur,
  recharger,
  setEnvoi,
}: {
  question: NonNullable<EtatSession['question']>
  max: number
  serveur: string[]
  termineParServeur: boolean
  tempsEcoule: boolean
  bloque: boolean
  envoi: boolean
  erreur: string | null
  blocErreur: React.RefObject<HTMLParagraphElement>
  setErreur: (m: string | null) => void
  recharger: () => void
  setEnvoi: (b: boolean) => void
}) {
  const t = useTexte()
  const [locales, setLocales] = useState<string[]>([])
  const [termine, setTermine] = useState(false)
  // Le serveur fait foi ; la liste locale ne sert qu'entre un envoi et le prochain rechargement.
  const liste = locales.length > serveur.length ? locales : serveur
  const n = liste.length
  const auMaximum = n >= max || termineParServeur

  // Fin du temps : la réponse en cours d'écriture part automatiquement.
  const brouillon = useRef('')
  const envoiAutomatique = useRef(false)
  useEffect(() => {
    if (!tempsEcoule) envoiAutomatique.current = false // le formateur a ajouté du temps
    const texte = brouillon.current.trim()
    if (!tempsEcoule || auMaximum || termine || envoiAutomatique.current || !texte) return
    envoiAutomatique.current = true
    brouillon.current = '' // si du temps est ajouté ensuite, ce texte ne repart pas une deuxième fois
    void envoyer(texte)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempsEcoule])

  async function envoyer(texte: string): Promise<boolean> {
    if (envoi) return false
    setEnvoi(true)
    setErreur(null)
    try {
      await appelerRpc('repondre', { p_question: question.id, p_valeur: texte })
      setLocales([...liste, texte])
      recharger()
      return true
    } catch (e) {
      if (/d[ée]j[àa] envoy/i.test((e as { message?: string }).message ?? '')) {
        recharger() // « Tu as déjà envoyé tes N réponses » : on se recale sur le serveur
        setTermine(true)
        return false
      }
      // Plusieurs réponses permises : pas de renvoi automatique, il pourrait créer un doublon. Le texte reste dans le champ.
      setErreur(estErreurReseau(e) ? t("Ta réponse n'est pas partie. Envoie-la à nouveau.", "Votre réponse n'est pas partie. Envoyez-la à nouveau.") : messageErreur(e))
      recharger()
      return false
    } finally {
      setEnvoi(false)
    }
  }

  const titre = question.enonce.trim() ? (
    <h1 className="text-2xl leading-snug [overflow-wrap:anywhere]">{question.enonce}</h1>
  ) : (
    <h1 className="sr-only">Question {question.ordre}</h1>
  )

  const reponsesEnvoyees = n > 0 && (
    <section aria-labelledby="tes-reponses" className="flex flex-col gap-2">
      <h2 id="tes-reponses" className="flex items-baseline justify-between gap-3 text-lg font-bold">
        <span>{t('Tes réponses', 'Vos réponses')}</span>
        <span data-testid="compteur-reponses" className="tabular-nums text-vertFonce">
          {n} / {max}
        </span>
      </h2>
      <ol className="flex flex-col gap-2">
        {liste.map((t, i) => (
          <li key={i} className="flex gap-3 rounded-champ border-2 border-vert bg-selectionDoux px-3 py-2 text-base font-semibold leading-snug">
            <span className="shrink-0 tabular-nums text-vertFonce">{i + 1}.</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{t}</span>
          </li>
        ))}
      </ol>
    </section>
  )

  if (auMaximum || termine) {
    return (
      <>
        <Mascotte etat="attente" taille={140} anime />
        {auMaximum ? (
          <h1 className="text-3xl">{t(`Merci ! Tu as envoyé tes ${max} réponses.`, `Merci ! Vous avez envoyé vos ${max} réponses.`)}</h1>
        ) : (
          <h1 className="text-3xl">Réponses envoyées</h1>
        )}
        {reponsesEnvoyees}
        <p className="text-lg">{t("Regarde l'écran pour découvrir les résultats.", "Regardez l'écran pour découvrir les résultats.")}</p>
      </>
    )
  }

  if (tempsEcoule) {
    return (
      <>
        <h1 className="text-3xl">Le temps est écoulé</h1>
        {reponsesEnvoyees}
        <p className="text-lg">
          {t(
            "Pas de souci, ça arrive à tout le monde. Regarde l'écran et tu seras prêt pour la prochaine !",
            "Pas de souci, ça arrive à tout le monde. Regardez l'écran et rendez-vous à la prochaine question !",
          )}
        </p>
      </>
    )
  }

  return (
    <>
      {question.image && <PhotoQuestion chemin={question.image} />}
      {titre}
      <p className="text-lg font-bold text-vertFonce">
        {t(`Tu peux envoyer jusqu'à ${max} réponses, une par une.`, `Vous pouvez envoyer jusqu'à ${max} réponses, une par une.`)}
      </p>
      {erreur && (
        <p ref={blocErreur} role="alert" className="rounded-champ border-2 border-vertFonce bg-fond px-4 py-3 text-lg font-semibold leading-snug text-vertFonce">
          {erreur}
        </p>
      )}
      {reponsesEnvoyees}
      <ChampTexte
        maximum={280}
        indication={n === 0 ? t('Écris ta réponse', 'Écrivez votre réponse') : t('Écris une autre réponse', 'Écrivez une autre réponse')}
        envoi={bloque}
        enCours={envoi}
        onEnvoyer={envoyer}
        onBrouillon={(texte) => (brouillon.current = texte)}
        vider
      />
      {n > 0 && (
        <Bouton type="button" variante="secondaire" onClick={() => setTermine(true)} disabled={bloque}>
          J'ai terminé
        </Bouton>
      )}
    </>
  )
}

// Résultats d'une question sans bonne réponse (nuage, ouverte, échelle, sondage) : jamais de juste/faux.
function EcranResultatsLibre({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const question = etat.question!
  const resultats = etat.resultats
  const mes = question.type === 'ouverte' ? resultats?.mes_reponses ?? [] : []
  const plusieurs = mes.length > 1 // une seule réponse : affichage habituel
  const aRepondu = (resultats?.ma_reponse !== null && resultats?.ma_reponse !== undefined) || mes.length > 0
  if (!resultats) return <h1 className="text-3xl">{t("Regarde l'écran", "Regardez l'écran")}</h1>

  return (
    <>
      {aRepondu ? (
        <Statut pastille="merci" titre="Merci !" sous={`+${resultats.ma_contribution ?? 1} pour la salle`} />
      ) : (
        <Statut pastille="ampoule" titre="Pas eu le temps" sous="Pas grave, à la prochaine question !" />
      )}
      {aRepondu &&
        (plusieurs ? mes : [libelleReponse(question, (resultats.ma_reponse ?? mes[0]) as number | number[] | string)]).map((texte, i) => (
          <div key={i} className="flex min-h-[60px] items-center gap-3 rounded-champ border-2 border-vert bg-selectionDoux px-3 py-2 text-base font-semibold leading-tight">
            <span className="min-w-0 [overflow-wrap:anywhere]">{plusieurs ? `« ${texte} »` : texte}</span>
            <span className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-pilule border-[1.5px] border-vertFonce bg-blanc px-2 py-0.5 text-xs font-bold">
              <Personne />
              {plusieurs ? t(`Ta réponse ${i + 1}`, `Votre réponse ${i + 1}`) : t('Ta réponse', 'Votre réponse')}
            </span>
          </div>
        ))}
      {aRepondu && question.type === 'echelle' && resultats.moyenne != null && (
        <p className="text-lg">
          Moyenne de la salle : <span className="text-2xl font-bold">{String(resultats.moyenne).replace('.', ',')}</span> / 5
        </p>
      )}
      <BlocPourquoi texte={resultats.explication} />
      <p className="flex items-center gap-2 pt-1.5 text-sm font-semibold text-discret">
        <Fleche />
        {question.type === 'echelle' || !aRepondu
          ? t("Regarde l'écran : la suite arrive.", "Regardez l'écran : la suite arrive.")
          : t("Regarde l'écran : les réponses s'affichent ensemble.", "Regardez l'écran : les réponses s'affichent ensemble.")}
      </p>
    </>
  )
}

// Bilan côté téléphone : la mention du participant s'il en a une, sinon un remerciement.
const LIBELLES_MENTION: Record<NomMention, string> = {
  a_repondu_a_tout: 'A répondu à tout',
  plus_belle_progression: 'Plus belle progression',
  coup_de_coeur: 'Réponse coup de cœur',
}

const ECLATS = Array.from({ length: 14 }, (_, i) => ({
  angle: Math.round((360 / 14) * i),
  distance: 56 + (i % 3) * 14,
}))

// Message d'encouragement : toujours positif, quel que soit le score.
function encouragement(m: MonScore, t: (tu: string, vous: string) => string): string {
  if (m.qcm_poses > 0) {
    if (m.qcm_justes === m.qcm_poses) return t('Bravo, tu as tout trouvé !', 'Bravo, vous avez tout trouvé !')
    if (m.qcm_justes * 2 > m.qcm_poses) return t('Belle réussite : tu as bien avancé.', 'Belle réussite : vous avez bien avancé.')
  }
  if (m.questions_posees === 0) return t("Chaque étape t'a fait avancer.", "Chaque étape vous a fait avancer.")
  return t("Chaque question t'a fait avancer.", "Chaque question vous a fait avancer.")
}

function Parcours({ score }: { score: MonScore }) {
  const t = useTexte()
  const etapes = score.etapes_posees ?? 0
  const faites = score.etapes_faites ?? 0
  return (
    <section aria-labelledby="titre-parcours" className="rounded-carte border border-trait bg-blanc px-[18px] py-4">
      <h2 id="titre-parcours" className="text-xl">{t('Ton parcours', 'Votre parcours')}</h2>
      <p className="mb-2 text-sm text-discret">{t('Visible seulement par toi', 'Visible seulement par vous')}</p>
      <ul className="flex flex-col gap-1.5 text-lg">
        {score.questions_posees > 0 && (
          <li>
            {t('Tu as répondu à', 'Vous avez répondu à')} <strong>{score.reponses_donnees}</strong> question{score.reponses_donnees > 1 ? 's' : ''} sur {score.questions_posees}
          </li>
        )}
        {etapes > 0 && (
          <li>
            {t('Tu as fait', 'Vous avez fait')} <strong>{faites}</strong> étape{faites > 1 ? 's' : ''} sur {etapes}
          </li>
        )}
        {score.qcm_poses > 0 && (
          <li>
            Bonnes réponses : <strong>{score.qcm_justes}</strong> sur {score.qcm_poses}
            {score.qcm_presque > 0 && ` (et ${score.qcm_presque} presque)`}
          </li>
        )}
        {score.contribution > 0 && (
          <li>
            {t('Ta contribution', 'Votre contribution')} à la jauge de la salle : <strong>+{formaterContribution(score.contribution)}</strong>
          </li>
        )}
      </ul>
      <p className="mt-3 flex items-center gap-2 text-lg font-bold text-reussite">
        <Coche taille={20} />
        {encouragement(score, t)}
      </p>
    </section>
  )
}

// --- Mode compétition (téléphone) : toujours bienveillant, aucune couleur d'alerte --------------

function phraseRang(c: MonClassement, t: (tu: string, vous: string) => string): string {
  return `${t('Ta place', 'Votre place')} : ${c.rang} sur ${c.nb_classes}`
}

// En résultats : points gagnés à cette question, score et place ; les premières places quand le formateur projette le classement.
function BlocCompetition({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const c = etat.mon_classement
  if (!c) return null
  const points = c.points_derniere_question
  const top = etat.competition?.affichage === 'classement' ? etat.competition.top : null
  const monPseudo = etat.moi?.pseudo
  const dansLeTop = top?.some((l) => l.pseudo === monPseudo && l.rang === c.rang) ?? false
  return (
    <section aria-label={t('Tes points', 'Vos points')} className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc px-[18px] py-4">
      {points !== null && (
        <p className="font-titre text-2xl !font-extrabold text-vertFonce" data-testid="points-question">
          {points > 0 ? `+${formaterScore(points)} point${points > 1 ? 's' : ''}` : '0 point cette fois, la prochaine sera la bonne !'}
        </p>
      )}
      <p className="text-lg">
        {t('Ton score', 'Votre score')} : <strong>{formaterScore(c.score)}</strong> · {phraseRang(c, t)}
      </p>
      {top && top.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-trait pt-3">
          <h2 className="text-xl">Les premières places</h2>
          <ol className="flex flex-col gap-2">
            {top.map((l) => {
              const moi = l.pseudo === monPseudo && l.rang === c.rang
              return (
                <li
                  key={`${l.rang}-${l.pseudo}`}
                  className={`flex min-h-[44px] items-center gap-3 rounded-champ px-3 py-1.5 text-lg ${moi ? 'border-2 border-vert bg-doux font-bold' : 'border border-trait'}`}
                >
                  <span className="w-7 shrink-0 text-center font-titre">{l.rang}</span>
                  <span className="min-w-0 flex-1 truncate">{l.pseudo}{moi && t(' (toi)', ' (vous)')}</span>
                  <span className="shrink-0 tabular-nums">{formaterScore(l.score)}</span>
                </li>
              )
            })}
          </ol>
          {!dansLeTop && c.score > 0 && (
            <p className="flex min-h-[44px] items-center gap-3 rounded-champ border-2 border-vert bg-doux px-3 py-1.5 text-lg font-bold">
              <span className="w-7 shrink-0 text-center font-titre">{c.rang}</span>
              <span className="min-w-0 flex-1 truncate">{monPseudo} {t('(toi)', '(vous)')}</span>
              <span className="shrink-0 tabular-nums">{formaterScore(c.score)}</span>
            </p>
          )}
        </div>
      )}
    </section>
  )
}

function ScoreFinal({ classement }: { classement: MonClassement }) {
  const t = useTexte()
  return (
    <section aria-labelledby="titre-score-final" className="rounded-carte border border-trait bg-blanc px-[18px] py-4">
      <h2 id="titre-score-final" className="text-xl">{t('Ton score final', 'Votre score final')}</h2>
      <p className="mt-1 font-titre text-3xl !font-extrabold text-vertFonce">{formaterScore(classement.score)} points</p>
      <p className="mt-1 text-lg">{phraseRang(classement, t)}. Bravo d'avoir joué le jeu !</p>
    </section>
  )
}

function EcranBilanParticipant({ etat }: { etat: EtatSession }) {
  const t = useTexte()
  const navigate = useNavigate()
  const pseudo = (etat.moi?.pseudo ?? '').replace(/-/g, '\u2011')
  const mes = (etat.bilan?.mentions ?? []).filter((m) => m.pseudo === etat.moi?.pseudo)
  const jauge = etat.bilan?.jauge ?? etat.jauge
  const part = jauge.maximum > 0 ? Math.min(100, Math.max(0, Math.round((jauge.points / jauge.maximum) * 100))) : 0
  // Sous une charte partenaire, pas de mascotte REVOLia : on garde la coche et ses éclats.
  const { charte } = useCharteCourante()
  // Fiche et exercices : le serveur ne renvoie rien si l'organisme ou la formation est exclu. undefined = pas encore lu.
  const [apres, setApres] = useState<Awaited<ReturnType<typeof lireEtatApres>> | undefined>(undefined)
  useEffect(() => {
    let actif = true
    lireEtatApres(etat.session_id).then(
      (a) => actif && setApres(a),
      () => actif && setApres(null),
    )
    return () => {
      actif = false
    }
  }, [etat.session_id, etat.etat])

  return (
    <>
      <div className="flex flex-col items-start gap-4">
        {!charte && <Mascotte etat="celebration" taille={176} anime />}
        <span className={`relative h-[84px] w-[84px] items-center justify-center rounded-pilule bg-vert text-blanc ${charte ? 'flex' : 'hidden'}`}>
          {/* Éclats : une seule fois, en vert et vert foncé (jamais de vert clair sur fond blanc) */}
          <span aria-hidden className="absolute inset-0">
            {ECLATS.map((e, i) => (
              <i
                key={i}
                className={`eclat absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-sm ${i % 2 === 0 ? 'bg-vert' : 'bg-vertFonce'}`}
                style={{ '--angle': `${e.angle}deg`, '--distance': `${e.distance}px` } as CSSProperties}
              />
            ))}
          </span>
          <Coche taille={42} trace />
        </span>
        <h1 className="text-[32px] leading-tight [overflow-wrap:anywhere]">Merci d'avoir joué{pseudo && `, ${pseudo}`} !</h1>
      </div>

      <section className="rounded-carte border border-trait bg-blanc px-[18px] py-4">
        <h2 className="mb-2 text-xl">Ce que la salle a fait ensemble</h2>
        <div
          role="progressbar"
          aria-label="Jauge de la salle"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={part}
          className="h-3 w-full overflow-hidden rounded-pilule bg-trait"
        >
          <div className="h-full rounded-pilule bg-vert" style={{ width: `${part}%` }} />
        </div>
      </section>

      {etat.mon_classement && <ScoreFinal classement={etat.mon_classement} />}

      {etat.mon_score && <Parcours score={etat.mon_score} />}

      {/* La fiche remplace le rapport par email : une seule adresse demandée. */}
      {apres && <EncartApres sessionId={etat.session_id} jeton={apres.jeton} actions={apres.actions} />}
      {apres === null && etat.rapport?.propose && <EncartRapport sessionId={etat.session_id} rapport={etat.rapport} />}

      {mes.map((m, i) => (
        <p key={i} className="flex items-center gap-3 rounded-champ bg-selectionDoux px-4 py-3 text-[17px] font-bold text-vertFonce">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0">
            <path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2 6.3 20.3l1.2-6.4L2.8 9.5l6.4-.8z" />
          </svg>
          <span>{t('Ta mention', 'Votre mention')} : {LIBELLES_MENTION[m.type]}</span>
        </p>
      ))}
      {etat.etat === 'terminee' ? (
        // Le formateur a terminé la session : on le dit, avec la seule suite possible (rejoindre un autre quiz).
        <section aria-labelledby="titre-terminee" className="flex flex-col gap-3 rounded-carte bg-selectionDoux px-[18px] py-4">
          <h2 id="titre-terminee" className="text-2xl">La session est terminée</h2>
          <p className="text-lg">{t('Tu peux fermer cette page.', 'Vous pouvez fermer cette page.')}</p>
          <Bouton type="button" variante="secondaire" onClick={() => navigate('/')}>
            Rejoindre une autre session
          </Bouton>
        </section>
      ) : (
        <p className="text-sm text-discret">Le bilan de la salle est à l'écran.</p>
      )}
    </>
  )
}
