import type { ExerciceAuteur, TypeExercice } from './exercices'
import { creerQuizVide, SANS_TITRE } from './quiz'
import { supabase } from './supabase'

// Présentations toutes prêtes : les deux démonstrations de « Bien démarrer » et le modèle à adapter.
// Les énoncés des DÉMONSTRATIONS sont aussi dans la fonction question_de_demonstration (base de données) : les changer
// aux deux endroits, sinon une démonstration compterait comme « première présentation » du formateur.

type Question = { enonce: string; duree: number; explication?: string } & (
  | { type: 'qcm'; choix: string[]; bonne: number }
  | { type: 'sondage'; choix: string[] }
  | { type: 'nuage' | 'ouverte' }
  | { type: TypeExercice; exercice: ExerciceAuteur }
)
interface Pretes {
  titre: string
  description: string
  questions: Question[]
}

export const DEMONSTRATION: Pretes = {
  titre: "Démonstration : l'IA pour débuter",
  description: 'Quatre écrans pour découvrir REVOLia Live avec ton téléphone.',
  questions: [
    { type: 'sondage', enonce: "Comment te sens-tu face à l'IA ?", duree: 30, choix: ['Curieux', 'Prudent', 'Enthousiaste', 'Un peu perdu'] },
    {
      type: 'qcm',
      enonce: "Qu'est-ce qu'un « prompt » ?",
      duree: 30,
      choix: ['Un virus informatique', "La consigne que tu donnes à l'IA", "Le mot de passe d'un compte", "Une marque d'ordinateur"],
      bonne: 1,
      explication: "C'est le message que tu écris à l'IA. Plus il est précis, plus la réponse t'est utile.",
    },
    {
      type: 'trous',
      enonce: 'Complète ces deux conseils pour bien parler à une IA',
      duree: 60,
      exercice: { texte: 'Donne-lui du [contexte] avant de poser ta question. Ensuite, [vérifie] toujours sa réponse.', intrus: ['copie'] },
    },
    {
      type: 'erreur',
      enonce: "Une IA a résumé ces notes : trouve l'erreur",
      duree: 90,
      exercice: {
        source: 'Réunion mardi à 9 h, salle 2. Douze inscrits.',
        passages: [
          { texte: 'La réunion commence mardi à 9 heures.', erreur: false, correction: '' },
          { texte: 'Elle se tient dans la salle 5.', erreur: true, correction: 'Elle se tient dans la salle 2.' },
          { texte: 'Douze personnes sont inscrites.', erreur: false, correction: '' },
        ],
      },
    },
  ],
}

export const AUTRES_EXERCICES: Pretes = {
  titre: "Démonstration : d'autres exercices",
  description: 'Relier, classer, remettre dans l’ordre, estimer.',
  questions: [
    {
      type: 'relier',
      enonce: "Relie chaque mot à ce qu'il veut dire",
      duree: 60,
      exercice: {
        paires: [
          { gauche: 'Prompt', droite: "La consigne donnée à l'IA" },
          { gauche: 'Contexte', droite: 'Les informations utiles sur ta situation' },
          { gauche: 'Hallucination', droite: "Une réponse fausse, dite avec assurance" },
        ],
      },
    },
    {
      type: 'classer',
      enonce: "À confier à l'IA, ou à garder pour toi ?",
      duree: 90,
      exercice: {
        cases: ["À confier à l'IA", 'À garder pour toi'],
        cartes: [
          { texte: "Proposer trois titres pour un email", case: 0 },
          { texte: "Résumer un article public", case: 0 },
          { texte: "Coller le mot de passe d'un client", case: 1 },
          { texte: 'Décider de licencier quelqu’un', case: 1 },
        ],
      },
    },
    {
      type: 'ordre',
      enonce: "Remets dans l'ordre une bonne façon d'utiliser l'IA",
      duree: 90,
      exercice: { etapes: ['Choisir la tâche', 'Écrire la consigne', 'Relire la réponse', 'Envoyer le texte corrigé'] },
    },
    {
      type: 'estimer',
      enonce: 'Combien de minutes y a-t-il dans une journée ?',
      duree: 45,
      explication: '24 heures de 60 minutes, soit 1 440 minutes.',
      exercice: { valeur: 1440, min: 0, max: 3000, unite: 'minutes', marge: 100 },
    },
  ],
}

const MODELE: Question[] = [
  { type: 'sondage', enonce: "As-tu déjà utilisé l'IA dans ton travail ?", duree: 30, choix: ['Jamais', 'Une ou deux fois', 'Chaque semaine', 'Chaque jour'] },
  { type: 'nuage', enonce: "L'IA, en un mot ?", duree: 45 },
  {
    type: 'qcm',
    enonce: "L'IA te donne un chiffre précis. Que fais-tu ?",
    duree: 30,
    choix: ['Je le copie tel quel', "Je l'arrondis un peu", 'Je cherche sa source', "Je redemande jusqu'à ce qu'il me plaise"],
    bonne: 2,
    explication: "Une IA peut inventer un chiffre crédible. Vérifie toujours d'où il vient avant de l'utiliser.",
  },
  { type: 'ouverte', enonce: "Quelle tâche aimerais-tu confier à l'IA ?", duree: 60 },
]

async function creer(formateurId: string, titre: string, description: string | null, questions: Question[]): Promise<string> {
  const { data, error } = await supabase.from('quiz').insert({ formateur_id: formateurId, titre, description }).select('id').single()
  if (error) throw error
  const id = data.id as string
  const { error: erreurQuestions } = await supabase.from('questions').insert(
    questions.map((q, i) => ({
      quiz_id: id,
      ordre: i + 1,
      type: q.type,
      enonce: q.enonce,
      duree_secondes: q.duree,
      explication: q.explication ?? null,
      choix: 'choix' in q ? q.choix : null,
      bonne_reponse: 'bonne' in q ? q.bonne : null,
      exercice: 'exercice' in q ? q.exercice : null,
    })),
  )
  if (erreurQuestions) {
    await supabase.from('quiz').delete().eq('id', id) // on ne laisse pas une présentation vide
    throw erreurQuestions
  }
  return id
}

export const creerDemonstration = (formateurId: string, d: Pretes = DEMONSTRATION) => creer(formateurId, d.titre, d.description, d.questions)

/** La démonstration déjà créée par ce formateur (reconnue à sa dernière question), sinon une nouvelle. */
export async function ouvrirDemonstration(formateurId: string, d: Pretes): Promise<string> {
  const { data, error } = await supabase
    .from('quiz')
    .select('id, questions!inner(enonce)')
    .eq('formateur_id', formateurId)
    .eq('questions.enonce', d.questions[d.questions.length - 1].enonce)
    .order('cree_le', { ascending: false })
    .limit(1)
  if (error) throw error
  return (data?.[0]?.id as string | undefined) ?? (await creerDemonstration(formateurId, d))
}

/** De quoi part une première présentation. */
export type Depart = 'modele' | 'slides' | 'document' | 'vide'

/** Crée la présentation et renvoie l'adresse de l'éditeur. Sans titre : le formateur lui en donne un en l'adaptant. */
export async function commencerPresentation(formateurId: string, depart: Depart): Promise<string> {
  const id = depart === 'modele' ? await creer(formateurId, SANS_TITRE, null, MODELE) : await creerQuizVide(formateurId)
  return `/formateur/quiz/${id}${depart === 'slides' || depart === 'document' ? `?depart=${depart}` : ''}`
}

export interface MesPresentations {
  /** Commencée mais encore sans titre : on y retourne au lieu d'en créer une autre. */
  brouillon: string | null
  /** La dernière modifiée qui a un titre et un contenu à soi : celle que l'on répète. */
  prete: { id: string; titre: string } | null
}
export async function lireMesPresentations(formateurId: string): Promise<MesPresentations> {
  const { data, error } = await supabase
    .from('quiz')
    .select('id, titre, questions(enonce), supports(quiz_id)')
    .eq('formateur_id', formateurId)
    .order('modifie_le', { ascending: false })
  if (error) throw error
  const deDemo = new Set([...ANCIENS_ENONCES, ...DEMONSTRATION.questions.map((q) => q.enonce), ...AUTRES_EXERCICES.questions.map((q) => q.enonce)])
  const lignes = (data ?? []) as unknown as { id: string; titre: string; questions: { enonce: string }[]; supports: unknown }[]
  const avecSlides = (l: (typeof lignes)[number]) => (Array.isArray(l.supports) ? l.supports.length > 0 : Boolean(l.supports))
  const prete = lignes.find((l) => l.titre !== SANS_TITRE && (avecSlides(l) || l.questions.some((q) => !deDemo.has(q.enonce))))
  return { brouillon: lignes.find((l) => l.titre === SANS_TITRE)?.id ?? null, prete: prete ? { id: prete.id, titre: prete.titre } : null }
}
/** Démonstration d'avant le 26/12/2026, encore présente chez certains formateurs. */
const ANCIENS_ENONCES = ['Que veut dire « IA » ?', "Quelle bonne habitude avoir avec une réponse de l'IA ?"]
