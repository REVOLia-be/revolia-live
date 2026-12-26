import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import AccesRefuse from '../composants/AccesRefuse'
import Bouton from '../composants/Bouton'
import LogoMarque from '../composants/LogoMarque'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { NOMS_SECTIONS } from '../composants/presentateur/EcranBilan'
import CarteIdeesRegie from '../composants/regie/CarteIdeesRegie'
import { appelerRpc } from '../lib/api'
import { useFormateur } from '../lib/auth'
import { useCanalProjection, type MessageProjection } from '../lib/canalProjection'
import { useEcranAllume } from '../lib/ecranAllume'
import { useRetourFin } from '../lib/essai'
import { messageErreur } from '../lib/erreurs'
import SlidesRegie, { LignesSlides } from '../composants/regie/SlidesRegie'
import { useSupport } from '../lib/diapos/fichiers'
import { useDiaporama, type Diaporama } from '../lib/diapos/useDiaporama'
import { useCarteIdees } from '../lib/idees'
import { useMasques } from '../lib/masquage'
import { useTitreOnglet } from '../lib/titreOnglet'
import { exporterSession } from '../lib/exporter'
import { dureeEffective, useSecondesRestantes } from '../lib/horloge'
import PremierVoteRegie from '../composants/PremierVoteRegie'
import HorlogeRonde, { HorlogeAjout } from '../composants/HorlogeRonde'
import { etapeDe } from '../lib/pilotage'
import { DECOMPTE_MS } from '../composants/scene/Scene'
import { usePilotageSession } from '../lib/pilotageSession'
import { changerModeProjection, useModeProjection } from '../lib/projection'
import { DUREE_DISCUSSION, finDiscussion, useEtatSession, type EtatSession, type ParticipantListe, type TypeQuestion } from '../lib/session'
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
  if (formateur.statut === 'non_autorise') return <AccesRefuse email={formateur.email} />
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
  trous: 'Phrases à trous',
  relier: 'Relier',
  classer: 'Classer',
  erreur: "Chasse à l'erreur",
  ordre: "Remettre dans l'ordre",
  estimer: 'Estimer',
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

function libelleEtat(etat: EtatSession): string {
  const q = etat.question
  switch (etat.etat) {
    case 'attente':
      return 'Accueil : la salle rejoint la session'
    case 'question':
      if (q?.phase) return `Question ${q.ordre} sur ${etat.nb_questions} : ${{ vote1: 'premier vote', discussion: 'discussion', vote2: 'deuxième vote' }[q.phase]}`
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
  useTitreOnglet('Régie', etat?.titre)
  useEcranAllume()
  const carte = useCarteIdees(etat)
  const question = etat?.etat === 'question' ? etat.question : undefined
  const secondes = useSecondesRestantes(question?.fin_reponses_le, decalage)

  // --- Réglages d'affichage partagés avec la projection (même ordinateur) -------------------------
  const [noir, setNoir] = useState(false)
  const [indiceBilan, setIndiceBilan] = useState<number | null>(null)
  const [mur, setMur] = useState({ pages: 1, page: 0 })
  const [projectionVue, setProjectionVue] = useState(0)
  // Scène vivante de la projection (même ordinateur) : décompte avant une question, révélation en cours.
  const projection = useRef({ vue: 0, vivante: false, animee: false })
  const affichage = useRef({ noir, indiceBilan })
  affichage.current = { noir, indiceBilan }

  const canal = useCanalProjection(sessionId, (m: MessageProjection) => {
    if (m.type === 'demande') canal.envoyer({ type: 'affichage', noir: affichage.current.noir, bilan: affichage.current.indiceBilan })
    else if (m.type === 'mur') setMur({ pages: m.pages, page: m.page })
    else if (m.type === 'noir') setNoir(m.actif)
    else if (m.type === 'bilan') setIndiceBilan(m.indice)
    else if (m.type === 'diapo') diaporama.recevoir(m)
    else if (m.type === 'qr') setQr(m.actif)
    else if (m.type === 'animation') projection.current.animee = m.enCours
    else if (m.type === 'projection-active') {
      setProjectionVue(Date.now())
      projection.current = { ...projection.current, vue: Date.now(), vivante: m.vivante === true }
    } else if (m.type === 'projection-fermee') {
      setProjectionVue(0)
      projection.current = { vue: 0, vivante: false, animee: false }
    }
  })
  const diaporama = useDiaporama(sessionId, etat, canal)
  const support = useSupport(diaporama.fichier)
  const [qr, setQr] = useState(false)
  useEffect(() => {
    if (!diaporama.diapo) setQr(false)
  }, [diaporama.diapo])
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

  // --- Commandes (partagées avec la projection : src/lib/pilotageSession.ts) -----------------------
  const { actions, enCours, erreurAction, setErreurAction, info, conseil, sections, indiceEffectif, toucheTelecommande, commande, ajouterDuTemps } = usePilotageSession({
    sessionId,
    etat,
    secondes,
    recharger,
    connexionPerdue,
    indiceBilan,
    choisirSectionBilan: setIndiceBilan,
    noir,
    changerNoir: setNoir,
    mur,
    pageMur: (sens) => canal.envoyer({ type: 'mur-page', sens }),
    avantOuverture: async () => {
      if (!projection.current.vivante || Date.now() - projection.current.vue > 10_000) return
      canal.envoyer({ type: 'decompte' })
      await new Promise((ok) => window.setTimeout(ok, DECOMPTE_MS))
    },
    terminerAnimation: () => {
      if (!projection.current.animee || Date.now() - projection.current.vue > 10_000) return false
      projection.current.animee = false
      canal.envoyer({ type: 'passer' })
      return true
    },
    diapos: diaporama,
  })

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

  // --- Télécommande de présentation : active quand la RÉGIE a le focus ------------------------------
  useEffect(() => {
    window.addEventListener('keydown', toucheTelecommande)
    return () => window.removeEventListener('keydown', toucheTelecommande)
  }, [toucheTelecommande])

  // --- Rendu ------------------------------------------------------------------------------------
  if (!etat) {
    return (
      <div className="min-h-dvh bg-fond">
        <EnTeteRegie sessionId={sessionId} etat={null} projectionVue={projectionVue} />
        <main className="mx-auto flex max-w-xl flex-col gap-4 px-6 py-12">
          <p className="text-lg">{erreur ?? 'Un instant…'}</p>
          {erreur && (
            <Link to="/formateur" className="text-lg font-semibold underline">
              Retour à mes présentations
            </Link>
          )}
        </main>
      </div>
    )
  }

  const termine = etat.etat === 'terminee'

  return (
    <div className="min-h-dvh bg-fond">
      <EnTeteRegie sessionId={sessionId} etat={etat} projectionVue={projectionVue} />

      {connexionPerdue && (
        <p role="status" className="border-b border-trait bg-blanc px-6 py-3 text-lg font-semibold">
          Connexion perdue : on réessaie. Les commandes repartiront dès le retour du réseau ; l'état affiché sera alors remis à jour.
        </p>
      )}

      {/* Téléphone et tablette : une seule colonne (les deux blocs s'effacent), et « Pilotage » reste collé en bas de l'écran. */}
      <main className="mx-auto flex w-full max-w-[1500px] flex-col gap-6 px-6 pt-6 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:pb-6">
        <div className="contents min-w-0 flex-col gap-6 lg:flex">
          <Bloc titre="Projection" aide="Ce que voit la salle, en direct.">
            <ApercuProjection sessionId={sessionId} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <PetitBouton onClick={() => setNoir((n) => !n)} actif={noir}>
                {noir ? "Rallumer l'écran" : 'Écran noir'}
              </PetitBouton>
              <BoutonModeProjection avecCharte={Boolean(etat.charte)} />
              {diaporama.diapo && (
                <PetitBouton
                  actif={qr}
                  onClick={() => {
                    setQr(!qr)
                    canal.envoyer({ type: 'qr', actif: !qr })
                  }}
                >
                  {qr ? 'Revenir à la slide' : 'Grand QR code'}
                </PetitBouton>
              )}
              {etat.etat === 'resultats' && mur.pages > 1 && (
                <>
                  <PetitBouton onClick={() => canal.envoyer({ type: 'mur-page', sens: -1 })}>{carte.projetee ? '← Idée précédente' : '← Réponses précédentes'}</PetitBouton>
                  <span className="text-base">
                    {!carte.projetee ? `Mur : page ${mur.page + 1} sur ${mur.pages}` : mur.page === 0 ? 'Carte entière' : `Idée ${mur.page} sur ${mur.pages - 1}`}
                  </span>
                  <PetitBouton onClick={() => canal.envoyer({ type: 'mur-page', sens: 1 })}>{carte.projetee ? 'Idée suivante →' : 'Réponses suivantes →'}</PetitBouton>
                </>
              )}
            </div>
          </Bloc>

          {diaporama.actif && (etat.etat === 'attente' || etat.etat === 'resultats') && (
            <Bloc enTete titre="Notes" aide="Visibles ici seulement, jamais sur la projection.">
              <SlidesRegie diaporama={diaporama} lecture={support.lecture} erreur={support.erreur} nbQuestions={etat.nb_questions} />
            </Bloc>
          )}

          {carte.proposee && !diaporama.position && (
            <Bloc titre="Carte des idées" aide="Facultatif : pour voir d'un coup d'œil ce que dit la salle.">
              <CarteIdeesRegie key={etat.question?.id} carte={carte} nbReponses={etat.resultats?.reponses?.length ?? 0} />
            </Bloc>
          )}

          <Moderation etat={etat} participants={participants} sessionId={sessionId} onExclure={exclure} onAction={actionFormateur} />
        </div>

        <div className="contents min-w-0 flex-col gap-6 lg:flex">
          <section
            aria-labelledby="titre-pilotage"
            className="rounded-carte border-2 border-bouton bg-blanc p-5 max-lg:sticky max-lg:bottom-0 max-lg:z-20 max-lg:order-last max-lg:-mx-6 max-lg:max-h-[70dvh] max-lg:overflow-y-auto max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:px-6 max-lg:pb-[max(1rem,env(safe-area-inset-bottom))] max-lg:pt-3"
          >
            <p className="surtitre text-gris max-lg:hidden">Pilotage</p>
            <h2 id="titre-pilotage" className="text-lg leading-tight lg:text-2xl">
              {diaporama.diapo ? 'Slides' : diaporama.position ? 'Prêts ?' : libelleEtat(etat)}
            </h2>
            <Temps etat={etat} secondes={secondes} decalage={decalage} onAjouter={ajouterDuTemps} occupe={enCours} />
            <PremierVoteRegie etat={etat} />
            <SuiviAtelierEnCours etat={etat} sessionId={sessionId} />
            {(etat.etat === 'bilan' || termine) && sections.length > 0 && (
              <p className="mt-2 text-base">
                À l'écran : <strong>{NOMS_SECTIONS[sections[indiceEffectif]]}</strong> ({indiceEffectif + 1} sur {sections.length})
              </p>
            )}
            <div className="mt-3 flex flex-col gap-3 lg:mt-4">
              {actions.principale && (
                <Bouton type="button" onClick={actions.principale.faire} disabled={enCours} aria-keyshortcuts="PageDown ArrowRight">
                  {enCours ? 'Envoi…' : actions.principale.libelle}
                </Bouton>
              )}
              {actions.secondaires.length > 0 && (
                <div className="flex gap-2 lg:flex-col lg:gap-3">
                  {actions.secondaires.map((a) => (
                    <Bouton key={a.libelle} type="button" variante="secondaire" onClick={a.faire} disabled={enCours} className="!min-h-[48px] !text-base max-lg:!px-2 max-lg:leading-tight">
                      {a.libelle}
                    </Bouton>
                  ))}
                </div>
              )}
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
            <p className="mt-4 text-sm text-gris max-lg:hidden">
              Télécommande ou clavier (dans la régie ou sur la projection, celle qui est au premier plan) : → ou Page suivante = action principale ; ← = retour ; B = écran noir ; + = 30 secondes de plus.
            </p>
          </section>

          <Presence etat={etat} sessionId={sessionId} nbListe={participants.length} />
          <Deroule etat={etat} sessionId={sessionId} diaporama={diaporama} allerQuestion={(n) => void commande({ question: n, ouvre: false })} />
        </div>
      </main>
    </div>
  )
}

// --- En-tête : nom du quiz, état, code, accès à la projection ---------------------------------------

function EnTeteRegie({ sessionId, etat, projectionVue }: { sessionId: string; etat: EtatSession | null; projectionVue: number }) {
  const { suffixe } = useRetourFin()
  const url = `${window.location.origin}/presenter/${sessionId}${suffixe}`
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
      <div className="mx-auto flex w-full max-w-[1500px] flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4 max-sm:justify-between max-sm:gap-y-0 max-sm:py-2">
        <LogoMarque variante="vif" className="h-6 max-sm:hidden" />
        <div className="min-w-0 flex-1 basis-64 max-sm:basis-full">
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
        {/* Sur un téléphone : pas de fenêtre à glisser sur un projecteur, et l'état d'une projection ouverte sur l'ordinateur n'y est pas connu. */}
        <div className="flex flex-col items-end gap-1 max-sm:hidden">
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
          ← Mes présentations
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

function Temps({ etat, secondes, decalage, onAjouter, occupe }: { etat: EtatSession; secondes: number | null; decalage: number; onAjouter: (() => void) | null; occupe: boolean }) {
  const q = etat.question
  const secondesDiscussion = useSecondesRestantes(etat.etat === 'question' ? finDiscussion(q) : null, decalage)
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
  if (q.phase === 'discussion') {
    return (
      <div className="mt-3 flex items-center justify-between gap-4">
        <HorlogeRonde secondes={secondesDiscussion || null} duree={DUREE_DISCUSSION} taille="76px" />
        <p className="text-base">{secondesDiscussion ? 'Repère de 2 minutes : relance le vote quand tu veux.' : 'Les 2 minutes sont passées : relance le vote quand la salle est prête.'}</p>
      </div>
    )
  }
  const multiples = q.type === 'ouverte' && (q.max_reponses ?? 1) > 1
  return (
    <div className="mt-3 flex items-center justify-between gap-4">
      <HorlogeAjout onAjouter={onAjouter} occupe={occupe} key={`${q.id}${q.phase ?? ''}`} secondes={secondes} duree={dureeEffective(q)} taille="76px" />
      <p className="text-right text-lg">
        <strong>{q.nb_reponses}</strong> / {etat.nb_participants} ont répondu
        {multiples && q.nb_reponses_total !== undefined && <span className="block text-base">{q.nb_reponses_total} réponse{q.nb_reponses_total > 1 ? 's' : ''} en tout</span>}
      </p>
    </div>
  )
}

// Atelier en cours : les demandes d'aide se voient ici, sans ouvrir le suivi.
function SuiviAtelierEnCours({ etat, sessionId }: { etat: EtatSession; sessionId: string }) {
  if (etat.etat !== 'question' || etat.question?.type !== 'atelier') return null
  const n = etat.atelier?.nb_bloques ?? 0
  return (
    <div className="mt-3 flex flex-col gap-2">
      <p role="status" className={n > 0 ? 'rounded-champ bg-soleil px-3 py-2 text-lg font-bold text-encre' : 'text-base'}>
        {n === 0 ? "Personne n'a demandé d'aide." : n === 1 ? '1 personne a besoin de toi' : `${n} personnes ont besoin de toi`}
      </p>
      <a
        href={`/presenter/${sessionId}/suivi`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-[48px] items-center justify-center rounded-pilule border-2 border-boutonContour bg-blanc px-4 text-base font-semibold"
      >
        Suivre les participants<span className="sr-only"> (nouvel onglet)</span>
      </a>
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
      {etat.competition && <p className="mt-2 text-base">Mode compétition activé pour cette présentation.</p>}
    </Bloc>
  )
}

// --- Déroulé ------------------------------------------------------------------------------------

// Avec un support, les slides y sont mêlées aux questions : un clic va à la slide, ou aux résultats d'une question déjà posée.
function Deroule({ etat, sessionId, diaporama, allerQuestion }: { etat: EtatSession; sessionId: string; diaporama: Diaporama; allerQuestion: (numero: number) => void }) {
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
  // Long déroulé : la ligne en cours reste visible (sans faire bouger la page).
  const liste = useRef<HTMLOListElement>(null)
  const repere = JSON.stringify(diaporama.position?.genre === 'diapo' ? diaporama.position.cle : diaporama.position)
  useEffect(() => {
    const l = liste.current
    const ligne = l?.querySelector<HTMLElement>('[aria-current="step"]')
    if (!l || !ligne) return
    const haut = ligne.getBoundingClientRect().top - l.getBoundingClientRect().top
    if (haut < 0 || haut > l.clientHeight - 80) l.scrollTop += haut - l.clientHeight / 3
  }, [repere, lignes, cle])
  const courante = etat.question?.ordre ?? 0
  const libre = etat.etat === 'attente' || etat.etat === 'resultats'
  const enDeroule = etat.etat === 'question' || etat.etat === 'resultats' || etat.etat === 'attente'
  const prochaine = enDeroule ? (lignes ?? []).find((l) => l.ordre > courante)?.id : undefined
  return (
    <Bloc titre="Déroulé">
      {!lignes ? (
        <p className="text-base">Un instant…</p>
      ) : (
        <ol ref={liste} className={`flex flex-col gap-1 ${diaporama.actif ? 'relative max-h-[32rem] overflow-y-auto' : ''}`}>
          <LignesSlides diaporama={diaporama} bloc={0} cliquable={libre} />
          {lignes.map((l) => {
            const enCours = !diaporama.position && enDeroule && etat.etat !== 'attente' && l.ordre === courante
            const etiquette = enCours ? (etat.etat === 'question' ? 'en cours' : 'à l’écran') : l.id === prochaine && !diaporama.actif ? 'ensuite' : l.fermee_le ? 'faite' : ''
            const annoncee = diaporama.position?.genre === 'prets' && diaporama.position.avant === l.ordre
            return (
             <Fragment key={l.id}>
              <li
                aria-current={enCours ? 'step' : undefined}
                className={`flex items-baseline gap-3 rounded-champ px-2 py-1.5 text-base ${enCours ? 'bg-selectionDoux font-semibold' : ''}`}
              >
                <span className="w-6 shrink-0 text-right tabular-nums text-gris">{l.ordre}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 [overflow-wrap:anywhere]">{l.enonce.trim() || 'Question en photo'}</span>
                  {diaporama.actif && libre && !enCours && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur()
                        if (l.fermee_le && l.ordre !== courante) allerQuestion(l.ordre)
                        else diaporama.montrer(l.fermee_le ? null : { genre: 'prets', avant: l.ordre })
                      }}
                      className="block min-h-[32px] text-sm font-semibold underline"
                    >
                      {l.fermee_le ? 'Revoir les résultats' : l.type === 'atelier' ? 'Annoncer cet atelier' : 'Annoncer cette question'}
                    </button>
                  )}
                  <span className="block text-sm text-gris">{NOMS_TYPES[l.type]}</span>
                </span>
                {(annoncee || etiquette) && <span className="shrink-0 text-sm font-semibold">{annoncee ? 'annoncée' : etiquette}</span>}
              </li>
              <LignesSlides diaporama={diaporama} bloc={l.ordre} cliquable={libre} />
             </Fragment>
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
  const { masques, basculer } = useMasques(sessionId)
  const reponses = etat.etat === 'resultats' && etat.question?.type === 'ouverte' ? etat.resultats?.reponses ?? [] : []
  const atelier = etat.question?.type === 'atelier' && etat.etat === 'resultats' // pendant l'atelier, le lien est dans Pilotage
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
      {masques.mots.length > 0 && (
        <div className="mb-5">
          <h3 className="mb-2 text-lg">Mots masqués à l'écran ({masques.mots.length})</h3>
          <ul className="flex flex-col">
            {masques.mots.map((mot) => (
              <li key={mot} className="flex items-center justify-between gap-3 border-b border-trait py-1">
                <span className="min-w-0 truncate text-base">{mot}</span>
                <button type="button" onClick={() => basculer('mots', mot, false)} className="min-h-[44px] shrink-0 px-2 text-base font-semibold underline">
                  Réafficher<span className="sr-only"> {mot}</span>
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
              <span className="min-w-0 flex-1 truncate text-base">{p.pseudo}</span>
              {masques.participants.includes(p.id) && (
                <button type="button" onClick={() => basculer('participants', p.id, false)} className="min-h-[44px] shrink-0 px-2 text-base font-semibold underline">
                  Réafficher<span className="sr-only"> le pseudo {p.pseudo} à l'écran</span>
                </button>
              )}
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

/** `enTete` : premier bloc de la page sur téléphone et tablette (les notes, sous les yeux sans défiler). */
function Bloc({ titre, aide, enTete = false, children }: { titre: string; aide?: string; enTete?: boolean; children: ReactNode }) {
  return (
    <section className={`rounded-carte border border-trait bg-blanc p-5 ${enTete ? 'max-lg:order-first' : ''}`}>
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
  const retour = useRetourFin()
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
      <Link
        to={`/formateur/resultats/${sessionId}`}
        className="flex min-h-[56px] items-center justify-center rounded-champ bg-bouton px-6 text-center font-titre text-lg font-extrabold text-surBouton hover:bg-boutonSurvol"
      >
        Voir les résultats
      </Link>
      <Bouton type="button" variante="secondaire" onClick={() => void exporter()} disabled={enCours} className="!min-h-[48px] !text-base">
        {enCours ? 'Export en cours…' : 'Exporter les résultats (CSV)'}
      </Bouton>
      <Link to={retour.adresse} className="text-center text-base font-semibold underline">
        {retour.libelle === 'Mes présentations' ? 'Retour à mes présentations' : retour.libelle}
      </Link>
      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}
    </>
  )
}
