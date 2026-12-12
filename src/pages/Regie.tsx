import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import LogoMarque from '../composants/LogoMarque'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { indiceParDefaut, NOMS_SECTIONS, sectionsDuBilan } from '../composants/presentateur/EcranBilan'
import { appelerRpc } from '../lib/api'
import { useFormateur } from '../lib/auth'
import { useCanalProjection, type MessageProjection } from '../lib/canalProjection'
import { estErreurReseau, messageErreur } from '../lib/erreurs'
import { exporterSession } from '../lib/exporter'
import { useSecondesRestantes } from '../lib/horloge'
import { estCommandeDepassee, etapeDe, piloter, type CommandePilotage } from '../lib/pilotage'
import { changerModeProjection, useModeProjection } from '../lib/projection'
import { useEtatSession, type EtatSession, type ParticipantListe, type TypeQuestion } from '../lib/session'
import { supabase } from '../lib/supabase'

// RÉGIE : l'écran du formateur, sur son ordinateur (jamais projeté).
//
// Une seule session, deux vues :
//   - la régie (ici) : état de la session, commandes, modération, aperçu de ce que voit la salle ;
//   - la projection (/presenter/:sessionId) : ouverte par le bouton « Ouvrir la projection », à placer sur le projecteur.
// L'état vient TOUJOURS du serveur (etat_session + temps réel), comme pour la projection et les téléphones.
// Chaque commande passe par piloter_session avec l'étape vue à l'écran : un double clic, la télécommande
// ou une deuxième régie en retard ne font jamais sauter une question (voir src/lib/pilotage.ts).
// Les seuls réglages partagés localement avec la projection sont d'affichage : écran noir, page du mur, section du bilan.

export default function Regie() {
  const { sessionId = '' } = useParams()
  const formateur = useFormateur()
  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Accès refusé</h1>
        <p className="text-lg">Ce compte n'est pas encore autorisé comme formateur.</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
      </MiseEnPageParticipant>
    )
  }
  return <RegieConnectee sessionId={sessionId} />
}

// --- Petites aides ------------------------------------------------------------------------------

const NOMS_TYPES: Record<TypeQuestion, string> = {
  qcm: 'QCM',
  qcm_multiple: 'QCM à plusieurs réponses',
  sondage: 'Sondage',
  sondage_multiple: 'Sondage à plusieurs choix',
  nuage: 'Nuage de mots',
  ouverte: 'Question ouverte',
  echelle: 'Échelle',
  atelier: 'Atelier',
}

interface LigneDeroule {
  id: string
  ordre: number
  type: TypeQuestion
  enonce: string
  ouverte_le: string | null
  fermee_le: string | null
}

interface Action {
  libelle: string
  faire: () => void
  variante?: 'principal' | 'secondaire'
  /** Touche « suivant » de la télécommande : demande une deuxième pression avant d'agir. */
  confirmerTouche?: string
}

function libelleEtat(etat: EtatSession): string {
  const q = etat.question
  switch (etat.etat) {
    case 'attente':
      return 'Accueil : la salle rejoint le quiz'
    case 'question':
      return q?.type === 'atelier' ? `Atelier en cours (${q.ordre} sur ${etat.nb_questions})` : `Question ${q?.ordre} sur ${etat.nb_questions} en cours`
    case 'resultats':
      return etat.competition?.affichage === 'classement'
        ? `Classement projeté (après la question ${q?.ordre})`
        : `Résultats de la question ${q?.ordre} sur ${etat.nb_questions}`
    case 'bilan':
      return 'Bilan de la salle'
    case 'terminee':
      return 'Session terminée'
  }
}

const NOM_FENETRE = (id: string) => `revolia-projection-${id}`

// --- La régie -----------------------------------------------------------------------------------

function RegieConnectee({ sessionId }: { sessionId: string }) {
  const { etat, participants, decalage, erreur, connexionPerdue, recharger } = useEtatSession(sessionId, { presentateur: true })
  const question = etat?.etat === 'question' ? etat.question : undefined
  const secondes = useSecondesRestantes(question?.fin_reponses_le, decalage)

  const [enCours, setEnCours] = useState(false)
  const [erreurAction, setErreurAction] = useState<string | null>(null)
  const [erreurReseau, setErreurReseau] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [conseil, setConseil] = useState<string | null>(null)
  const enCoursRef = useRef(false) // garde immédiate contre le double clic (avant même le prochain rendu)

  // --- Réglages d'affichage partagés avec la projection (même ordinateur) -------------------------
  const [noir, setNoir] = useState(false)
  const [indiceBilan, setIndiceBilan] = useState<number | null>(null)
  const [mur, setMur] = useState({ pages: 1, page: 0 })
  const [projectionVue, setProjectionVue] = useState(0)
  const [toucheIgnoree, setToucheIgnoree] = useState(0)
  const affichage = useRef({ noir, indiceBilan })
  affichage.current = { noir, indiceBilan }

  const canal = useCanalProjection(sessionId, (m: MessageProjection) => {
    if (m.type === 'demande') canal.envoyer({ type: 'affichage', noir: affichage.current.noir, bilan: affichage.current.indiceBilan })
    else if (m.type === 'mur') setMur({ pages: m.pages, page: m.page })
    else if (m.type === 'noir') setNoir(m.actif)
    else if (m.type === 'projection-active') setProjectionVue(Date.now())
    else if (m.type === 'projection-fermee') setProjectionVue(0)
    else if (m.type === 'touche-ignoree') setToucheIgnoree(Date.now())
  })
  useEffect(() => {
    canal.envoyer({ type: 'affichage', noir, bilan: indiceBilan })
  }, [canal, noir, indiceBilan])
  useEffect(() => {
    const vie = window.setInterval(() => canal.envoyer({ type: 'regie-active' }), 4000)
    canal.envoyer({ type: 'regie-active' })
    return () => window.clearInterval(vie)
  }, [canal])

  // Nouvelle étape : le bilan repart du début, le mur de réponses aussi.
  const etape = etat ? etapeDe(etat) : ''
  useEffect(() => {
    setMur({ pages: 1, page: 0 })
    if (!etat || (etat.etat !== 'bilan' && etat.etat !== 'terminee')) setIndiceBilan(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etape])

  // --- Commandes ------------------------------------------------------------------------------
  const commande = useCallback(
    async (nom: CommandePilotage) => {
      if (!etat || enCoursRef.current) return
      enCoursRef.current = true
      setEnCours(true)
      setErreurAction(null)
      setErreurReseau(false)
      setInfo(null)
      try {
        await piloter(sessionId, nom, etapeDe(etat))
      } catch (e) {
        if (estCommandeDepassee(e)) setInfo("La session avait déjà avancé (double clic ou autre écran) : rien n'a été changé, l'affichage est à jour.")
        else if (estErreurReseau(e)) {
          setErreurReseau(true)
          setErreurAction("La commande n'est pas partie (connexion perdue) : rien n'a changé. Réessaie quand la connexion revient.")
        } else setErreurAction(messageErreur(e))
      } finally {
        enCoursRef.current = false
        setEnCours(false)
        recharger()
      }
    },
    [etat, sessionId, recharger],
  )

  // Retour du réseau : le message d'une commande partie hors ligne n'a plus lieu d'être (l'état affiché vient d'être rechargé).
  useEffect(() => {
    if (!connexionPerdue && erreurReseau) {
      setErreurReseau(false)
      setErreurAction(null)
    }
  }, [connexionPerdue, erreurReseau])

  // Fin du compte à rebours : la question se ferme seule, 1,5 s après zéro (le serveur accepte encore 2 s de retard
  // pour les réponses parties juste avant la fin). La projection fait la même demande : la première passe, l'autre est refusée sans effet.
  const fermetureTentee = useRef<string | null>(null)
  useEffect(() => {
    if (!etat || !question || question.type === 'atelier' || secondes !== 0) return
    const e = etapeDe(etat)
    if (fermetureTentee.current === e) return
    const minuteur = window.setTimeout(() => {
      fermetureTentee.current = e
      piloter(sessionId, 'fermer_question', e)
        .then(recharger)
        .catch((err) => {
          if (estCommandeDepassee(err)) recharger()
          else {
            fermetureTentee.current = null
            setErreurAction(`${messageErreur(err)} La question n'a pas pu se fermer : clique sur « Voir les résultats maintenant ».`)
          }
        })
    }, 1500)
    return () => window.clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, secondes])

  async function revenir(confirmer: boolean) {
    if (!etat?.a_question_precedente) return
    const n = etat.etat === 'question' ? (etat.question?.nb_reponses ?? 0) : 0
    if (confirmer && n > 0) {
      const texte = `${n} personne${n > 1 ? 's ont' : ' a'} déjà répondu à cette question. Revenir en arrière efface ces réponses ; tu pourras la reposer ensuite. Continuer ?`
      if (!window.confirm(texte)) return
    }
    await commande('revenir_question_precedente')
  }

  async function actionFormateur(fonction: string, parametres: Record<string, unknown>) {
    setErreurAction(null)
    try {
      await appelerRpc(fonction, parametres)
    } catch (e) {
      setErreurAction(messageErreur(e))
    } finally {
      recharger()
    }
  }
  async function exclure(p: ParticipantListe) {
    if (!window.confirm(`Exclure « ${p.pseudo} » de la salle ?`)) return
    await actionFormateur('exclure_participant', { p_participant: p.id })
  }

  // --- Bilan : sections (affichage seulement) --------------------------------------------------
  const sections = etat?.bilan ? sectionsDuBilan(etat.bilan) : []
  const derniereSection = Math.max(0, sections.length - 1)
  const indiceEffectif = etat && (etat.etat === 'bilan' || etat.etat === 'terminee') ? Math.min(indiceBilan ?? indiceParDefaut(etat), derniereSection) : 0
  const allerSection = (i: number) => setIndiceBilan(Math.max(0, Math.min(i, derniereSection)))

  // --- Action principale et actions secondaires de l'étape courante -------------------------------
  const actions = etat ? actionsDuMoment() : { principale: null, secondaires: [] as Action[] }
  function actionsDuMoment(): { principale: Action | null; secondaires: Action[] } {
    const e = etat!
    const q = e.question
    const dernier = !q || q.ordre >= e.nb_questions
    const suite: Action = dernier
      ? { libelle: 'Voir le bilan', faire: () => void commande('passer_au_bilan') }
      : { libelle: 'Question suivante', faire: () => void commande('ouvrir_question') }
    const retour: Action[] =
      e.a_question_precedente && (e.etat === 'question' || e.etat === 'resultats')
        ? [{ libelle: '← Question précédente', faire: () => void revenir(true), variante: 'secondaire' }]
        : []
    switch (e.etat) {
      case 'attente':
        return { principale: { libelle: 'Lancer la première question', faire: () => void commande('ouvrir_question') }, secondaires: [] }
      case 'question':
        if (q?.type === 'atelier') {
          return {
            principale: { libelle: "Terminer l'atelier", faire: () => void commande('fermer_question'), confirmerTouche: "Appuie encore pour terminer l'atelier" },
            secondaires: retour,
          }
        }
        return {
          principale: {
            libelle: 'Voir les résultats maintenant',
            faire: () => void commande('fermer_question'),
            confirmerTouche: secondes !== null && secondes > 0 ? 'Appuie encore pour arrêter la question' : undefined,
          },
          secondaires: retour,
        }
      case 'resultats':
        if (e.competition?.affichage === 'classement') {
          return {
            principale: suite,
            secondaires: [{ libelle: 'Revenir aux résultats', faire: () => void commande('masquer_classement'), variante: 'secondaire' }, ...retour],
          }
        }
        if (e.competition) {
          return {
            principale: { libelle: 'Projeter le classement', faire: () => void commande('afficher_classement') },
            secondaires: [{ ...suite, variante: 'secondaire' }, ...retour],
          }
        }
        return { principale: suite, secondaires: retour }
      case 'bilan':
      case 'terminee': {
        const precedent: Action[] =
          indiceEffectif > 0 ? [{ libelle: '← Section précédente', faire: () => allerSection(indiceEffectif - 1), variante: 'secondaire' }] : []
        if (indiceEffectif < derniereSection) {
          const nom = NOMS_SECTIONS[sections[indiceEffectif + 1]]
          return { principale: { libelle: `Suite : ${nom}`, faire: () => allerSection(indiceEffectif + 1) }, secondaires: precedent }
        }
        if (e.etat === 'bilan') {
          return {
            principale: { libelle: 'Terminer le quiz', faire: () => void commande('terminer_session'), confirmerTouche: 'Appuie encore pour terminer le quiz' },
            secondaires: precedent,
          }
        }
        return { principale: null, secondaires: precedent }
      }
    }
  }

  // --- Télécommande de présentation (elle envoie des touches) : active quand la RÉGIE a le focus ---------
  const courant = useRef({ etat, enCours, noir, actions, mur, revenir })
  courant.current = { etat, enCours, noir, actions, mur, revenir }
  const armee = useRef<{ message: string; jusqua: number } | null>(null)
  const dernierGeste = useRef(0)
  useEffect(() => {
    const SUIVANT = ['PageDown', 'ArrowRight', 'ArrowDown', ' ', 'Enter']
    const PRECEDENT = ['PageUp', 'ArrowLeft', 'ArrowUp']
    const ECRAN_NOIR = ['b', 'B', '.']
    function demander(message: string): boolean {
      const maintenant = Date.now()
      if (armee.current?.message === message && maintenant < armee.current.jusqua) {
        armee.current = null
        setConseil(null)
        return true
      }
      armee.current = { message, jusqua: maintenant + 3000 }
      setConseil(message)
      window.setTimeout(() => {
        if (armee.current && Date.now() >= armee.current.jusqua) {
          armee.current = null
          setConseil(null)
        }
      }, 3050)
      return false
    }
    function touche(e: KeyboardEvent) {
      const suivant = SUIVANT.includes(e.key)
      const precedent = PRECEDENT.includes(e.key)
      const ecranNoir = ECRAN_NOIR.includes(e.key)
      const murSuivant = e.key === 'n' || e.key === 'N'
      if (!suivant && !precedent && !ecranNoir && !murSuivant) return
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const cible = e.target instanceof HTMLElement ? e.target : null
      if (cible?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      // Espace / Entrée sur un bouton qui a le focus : le navigateur clique déjà (pas de double déclenchement).
      if ((e.key === ' ' || e.key === 'Enter') && cible?.closest('button, a')) return
      const c = courant.current
      if (!c.etat) return
      e.preventDefault()
      if (ecranNoir) {
        setNoir((n) => !n)
        return
      }
      if (c.noir) {
        setNoir(false) // retire le voile, sans autre action
        dernierGeste.current = Date.now()
        return
      }
      const murPagine = c.mur.pages > 1 && c.etat.etat === 'resultats'
      if (murPagine && (precedent || murSuivant)) {
        canal.envoyer({ type: 'mur-page', sens: precedent ? -1 : 1 })
        return
      }
      if (murSuivant) return
      const maintenant = Date.now()
      if (maintenant - dernierGeste.current < 700 || c.enCours) return
      dernierGeste.current = maintenant

      if (precedent) {
        if (c.etat.etat === 'bilan' || c.etat.etat === 'terminee') {
          c.actions.secondaires.find((a) => a.libelle.startsWith('← Section'))?.faire()
          return
        }
        if (c.etat.a_question_precedente && (c.etat.etat === 'question' || c.etat.etat === 'resultats')) {
          if (c.etat.etat === 'question' && !demander('Appuie encore pour revenir à la question précédente (les réponses à celle-ci seront effacées)')) return
          void c.revenir(false)
        }
        return
      }
      const a = c.actions.principale
      if (!a) return
      if (a.confirmerTouche && !demander(a.confirmerTouche)) return
      a.faire()
    }
    window.addEventListener('keydown', touche)
    return () => window.removeEventListener('keydown', touche)
  }, [canal])

  // --- Rendu ------------------------------------------------------------------------------------
  if (!etat) {
    return (
      <div className="min-h-dvh bg-fond">
        <EnTeteRegie sessionId={sessionId} etat={null} projectionVue={projectionVue} />
        <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-12">
          <p className="text-lg">{erreur ?? 'Un instant…'}</p>
          {erreur && (
            <Link to="/formateur" className="text-lg font-semibold underline">
              Retour à mes quiz
            </Link>
          )}
        </main>
      </div>
    )
  }

  const termine = etat.etat === 'terminee'
  const toucheRecente = Date.now() - toucheIgnoree < 8000

  return (
    <div className="min-h-dvh bg-fond">
      <EnTeteRegie sessionId={sessionId} etat={etat} projectionVue={projectionVue} />

      {connexionPerdue && (
        <p role="status" className="border-b border-trait bg-blanc px-6 py-3 text-lg font-semibold">
          Connexion perdue : on réessaie. Les commandes repartiront dès le retour du réseau ; l'état affiché sera alors remis à jour.
        </p>
      )}
      {toucheRecente && (
        <p role="status" className="border-b border-trait bg-blanc px-6 py-3 text-lg font-semibold">
          Une touche a été pressée sur la projection : elle ne pilote rien. Clique une fois dans cette fenêtre (la régie) pour utiliser ta télécommande.
        </p>
      )}

      <main className="mx-auto grid w-full max-w-[1500px] gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Bloc titre="Projection" aide="Ce que voit la salle, en direct.">
            <ApercuProjection sessionId={sessionId} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <PetitBouton onClick={() => setNoir((n) => !n)} actif={noir}>
                {noir ? "Rallumer l'écran" : 'Écran noir'}
              </PetitBouton>
              <BoutonModeProjection avecCharte={Boolean(etat.charte)} />
              {etat.etat === 'resultats' && mur.pages > 1 && (
                <>
                  <PetitBouton onClick={() => canal.envoyer({ type: 'mur-page', sens: -1 })}>← Réponses précédentes</PetitBouton>
                  <span className="text-base">
                    Mur : page {mur.page + 1} sur {mur.pages}
                  </span>
                  <PetitBouton onClick={() => canal.envoyer({ type: 'mur-page', sens: 1 })}>Réponses suivantes →</PetitBouton>
                </>
              )}
            </div>
          </Bloc>

          <Moderation etat={etat} participants={participants} sessionId={sessionId} onExclure={exclure} onAction={actionFormateur} />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="titre-pilotage" className="rounded-carte border-2 border-bouton bg-blanc p-5">
            <p className="surtitre text-gris">Pilotage</p>
            <h2 id="titre-pilotage" className="text-2xl leading-tight">
              {libelleEtat(etat)}
            </h2>
            <Temps etat={etat} secondes={secondes} />
            {(etat.etat === 'bilan' || termine) && sections.length > 0 && (
              <p className="mt-2 text-base">
                À l'écran : <strong>{NOMS_SECTIONS[sections[indiceEffectif]]}</strong> ({indiceEffectif + 1} sur {sections.length})
              </p>
            )}
            <div className="mt-4 flex flex-col gap-3">
              {actions.principale && (
                <Bouton type="button" onClick={actions.principale.faire} disabled={enCours} aria-keyshortcuts="PageDown ArrowRight">
                  {enCours ? 'Envoi…' : actions.principale.libelle}
                </Bouton>
              )}
              {actions.secondaires.map((a) => (
                <Bouton key={a.libelle} type="button" variante="secondaire" onClick={a.faire} disabled={enCours} className="!min-h-[48px] !text-base">
                  {a.libelle}
                </Bouton>
              ))}
              {termine && <ExportCsv sessionId={sessionId} titre={etat.titre} />}
            </div>
            {conseil && (
              <p role="status" className="mt-3 rounded-champ bg-fond px-3 py-2 text-base font-semibold">
                {conseil}
              </p>
            )}
            {erreurAction && (
              <p role="alert" className="mt-3 rounded-champ border-2 border-bouton px-3 py-2 text-base font-semibold">
                {erreurAction}
              </p>
            )}
            {info && (
              <p role="status" className="mt-3 rounded-champ bg-fond px-3 py-2 text-base">
                {info}
              </p>
            )}
            <p className="mt-4 text-sm text-gris">
              Télécommande ou clavier (régie au premier plan) : → ou Page suivante = action principale ; ← = retour ; B = écran noir.
            </p>
          </section>

          <Presence etat={etat} sessionId={sessionId} nbListe={participants.length} />
          <Deroule etat={etat} sessionId={sessionId} />
        </div>
      </main>
    </div>
  )
}

// --- En-tête : nom du quiz, état, code, accès à la projection ---------------------------------------

function EnTeteRegie({ sessionId, etat, projectionVue }: { sessionId: string; etat: EtatSession | null; projectionVue: number }) {
  const url = `${window.location.origin}/presenter/${sessionId}`
  const fenetre = useRef<Window | null>(null)
  const [bloquee, setBloquee] = useState(false)
  const [ouverte, setOuverte] = useState(false)
  const [copie, setCopie] = useState(false)
  const [maintenant, setMaintenant] = useState(Date.now())
  useEffect(() => {
    const t = window.setInterval(() => {
      setMaintenant(Date.now())
      if (fenetre.current?.closed) {
        fenetre.current = null
        setOuverte(false)
      }
    }, 2000)
    return () => window.clearInterval(t)
  }, [])
  const projectionActive = ouverte || maintenant - projectionVue < 10_000

  function ouvrir() {
    // Ouverture au clic (jamais toute seule) : les navigateurs l'autorisent. Une fenêtre séparée, à glisser sur le projecteur.
    const w = window.open(url, NOM_FENETRE(sessionId), 'popup,width=1280,height=720')
    if (!w) {
      setBloquee(true)
      return
    }
    w.focus()
    fenetre.current = w
    setBloquee(false)
    setOuverte(true)
  }
  async function copier() {
    try {
      await navigator.clipboard.writeText(url)
      setCopie(true)
      window.setTimeout(() => setCopie(false), 2500)
    } catch {
      /* le lien reste affiché : il peut être copié à la main */
    }
  }

  const termine = etat?.etat === 'terminee'
  return (
    <header className="border-b border-trait bg-blanc">
      <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4">
        <LogoMarque variante="vif" className="h-6" />
        <div className="min-w-0 flex-1 basis-64">
          <p className="surtitre text-gris">Régie{termine ? ' · session terminée (consultation)' : ''}</p>
          <h1 className="truncate text-2xl leading-tight" title={etat?.titre}>
            {etat?.titre ?? 'Session'}
          </h1>
        </div>
        {etat && (
          <p className="text-base">
            Code <span className="font-titre text-xl font-extrabold tracking-[0.2em]">{etat.code}</span>
          </p>
        )}
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-gris" role="status">
              {projectionActive ? 'Projection ouverte' : 'Projection fermée'}
            </span>
            <Bouton type="button" onClick={ouvrir} className="!w-auto !min-h-[48px] px-5 !text-base">
              {projectionActive ? 'Afficher la projection' : termine ? 'Voir la projection' : 'Ouvrir la projection'}
            </Bouton>
          </div>
          {ouverte && <p className="text-sm">Déplace cette fenêtre sur le projecteur, puis passe en plein écran (touche F).</p>}
        </div>
        <Link to="/formateur" className="inline-flex min-h-[44px] items-center text-base text-gris underline-offset-4 hover:underline">
          ← Mes quiz
        </Link>
      </div>
      {bloquee && (
        <div role="alert" className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-3 px-6 pb-4 text-base">
          <span className="font-semibold">Le navigateur a bloqué la nouvelle fenêtre.</span>
          <a href={url} target={NOM_FENETRE(sessionId)} className="font-semibold underline">
            Ouvrir la projection avec ce lien
          </a>
          <span className="break-all text-gris">{url}</span>
          <button type="button" onClick={() => void copier()} className="min-h-[44px] rounded-pilule border-2 border-boutonContour px-4 font-semibold">
            {copie ? 'Lien copié' : 'Copier le lien'}
          </button>
        </div>
      )}
    </header>
  )
}

// --- Aperçu fidèle : la vraie page de projection, en miniature (iframe 1920 × 1080 réduite) ------------

function ApercuProjection({ sessionId }: { sessionId: string }) {
  const boite = useRef<HTMLDivElement>(null)
  const [echelle, setEchelle] = useState(0)
  useLayoutEffect(() => {
    const b = boite.current
    if (!b) return
    const mesurer = () => setEchelle(b.clientWidth / 1920)
    mesurer()
    const o = new ResizeObserver(mesurer)
    o.observe(b)
    return () => o.disconnect()
  }, [])
  return (
    <div ref={boite} className="relative aspect-video w-full overflow-hidden rounded-champ border border-trait bg-encre">
      {echelle > 0 && (
        <iframe
          src={`/presenter/${sessionId}?apercu`}
          title="Aperçu de la projection (ce que voit la salle)"
          tabIndex={-1}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
          style={{ width: 1920, height: 1080, transform: `scale(${echelle})` }}
        />
      )}
    </div>
  )
}

// --- Temps et avancement ------------------------------------------------------------------------

function Temps({ etat, secondes }: { etat: EtatSession; secondes: number | null }) {
  const q = etat.question
  if (etat.etat === 'attente') {
    return <p className="mt-2 text-lg">{etat.nb_participants} participant{etat.nb_participants > 1 ? 's' : ''} dans la salle</p>
  }
  if (etat.etat !== 'question' || !q) return null
  if (q.type === 'atelier') {
    const termines = etat.atelier?.ont_termine ?? 0
    return (
      <p className="mt-2 text-lg">
        À son rythme, sans minuterie · <strong>{termines}</strong> sur {etat.nb_participants} {termines > 1 ? 'ont' : 'a'} terminé
      </p>
    )
  }
  const multiples = q.type === 'ouverte' && (q.max_reponses ?? 1) > 1
  return (
    <div className="mt-3 flex items-end justify-between gap-4">
      <p role="timer" aria-label="Secondes restantes" className="font-titre text-5xl font-extrabold leading-none tabular-nums">
        {secondes ?? ''}
        <span className="ml-1 text-lg font-semibold">s</span>
      </p>
      <p className="text-right text-lg">
        <strong>{q.nb_reponses}</strong> / {etat.nb_participants} ont répondu
        {multiples && q.nb_reponses_total !== undefined && <span className="block text-base">{q.nb_reponses_total} réponses en tout</span>}
      </p>
    </div>
  )
}

// --- Présence -----------------------------------------------------------------------------------

function Presence({ etat, sessionId, nbListe }: { etat: EtatSession; sessionId: string; nbListe: number }) {
  const [tables, setTables] = useState<string[] | null>(null)
  useEffect(() => {
    if (!etat.mode_tables) return
    let actif = true
    void supabase
      .from('tables_salle')
      .select('nom')
      .eq('session_id', sessionId)
      .order('ordre')
      .then(({ data }) => actif && setTables(((data ?? []) as { nom: string }[]).map((t) => t.nom)))
    return () => {
      actif = false
    }
  }, [etat.mode_tables, sessionId])
  const n = Math.max(etat.nb_participants, nbListe)
  return (
    <Bloc titre="Présence">
      <p className="text-lg">
        <strong className="font-titre text-3xl font-extrabold tabular-nums">{n}</strong> participant{n > 1 ? 's' : ''} inscrit{n > 1 ? 's' : ''} dans la session
      </p>
      {etat.mode_tables && (
        <p className="mt-2 text-base">
          Mode par table{tables && tables.length > 0 ? ` : ${tables.join(' · ')}` : ''}
        </p>
      )}
      {etat.competition && <p className="mt-2 text-base">Mode compétition activé pour ce quiz.</p>}
    </Bloc>
  )
}

// --- Déroulé ------------------------------------------------------------------------------------

function Deroule({ etat, sessionId }: { etat: EtatSession; sessionId: string }) {
  const [lignes, setLignes] = useState<LigneDeroule[] | null>(null)
  const cle = etapeDe(etat)
  useEffect(() => {
    let actif = true
    void supabase
      .from('questions_session')
      .select('id, ordre, type, enonce, ouverte_le, fermee_le')
      .eq('session_id', sessionId)
      .order('ordre')
      .then(({ data }) => actif && data && setLignes(data as LigneDeroule[]))
    return () => {
      actif = false
    }
  }, [sessionId, cle])
  const courante = etat.question?.ordre ?? 0
  const enDeroule = etat.etat === 'question' || etat.etat === 'resultats' || etat.etat === 'attente'
  const prochaine = enDeroule ? (lignes ?? []).find((l) => l.ordre > courante)?.id : undefined
  return (
    <Bloc titre="Déroulé">
      {!lignes ? (
        <p className="text-base">Un instant…</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {lignes.map((l) => {
            const enCours = enDeroule && etat.etat !== 'attente' && l.ordre === courante
            const etiquette = enCours ? (etat.etat === 'question' ? 'en cours' : 'à l’écran') : l.id === prochaine ? 'ensuite' : l.fermee_le ? 'faite' : ''
            return (
              <li
                key={l.id}
                aria-current={enCours ? 'step' : undefined}
                className={`flex items-baseline gap-3 rounded-champ px-2 py-1.5 text-base ${enCours ? 'bg-selectionDoux font-semibold' : ''}`}
              >
                <span className="w-6 shrink-0 text-right tabular-nums text-gris">{l.ordre}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 [overflow-wrap:anywhere]">{l.enonce.trim() || 'Question en photo'}</span>
                  <span className="block text-sm text-gris">{NOMS_TYPES[l.type]}</span>
                </span>
                {etiquette && <span className="shrink-0 text-sm font-semibold">{etiquette}</span>}
              </li>
            )
          })}
        </ol>
      )}
    </Bloc>
  )
}

// --- Modération (réservée à la régie) --------------------------------------------------------------

function Moderation({
  etat,
  participants,
  sessionId,
  onExclure,
  onAction,
}: {
  etat: EtatSession
  participants: ParticipantListe[]
  sessionId: string
  onExclure: (p: ParticipantListe) => void
  onAction: (fonction: string, parametres: Record<string, unknown>) => void
}) {
  const reponses = etat.etat === 'resultats' && etat.question?.type === 'ouverte' ? etat.resultats?.reponses ?? [] : []
  const atelier = etat.question?.type === 'atelier' && (etat.etat === 'question' || etat.etat === 'resultats')
  return (
    <Bloc titre="Modération" aide="Visible ici seulement, jamais sur la projection.">
      {atelier && (
        <a href={`/presenter/${sessionId}/suivi`} target="_blank" rel="noopener noreferrer" className="mb-4 inline-flex min-h-[44px] items-center text-base font-semibold underline">
          Suivi des participants de l'atelier (nouvel onglet)
        </a>
      )}
      {reponses.length > 0 && (
        <div className="mb-5">
          <h3 className="mb-2 text-lg">Réponses projetées ({reponses.length})</h3>
          <p className="mb-2 text-sm text-gris">♡ met une réponse à l'honneur au bilan. « Masquer » la retire de l'écran.</p>
          <ul className="flex max-h-[24rem] flex-col gap-2 overflow-y-auto pr-1">
            {reponses.map((r) => (
              <li key={r.id} className="flex items-start gap-3 rounded-champ border border-trait px-3 py-2">
                <p className="min-w-0 flex-1 text-base [overflow-wrap:anywhere]">{r.texte}</p>
                <button
                  type="button"
                  onClick={() => onAction('basculer_coup_de_coeur', { p_reponse: r.id })}
                  aria-pressed={r.coup_de_coeur}
                  aria-label={r.coup_de_coeur ? 'Retirer le coup de cœur' : 'Coup de cœur'}
                  className="min-h-[44px] shrink-0 rounded-pilule border-2 border-boutonContour px-3 text-base font-semibold"
                >
                  {r.coup_de_coeur ? '♥' : '♡'}
                </button>
                <button type="button" onClick={() => onAction('masquer_reponse', { p_reponse: r.id })} className="min-h-[44px] shrink-0 px-2 text-base font-semibold underline">
                  Masquer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h3 className="mb-2 text-lg">Participants ({participants.length})</h3>
      {participants.length === 0 ? (
        <p className="text-base">Personne n'est dans la salle pour l'instant.</p>
      ) : (
        <ul className="grid max-h-[18rem] grid-cols-1 gap-x-4 overflow-y-auto sm:grid-cols-2">
          {participants.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 border-b border-trait py-1">
              <span className="min-w-0 truncate text-base">{p.pseudo}</span>
              {etat.etat !== 'terminee' && (
                <button type="button" onClick={() => onExclure(p)} className="min-h-[44px] shrink-0 px-2 text-base font-semibold underline">
                  Exclure<span className="sr-only"> {p.pseudo}</span>
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Bloc>
  )
}

// --- Petits éléments --------------------------------------------------------------------------------

function Bloc({ titre, aide, children }: { titre: string; aide?: string; children: ReactNode }) {
  return (
    <section className="rounded-carte border border-trait bg-blanc p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-xl">{titre}</h2>
        {aide && <p className="text-sm text-gris">{aide}</p>}
      </div>
      {children}
    </section>
  )
}

function PetitBouton({ onClick, actif = false, children }: { onClick: () => void; actif?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif || undefined}
      className={`min-h-[44px] rounded-pilule border-2 px-4 text-base font-semibold transition-colors ${
        actif ? 'border-bouton bg-bouton text-surBouton' : 'border-boutonContour bg-blanc hover:bg-fond'
      }`}
    >
      {children}
    </button>
  )
}

/** Écran clair / foncé : réglage existant, mémorisé sur cet ordinateur, appliqué aussitôt à la projection. */
function BoutonModeProjection({ avecCharte }: { avecCharte: boolean }) {
  const mode = useModeProjection(avecCharte)
  const vers = mode === 'clair' ? 'fonce' : 'clair'
  return (
    <PetitBouton onClick={() => changerModeProjection(vers)}>
      {vers === 'fonce' ? 'Écran foncé' : 'Écran clair'}
    </PetitBouton>
  )
}

function ExportCsv({ sessionId, titre }: { sessionId: string; titre: string }) {
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  async function exporter() {
    setEnCours(true)
    setErreur(null)
    try {
      await exporterSession(sessionId, titre)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setEnCours(false)
    }
  }
  return (
    <>
      <Bouton type="button" variante="secondaire" onClick={() => void exporter()} disabled={enCours} className="!min-h-[48px] !text-base">
        {enCours ? 'Export en cours…' : 'Exporter les résultats (CSV)'}
      </Bouton>
      <Link to="/formateur" className="text-center text-base font-semibold underline">
        Retour à mes quiz
      </Link>
      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}
    </>
  )
}
