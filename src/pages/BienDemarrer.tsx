import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import EspaceFormateur from '../composants/EspaceFormateur'
import Fenetre from '../composants/Fenetre'
import FormulaireProfil from '../composants/FormulaireProfil'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import PanneauLancement from '../composants/edition/PanneauLancement'
import { Avis, BOUTON, BOUTON_LEGER } from '../composants/suivi/Elements'
import FenetreAgenda from '../composants/suivi/FenetreAgenda'
import { afficherAccueil, lireAccueil, NOMBRE_ETAPES, nombreFaites, type Accueil, type EtapeAccueil } from '../lib/accueil'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import { preparerOnglet } from '../lib/nouvelOnglet'
import { AUTRES_EXERCICES, commencerPresentation, DEMONSTRATION, lireMesPresentations, ouvrirDemonstration, type Depart, type MesPresentations } from '../lib/demonstrations'
import { AGENDAS_FORMATEUR } from '../lib/suivi'

// « Bien démarrer » : trois étapes jusqu'à la première session (voir, préparer, répéter), cochées d'après ce que la personne
// a vraiment fait. Le compte (nom, agenda, jours) est à part. Aucun ordre imposé, aucune note. Ce qui mène ailleurs s'ouvre dans un nouvel onglet : cette page reste ouverte. Voir docs/SPEC-ACCUEIL-FORMATEURS.md.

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
  if (formateur.statut === 'non_autorise') return <Navigate to="/formateur" replace /> // « Mes présentations » explique quoi faire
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
  const [presentations, setPresentations] = useState<MesPresentations>({ brouillon: null, prete: null })
  const [fenetre, setFenetre] = useState<'profil' | 'depart' | 'agenda' | 'jourJ' | null>(null)
  const [essai, setEssai] = useState<Essai | null>(null) // présentation à lancer avec son téléphone

  const charger = useCallback(async () => {
    try {
      const [a, p] = await Promise.all([lireAccueil(), lireMesPresentations(formateurId)])
      setAccueil(a)
      setPresentations(p)
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [formateurId])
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

  async function commencer(depart: Depart) {
    const onglet = preparerOnglet()
    try {
      const adresse = await commencerPresentation(formateurId, depart)
      setFenetre(null)
      if (onglet.aller(adresse)) void charger()
      else navigate(adresse)
    } catch (e) {
      onglet.fermer()
      setFenetre(null) // le message d'erreur est sur la page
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

  const { brouillon, prete } = presentations
  const demonstration = (d: typeof DEMONSTRATION, titre: string) => () => void agir(async () => setEssai({ quizId: await ouvrirDemonstration(formateurId, d), titre }))

  const parcours: LigneEtape[] = [
    {
      cle: 'essai',
      titre: 'Voir ce que vit la salle',
      aide: 'Démonstration de cinq minutes : tu projettes, tu réponds avec ton téléphone.',
      action: etapes.essai ? 'Recommencer' : 'Essayer',
      faire: demonstration(DEMONSTRATION, 'Voir ce que vit la salle'),
    },
    {
      cle: 'quiz',
      titre: 'Préparer ta présentation',
      aide: etapes.quiz
        ? 'Ta première présentation est prête.'
        : brouillon
          ? 'Ta présentation est commencée. Donne-lui un titre, puis enregistre.'
          : 'Pars d’un modèle, de tes slides ou d’un document. Trois questions suffisent.',
      action: etapes.quiz ? 'Voir mes présentations' : brouillon ? 'Continuer' : 'Préparer',
      vers: etapes.quiz ? '/formateur' : brouillon ? `/formateur/quiz/${brouillon}` : undefined,
      faire: () => setFenetre('depart'),
    },
    {
      cle: 'repetition',
      titre: 'La répéter une fois',
      aide: etapes.repetition
        ? 'C’est fait. Tu peux recommencer avant chaque nouvelle présentation.'
        : prete
          ? `Lance « ${prete.titre} » et réponds avec ton téléphone, comme le jour même.`
          : 'Cette étape s’ouvrira quand ta présentation aura un titre et des questions.',
      action: etapes.repetition ? 'Recommencer' : 'Répéter',
      faire: () => prete && setEssai({ quizId: prete.id, titre: 'Répéter ta présentation', nom: prete.titre }),
      bloquee: !prete,
    },
  ]
  const compte: LigneEtape[] = [
    {
      cle: 'profil',
      titre: 'Vérifier ton nom',
      aide: accueil.nom ? `${accueil.nom}, tel que les participants le verront dans leur rapport.` : 'Ton nom, tel que les participants le verront dans leur rapport.',
      action: etapes.profil ? 'Modifier' : 'Vérifier',
      faire: () => setFenetre('profil'),
    },
    {
      cle: 'agenda',
      titre: 'Relier ton agenda',
      aide: !relie && !etapes.agenda
        ? 'Cette étape s’ouvrira quand JF aura préparé ta fiche de formateur. Tu n’as rien à faire.'
        : accueil.agenda_en_attente
          ? 'Adresse créée. L’étape se cochera quand ton agenda l’aura lue.'
          : 'Tes formations REVOLia apparaissent dans Google, Outlook ou Apple.',
      action: etapes.agenda ? 'Voir' : 'Relier',
      faire: () => setFenetre('agenda'),
      bloquee: !relie,
    },
    {
      cle: 'jours',
      titre: 'Indiquer tes jours',
      aide: relie || etapes.jours ? 'Libres ou réservés à REVOLia, pour qu’on te propose les bonnes dates.' : 'Cette étape s’ouvrira en même temps que l’agenda.',
      action: etapes.jours ? 'Modifier' : 'Choisir',
      vers: '/formateur/planning?vue=jours',
      bloquee: !relie,
    },
  ]
  const suivante = parcours.find((l) => !etapes[l.cle] && !l.bloquee)?.cle

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8">
      <div>
        <h1 className="text-3xl [overflow-wrap:anywhere]">{prenom ? `Bienvenue, ${prenom}` : 'Bien démarrer'}</h1>
        <p className="mt-2 text-lg">
          {faites === NOMBRE_ETAPES ? 'Tout est prêt pour ta première session.' : 'Trois étapes te mènent à ta première session, en une ou plusieurs fois.'}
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

      <Bloc titre="Ta première session">
        {parcours.map((l, n) => (
          <Ligne key={l.cle} {...l} repere={<Pastille faite={etapes[l.cle]}>{n + 1}</Pastille>} enAvant={l.cle === suivante} occupe={occupe} />
        ))}
      </Bloc>

      <Bloc titre="Ton compte" aide="Quelques minutes, quand tu veux.">
        {compte.map((l) => (
          <Ligne key={l.cle} {...l} repere={<Pastille faite={etapes[l.cle]} />} occupe={occupe} />
        ))}
      </Bloc>

      <Bloc titre="Pour aller plus loin">
        <Ligne
          titre="Varier les exercices"
          aide="Relier, classer, remettre dans l’ordre, estimer : une deuxième démonstration."
          action="Essayer"
          faire={demonstration(AUTRES_EXERCICES, 'Varier les exercices')}
          occupe={occupe}
        />
        <Ligne titre="Le jour de ta session" aide="Cinq points à vérifier dans la salle, avant l’arrivée du groupe." action="Lire" faire={() => setFenetre('jourJ')} occupe={occupe} />
      </Bloc>

      <p className="text-base text-gris">
        Un souci technique ? Écris à Victorien. Pour tout le reste, passe par JF.{' '}
        <Link to="/formateur" target="_blank" className="inline-flex min-h-[44px] items-center font-semibold text-vertFonce underline underline-offset-4">
          Aller à mes présentations
        </Link>
      </p>

      {fenetre === 'profil' && (
        <FenetreProfil
          accueil={accueil}
          onFermer={() => setFenetre(null)}
          onFait={() => {
            setFenetre(null)
            void charger()
          }}
        />
      )}
      {fenetre === 'depart' && <FenetreDepart occupe={occupe} onFermer={() => setFenetre(null)} onChoisir={(d) => void agir(() => commencer(d))} />}
      {fenetre === 'jourJ' && <FenetreJourJ onFermer={() => setFenetre(null)} />}
      {essai && (
        <Fenetre titre={essai.titre} onFermer={() => setEssai(null)}>
          <div className="flex flex-col gap-5">
            {essai.nom && <p className="text-lg font-semibold [overflow-wrap:anywhere]">{essai.nom}</p>}
            <ol className="flex list-decimal flex-col gap-1 pl-5 text-base">
              <li>Lance la présentation depuis ton ordinateur.</li>
              <li>Scanne le QR code avec ton téléphone et choisis un pseudo.</li>
              <li>Réponds aux questions, puis va jusqu’à « Terminer la session ».</li>
            </ol>
            <PanneauLancement quizId={essai.quizId} libelle={essai.nom ? 'Lancer la répétition' : 'Lancer l’essai'} essai onNouvelOnglet={() => setEssai(null)} />
          </div>
        </Fenetre>
      )}
      {fenetre === 'agenda' && (
        <FenetreAgenda
          tu
          acces={AGENDAS_FORMATEUR}
          onFermer={() => {
            setFenetre(null)
            void charger()
          }}
        />
      )}
    </main>
  )
}

interface Essai {
  quizId: string
  titre: string
  /** Répétition : le nom de la présentation du formateur. Absent pour une démonstration. */
  nom?: string
}
interface Action {
  titre: string
  aide: string
  action: string
  faire?: () => void
  /** Adresse ouverte dans un nouvel onglet, à la place de `faire`. */
  vers?: string
  bloquee?: boolean
}
type LigneEtape = Action & { cle: EtapeAccueil }

function Bloc({ titre, aide, children }: { titre: string; aide?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-xl">{titre}</h2>
        {aide && <p className="text-base text-gris">{aide}</p>}
      </div>
      <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc">{children}</ul>
    </section>
  )
}

function Ligne({ titre, aide, action, faire, vers, bloquee = false, repere, enAvant = false, occupe }: Action & { repere?: ReactNode; enAvant?: boolean; occupe: boolean }) {
  const classe = `${enAvant ? BOUTON : BOUTON_LEGER} ${repere ? 'max-sm:ml-[3.25rem]' : ''}`
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:flex-nowrap sm:px-6 ${enAvant ? 'bg-selectionDoux' : ''}`}>
      {repere}
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="font-texte text-lg font-semibold leading-snug tracking-normal">{titre}</h3>
        <p className="text-base text-gris [overflow-wrap:anywhere]">{aide}</p>
      </div>
      {!bloquee &&
        (vers ? (
          <Link to={vers} target="_blank" aria-label={`${action} : ${titre} (nouvel onglet)`} className={classe}>
            {action}
          </Link>
        ) : (
          <button type="button" disabled={occupe} aria-label={`${action} : ${titre}`} onClick={faire} className={classe}>
            {action}
          </button>
        ))}
    </li>
  )
}

const DEPARTS: { depart: Depart; titre: string; aide: string }[] = [
  { depart: 'modele', titre: 'Un modèle à adapter', aide: 'Quatre questions pour ouvrir une formation. Garde-les ou réécris-les.' },
  { depart: 'slides', titre: 'Mes slides', aide: 'Un support créé avec Claude Design, exporté en HTML. Tu ajoutes les questions entre les slides.' },
  { depart: 'document', titre: 'Un document', aide: 'L’IA lit ton PDF ou ton texte et te propose des questions. Tu choisis. C’est gratuit.' },
  { depart: 'vide', titre: 'Une page vide', aide: 'Tu écris tout toi-même.' },
]

function FenetreDepart({ occupe, onFermer, onChoisir }: { occupe: boolean; onFermer: () => void; onChoisir: (d: Depart) => void }) {
  return (
    <Fenetre titre="De quoi pars-tu ?" onFermer={onFermer}>
      <div className="flex flex-col gap-3">
        {DEPARTS.map(({ depart, titre, aide }) => (
          <button
            key={depart}
            type="button"
            disabled={occupe}
            onClick={() => onChoisir(depart)}
            className={`rounded-carte border px-5 py-4 text-left hover:border-vert disabled:opacity-60 ${depart === 'modele' ? 'border-vert bg-selectionDoux' : 'border-trait bg-blanc'}`}
          >
            <span className="flex flex-wrap items-center gap-x-3 text-lg font-semibold">
              {titre}
              {depart === 'modele' && <span className="text-sm font-semibold text-vert">Conseillé pour débuter</span>}
            </span>
            <span className="block text-base text-gris">{aide}</span>
          </button>
        ))}
        <p className="text-base text-gris">L’éditeur s’ouvre dans un nouvel onglet. Donne un titre, puis enregistre.</p>
      </div>
    </Fenetre>
  )
}

const JOUR_J: [string, string][] = [
  ['Le projecteur', 'Branche-le, puis passe la projection en plein écran avec la touche F.'],
  ['Le réseau', 'Ouvre ta présentation sur le wifi de la salle, puis avec ton téléphone.'],
  ['Le code', 'Va au fond de la salle : le QR code et le code doivent rester lisibles.'],
  ['Les commandes', 'Passe une question avec ta souris ou ta télécommande.'],
  ['L’énergie', 'Ordinateur sur secteur, téléphone chargé.'],
]

function FenetreJourJ({ onFermer }: { onFermer: () => void }) {
  return (
    <Fenetre titre="Le jour de ta session" onFermer={onFermer}>
      <ol className="flex list-decimal flex-col gap-3 pl-5 text-base">
        {JOUR_J.map(([titre, texte]) => (
          <li key={titre}>
            <span className="font-semibold">{titre}</span>
            <span className="block text-gris">{texte}</span>
          </li>
        ))}
      </ol>
    </Fenetre>
  )
}

function Pastille({ faite, children }: { faite: boolean; children?: ReactNode }) {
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
