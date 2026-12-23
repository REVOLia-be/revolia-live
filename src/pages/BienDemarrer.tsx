import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import EspaceFormateur from '../composants/EspaceFormateur'
import Fenetre from '../composants/Fenetre'
import LienAide from '../composants/LienAide'
import FormulaireProfil from '../composants/FormulaireProfil'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import PanneauLancement from '../composants/edition/PanneauLancement'
import { Avis, BOUTON, BOUTON_LEGER } from '../composants/suivi/Elements'
import FenetreAgenda from '../composants/suivi/FenetreAgenda'
import { afficherAccueil, lireAccueil, NOMBRE_ETAPES, nombreFaites, type Accueil, type EtapeAccueil } from '../lib/accueil'
import { useFormateur } from '../lib/auth'
import type { PageGuide } from '../lib/guide'
import { messageErreur } from '../lib/erreurs'
import { preparerOnglet } from '../lib/nouvelOnglet'
import { creerQuizDemo, creerQuizVide, trouverQuizDemo } from '../lib/quiz'
import { AGENDAS_FORMATEUR } from '../lib/suivi'

// « Bien démarrer » : cinq étapes pour prendre l'outil en main, cochées d'après ce que la personne a vraiment fait.
// Aucun ordre imposé, aucune note. Ce qui mène ailleurs s'ouvre dans un nouvel onglet : cette page reste ouverte. Voir docs/SPEC-ACCUEIL-FORMATEURS.md.

export default function BienDemarrer() {
  const formateur = useFormateur()

  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') return <Navigate to="/formateur" replace /> // « Mes quiz » explique quoi faire
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="accueil" estAdmin={formateur.est_admin}>
      <Etapes formateurId={formateur.id} />
    </EspaceFormateur>
  )
}

function Etapes({ formateurId }: { formateurId: string }) {
  const navigate = useNavigate()
  const [accueil, setAccueil] = useState<Accueil | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [profil, setProfil] = useState(false)
  const [demo, setDemo] = useState<string | null>(null)
  const [premierQuiz, setPremierQuiz] = useState<string | null>(null) // créé depuis cette page : on y retourne, sans en créer un autre
  const [agenda, setAgenda] = useState(false)

  const charger = useCallback(async () => {
    try {
      setAccueil(await lireAccueil())
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])
  useEffect(() => {
    void charger()
    // Retour sur l'onglet (après l'agenda, ou le quiz sur le téléphone) : les étapes faites entre-temps se cochent.
    const auRetour = () => document.visibilityState === 'visible' && void charger()
    document.addEventListener('visibilitychange', auRetour)
    window.addEventListener('focus', auRetour) // fenêtres côte à côte : la page n'a jamais été cachée
    return () => {
      document.removeEventListener('visibilitychange', auRetour)
      window.removeEventListener('focus', auRetour)
    }
  }, [charger])

  async function creerPremierQuiz() {
    const onglet = preparerOnglet()
    try {
      const id = await creerQuizVide(formateurId)
      setPremierQuiz(id)
      if (!onglet.aller(`/formateur/quiz/${id}`)) navigate(`/formateur/quiz/${id}`)
    } catch (e) {
      onglet.fermer()
      throw e
    }
  }

  async function agir(action: () => Promise<void>) {
    setOccupe(true)
    setErreur(null)
    try {
      await action()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  if (!accueil) {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col items-start gap-4">
        <h1 className="text-3xl">Bien démarrer</h1>
        {erreur ? (
          <>
            <Avis erreur>{erreur}</Avis>
            <button type="button" className={BOUTON} onClick={() => void charger()}>
              Réessayer
            </button>
          </>
        ) : (
          <p className="text-lg">Un instant…</p>
        )}
      </main>
    )
  }

  const { etapes, relie } = accueil
  const faites = nombreFaites(etapes)
  const prenom = accueil.nom?.split(' ')[0]

  const lignes: { cle: EtapeAccueil; titre: string; aide: string; action: string; faire?: () => void; vers?: string; bloquee?: boolean; guide?: PageGuide }[] = [
    {
      cle: 'profil',
      titre: 'Vérifier ton profil',
      aide: accueil.nom ? `${accueil.nom}, tel que les participants le verront dans leur rapport.` : 'Ton nom, tel que les participants le verront dans leur rapport.',
      action: etapes.profil ? 'Modifier' : 'Vérifier',
      faire: () => setProfil(true),
    },
    {
      cle: 'essai',
      titre: 'Essayer un quiz',
      guide: 'animer',
      aide: 'Lance le quiz de démonstration, rejoins-le avec ton téléphone et va jusqu’au bilan.',
      action: etapes.essai ? 'Recommencer' : 'Essayer',
      faire: () => void agir(async () => setDemo((await trouverQuizDemo(formateurId)) ?? (await creerQuizDemo(formateurId)))),
    },
    {
      cle: 'quiz',
      titre: 'Créer ton premier quiz',
      guide: 'quiz',
      aide: 'Trois questions sur ton sujet suffisent. Pense à enregistrer.',
      action: etapes.quiz ? 'Voir mes quiz' : premierQuiz ? 'Continuer' : 'Créer',
      vers: etapes.quiz ? '/formateur' : premierQuiz ? `/formateur/quiz/${premierQuiz}` : undefined,
      faire: () => void agir(creerPremierQuiz),
    },
    {
      cle: 'agenda',
      titre: 'Relier ton agenda',
      guide: 'planning',
      aide: !relie && !etapes.agenda
        ? 'Cette étape s’ouvrira quand JF aura préparé ta fiche de formateur. Tu n’as rien à faire.'
        : accueil.agenda_en_attente
          ? 'Adresse créée. L’étape se cochera quand ton agenda l’aura lue.'
          : 'Tes formations REVOLia apparaissent dans Google, Outlook ou Apple.',
      action: etapes.agenda ? 'Voir' : 'Relier',
      faire: () => setAgenda(true),
      bloquee: !relie,
    },
    {
      cle: 'jours',
      titre: 'Indiquer tes jours',
      guide: 'planning',
      aide: relie || etapes.jours ? 'Libres ou réservés à REVOLia, pour qu’on te propose les bonnes dates.' : 'Cette étape s’ouvrira en même temps que l’agenda.',
      action: etapes.jours ? 'Modifier' : 'Choisir',
      vers: '/formateur/planning?vue=jours',
      bloquee: !relie,
    },
  ]
  const suivante = lignes.find((l) => !etapes[l.cle] && !l.bloquee && !(l.cle === 'agenda' && accueil.agenda_en_attente))?.cle

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-3xl [overflow-wrap:anywhere]">{prenom ? `Bienvenue, ${prenom}` : 'Bien démarrer'}</h1>
        <p className="mt-1 text-base text-gris">
          {faites === NOMBRE_ETAPES ? 'Tu as tout parcouru.' : 'Cinq étapes pour prendre REVOLia Live en main. Avance à ton rythme, dans l’ordre que tu veux.'}
        </p>
        <div aria-hidden className="mt-4 h-2 max-w-xs overflow-hidden rounded-pilule bg-filet">
          <div className="h-full rounded-pilule bg-vert transition-[width]" style={{ width: `${(faites / NOMBRE_ETAPES) * 100}%` }} />
        </div>
        <p className="mt-2 text-sm text-gris">
          {faites} étape{faites > 1 ? 's' : ''} sur {NOMBRE_ETAPES}
        </p>
        {faites === NOMBRE_ETAPES && !accueil.masque && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              type="button"
              className={BOUTON}
              disabled={occupe}
              onClick={() =>
                void agir(async () => {
                  await afficherAccueil(false)
                  navigate('/formateur')
                })
              }
            >
              Ne plus afficher
            </button>
            <p className="text-base text-gris">Tu pourras remettre cette page depuis « Préférences ».</p>
          </div>
        )}
      </div>

      {erreur && <Avis erreur>{erreur}</Avis>}

      <ol className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc">
        {lignes.map((l, n) => (
          <li key={l.cle} className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:flex-nowrap sm:px-6 ${l.cle === suivante ? 'bg-selectionDoux' : ''}`}>
            <Pastille faite={etapes[l.cle]}>{n + 1}</Pastille>
            <div className="min-w-0 flex-1 basis-48">
              <h2 className="font-texte text-lg font-semibold leading-snug tracking-normal">{l.titre}</h2>
              <p className="text-base text-gris">{l.aide}</p>
            </div>
            {!l.bloquee && l.guide && <LienAide page={l.guide} sujet={l.titre} className="max-sm:order-last" />}
            {!l.bloquee &&
              (l.vers ? (
                <Link to={l.vers} target="_blank" aria-label={`${l.action} : ${l.titre} (nouvel onglet)`} className={`${l.cle === suivante ? BOUTON : BOUTON_LEGER} max-sm:ml-[3.25rem]`}>
                  {l.action}
                </Link>
              ) : (
                <button type="button" disabled={occupe} aria-label={`${l.action} : ${l.titre}`} onClick={l.faire} className={`${l.cle === suivante ? BOUTON : BOUTON_LEGER} max-sm:ml-[3.25rem]`}>
                  {l.action}
                </button>
              ))}
          </li>
        ))}
      </ol>

      <p className="text-base text-gris">
        Un souci technique ? Écris à Victorien. Pour tout le reste, passe par JF.{' '}
        <Link to="/formateur" target="_blank" className="inline-flex min-h-[44px] items-center font-semibold text-vertFonce underline underline-offset-4">
          Aller à mes quiz
        </Link>
      </p>

      {profil && (
        <FenetreProfil
          accueil={accueil}
          onFermer={() => setProfil(false)}
          onFait={() => {
            setProfil(false)
            void charger()
          }}
        />
      )}
      {demo && (
        <Fenetre titre="Essayer un quiz" onFermer={() => setDemo(null)}>
          <div className="flex flex-col gap-5">
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-base">
              <li>Lance le quiz depuis ton ordinateur.</li>
              <li>Scanne le QR code avec ton téléphone et choisis un pseudo.</li>
              <li>Réponds aux trois questions, puis va jusqu’à « Terminer le quiz ».</li>
            </ol>
            <PanneauLancement quizId={demo} libelle="Lancer l’essai" onNouvelOnglet={() => setDemo(null)} />
          </div>
        </Fenetre>
      )}
      {agenda && (
        <FenetreAgenda
          tu
          acces={AGENDAS_FORMATEUR}
          onFermer={() => {
            setAgenda(false)
            void charger()
          }}
        />
      )}
    </main>
  )
}

function Pastille({ faite, children }: { faite: boolean; children: ReactNode }) {
  return faite ? (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-reussite text-blanc">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      <span className="sr-only">Fait</span>
    </span>
  ) : (
    <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-trait bg-blanc font-semibold">
      {children}
    </span>
  )
}

function FenetreProfil({ accueil, onFermer, onFait }: { accueil: Accueil; onFermer: () => void; onFait: () => void }) {
  return (
    <Fenetre titre="Ton profil" onFermer={onFermer} fermerDehors={false}>
      <FormulaireProfil accueil={accueil} bouton="C’est correct" onFait={onFait} />
    </Fenetre>
  )
}
