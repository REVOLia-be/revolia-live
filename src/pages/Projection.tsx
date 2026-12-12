import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useParams } from 'react-router-dom'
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
import { ConnexionPerdueContext } from '../composants/presentateur/ZonesEcran'
import { useFormateur } from '../lib/auth'
import { useCanalProjection, type MessageProjection } from '../lib/canalProjection'
import { messageErreur } from '../lib/erreurs'
import { useSecondesRestantes } from '../lib/horloge'
import { estCommandeDepassee, etapeDe, piloter } from '../lib/pilotage'
import { usePrechargement } from '../lib/photos'
import { useEtatSession } from '../lib/session'

// PROJECTION : ce que voit la salle (route historique /presenter/:sessionId).
//
// Depuis le 12/12/2026, cette vue n'a AUCUNE commande : ni bouton, ni modération, ni export, ni lien
// d'administration. Un clic ou une touche n'y fait jamais avancer la session. Tout se pilote depuis la régie
// (/formateur/regie/:sessionId), qui ouvre cette vue dans une autre fenêtre à placer sur le projecteur.
//
// Seule exception, qui n'est pas une commande : à la fin du compte à rebours, la question est fermée
// par le serveur à la demande de la régie OU de la projection (la première arrivée ; la deuxième est refusée
// sans effet par piloter_session). Ainsi, la fin du temps ne dépend pas d'une fenêtre restée en arrière-plan.
//
// `?apercu` : vue miniature affichée dans la régie (pas de raccourcis, pas de barre d'outils, pas de fermeture).

export default function Projection() {
  const { sessionId } = useParams()
  const formateur = useFormateur()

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

// Touches d'une télécommande de présentation (ou du clavier) : sur la projection, elles ne pilotent rien.
const TOUCHES_TELECOMMANDE = ['PageDown', 'PageUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', ' ', 'Enter', 'n', 'N']

function ProjectionConnectee({ sessionId }: { sessionId: string }) {
  const apercu = new URLSearchParams(useLocation().search).has('apercu')
  const { etat, participants, decalage, erreur, connexionPerdue, recharger } = useEtatSession(sessionId, {
    presentateur: true,
  })
  const question = etat?.etat === 'question' ? etat.question : undefined
  const secondes = useSecondesRestantes(question?.fin_reponses_le, decalage)
  usePrechargement(etat?.question?.image, etat?.question?.images_choix)

  // --- Réglages d'affichage reçus de la régie (même ordinateur) -------------------------------
  const [noir, setNoir] = useState(false)
  const noirRef = useRef(noir)
  noirRef.current = noir
  const [indiceBilan, setIndiceBilan] = useState<number | null>(null)
  const [regieVue, setRegieVue] = useState(0) // dernier signe de vie de la régie (ms)
  const canal = useCanalProjection(sessionId, (m: MessageProjection) => {
    if (m.type === 'affichage') {
      setNoir(m.noir)
      setIndiceBilan(m.bilan)
      setRegieVue(Date.now())
    } else if (m.type === 'mur-page') {
      window.dispatchEvent(new CustomEvent('mur-page', { detail: m.sens }))
    } else if (m.type === 'regie-active') {
      setRegieVue(Date.now())
    }
  })

  useEffect(() => {
    canal.envoyer({ type: 'demande' })
    // Le mur de réponses annonce son nombre de pages : on le transmet à la régie (boutons « Réponses suivantes »).
    const relais = (e: Event) => canal.envoyer({ type: 'mur', ...(e as CustomEvent<{ pages: number; page: number }>).detail })
    window.addEventListener('mur-etat', relais)
    if (apercu) return () => window.removeEventListener('mur-etat', relais)
    const vie = window.setInterval(() => canal.envoyer({ type: 'projection-active' }), 4000)
    canal.envoyer({ type: 'projection-active' })
    const fermee = () => canal.envoyer({ type: 'projection-fermee' })
    window.addEventListener('pagehide', fermee)
    return () => {
      window.removeEventListener('mur-etat', relais)
      window.clearInterval(vie)
      window.removeEventListener('pagehide', fermee)
    }
  }, [canal, apercu])

  // --- Fin du compte à rebours : fermeture à 0 + 1,5 s (le serveur accepte encore 2 s de retard) ----------
  const tentee = useRef<string | null>(null)
  useEffect(() => {
    if (apercu || !etat || !question || question.type === 'atelier' || secondes !== 0) return
    const etape = etapeDe(etat)
    if (tentee.current === etape) return
    const minuteur = window.setTimeout(() => {
      tentee.current = etape
      piloter(sessionId, 'fermer_question', etape)
        .then(recharger)
        .catch((e) => {
          if (estCommandeDepassee(e)) recharger() // la régie l'a déjà fermée
          else tentee.current = null // réseau : on réessaiera au prochain passage
        })
    }, 1500)
    return () => window.clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, secondes, apercu])

  // --- Clavier : B ou « . » = écran noir (affichage seulement), F = plein écran. Rien d'autre. ---------------
  useEffect(() => {
    if (apercu) return
    function touche(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (e.key === 'b' || e.key === 'B' || e.key === '.') {
        e.preventDefault()
        const actif = !noirRef.current
        setNoir(actif)
        canal.envoyer({ type: 'noir', actif })
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault()
        basculerPleinEcran()
      } else if (TOUCHES_TELECOMMANDE.includes(e.key)) {
        e.preventDefault() // pas de défilement de la page ; la régie prévient le formateur
        canal.envoyer({ type: 'touche-ignoree' })
      }
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [apercu, canal])

  if (!etat) {
    return (
      <MiseEnPagePresentateur>
        <p>{erreur ?? 'Un instant…'}</p>
      </MiseEnPagePresentateur>
    )
  }

  // Pendant le bilan, la jauge est montrée en grand dans le bilan lui-même : pas de doublon en haut.
  const enBilan = etat.etat === 'bilan' || etat.etat === 'terminee'
  const haut = enBilan ? undefined : <JaugeCollective jauge={etat.jauge} variante="grande" />
  const classementProjete = etat.etat === 'resultats' && etat.competition?.affichage === 'classement'
  const totalReponses = etat.question?.nb_reponses_total ?? null

  return (
    <ConnexionPerdueContext.Provider value={connexionPerdue}>
      <MiseEnPagePresentateur haut={haut} plein>
        {etat.etat === 'attente' && <EcranAttente etat={etat} participants={participants} />}
        {etat.etat === 'question' && etat.question?.type === 'atelier' && <EcranAtelier etat={etat} />}
        {etat.etat === 'question' && etat.question && etat.question.type !== 'atelier' && (
          <EcranQuestion etat={etat} secondes={secondes} totalReponses={totalReponses} />
        )}
        {classementProjete && <EcranClassement etat={etat} />}
        {!classementProjete && etat.etat === 'resultats' && etat.question?.type === 'atelier' && (
          <EcranResultatsAtelier key={etat.question.id} etat={etat} />
        )}
        {!classementProjete && etat.etat === 'resultats' && etat.question && etat.question.type !== 'atelier' && (
          <EcranResultats key={etat.question.id} etat={etat} />
        )}
        {enBilan && <EcranBilan etat={etat} indice={indiceBilan} />}
      </MiseEnPagePresentateur>
      {!apercu && <OutilsProjection sessionId={sessionId} regieVue={regieVue} />}
      {noir && (
        <div aria-label="Écran noir" className="fixed inset-0 z-50 flex items-center justify-center bg-bleuViolet">
          <LogosEnTete variante="clair" className="h-[10vh]" />
        </div>
      )}
    </ConnexionPerdueContext.Provider>
  )
}

function basculerPleinEcran() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  else void document.documentElement.requestFullscreen?.().catch(() => {})
}

// Petite barre d'outils invisible pour la salle : elle n'apparaît que quand la souris bouge sur la projection
// (et au tout début si aucune régie n'est ouverte sur cet ordinateur). Plein écran, et lien vers la régie.
// Le curseur disparaît aussi quand la souris ne bouge plus.
function OutilsProjection({ sessionId, regieVue }: { sessionId: string; regieVue: number }) {
  const [visible, setVisible] = useState(true)
  const [pleinEcran, setPleinEcran] = useState(Boolean(document.fullscreenElement))
  const [maintenant, setMaintenant] = useState(Date.now())
  const minuteur = useRef<number | undefined>(undefined)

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
  }, [])

  const regieOuverte = maintenant - regieVue < 10_000
  useEffect(() => {
    document.documentElement.classList.toggle('curseur-cache', !visible)
    return () => document.documentElement.classList.remove('curseur-cache')
  }, [visible])

  if (!visible) return null
  return (
    <div
      data-outils-projection
      className="fixed right-[1.5vw] top-[1.2vh] z-40 flex items-center gap-2 rounded-pilule bg-blanc px-2 py-1 text-bleuViolet shadow-lg"
      style={{ fontSize: 'max(14px, 1.8vh)' }}
    >
      {!regieOuverte && (
        <a
          href={`/formateur/regie/${sessionId}`}
          target={`revolia-regie-${sessionId}`}
          className="flex min-h-[44px] items-center rounded-pilule px-3 font-semibold underline"
        >
          Ouvrir la régie
        </a>
      )}
      <button type="button" onClick={basculerPleinEcran} className="flex min-h-[44px] items-center rounded-pilule px-3 font-semibold underline">
        {pleinEcran ? 'Quitter le plein écran' : 'Plein écran'}
      </button>
    </div>
  )
}
