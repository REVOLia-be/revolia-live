import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import AccesRefuse from '../composants/AccesRefuse'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import EspaceFormateur from '../composants/EspaceFormateur'
import { MenuActions } from '../composants/MenuActions'
import ApercuQuestion from '../composants/edition/ApercuQuestion'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import EditeurQuestion from '../composants/edition/EditeurQuestion'
import EditeurAtelier from '../composants/edition/EditeurAtelier'
import ChoixCharte from '../composants/edition/ChoixCharte'
import ChoixOrganisateur from '../composants/edition/ChoixOrganisateur'
import PanneauCode from '../composants/edition/PanneauCode'
import PanneauCelebrations from '../composants/edition/PanneauCelebrations'
import PanneauLancement from '../composants/edition/PanneauLancement'
import PanneauPropositions from '../composants/edition/PanneauPropositions'
import EditeurDiapo, { PlaceDansDeroule } from '../composants/edition/EditeurDiapo'
import ListeDeroule from '../composants/edition/ListeDeroule'
import PanneauSupport from '../composants/edition/PanneauSupport'
import {
  COLONNES_ETAPES,
  LIMITES,
  TYPES_AJOUT,
  type TypeAjout,
  depuisLigne,
  etapeDepuisLigne,
  etapeVersLigne,
  type LigneEtape,
  dupliquerQuestion,
  nouvelleQuestion,
  celebrationsDepuisBase,
  celebrationsVersBase,
  validerQuiz,
  versLigne,
  type LigneQuestion,
  type QuestionEdition,
  type QuizEdition,
} from '../composants/edition/modele'
import { rangerSupports, useSupport } from '../lib/diapos/fichiers'
import { aplatir, deplacerAvant, deplacerDUnCran, idElement, insererApres, recomposer, type Diapo, type Element, type Support } from '../lib/diapos/modele'
import { useFormateur } from '../lib/auth'
import type { VueApercu } from '../lib/apercu'
import { lireDate } from '../lib/horloge'
import { useModeProjection, type ModeProjection } from '../lib/projection'
import { codeErreur, messageErreur } from '../lib/erreurs'
import { dupliquerQuiz, SANS_TITRE } from '../lib/quiz'
import { photosEnregistrees } from '../lib/photos'
import { useGardeSortie } from '../lib/useGardeSortie'
import { useTitreOnglet } from '../lib/titreOnglet'
import { supabase } from '../lib/supabase'

type Onglet = 'questions' | 'apparence' | 'acces'
const ONGLETS: { cle: Onglet; libelle: string }[] = [
  { cle: 'questions', libelle: 'Déroulé' },
  { cle: 'apparence', libelle: 'Apparence' },
  { cle: 'acces', libelle: 'Accès' },
]

const CHAMP =
  'w-full rounded-champ border border-trait bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-gris'

export default function EditionQuiz() {
  const formateur = useFormateur()
  const { id } = useParams()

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
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton type="button" onClick={() => window.location.reload()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  if (!id) return <Navigate to="/formateur" replace />
  return <Editeur quizId={id} moi={formateur.id} estAdmin={formateur.est_admin} />
}

const instantane = (q: QuizEdition) => JSON.stringify(q)

function Editeur({ quizId, moi, estAdmin }: { quizId: string; moi: string; estAdmin: boolean }) {
  const navigate = useNavigate()
  const parametres = new URLSearchParams(useLocation().search)
  const nouvelAtelier = parametres.has('atelier')
  const depart = parametres.get('depart') // « Bien démarrer » : commencer par ses slides ou par un document
  const [quiz, setQuiz] = useState<QuizEdition | null>(null)
  const [reference, setReference] = useState('') // état enregistré, pour détecter les modifications
  const idsEnBase = useRef<Set<string>>(new Set())
  const idsEtapesEnBase = useRef<Set<string>>(new Set())
  const supportEnBase = useRef(false)
  const fichierSupport = useSupport(quiz?.support?.fichier)
  const [chargement, setChargement] = useState<'en_cours' | 'ok' | 'absent' | 'erreur'>('en_cours')
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  const [erreurSauvegarde, setErreurSauvegarde] = useState<string | null>(null)
  const [codeEnBase, setCodeEnBase] = useState('') // code enregistré : celui que le QR code ouvre
  const [erreurCode, setErreurCode] = useState<string | undefined>(undefined)
  const [enregistrement, setEnregistrement] = useState(false)
  const [afficherErreurs, setAfficherErreurs] = useState(false)
  const [typeAjout, setTypeAjout] = useState<TypeAjout>('qcm')
  const [confirmationSuppr, setConfirmationSuppr] = useState<string | null>(null)
  const [auteur, setAuteur] = useState<{ id: string; email: string } | null>(null) // seulement si le quiz n'est pas à moi
  const [copieEnCours, setCopieEnCours] = useState(false)
  const [erreurCopie, setErreurCopie] = useState<string | null>(null)
  const [panneauIA, setPanneauIA] = useState(depart === 'document') // panneau « Proposer des questions »
  const [selection, setSelection] = useState<string | null>(null) // question affichée au centre (l'état de toutes reste dans `quiz`)
  const [infosOuvertes, setInfosOuvertes] = useState(false) // « Informations » (titre, description)
  const [vueMobile, setVueMobile] = useState<'liste' | 'question' | 'apercu'>(depart === 'slides' ? 'liste' : 'question') // téléphone : un seul panneau à la fois
  const [apercuOuvert, setApercuOuvert] = useState(() => window.matchMedia?.('(min-width: 1280px)').matches ?? true)
  const [vueApercu, setVueApercu] = useState<VueApercu>('telephone')
  const modeDefaut = useModeProjection(false)
  const [modeApercu, setModeApercu] = useState<ModeProjection | null>(null) // null = celui de cet ordinateur
  const [lancementOuvert, setLancementOuvert] = useState(false)
  const panneauLancement = useRef<HTMLDivElement>(null)
  const lancementDepuisMenu = useRef(false) // pour rendre le focus au bon bouton à la fermeture
  const modifieLeCharge = useRef<string | null>(null) // date de modification lue à l'ouverture (contrôle avant d'enregistrer)
  const [conflit, setConflit] = useState(false)
  const [envoisPhotos, setEnvoisPhotos] = useState(0) // photos en cours d'envoi : on n'enregistre pas avant la fin
  const [onglet, setOnglet] = useState<Onglet>('questions')

  const charger = useCallback(async () => {
    setChargement('en_cours')
    const { data: q, error } = await supabase
      .from('quiz')
      .select('id, titre, description, code, celebrations, formateur_id, mode_competition, charte_id, logo_organisateur, logo_organisateur_fonce, taille_logo_organisateur, modifie_le')
      .eq('id', quizId)
      .maybeSingle()
    if (error) {
      setErreurChargement(messageErreur(error))
      setChargement('erreur')
      return
    }
    if (!q) {
      setChargement('absent')
      return
    }
    if (q.formateur_id !== moi) {
      // Quiz d'un autre (cas d'un admin) : on retrouve son auteur pour l'afficher.
      const { data: f } = await supabase.from('formateurs').select('id, email').eq('id', q.formateur_id).maybeSingle()
      setAuteur({ id: q.formateur_id, email: f?.email ?? 'un autre formateur' })
    } else {
      setAuteur(null)
    }
    const { data: lignes, error: erreurQ } = await supabase
      .from('questions')
      .select('id, ordre, type, enonce, choix, bonne_reponse, bonnes_reponses, annoncer_nombre, libelle_min, libelle_max, duree_secondes, explication, max_reponses, image_question, images_choix, exercice, deux_tours')
      .eq('quiz_id', quizId)
      .order('ordre')
    if (erreurQ) {
      setErreurChargement(messageErreur(erreurQ))
      setChargement('erreur')
      return
    }
    const lignesQ = (lignes ?? []) as LigneQuestion[]
    // Étapes des ateliers : une seule requête, regroupées par atelier.
    const idsAteliers = lignesQ.filter((l) => l.type === 'atelier').map((l) => l.id)
    const parAtelier = new Map<string, LigneEtape[]>()
    if (idsAteliers.length > 0) {
      const { data: lignesE, error: erreurE } = await supabase
        .from('etapes_atelier')
        .select(COLONNES_ETAPES)
        .in('question_id', idsAteliers)
        .order('ordre')
      if (erreurE) {
        setErreurChargement(messageErreur(erreurE))
        setChargement('erreur')
        return
      }
      for (const e of (lignesE ?? []) as LigneEtape[]) parAtelier.set(e.question_id, [...(parAtelier.get(e.question_id) ?? []), e])
    }
    // Slides : visibles par leur auteur seulement. Une slide dont la question a disparu retrouve sa place.
    const { data: lu, error: erreurS } = await supabase.from('supports').select('nom, fichier, diapos').eq('quiz_id', quizId).maybeSingle()
    if (erreurS) {
      setErreurChargement(messageErreur(erreurS))
      setChargement('erreur')
      return
    }
    supportEnBase.current = Boolean(lu)
    const questionsChargees = lignesQ.map((l) => depuisLigne(l, (parAtelier.get(l.id) ?? []).map(etapeDepuisLigne)))
    const support = lu && { ...(lu as Support), diapos: recomposer(aplatir(questionsChargees, (lu as Support).diapos)).diapos }
    const charge: QuizEdition = {
      titre: q.titre === SANS_TITRE ? '' : q.titre,
      description: q.description ?? '',
      code: (q.code as string | null) ?? '',
      celebrations: celebrationsDepuisBase(q.celebrations),
      modeCompetition: Boolean(q.mode_competition),
      charteId: (q.charte_id as string | null) ?? null,
      logoOrganisateur: (q.logo_organisateur as string | null) ?? null,
      logoOrganisateurFonce: (q.logo_organisateur_fonce as string | null) ?? null,
      tailleLogoOrganisateur: Number(q.taille_logo_organisateur ?? 100),
      questions: questionsChargees,
      support,
    }
    idsEtapesEnBase.current = new Set([...parAtelier.values()].flat().map((e) => e.id))
    idsEnBase.current = new Set(charge.questions.map((x) => x.id))
    modifieLeCharge.current = (q.modifie_le as string | null) ?? null
    setConflit(false)
    // « + Nouvel atelier » (Mes quiz) : le quiz vide s'ouvre avec un atelier à remplir, pas encore enregistré.
    const affiche = nouvelAtelier && charge.questions.length === 0 ? { ...charge, questions: [nouvelleQuestion('atelier')] } : charge
    setQuiz(affiche)
    const ordre = aplatir(affiche.questions, affiche.support?.diapos ?? []).map(idElement)
    setSelection((sel) => (sel && ordre.includes(sel) ? sel : ordre[0] ?? null))
    if (!charge.titre.trim()) setInfosOuvertes(true)
    setCodeEnBase(charge.code)
    setErreurCode(undefined)
    setReference(instantane(charge))
    setChargement('ok')
  }, [quizId, moi, nouvelAtelier])

  useEffect(() => {
    void charger()
  }, [charger])

  const modifie = quiz !== null && instantane(quiz) !== reference
  const validation = useMemo(() => (quiz ? validerQuiz(quiz) : null), [quiz])

  const confirmerSortie = useGardeSortie(modifie)
  useTitreOnglet('Éditeur', quiz ? quiz.titre.trim() || SANS_TITRE : undefined)

  // Fenêtre de lancement ouverte : on l'amène à l'écran (en haut du contenu, sous l'en-tête).
  useEffect(() => {
    if (!lancementOuvert) return
    const p = panneauLancement.current
    p?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    if (lancementDepuisMenu.current) p?.focus({ preventScroll: true })
  }, [lancementOuvert])

  // Code refusé par le serveur (déjà pris) : on montre l'onglet où il se corrige.
  useEffect(() => {
    if (erreurCode) setOnglet('acces')
  }, [erreurCode])

  if (chargement === 'en_cours') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (chargement === 'absent') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Présentation introuvable</h1>
        <p className="text-lg">Cette présentation n'existe plus ou ne t'appartient pas.</p>
        <Bouton type="button" onClick={() => navigate('/formateur')}>
          Retour à mes présentations
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  if (chargement === 'erreur' || !quiz || !validation) {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible d'ouvrir cette présentation</h1>
        <p className="text-lg">{erreurChargement}</p>
        <Bouton type="button" onClick={() => void charger()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }

  const courant = quiz
  const elements = aplatir(courant.questions, courant.support?.diapos ?? [])
  const valid = validation
  const ongletsAvecErreurs: Onglet[] = []
  if (afficherErreurs || erreurCode) {
    if (afficherErreurs && (valid.titre || valid.description || valid.questions.some((q) => Object.values(q ?? {}).some(Boolean))))
      ongletsAvecErreurs.push('questions')
    if (afficherErreurs && valid.celebrations) ongletsAvecErreurs.push('apparence')
    if (erreurCode || (afficherErreurs && valid.code)) ongletsAvecErreurs.push('acces')
  }

  const elementSel = elements.find((e) => idElement(e) === selection) ?? elements[0]
  const idSel = elementSel ? idElement(elementSel) : null
  const numeroDiapo = elementSel?.genre === 'diapo' ? elements.filter((e) => e.genre === 'diapo').indexOf(elementSel) + 1 : 0

  function changer(partiel: Partial<QuizEdition>) {
    setQuiz({ ...courant, ...partiel })
  }
  function changerQuestion(i: number, q: QuestionEdition) {
    changer({ questions: courant.questions.map((x, j) => (j === i ? q : x)) })
  }
  // Modification faite à partir de l'état le plus récent (les envois de photos se terminent après coup).
  function majQuestionParId(id: string, f: (q: QuestionEdition) => QuestionEdition) {
    setQuiz((prec) => (prec ? { ...prec, questions: prec.questions.map((x) => (x.id === id ? f(x) : x)) } : prec))
  }
  /** Nouveau déroulé : l'ordre des questions et la place des slides sont recalculés ensemble. */
  function appliquer(liste: Element<QuestionEdition>[]) {
    const r = recomposer(liste)
    changer({ questions: r.questions, support: courant.support && { ...courant.support, diapos: r.diapos } })
  }
  function changerDiapo(d: Diapo) {
    const support = courant.support
    if (support) changer({ support: { ...support, diapos: support.diapos.map((x) => (x.cle === d.cle ? d : x)) } })
  }
  /** Avec des slides, on ajoute après l'élément choisi ; sans slide, à la fin. */
  function inserer(questions: QuestionEdition[]) {
    appliquer(insererApres(elements, questions, courant.support ? idSel : null))
  }
  function deplacer(i: number, delta: -1 | 1) {
    appliquer(deplacerDUnCran(elements, courant.questions[i].id, delta))
  }
  function dupliquer(i: number) {
    const copie = dupliquerQuestion(courant.questions[i])
    appliquer(insererApres(elements, [copie], courant.questions[i].id))
    setSelection(copie.id)
  }
  function supprimer(i: number) {
    const place = elements.findIndex((e) => idElement(e) === courant.questions[i].id)
    const reste = elements.filter((_, j) => j !== place)
    appliquer(reste)
    setConfirmationSuppr(null)
    const suivant = reste[Math.min(place, reste.length - 1)]
    setSelection(suivant ? idElement(suivant) : null)
  }
  function ajouter(nouvelle: QuestionEdition) {
    inserer([nouvelle])
    setSelection(nouvelle.id)
    setVueMobile('question')
  }
  function ouvrirLancement(depuisMenu: boolean) {
    lancementDepuisMenu.current = depuisMenu
    setLancementOuvert(true)
  }
  function fermerLancement() {
    setLancementOuvert(false)
    const cible = lancementDepuisMenu.current
      ? document.querySelector<HTMLButtonElement>('button[aria-label="Actions de la présentation"]')
      : document.getElementById('bouton-lancer')
    window.setTimeout(() => cible?.focus(), 0)
  }
  function choisir(id: string) {
    setSelection(id)
    setConfirmationSuppr(null)
    setVueMobile('question')
  }

  async function enregistrer(forcer = false) {
    setAfficherErreurs(true)
    setErreurSauvegarde(null)
    setErreurCode(undefined)
    if (!valid.ok) {
      setErreurSauvegarde('Quelques points sont à corriger avant d\'enregistrer. Les onglets concernés sont marqués « à corriger ».')
      // On ouvre le premier onglet qui contient une erreur.
      const premier: Onglet | undefined =
        valid.titre || valid.description || valid.questions.some((q) => Object.values(q ?? {}).some(Boolean))
          ? 'questions'
          : valid.celebrations
            ? 'apparence'
            : valid.code
              ? 'acces'
              : undefined
      if (premier) setOnglet(premier)
      if (valid.titre || valid.description) setInfosOuvertes(true)
      const fautive = valid.questions.findIndex((q) => Object.values(q ?? {}).some(Boolean))
      if (fautive >= 0) setSelection(courant.questions[fautive].id)
      return
    }
    setEnregistrement(true)
    setConflit(false)
    const aEnregistrer = courant
    try {
      // Le quiz a-t-il été modifié ailleurs (par exemple via Claude) depuis son ouverture ? On ne l'écrase pas sans le dire.
      if (!forcer) {
        const { data: actuel, error: e0 } = await supabase.from('quiz').select('modifie_le').eq('id', quizId).maybeSingle()
        if (e0) throw e0
        const enBase = (actuel?.modifie_le as string | null | undefined) ?? null
        if (enBase && modifieLeCharge.current && lireDate(enBase) !== lireDate(modifieLeCharge.current)) {
          setConflit(true)
          return
        }
      }
      const { error: e1 } = await supabase
        .from('quiz')
        .update({
          titre: aEnregistrer.titre.trim() || SANS_TITRE,
          description: aEnregistrer.description.trim() || null,
          ...(aEnregistrer.code ? { code: aEnregistrer.code } : {}),
          celebrations: celebrationsVersBase(aEnregistrer.celebrations),
          mode_competition: aEnregistrer.modeCompetition,
          charte_id: aEnregistrer.charteId,
          logo_organisateur: aEnregistrer.logoOrganisateur,
          logo_organisateur_fonce: aEnregistrer.logoOrganisateur ? aEnregistrer.logoOrganisateurFonce : null,
          taille_logo_organisateur: aEnregistrer.tailleLogoOrganisateur,
          modifie_le: new Date().toISOString(),
        })
        .eq('id', quizId)
      if (e1) {
        if (codeErreur(e1) === '23505' || /code/i.test(e1.message ?? '')) {
          // Code déjà pris par un autre quiz : message de la base s'il est lisible, sinon celui de la spécification.
          const msg = (e1.message ?? '').trim()
          setErreurCode(msg && !/duplicate|violates|unique/i.test(msg) ? msg : 'Ce code est déjà utilisé par une autre présentation. Choisis-en un autre.')
          setErreurSauvegarde('Le code choisi n\'est pas disponible. Change-le (bloc « Code permanent »), puis enregistre à nouveau.')
          return
        }
        throw e1
      }
      setCodeEnBase(aEnregistrer.code || codeEnBase)

      // Questions retirées : supprimées d'abord, pour libérer leur numéro d'ordre
      // (la contrainte d'unicité ne vérifie qu'à la fin de chaque requête).
      const gardees = new Set(aEnregistrer.questions.map((q) => q.id))
      const retirees = [...idsEnBase.current].filter((x) => !gardees.has(x))
      if (retirees.length > 0) {
        const { error: e2 } = await supabase.from('questions').delete().in('id', retirees)
        if (e2) throw e2
        retirees.forEach((x) => idsEnBase.current.delete(x))
      }

      // Toutes les questions en une seule requête : les réordonnancements passent.
      if (aEnregistrer.questions.length > 0) {
        const { error: e3 } = await supabase
          .from('questions')
          .upsert(
            aEnregistrer.questions.map((q, i) => versLigne(q, quizId, i + 1)),
            { onConflict: 'id' },
          )
        if (e3) throw e3
        aEnregistrer.questions.forEach((q) => idsEnBase.current.add(q.id))
      }

      // Étapes des ateliers : les retirées d'abord (elles libèrent leur numéro d'ordre), puis toutes les autres en une requête.
      const etapesGardees = new Set(aEnregistrer.questions.flatMap((q) => q.etapes.map((e) => e.id)))
      const etapesRetirees = [...idsEtapesEnBase.current].filter((x) => !etapesGardees.has(x))
      if (etapesRetirees.length > 0) {
        const { error: e5 } = await supabase.from('etapes_atelier').delete().in('id', etapesRetirees)
        if (e5) throw e5
        etapesRetirees.forEach((x) => idsEtapesEnBase.current.delete(x))
      }
      const lignesEtapes = aEnregistrer.questions.flatMap((q) =>
        q.type === 'atelier' ? q.etapes.map((e, k) => etapeVersLigne(e, q.id, k + 1)) : [],
      )
      if (lignesEtapes.length > 0) {
        const { error: e6 } = await supabase.from('etapes_atelier').upsert(lignesEtapes, { onConflict: 'id' })
        if (e6) throw e6
        lignesEtapes.forEach((l) => idsEtapesEnBase.current.add(l.id))
      }

      // Slides, après les questions : leur place renvoie aux questions enregistrées juste avant.
      if (aEnregistrer.support) {
        const { nom, fichier, diapos } = aEnregistrer.support
        const { error: e7 } = await supabase.from('supports').upsert({ quiz_id: quizId, nom, fichier, diapos, modifie_le: new Date().toISOString() }, { onConflict: 'quiz_id' })
        if (e7) throw e7
      } else if (supportEnBase.current) {
        const { error: e7 } = await supabase.from('supports').delete().eq('quiz_id', quizId)
        if (e7) throw e7
      }
      if (aEnregistrer.support || supportEnBase.current) void rangerSupports()
      supportEnBase.current = aEnregistrer.support !== null

      photosEnregistrees(aEnregistrer.questions.flatMap((q) => [q.image, ...(q.imagesChoix ?? [])]))
      // Nouvelle référence pour le prochain contrôle : la date posée par la base à l'instant.
      const { data: apres } = await supabase.from('quiz').select('modifie_le').eq('id', quizId).maybeSingle()
      modifieLeCharge.current = (apres?.modifie_le as string | null | undefined) ?? modifieLeCharge.current
      setReference(instantane(aEnregistrer))
      setAfficherErreurs(false)
    } catch (e) {
      setErreurSauvegarde(`${messageErreur(e)} Tes modifications sont toujours à l'écran : réessaie d'enregistrer.`)
    } finally {
      setEnregistrement(false)
    }
  }

  async function dupliquerChezMoi() {
    setCopieEnCours(true)
    setErreurCopie(null)
    try {
      const nouveauId = await dupliquerQuiz(quizId, moi)
      navigate(`/formateur/quiz/${nouveauId}`)
    } catch (e) {
      setErreurCopie(messageErreur(e))
      setCopieEnCours(false)
    }
  }

  function rechargerVersionAJour() {
    if (modifie && !window.confirm('Recharger la présentation telle qu\'elle est enregistrée maintenant ? Tes modifications non enregistrées seront perdues.')) return
    setErreurSauvegarde(null)
    setAfficherErreurs(false)
    void charger()
  }

  const nb = courant.questions.length
  const nbVisibles = courant.support?.diapos.filter((d) => !d.masquee).length ?? 0
  const peutLancer = !modifie && nb + nbVisibles > 0
  let raison: string | undefined
  if (modifie) raison = 'Enregistre tes modifications pour pouvoir lancer la présentation.'
  else if (nb + nbVisibles === 0) raison = 'Ajoute au moins une question ou des slides pour pouvoir lancer la présentation.'

  const indexSel = Math.max(0, courant.questions.findIndex((q) => q.id === selection))
  const diapoSel = elementSel?.genre === 'diapo' ? elementSel.diapo : null
  const questionSel = nb > 0 && !diapoSel ? courant.questions[indexSel] : null
  const modeEffectif = modeApercu ?? (courant.charteId ? 'clair' : modeDefaut)
  const titreAffiche = courant.titre.trim() || SANS_TITRE
  const enErreur = (i: number) => afficherErreurs && Object.values(valid.questions[i] ?? {}).some(Boolean)
  const boutonEnregistrer = (
    <Bouton
      type="button"
      className="!w-auto min-h-[48px] px-6 !text-base"
      onClick={() => void enregistrer()}
      disabled={enregistrement || !modifie || envoisPhotos > 0}
    >
      {enregistrement ? 'Enregistrement…' : envoisPhotos > 0 ? 'Envoi en cours…' : 'Enregistrer'}
    </Bouton>
  )
  const statut = (
    <p role="status" className="flex items-center gap-2 text-sm font-semibold">
      {enregistrement ? (
        'Enregistrement…'
      ) : erreurSauvegarde || conflit ? (
        <>
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-vert" />
          Pas encore enregistré
        </>
      ) : modifie ? (
        <>
          <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-vert" />
          Modifications non enregistrées
        </>
      ) : (
        <span className="text-gris">Tout est enregistré</span>
      )}
    </p>
  )

  // --- Aperçu (colonne de droite sur grand écran, panneau à la demande sinon) ---------------------------------
  const apercu = questionSel ? (
    <section aria-labelledby="t-apercu" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="t-apercu" className="text-xl">
          Aperçu
        </h2>
        <button
          type="button"
          onClick={() => setApercuOuvert(false)}
          className="hidden min-h-[44px] rounded-champ px-3 text-sm font-semibold text-gris hover:text-vertFonce lg:inline-flex lg:items-center"
        >
          Masquer
        </button>
      </div>
      <Segments
        libelle="Écran de l'aperçu"
        valeur={vueApercu}
        options={[
          { valeur: 'telephone', libelle: 'Téléphone' },
          { valeur: 'projection', libelle: 'Projection' },
        ]}
        onChange={setVueApercu}
      />
      {vueApercu === 'projection' && (
        <Segments
          libelle="Écran projeté"
          valeur={modeEffectif}
          options={[
            { valeur: 'clair', libelle: 'Clair' },
            { valeur: 'fonce', libelle: 'Foncé' },
          ]}
          onChange={setModeApercu}
        />
      )}
      <ApercuQuestion
        vue={vueApercu}
        mode={modeEffectif}
        quiz={courant}
        question={questionSel}
        numero={indexSel + 1}
        largeurMax={vueApercu === 'telephone' ? 300 : undefined}
      />
      <p className="text-sm text-gris">
        {questionSel.type === 'atelier' ? 'Première étape de l\'atelier' : 'Avant réponse, comme la salle le voit'}. Le temps ne s'écoule pas et rien n'est envoyé.
      </p>
    </section>
  ) : null

  return (
    <EspaceFormateur rubrique={auteur ? 'admin' : 'quiz'} estAdmin={estAdmin} avantDeconnexion={confirmerSortie} pleineLargeur>
      {/* En-tête : fixe sur ordinateur (Enregistrer toujours à portée). Sur téléphone, Enregistrer est dans la barre du bas. */}
      <header className="border-b border-trait bg-blanc px-4 pb-0 pt-2 sm:px-8 sm:pt-4 lg:sticky lg:top-0 lg:z-20">
        <div className="flex items-center justify-between gap-3">
          <nav aria-label="Fil d'Ariane" className="flex min-w-0 items-center gap-2 text-sm text-gris">
            <Link to={auteur ? '/admin' : '/formateur'} className="inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap font-semibold underline-offset-4 hover:text-vertFonce hover:underline sm:min-h-[32px]">
              {auteur ? '← Administration' : '← Mes présentations'}
            </Link>
            {/* Téléphone : le titre complet est juste en dessous, inutile de le répéter tronqué. */}
            <span aria-hidden className="hidden sm:inline">
              /
            </span>
            <span className="hidden min-w-0 truncate sm:inline" aria-current="page">
              {titreAffiche}
            </span>
          </nav>
          {/* Téléphone : « Lancer » passe dans ce menu pour laisser la place à la question. Ouvrir le menu ne lance rien. */}
          <MenuActions
            className="sm:hidden"
            libelleBouton="Actions de la présentation"
            texte="Actions"
            disabled={false}
            actions={[{ libelle: auteur ? 'Dupliquer pour animer…' : 'Lancer la présentation…', onChoisir: () => ouvrirLancement(true) }]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:mt-1 lg:flex-nowrap">
          <h1 className="min-w-0 flex-1 basis-full break-words text-xl leading-tight sm:basis-auto sm:text-3xl">{titreAffiche}</h1>
          <div className="hidden shrink-0 lg:block">{statut}</div>
          <Bouton
            id="bouton-lancer"
            type="button"
            variante="secondaire"
            className="hidden !w-auto min-h-[48px] px-5 !text-base sm:inline-block"
            aria-expanded={lancementOuvert}
            aria-controls="panneau-lancement"
            onClick={() => (lancementOuvert ? fermerLancement() : ouvrirLancement(false))}
          >
            {auteur ? 'Dupliquer pour animer' : 'Lancer'}
          </Bouton>
          <div className="hidden shrink-0 lg:block">{boutonEnregistrer}</div>
        </div>
        {auteur && <p className="mt-1 text-sm font-semibold">Présentation de {auteur.email}. Tu la modifies en tant qu'administrateur.</p>}

        <div
          role="tablist"
          aria-label="Parties de la présentation"
          className="mt-1 flex gap-1 overflow-x-auto sm:mt-3"
          onKeyDown={(e) => {
            const i = ONGLETS.findIndex((o) => o.cle === onglet)
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
            if (!d) return
            e.preventDefault()
            const suivant = ONGLETS[(i + d + ONGLETS.length) % ONGLETS.length].cle
            setOnglet(suivant)
            document.getElementById(`onglet-${suivant}`)?.focus()
          }}
        >
          {ONGLETS.map((o) => (
            <button
              key={o.cle}
              id={`onglet-${o.cle}`}
              type="button"
              role="tab"
              aria-selected={onglet === o.cle}
              aria-controls={`panneau-${o.cle}`}
              tabIndex={onglet === o.cle ? 0 : -1}
              onClick={() => setOnglet(o.cle)}
              className={`-mb-px flex min-h-[48px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-b-[3px] px-1 font-titre text-base font-extrabold transition-colors sm:flex-none sm:gap-2 sm:px-4 sm:text-lg ${
                onglet === o.cle ? 'border-vert text-vertFonce' : 'border-transparent text-gris hover:text-vertFonce'
              }`}
            >
              {o.libelle}
              {o.cle === 'questions' && <span className="text-sm font-semibold text-gris sm:text-base">{elements.length}</span>}
              {ongletsAvecErreurs.includes(o.cle) && (
                <>
                  {/* Téléphone : un point (le libellé reste lu par les lecteurs d'écran) ; ordinateur : la pastille. */}
                  <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-vert sm:hidden" />
                  <span className="sr-only rounded-pilule bg-selectionDoux px-2 py-0.5 text-xs font-semibold text-vertFonce sm:not-sr-only">à corriger</span>
                </>
              )}
            </button>
          ))}
        </div>
      </header>

      <div className="flex flex-col gap-3 px-4 pb-32 pt-3 sm:gap-5 sm:px-8 sm:pt-5 lg:pb-10">
        {lancementOuvert && (
          <div id="panneau-lancement" ref={panneauLancement} tabIndex={-1} className="scroll-mt-20 outline-none lg:scroll-mt-48">
            {auteur ? (
              <Carte className="flex flex-col gap-3">
                <h2 className="text-2xl">Animer cette présentation</h2>
                <p className="text-base">
                  Cette présentation appartient à {auteur.email} : tu ne peux pas la lancer directement. Duplique-la dans tes présentations, puis lance ta copie.
                </p>
                {erreurCopie && (
                  <p role="alert" className="text-base font-semibold">
                    {erreurCopie}
                  </p>
                )}
                <Bouton type="button" className="sm:w-auto" onClick={dupliquerChezMoi} disabled={copieEnCours || modifie}>
                  {copieEnCours ? 'Copie en cours…' : 'Dupliquer dans mes présentations'}
                </Bouton>
                {modifie && <p className="text-base">Enregistre tes modifications avant de dupliquer.</p>}
              </Carte>
            ) : (
              <Carte>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <h2 className="text-2xl">Lancer cette présentation en direct</h2>
                  <button type="button" onClick={fermerLancement} className="min-h-[44px] px-2 text-sm font-semibold text-gris hover:text-vertFonce">
                    Fermer
                  </button>
                </div>
                <PanneauLancement quizId={quizId} libelle="Lancer cette présentation" desactive={!peutLancer} raisonDesactive={raison} />
              </Carte>
            )}
          </div>
        )}

        {conflit && (
          <div role="alert" className="flex flex-col gap-3 rounded-carte border-2 border-vert bg-blanc p-5">
            <p className="text-lg font-semibold">Cette présentation a été modifiée ailleurs depuis que tu l'as ouverte (par exemple depuis Claude ou un autre onglet).</p>
            <p className="text-base">
              Si tu enregistres, ta version remplace la sienne. Tu peux aussi recharger la version enregistrée, mais tes modifications non enregistrées seront perdues.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Bouton type="button" className="sm:w-auto" onClick={() => void enregistrer(true)} disabled={enregistrement}>
                Enregistrer ma version
              </Bouton>
              <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={rechargerVersionAJour} disabled={enregistrement}>
                Recharger la version enregistrée
              </Bouton>
            </div>
          </div>
        )}

        {erreurSauvegarde && (
          <p role="alert" className="rounded-champ border border-trait bg-blanc px-4 py-3 text-base font-semibold">
            {erreurSauvegarde}
          </p>
        )}

        {/* Les trois parties restent montées (masquées avec « hidden ») : rien n'est perdu en changeant d'onglet. */}
        <div id="panneau-questions" role="tabpanel" aria-labelledby="onglet-questions" hidden={onglet !== 'questions'} className={onglet === 'questions' ? 'flex flex-col gap-3 sm:gap-5' : 'hidden'}>
          <Carte className="!py-3">
            <button
              type="button"
              aria-expanded={infosOuvertes}
              aria-controls="infos-quiz"
              onClick={() => setInfosOuvertes((o) => !o)}
              className="flex min-h-[44px] w-full items-center gap-3 text-left"
            >
              <span aria-hidden className={`inline-block transition-transform ${infosOuvertes ? 'rotate-90' : ''}`}>
                ›
              </span>
              <span className="font-titre text-lg font-extrabold">Informations</span>
              {afficherErreurs && (valid.titre || valid.description) && (
                <span className="rounded-pilule bg-selectionDoux px-2 py-0.5 text-xs font-semibold text-vertFonce">à corriger</span>
              )}
              {!infosOuvertes && courant.description.trim() && <span className="hidden min-w-0 truncate text-sm text-gris sm:inline">{courant.description}</span>}
            </button>
            <div id="infos-quiz" hidden={!infosOuvertes} className={infosOuvertes ? 'flex flex-col gap-4 pb-2 pt-3' : 'hidden'}>
              <div>
                <label className="mb-1 block text-base font-semibold" htmlFor="titre">
                  Titre de la présentation
                </label>
                <input
                  id="titre"
                  value={courant.titre}
                  placeholder="Ex. : Premiers pas avec l'IA"
                  maxLength={LIMITES.titre + 20}
                  onChange={(e) => changer({ titre: e.target.value })}
                  className={CHAMP}
                />
                {afficherErreurs && valid.titre && (
                  <p role="alert" className="mt-1 text-base font-semibold">
                    {valid.titre}
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-base font-semibold" htmlFor="description">
                  Description (facultatif)
                </label>
                <textarea
                  id="description"
                  rows={2}
                  value={courant.description}
                  maxLength={LIMITES.description + 50}
                  onChange={(e) => changer({ description: e.target.value })}
                  className={CHAMP}
                />
                {afficherErreurs && valid.description && (
                  <p role="alert" className="mt-1 text-base font-semibold">
                    {valid.description}
                  </p>
                )}
              </div>
            </div>
          </Carte>

          {/* Téléphone : un seul panneau de travail à la fois, avec un accès explicite à la liste et à l'aperçu. */}
          <div className="lg:hidden">
            <Segments
              libelle="Panneau affiché"
              valeur={vueMobile}
              options={[
                { valeur: 'liste', libelle: `Liste (${elements.length})` },
                { valeur: 'question', libelle: diapoSel ? `Slide ${numeroDiapo}` : questionSel ? `${questionSel.type === 'atelier' ? 'Atelier' : 'Question'} ${indexSel + 1}` : 'Question' },
                { valeur: 'apercu', libelle: 'Aperçu' },
              ]}
              onChange={setVueMobile}
            />
          </div>

          <div
            className={`flex flex-col gap-3 sm:gap-5 lg:grid lg:items-start lg:gap-5 ${courant.support ? 'lg:grid-cols-[19rem_minmax(0,1fr)]' : 'lg:grid-cols-[15rem_minmax(0,1fr)]'} ${
              courant.support ? (apercuOuvert && questionSel ? 'xl:grid-cols-[19rem_minmax(0,1fr)_20rem] 2xl:grid-cols-[21rem_minmax(0,1fr)_24rem]' : '2xl:grid-cols-[21rem_minmax(0,1fr)]') : apercuOuvert && questionSel ? 'xl:grid-cols-[15rem_minmax(0,1fr)_20rem] 2xl:grid-cols-[17rem_minmax(0,1fr)_24rem]' : 'xl:grid-cols-[15rem_minmax(0,1fr)] 2xl:grid-cols-[17rem_minmax(0,1fr)]'
            }`}
          >
            {/* Liste des questions et ateliers */}
            <nav aria-label="Déroulé" className={`${vueMobile === 'liste' ? 'flex' : 'hidden'} flex-col gap-3 lg:sticky lg:top-[11.5rem] lg:flex`}>
              <Carte className="flex flex-col gap-2 !p-3">
                <h2 className="px-1 text-lg">{courant.support ? 'Slides et questions' : 'Questions et ateliers'}</h2>
                {!auteur && (
                  <PanneauSupport
                    support={courant.support}
                    lecture={fichierSupport.lecture}
                    elements={elements}
                    questions={courant.questions}
                    formateurId={moi}
                    onChange={(fiche, liste) => {
                      const r = recomposer(liste)
                      changer({ questions: r.questions, support: fiche && { ...fiche, diapos: r.diapos } })
                      setSelection(liste[0] ? idElement(liste[0]) : null)
                    }}
                    onElements={appliquer}
                    signalerEnvoi={(d) => setEnvoisPhotos((n) => Math.max(0, n + d))}
                  />
                )}
                {elements.length === 0 ? (
                  <p className="px-1 text-base">Cette présentation n'a pas encore de question.</p>
                ) : (
                  <ListeDeroule
                    elements={elements}
                    lecture={fichierSupport.lecture}
                    avecSlides={courant.support !== null}
                    selection={idSel}
                    enErreur={(id) => enErreur(courant.questions.findIndex((q) => q.id === id))}
                    onChoisir={choisir}
                    onDeplacer={(id, avant) => appliquer(deplacerAvant(elements, id, avant))}
                  />
                )}
                <div className="mt-2 flex flex-col gap-2 border-t border-trait pt-3">
                  <label className="px-1 text-sm font-semibold" htmlFor="type-ajout">
                    Type de la nouvelle question
                  </label>
                  <select
                    id="type-ajout"
                    value={typeAjout}
                    onChange={(e) => setTypeAjout(e.target.value as TypeAjout)}
                    className="min-h-[44px] rounded-champ border border-trait bg-blanc px-3 text-base text-vertFonce"
                  >
                    {TYPES_AJOUT.map((t) => (
                      <option key={t.valeur} value={t.valeur}>
                        {t.libelle}
                      </option>
                    ))}
                  </select>
                  {courant.support && <p className="px-1 text-xs text-gris">Ajout juste après l'élément choisi.</p>}
                  <div className="grid grid-cols-2 gap-2">
                    <Bouton type="button" variante="secondaire" className="min-h-[44px] !px-2 !text-base" onClick={() => ajouter(nouvelleQuestion(typeAjout))}>
                      + Question
                    </Bouton>
                    <Bouton type="button" variante="secondaire" className="min-h-[44px] !px-2 !text-base" onClick={() => ajouter(nouvelleQuestion('atelier'))}>
                      + Atelier
                    </Bouton>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPanneauIA(true)
                      setVueMobile('question')
                    }}
                    className="min-h-[44px] px-1 text-left text-sm font-semibold text-vertFonce underline underline-offset-4"
                  >
                    Proposer des questions avec l'IA (PDF ou texte)
                  </button>
                </div>
              </Carte>
            </nav>

            {/* Question choisie */}
            <section aria-label="Question choisie" className={`${vueMobile === 'question' ? 'flex' : 'hidden'} min-w-0 flex-col gap-4 lg:flex`}>
              {panneauIA && (
                <PanneauPropositions
                  onAjouter={(qs) => {
                    inserer(qs)
                    if (qs[0]) setSelection(qs[0].id)
                  }}
                  onFermer={() => setPanneauIA(false)}
                />
              )}
              {diapoSel ? (
                <EditeurDiapo
                  key={diapoSel.cle}
                  diapo={diapoSel}
                  numero={numeroDiapo}
                  total={courant.support?.diapos.length ?? 0}
                  lecture={fichierSupport.lecture}
                  erreurLecture={fichierSupport.erreur}
                  elements={elements}
                  onChange={changerDiapo}
                  onDeplacer={(id, avant) => appliquer(deplacerAvant(elements, id, avant))}
                  onAjouterQuestion={() => ajouter(nouvelleQuestion(typeAjout))}
                  onAjouterAtelier={() => ajouter(nouvelleQuestion('atelier'))}
                />
              ) : questionSel ? (
                (() => {
                  const q = questionSel
                  const i = indexSel
                  const EditeurElement = q.type === 'atelier' ? EditeurAtelier : EditeurQuestion
                  return (
                    <>
                      {courant.support && (
                        <Carte className="!p-4">
                          <PlaceDansDeroule id={q.id} elements={elements} onDeplacer={(id, avant) => appliquer(deplacerAvant(elements, id, avant))} />
                        </Carte>
                      )}
                      <EditeurElement
                        key={q.id}
                        numero={i + 1}
                        total={nb}
                        question={q}
                        erreurs={valid.questions[i]}
                        afficherErreurs={afficherErreurs}
                        onChange={(nq) => changerQuestion(i, nq)}
                        onMonter={() => deplacer(i, -1)}
                        onDescendre={() => deplacer(i, 1)}
                        onDupliquer={() => dupliquer(i)}
                        onSupprimer={() => setConfirmationSuppr(q.id)}
                        premier={idElement(elements[0]) === q.id}
                        dernier={idElement(elements[elements.length - 1]) === q.id}
                        formateurId={moi}
                        majFonction={(f) => majQuestionParId(q.id, f)}
                        signalerEnvoi={(d) => setEnvoisPhotos((n) => Math.max(0, n + d))}
                      />
                      {confirmationSuppr === q.id && (
                        <Carte className="flex flex-col gap-3" role="alertdialog" aria-label="Confirmer la suppression">
                          <p className="text-lg font-semibold">
                            Supprimer {q.type === 'atelier' ? "l'atelier" : 'la question'} {i + 1} ? Elle disparaîtra de la présentation quand tu enregistreras.
                          </p>
                          <div className="flex flex-col gap-3 sm:flex-row">
                            <Bouton type="button" className="sm:w-auto" onClick={() => supprimer(i)}>
                              Oui, supprimer
                            </Bouton>
                            <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={() => setConfirmationSuppr(null)} autoFocus>
                              Non, garder
                            </Bouton>
                          </div>
                        </Carte>
                      )}
                      {!apercuOuvert && (
                        <button
                          type="button"
                          onClick={() => setApercuOuvert(true)}
                          className="hidden min-h-[44px] self-start rounded-champ border-2 border-vert px-4 text-base font-semibold text-vert hover:bg-vert hover:text-surVert lg:inline-flex lg:items-center"
                        >
                          Afficher l'aperçu
                        </button>
                      )}
                    </>
                  )
                })()
              ) : (
                <Carte>
                  <p className="text-lg">
                    {depart === 'slides'
                      ? 'Commence par « + Slides » et choisis ton fichier HTML. Tu glisseras ensuite tes questions entre les slides.'
                      : "Cette présentation n'a pas encore de question. Ajoutes-en une avec « + Question » ou « + Atelier », ou dépose des slides avec « + Slides »."}
                  </p>
                </Carte>
              )}
            </section>

            {/* Aperçu : colonne sur grand écran, panneau latéral entre les deux, panneau unique sur téléphone. */}
            {apercu && (
              <aside
                aria-label="Aperçu de la question"
                className={`${vueMobile === 'apercu' ? 'block' : 'hidden'} ${
                  apercuOuvert
                    ? 'lg:fixed lg:inset-y-0 lg:right-0 lg:z-40 lg:block lg:w-[24rem] lg:overflow-y-auto lg:border-l lg:border-trait lg:bg-blanc lg:p-5 lg:shadow-xl xl:sticky xl:inset-auto xl:top-[11.5rem] xl:z-auto xl:w-auto xl:border-0 xl:bg-transparent xl:p-0 xl:shadow-none'
                    : 'lg:hidden'
                }`}
              >
                <Carte className="!p-4">{apercu}</Carte>
              </aside>
            )}
          </div>
        </div>

        <div id="panneau-apparence" role="tabpanel" aria-labelledby="onglet-apparence" hidden={onglet !== 'apparence'} className={onglet === 'apparence' ? 'flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start' : 'hidden'}>
          <div className="flex flex-col gap-5">
            <ChoixCharte charteId={courant.charteId} onChange={(charteId) => changer({ charteId })} compact />

            <ChoixOrganisateur
              valeur={courant}
              charteId={courant.charteId}
              formateurId={moi}
              onChange={(partiel) => changer(partiel)}
              signalerEnvoi={(d) => setEnvoisPhotos((n) => Math.max(0, n + d))}
            />

            <PanneauCelebrations
              celebrations={courant.celebrations}
              questions={courant.questions}
              erreur={afficherErreurs ? valid.celebrations : undefined}
              onChange={(celebrations) => changer({ celebrations })}
            />
          </div>
          <div className="flex flex-col gap-3 lg:sticky lg:top-[11.5rem]">
            {questionSel && onglet === 'apparence' ? (
              <Carte className="flex flex-col gap-3 !p-4">
                <h2 className="text-xl">Aperçu avec cette apparence</h2>
                <div className="flex flex-wrap gap-3">
                  <Segments
                    libelle="Écran de l'aperçu"
                    valeur={vueApercu}
                    options={[
                      { valeur: 'projection', libelle: 'Projection' },
                      { valeur: 'telephone', libelle: 'Téléphone' },
                    ]}
                    onChange={setVueApercu}
                  />
                  {vueApercu === 'projection' && (
                    <Segments
                      libelle="Écran projeté"
                      valeur={modeEffectif}
                      options={[
                        { valeur: 'clair', libelle: 'Clair' },
                        { valeur: 'fonce', libelle: 'Foncé' },
                      ]}
                      onChange={setModeApercu}
                    />
                  )}
                </div>
                <ApercuQuestion vue={vueApercu} mode={modeEffectif} quiz={courant} question={questionSel} numero={indexSel + 1} largeurMax={vueApercu === 'telephone' ? 320 : undefined} />
                <p className="text-sm text-gris">
                  Question {indexSel + 1} de cette présentation, avant réponse. Le choix clair ou foncé ne vaut que pour cet aperçu : pendant la session, il se fait depuis la régie.
                </p>
              </Carte>
            ) : (
              <ChoixCharte charteId={courant.charteId} onChange={() => undefined} exempleSeul />
            )}
          </div>
        </div>

        <div id="panneau-acces" role="tabpanel" aria-labelledby="onglet-acces" hidden={onglet !== 'acces'} className={onglet === 'acces' ? 'flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start' : 'hidden'}>
          <PanneauCode
            codeEnBase={codeEnBase}
            saisie={courant.code}
            onChange={(code) => {
              setErreurCode(undefined)
              changer({ code })
            }}
            erreur={erreurCode ?? (afficherErreurs ? valid.code : undefined)}
          />

          <Carte className="flex items-start gap-4">
            <input
              id="mode-competition"
              type="checkbox"
              role="switch"
              checked={courant.modeCompetition}
              onChange={(e) => changer({ modeCompetition: e.target.checked })}
              className="mt-1 h-7 w-7 shrink-0 accent-vert"
            />
            <div>
              <label htmlFor="mode-competition" className="block cursor-pointer text-lg font-semibold">
                Mode compétition (points + classement)
              </label>
              <p className="mt-1 text-base">
                Les participants gagnent des points (bonne réponse + rapidité). Les cinq premières places sont projetées (trois sous dix participants) ; chacun voit son score et son rang sur son téléphone. Désactivé, la session reste 100 % coopérative.
              </p>
            </div>
          </Carte>

          <Carte className="flex flex-col gap-3">
            <h2 className="text-xl">Après la session</h2>
            <p className="text-base">Une fiche à garder, puis trois exercices de 3 minutes dans la semaine. Seulement pour les groupes autorisés par l’administration.</p>
            <Link to={`/formateur/quiz/${quizId}/apres`} className="inline-flex min-h-[44px] items-center self-start text-lg font-semibold text-vert underline underline-offset-4">
              Préparer la fiche et les exercices
            </Link>
          </Carte>
        </div>
      </div>

      {/* Téléphone et tablette : barre d'enregistrement en bas (le contenu garde une marge pour ne jamais être recouvert). */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-trait bg-blanc px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          {statut}
          {boutonEnregistrer}
        </div>
      </div>
    </EspaceFormateur>
  )
}

/** Choix exclusif compact (boutons à bascule). */
function Segments<T extends string>({
  libelle,
  valeur,
  options,
  onChange,
}: {
  libelle: string
  valeur: T
  options: { valeur: T; libelle: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={libelle} className="inline-flex w-full rounded-champ bg-brume p-1 sm:w-auto">
      {options.map((o) => (
        <button
          key={o.valeur}
          type="button"
          aria-pressed={valeur === o.valeur}
          onClick={() => onChange(o.valeur)}
          className={`min-h-[40px] flex-1 rounded-champ px-4 text-sm font-semibold transition-colors ${
            valeur === o.valeur ? 'bg-blanc text-vertFonce shadow-sm' : 'text-gris hover:text-vertFonce'
          }`}
        >
          {o.libelle}
        </button>
      ))}
    </div>
  )
}
