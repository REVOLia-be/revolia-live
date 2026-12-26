import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import JaugeCollective from '../composants/JaugeCollective'
import LogosEnTete from '../composants/LogosEnTete'
import MiseEnPagePresentateur from '../composants/MiseEnPagePresentateur'
import EcranAttente from '../composants/presentateur/EcranAttente'
import EcranClassement from '../composants/presentateur/EcranClassement'
import EcranBilan from '../composants/presentateur/EcranBilan'
import EcranQuestion from '../composants/presentateur/EcranQuestion'
import EcranResultats from '../composants/presentateur/EcranResultats'
import EcranAtelier from '../composants/presentateur/EcranAtelier'
import EcranResultatsAtelier from '../composants/presentateur/EcranResultatsAtelier'
import Scene, { DECOMPTE_MS, Decompte, SceneEteinte, type CommandeScene } from '../composants/scene/Scene'
import { useCharteCourante } from '../composants/HabillageCharte'
import { ConnexionPerdueContext } from '../composants/presentateur/ZonesEcran'
import CadreDiapos from '../composants/diapos/CadreDiapos'
import EcranPrets from '../composants/diapos/EcranPrets'
import { GrandQr, lireCodeVisible, memoriserCodeVisible, PetitCode } from '../composants/diapos/RejoindreSurSlide'
import { useSupport } from '../lib/diapos/fichiers'
import { useDiaporama } from '../lib/diapos/useDiaporama'
import { useFormateur } from '../lib/auth'
import { useCanalProjection, type MessageProjection } from '../lib/canalProjection'
import { appelerRpc } from '../lib/api'
import { messageErreur } from '../lib/erreurs'
import { MasquageContext, useMasques, type Masquage } from '../lib/masquage'
import { useRetourFin } from '../lib/essai'
import { MIN_REPONSES, useCarteIdees, type CarteIdeesSession } from '../lib/idees'
import { useTitreOnglet } from '../lib/titreOnglet'
import { useSecondesRestantes } from '../lib/horloge'
import { etapeDe } from '../lib/pilotage'
import { usePilotageSession } from '../lib/pilotageSession'
import { usePrechargement } from '../lib/photos'
import { useModeProjection } from '../lib/projection'
import { changerAnimationsCalmes, changerSon, useAnimationsCalmes, useSon } from '../lib/reglageScene'
import { useSignalRevelation } from '../lib/revelation'
import { debloquerSon, sons } from '../lib/sons'
import { garderPage } from '../lib/pageHorsLigne'
import { effacerSecours, garderSession, rangerSecours, useSecoursPret } from '../lib/secours'
import { useEtatSession, type EtatSession } from '../lib/session'

// PROJECTION : ce que voit la salle (route historique /presenter/:sessionId).
//
// Depuis le 16/12/2026 (JF anime souvent avec un seul écran), la projection peut aussi PILOTER la session :
//   - une barre de commandes discrète apparaît en bas quand la souris bouge, puis disparaît (avec le curseur) ;
//   - la télécommande et les flèches du clavier y font la même chose que dans la régie.
// Les commandes sont exactement celles de la régie (src/lib/pilotageSession.ts), gardées par l'étape vue à l'écran :
// régie et projection peuvent être ouvertes en même temps sans jamais faire sauter une question.
// Depuis le 24/12/2026, une réponse, un mot ou un pseudo gênant se masque ici aussi, au survol de la souris (src/lib/masquage.ts).
// L'exclusion et le coup de cœur restent dans la régie.
//
// `?apercu` : vue miniature affichée dans la régie (pas de raccourcis, pas de barre, pas de fermeture automatique).

export default function Projection() {
  const { sessionId } = useParams()
  const formateur = useFormateur()
  const apercu = new URLSearchParams(useLocation().search).has('apercu')
  // Page rechargée sans connexion : la copie gardée sur l'ordinateur remplace la vérification du compte, qui demande le réseau.
  const secoursPret = useSecoursPret(apercu ? undefined : sessionId)
  const formateurId = formateur.statut === 'ok' ? formateur.id : null
  useEffect(() => {
    if (!formateurId || apercu) return
    void rangerSecours(formateurId)
    const m = window.setTimeout(() => void garderPage(), 3000) // après l'affichage : la salle d'abord
    return () => window.clearTimeout(m)
  }, [formateurId, apercu])

  if (secoursPret && (formateur.statut === 'chargement' || formateur.statut === 'erreur')) return <ProjectionConnectee sessionId={sessionId ?? ''} />
  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPagePresentateur>
        <p>Un instant…</p>
      </MiseEnPagePresentateur>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') {
    return (
      <MiseEnPagePresentateur>
        <p>Ce compte n'est pas encore autorisé comme formateur.</p>
      </MiseEnPagePresentateur>
    )
  }
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPagePresentateur>
        <p>{messageErreur(formateur.erreur)}</p>
      </MiseEnPagePresentateur>
    )
  }
  return <ProjectionConnectee sessionId={sessionId ?? ''} />
}

function ProjectionConnectee({ sessionId }: { sessionId: string }) {
  const apercu = new URLSearchParams(useLocation().search).has('apercu')
  const { etat, participants, decalage, erreur, connexionPerdue, recharger } = useEtatSession(sessionId, {
    presentateur: true,
    secours: !apercu,
  })
  useTitreOnglet('Projection', etat?.titre)
  const carte = useCarteIdees(etat)
  const question = etat?.etat === 'question' ? etat.question : undefined
  const secondes = useSecondesRestantes(question?.fin_reponses_le, decalage)
  usePrechargement(etat?.question?.image, etat?.question?.images_choix)

  // --- Réglages d'affichage, partagés avec la régie si elle est ouverte sur cet ordinateur -----------
  const [noir, setNoir] = useState(false)
  const [indiceBilan, setIndiceBilan] = useState<number | null>(null)
  const [mur, setMur] = useState({ pages: 1, page: 0 })
  const [regieVue, setRegieVue] = useState(0) // dernier signe de vie de la régie (ms)
  // --- Scène vivante : décompte, révélation, sons (src/composants/scene) ---
  const calme = useAnimationsCalmes()
  const { charte } = useCharteCourante()
  const mode = useModeProjection(!!charte)
  const scene = useRef<CommandeScene | null>(null)
  const signaler = useSignalRevelation(sessionId, !apercu)
  const [decompte, setDecompte] = useState(false)
  const finDecompte = useRef<(() => void) | null>(null)
  const jouerDecompte = useCallback(() => {
    if (calme || apercu || document.hidden) return Promise.resolve()
    setDecompte(true)
    return new Promise<void>((ok) => {
      const minuteur = window.setTimeout(() => finDecompte.current?.(), DECOMPTE_MS)
      finDecompte.current = () => {
        window.clearTimeout(minuteur)
        finDecompte.current = null
        ok()
      }
    })
  }, [calme, apercu])

  const canal = useCanalProjection(sessionId, (m: MessageProjection) => {
    if (m.type === 'affichage') {
      setNoir(m.noir)
      setIndiceBilan(m.bilan)
      setRegieVue(Date.now())
    } else if (m.type === 'mur-page') {
      window.dispatchEvent(new CustomEvent('mur-page', { detail: m.sens }))
    } else if (m.type === 'decompte') {
      void jouerDecompte()
    } else if (m.type === 'passer') {
      scene.current?.passer()
    } else if (m.type === 'regie-active') {
      setRegieVue(Date.now())
    } else if (m.type === 'diapo') {
      diaporama.recevoir(m)
    } else if (m.type === 'qr') {
      setQr(m.actif)
    }
  })

  // --- Slides : montrées par-dessus l'accueil ou les résultats (src/lib/diapos) ---
  const diaporama = useDiaporama(sessionId, etat, canal, !apercu)
  const support = useSupport(diaporama.fichier, apercu ? undefined : sessionId)
  const [qr, setQr] = useState(false)
  const [codeVisible, setCodeVisible] = useState(lireCodeVisible)
  const { position } = diaporama
  const cleDiapo = position?.genre === 'diapo' ? position.cle : null
  const montrerQr = useCallback(
    (actif: boolean) => {
      setQr(actif)
      canal.envoyer({ type: 'qr', actif })
    },
    [canal],
  )
  useEffect(() => {
    if (!cleDiapo) setQr(false)
  }, [cleDiapo])

  useEffect(() => {
    canal.envoyer({ type: 'demande' })
    // Le mur de réponses annonce son nombre de pages : on le garde (télécommande) et on le transmet à la régie.
    const relais = (e: Event) => {
      const detail = (e as CustomEvent<{ pages: number; page: number }>).detail
      setMur(detail)
      canal.envoyer({ type: 'mur', ...detail })
    }
    window.addEventListener('mur-etat', relais)
    if (apercu) return () => window.removeEventListener('mur-etat', relais)
    const vie = window.setInterval(() => canal.envoyer({ type: 'projection-active', vivante: !calme }), 4000)
    canal.envoyer({ type: 'projection-active', vivante: !calme })
    const fermee = () => canal.envoyer({ type: 'projection-fermee' })
    window.addEventListener('pagehide', fermee)
    return () => {
      window.removeEventListener('mur-etat', relais)
      window.clearInterval(vie)
      window.removeEventListener('pagehide', fermee)
    }
  }, [canal, apercu, calme])

  // Copie de secours : à jour à chaque changement, effacée à la fin de la session.
  const copieDiapos = diaporama.copie
  useEffect(() => {
    if (apercu || !etat) return
    if (etat.etat === 'terminee') void effacerSecours(sessionId)
    else void garderSession(sessionId, { etat, participants, decalage, diaporama: copieDiapos })
  }, [apercu, sessionId, etat, participants, decalage, copieDiapos])

  // Nouvelle étape : le bilan repart du début (comme dans la régie).
  const etape = etat ? etapeDe(etat) : ''
  useEffect(() => {
    setDecompte(false)
    if (!etat || (etat.etat !== 'bilan' && etat.etat !== 'terminee')) setIndiceBilan(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etape])

  const changerNoir = useCallback(
    (actif: boolean) => {
      setNoir(actif)
      canal.envoyer({ type: 'noir', actif })
    },
    [canal],
  )

  // --- Commandes : les mêmes que dans la régie ---------------------------------------------------
  const pilotage = usePilotageSession({
    sessionId,
    etat,
    secondes,
    recharger,
    connexionPerdue,
    indiceBilan,
    choisirSectionBilan: (i) => {
      setIndiceBilan(i)
      canal.envoyer({ type: 'bilan', indice: i })
    },
    noir,
    changerNoir,
    mur,
    pageMur: (sens) => window.dispatchEvent(new CustomEvent('mur-page', { detail: sens })),
    fermetureAuto: !apercu,
    avantOuverture: jouerDecompte,
    terminerAnimation: () => scene.current?.passer() ?? false,
    diapos: diaporama,
  })
  const { toucheTelecommande, setErreurAction, erreurAction, info } = pilotage
  // La question ne s'est pas ouverte (réseau coupé, session déjà avancée) : l'écran d'avant revient.
  // Le délai couvre aussi un décompte demandé par la régie dont la commande n'aurait pas abouti.
  useEffect(() => {
    if (!decompte) return
    if (erreurAction || info) return setDecompte(false)
    const m = window.setTimeout(() => setDecompte(false), DECOMPTE_MS + 4000)
    return () => window.clearTimeout(m)
  }, [decompte, erreurAction, info])

  // Le navigateur n'autorise le son qu'après un clic ou une touche dans cette fenêtre.
  useEffect(() => {
    if (apercu) return
    window.addEventListener('pointerdown', debloquerSon)
    window.addEventListener('keydown', debloquerSon)
    return () => {
      window.removeEventListener('pointerdown', debloquerSon)
      window.removeEventListener('keydown', debloquerSon)
    }
  }, [apercu])

  // --- « Masquer » au survol : réponse (serveur), pseudo ou mot (à l'écran seulement) ---------------
  const { masques, basculer } = useMasques(sessionId)
  const masquage = useMemo<Masquage>(() => {
    const idDe = new Map(participants.map((p) => [p.pseudo, p.id]))
    const affichage = {
      pseudoMasque: (pseudo: string) => masques.participants.includes(idDe.get(pseudo) ?? ''),
      motMasque: (mot: string) => masques.mots.includes(mot),
    }
    if (apercu) return affichage
    return {
      ...affichage,
      masquerPseudo: (pseudo) => {
        const id = idDe.get(pseudo)
        if (id) basculer('participants', id, true)
      },
      masquerMot: (mot) => basculer('mots', mot, true),
      masquerReponse: (id) => {
        setErreurAction(null)
        appelerRpc('masquer_reponse', { p_reponse: id })
          .catch((e: unknown) => setErreurAction(messageErreur(e)))
          .finally(recharger)
      },
    }
  }, [participants, masques, basculer, apercu, recharger, setErreurAction])

  // --- Clavier et télécommande : → / Page suivante = action principale, ← = retour, B = écran noir, F = plein écran ---
  useEffect(() => {
    if (apercu) return
    function touche(e: KeyboardEvent) {
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault()
        basculerPleinEcran()
        return
      }
      // Grand QR code : Q l'ouvre pendant une slide ; Q ou n'importe quelle commande le referme.
      const commande = ['PageDown', 'PageUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', ' ', 'Enter', 'Escape'].includes(e.key)
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && ((cleDiapo && (e.key === 'q' || e.key === 'Q')) || (qr && commande))) {
        e.preventDefault()
        montrerQr(!qr)
        return
      }
      // Pendant le décompte, une nouvelle pression l'abrège.
      if (finDecompte.current && !e.repeat && ['PageDown', 'ArrowRight', 'ArrowDown', ' ', 'Enter'].includes(e.key)) {
        e.preventDefault()
        finDecompte.current()
        return
      }
      toucheTelecommande(e)
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [apercu, toucheTelecommande, cleDiapo, qr, montrerQr])

  if (!etat) {
    return (
      <MiseEnPagePresentateur>
        <p>{erreur ?? 'Un instant…'}</p>
      </MiseEnPagePresentateur>
    )
  }

  // Pendant le bilan, la jauge est montrée en grand dans le bilan lui-même : pas de doublon en haut.
  const enBilan = etat.etat === 'bilan' || etat.etat === 'terminee'
  const haut = enBilan || etat.nb_questions === 0 ? undefined : <JaugeCollective jauge={etat.jauge} variante="grande" />
  const classementProjete = etat.etat === 'resultats' && etat.competition?.affichage === 'classement'
  const totalReponses = etat.question?.nb_reponses_total ?? null
  const barre = apercu || decompte ? undefined : (
    <BarreCommandes
      sessionId={sessionId}
      regieVue={regieVue}
      termine={etat.etat === 'terminee'}
      noir={noir}
      changerNoir={changerNoir}
      pilotage={pilotage}
      carte={carte}
      slides={cleDiapo ? { codeVisible, changerCode: (v) => (setCodeVisible(v), memoriserCodeVisible(v)) } : null}
      codeEnBas={etat.etat === 'attente' && !cleDiapo && !position}
    />
  )
  const prets = position?.genre === 'prets' ? position.avant : null
  const sansQuestion = enBilan && etat.nb_questions === 0

  return (
    <ConnexionPerdueContext.Provider value={connexionPerdue}>
      <MasquageContext.Provider value={masquage}>
      <MiseEnPagePresentateur haut={haut} bas={barre} plein>
       <Scene mode={mode} inactive={apercu} commande={scene} signaler={signaler} surOccupee={(enCours) => canal.envoyer({ type: 'animation', enCours })}>
        {!decompte && (position || sansQuestion || !sceneMontree(etat, classementProjete)) && <SceneEteinte />}
        {decompte && <Decompte />}
        <div className={`flex min-h-0 flex-1 flex-col transition-opacity duration-300 ${decompte ? 'opacity-0' : ''}`}>
        {prets !== null && <EcranPrets etat={etat} numero={prets} atelier={diaporama.ateliers.has(prets)} />}
        {sansQuestion && <p className="m-auto font-titre text-[2em] !font-black">Merci à tous !</p>}
        {!position && etat.etat === 'attente' && <EcranAttente etat={etat} participants={participants} />}
        {etat.etat === 'question' && etat.question?.type === 'atelier' && <EcranAtelier etat={etat} />}
        {etat.etat === 'question' && etat.question && etat.question.type !== 'atelier' && (
          <EcranQuestion key={etat.question.id} etat={etat} secondes={secondes} totalReponses={totalReponses} decalage={decalage} onAjouter={apercu ? null : pilotage.ajouterDuTemps} occupe={pilotage.enCours} />
        )}
        {!position && classementProjete && <EcranClassement etat={etat} />}
        {!position && !classementProjete && etat.etat === 'resultats' && etat.question?.type === 'atelier' && (
          <EcranResultatsAtelier key={etat.question.id} etat={etat} />
        )}
        {!position && !classementProjete && etat.etat === 'resultats' && etat.question && etat.question.type !== 'atelier' && (
          <EcranResultats key={etat.question.id} etat={etat} carte={carte} />
        )}
        {enBilan && !sansQuestion && <EcranBilan etat={etat} participants={participants} indice={pilotage.indiceEffectif} />}
        </div>
       </Scene>
       {diaporama.actif && (
         // Toujours là, prêt derrière les autres écrans : les slides s'affichent sans attendre.
         <div aria-hidden={!cleDiapo} className={`fixed inset-0 z-30 ${cleDiapo ? '' : 'invisible'}`}>
           {support.lecture ? (
             <CadreDiapos lecture={support.lecture} cle={cleDiapo} pas={position?.genre === 'diapo' ? position.pas : 0} calme={calme} onAvancer={apercu ? undefined : pilotage.avancer} className="h-full w-full" />
           ) : (
             <div className="flex h-full items-center justify-center bg-pFond px-[10vw] text-center text-[0.7em]">{support.erreur ?? 'Un instant…'}</div>
           )}
           {cleDiapo && codeVisible && etat.nb_questions > 0 && <PetitCode code={etat.code} onOuvrir={() => montrerQr(true)} />}
           {cleDiapo && qr && <GrandQr code={etat.code} onFermer={() => montrerQr(false)} />}
         </div>
       )}
      </MiseEnPagePresentateur>
      </MasquageContext.Provider>
      {noir && (
        <div aria-label="Écran noir" onClick={() => changerNoir(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-bleuViolet">
          <LogosEnTete variante="clair" className="h-[10vh]" />
        </div>
      )}
    </ConnexionPerdueContext.Provider>
  )
}

/** Écrans mis en scène : l'attente, une question, ses résultats. Le bilan gère ses propres lumières ; l'atelier et le classement les éteignent. */
function sceneMontree(etat: EtatSession, classement: boolean) {
  if (etat.etat === 'attente' || etat.etat === 'bilan' || etat.etat === 'terminee') return true
  return (etat.etat === 'question' || (etat.etat === 'resultats' && !classement)) && etat.question?.type !== 'atelier'
}

function basculerPleinEcran() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}

// Barre de commandes, invisible pour la salle la plupart du temps : elle apparaît en bas quand la souris bouge
// (et au chargement), reste tant que la souris est dessus ou qu'un message est affiché, puis disparaît avec le curseur.
const CLASSE_LIEN =
  'flex min-h-[44px] items-center rounded-pilule border-2 border-transparent px-3 font-semibold underline underline-offset-4 hover:border-pSurCarte'
const CLASSE_SECONDAIRE =
  'flex min-h-[48px] items-center rounded-champ border-2 border-pSurCarte bg-transparent px-5 font-titre font-extrabold text-pSurCarte disabled:opacity-60'

function BarreCommandes({
  sessionId,
  regieVue,
  termine,
  noir,
  changerNoir,
  pilotage,
  carte,
  slides,
  codeEnBas,
}: {
  sessionId: string
  regieVue: number
  termine: boolean
  noir: boolean
  changerNoir: (actif: boolean) => void
  pilotage: ReturnType<typeof usePilotageSession>
  carte: CarteIdeesSession
  /** Pendant une slide : le petit code affiché dans le coin. */
  slides: { codeVisible: boolean; changerCode: (visible: boolean) => void } | null
  /** Écran d'attente : le code de la session est en bas à gauche, la barre reste à droite pour ne pas le cacher. */
  codeEnBas: boolean
}) {
  const retour = useRetourFin()
  const calme = useAnimationsCalmes()
  const son = useSon()
  const [visible, setVisible] = useState(true)
  const [survol, setSurvol] = useState(false)
  const [pleinEcran, setPleinEcran] = useState(Boolean(document.fullscreenElement))
  const [maintenant, setMaintenant] = useState(Date.now())
  const minuteur = useRef<number | undefined>(undefined)
  const issueCarte = carte.erreur ?? (carte.possible && carte.prete)

  // Se montre au chargement, au mouvement de la souris, et quand le rangement demandé est prêt (ou a échoué).
  useEffect(() => {
    const montrer = () => {
      setVisible(true)
      window.clearTimeout(minuteur.current)
      minuteur.current = window.setTimeout(() => setVisible(false), 3000)
    }
    montrer()
    const plein = () => setPleinEcran(Boolean(document.fullscreenElement))
    const horloge = window.setInterval(() => setMaintenant(Date.now()), 2000)
    window.addEventListener('mousemove', montrer)
    document.addEventListener('fullscreenchange', plein)
    return () => {
      window.clearTimeout(minuteur.current)
      window.clearInterval(horloge)
      window.removeEventListener('mousemove', montrer)
      document.removeEventListener('fullscreenchange', plein)
    }
  }, [issueCarte])

  const { actions, enCours, conseil, erreurAction, info } = pilotage
  const message = erreurAction ?? conseil ?? info
  const affichee = visible || survol || Boolean(message) || enCours
  // Carte des idées avec un seul écran. Son message ne retient pas la barre à l'écran : la salle la regarde.
  const carteARelire = carte.possible && carte.prete && !carte.projetee
  const messageCarte = pilotage.surDiapos ? null : carte.erreur ?? (carte.enCours ? 'Claude range les réponses…' : carteARelire ? 'La carte des idées est prête. Relis-la dans la régie, ou projette-la.' : null)
  const regieOuverte = maintenant - regieVue < 10_000

  useEffect(() => {
    document.documentElement.classList.toggle('curseur-cache', !affichee)
    return () => document.documentElement.classList.remove('curseur-cache')
  }, [affichee])

  if (!affichee) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[2vh] z-40 flex justify-end px-[2vw]">
      <div
        data-barre-commandes
        onMouseEnter={() => setSurvol(true)}
        onMouseLeave={() => setSurvol(false)}
        className={`pointer-events-auto flex ${codeEnBas ? 'max-w-[54vw]' : 'max-w-full'} flex-col gap-2 rounded-carte border-2 border-pTrait bg-pCarte px-3 py-2 text-pSurCarte shadow-lg`}
        style={{ fontSize: 'max(15px, 1.9vh)' }}
      >
        {message && (
          <p role={erreurAction ? 'alert' : 'status'} className="px-2 font-semibold">
            {message}
          </p>
        )}
        {!message && messageCarte && (
          <p role={carte.erreur ? 'alert' : 'status'} className="px-2 font-semibold">
            {messageCarte}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {actions.secondaires.map((a) => (
            <button key={a.libelle} type="button" onClick={a.faire} disabled={enCours} className={CLASSE_SECONDAIRE}>
              {a.libelle}
            </button>
          ))}
          {carte.proposee && !pilotage.surDiapos && (
            <button
              type="button"
              disabled={carte.enCours || !(carte.possible || carte.prete)}
              onClick={() => void (carte.prete ? carte.projeter(!carte.projetee) : carte.ranger())}
              className={CLASSE_SECONDAIRE}
            >
              {carte.projetee ? 'Revenir aux réponses' : carte.prete ? 'Projeter la carte' : carte.possible ? 'Ranger par idées' : `Ranger par idées (dès ${MIN_REPONSES} réponses)`}
            </button>
          )}
          {actions.principale && (
            <Bouton
              type="button"
              onClick={actions.principale.faire}
              disabled={enCours}
              aria-keyshortcuts="PageDown ArrowRight"
              className="!min-h-[48px] !w-auto px-6"
              style={{ fontSize: '1.05em' }}
            >
              {enCours ? 'Envoi…' : actions.principale.libelle}
            </Bouton>
          )}
          <span aria-hidden className="mx-1 h-8 w-px bg-pTrait" />
          <button type="button" onClick={() => changerNoir(!noir)} className={CLASSE_LIEN}>
            Écran noir
          </button>
          {slides && (
            <button type="button" onClick={() => slides.changerCode(!slides.codeVisible)} className={CLASSE_LIEN}>
              {slides.codeVisible ? 'Masquer le code' : 'Afficher le code'}
            </button>
          )}
          <button type="button" onClick={basculerPleinEcran} className={CLASSE_LIEN}>
            {pleinEcran ? 'Quitter le plein écran' : 'Plein écran'}
          </button>
          <button type="button" aria-pressed={calme} onClick={() => changerAnimationsCalmes(!calme)} className={CLASSE_LIEN}>
            {calme ? 'Animer l’écran' : 'Animations calmes'}
          </button>
          {!calme && (
            <button
              type="button"
              aria-pressed={son}
              onClick={() => {
                changerSon(!son)
                debloquerSon()
                window.setTimeout(sons.accord, 150)
              }}
              className={CLASSE_LIEN}
            >
              {son ? 'Couper le son' : 'Activer le son'}
            </button>
          )}
          {!regieOuverte && !termine && (
            <a href={`/formateur/regie/${sessionId}${retour.suffixe}`} target={`revolia-regie-${sessionId}`} className={CLASSE_LIEN}>
              Ouvrir la régie
            </a>
          )}
          {termine && (
            <>
              <a href={`/formateur/resultats/${sessionId}`} className={CLASSE_LIEN}>
                Voir les résultats
              </a>
              <a href={retour.adresse} className={CLASSE_LIEN}>
                {retour.libelle}
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
