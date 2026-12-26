import type { Diapo } from './diapos/modele'
import { supabase } from './supabase'

// Copie complète d'un quiz (description, célébrations, questions et leurs réglages).
// Le code permanent n'est jamais copié : la base en donne un nouveau à la copie.
// Le logo de l'organisateur (2 chemins + taille) est copié tel quel : mêmes fichiers, jamais supprimés.
// Les photos ne sont pas recopiées : la copie pointe vers les mêmes fichiers (c'est pourquoi on ne supprime jamais une photo déjà enregistrée).
// La copie appartient à `proprietaireId` : pour un formateur, lui-même ; pour un admin qui
// duplique le quiz d'un autre, l'admin. Si quelque chose échoue, aucune copie à moitié faite ne reste.
export async function dupliquerQuiz(quizId: string, proprietaireId: string): Promise<string> {
  let nouveauId: string | null = null
  try {
    const { data: original, error } = await supabase
      .from('quiz')
      .select('titre, description, celebrations, mode_competition, charte_id, logo_organisateur, logo_organisateur_fonce, taille_logo_organisateur')
      .eq('id', quizId)
      .single()
    if (error) throw error
    const suffixe = ' (copie)'
    const titre = original.titre.slice(0, 120 - suffixe.length) + suffixe
    const { data: copie, error: e2 } = await supabase
      .from('quiz')
      .insert({ formateur_id: proprietaireId, titre, description: original.description, celebrations: original.celebrations, mode_competition: Boolean(original.mode_competition), charte_id: original.charte_id ?? null, logo_organisateur: original.logo_organisateur ?? null, logo_organisateur_fonce: original.logo_organisateur_fonce ?? null, taille_logo_organisateur: original.taille_logo_organisateur ?? 100 })
      .select('id')
      .single()
    if (e2) throw e2
    nouveauId = copie.id as string
    const { data: lignes, error: e3 } = await supabase
      .from('questions')
      .select('id, ordre, type, enonce, choix, bonne_reponse, bonnes_reponses, annoncer_nombre, libelle_min, libelle_max, duree_secondes, explication, max_reponses, image_question, images_choix, exercice, deux_tours')
      .eq('quiz_id', quizId)
      .order('ordre')
    if (e3) throw e3
    const correspondance = new Map<string, string>()
    if (lignes && lignes.length > 0) {
      // Nouveaux identifiants choisis ici : ils servent à rattacher les étapes des ateliers et les slides à leurs copies.
      const copies = lignes.map((l: Record<string, unknown>) => {
        const nouvelId = crypto.randomUUID()
        correspondance.set(l.id as string, nouvelId)
        const { id: _ancien, ...reste } = l
        return { ...reste, id: nouvelId, quiz_id: nouveauId }
      })
      const { error: e4 } = await supabase.from('questions').insert(copies)
      if (e4) throw e4
      // Étapes des ateliers : copiées avec leurs fichiers (mêmes chemins, comme les photos).
      const idsAteliers = lignes.filter((l: Record<string, unknown>) => l.type === 'atelier').map((l: Record<string, unknown>) => l.id as string)
      if (idsAteliers.length > 0) {
        const { data: etapes, error: e5 } = await supabase
          .from('etapes_atelier')
          .select('question_id, ordre, titre, consigne, fichiers, liens, prompts, rendu_attendu')
          .in('question_id', idsAteliers)
          .order('ordre')
        if (e5) throw e5
        if (etapes && etapes.length > 0) {
          const { error: e6 } = await supabase
            .from('etapes_atelier')
            .insert(etapes.map((e) => ({ ...e, question_id: correspondance.get(e.question_id as string) })))
          if (e6) throw e6
        }
      }
    }
    // Slides : seul leur auteur les voit, donc un administrateur qui copie le quiz d'un autre ne les reçoit pas.
    const { data: support, error: e7 } = await supabase.from('supports').select('nom, fichier, diapos').eq('quiz_id', quizId).maybeSingle()
    if (e7) throw e7
    if (support) {
      const diapos = (support.diapos as Diapo[]).map((d) => ({ ...d, apres: d.apres && (correspondance.get(d.apres) ?? d.apres) }))
      const { error: e8 } = await supabase.from('supports').insert({ quiz_id: nouveauId, nom: support.nom, fichier: support.fichier, diapos })
      if (e8) throw e8
    }
    return nouveauId
  } catch (e) {
    if (nouveauId) await supabase.from('quiz').delete().eq('id', nouveauId)
    throw e
  }
}

// Quiz de démonstration : trois QCM simples sur l'IA, pour tester sans rien préparer.
// Ses énoncés sont aussi dans la fonction accueil_etapes (base de données) : il ne compte pas comme « premier quiz ».
const QUIZ_DEMO = {
  titre: "Démonstration : l'IA pour débuter",
  ancienTitre: "Quiz de démonstration : l'IA pour débuter", // avant le 26/12/2026 : ceux déjà créés gardent ce titre
  description: 'Trois questions simples pour tester REVOLia Live avec ta salle.',
  questions: [
    {
      enonce: 'Que veut dire « IA » ?',
      choix: ['Intelligence Artificielle', 'Internet Avancé', 'Information Automatique', 'Interface Analogique'],
      bonne_reponse: 0,
    },
    {
      enonce: "Qu'est-ce qu'un « prompt » ?",
      choix: ['Un virus informatique', "La consigne que tu donnes à l'IA", "Le mot de passe d'un compte", "Une marque d'ordinateur"],
      bonne_reponse: 1,
    },
    {
      enonce: "Quelle bonne habitude avoir avec une réponse de l'IA ?",
      choix: [
        'La copier telle quelle, sans la lire',
        "L'envoyer directement au client",
        "La relire et la vérifier avant de l'utiliser",
        'Lui faire confiance les yeux fermés',
      ],
      bonne_reponse: 2,
    },
  ],
}

export async function creerQuizDemo(formateurId: string): Promise<string> {
  const { data: nouveau, error } = await supabase
    .from('quiz')
    .insert({ formateur_id: formateurId, titre: QUIZ_DEMO.titre, description: QUIZ_DEMO.description })
    .select('id')
    .single()
  if (error) throw error
  const { error: erreurQuestions } = await supabase.from('questions').insert(
    QUIZ_DEMO.questions.map((q, i) => ({
      quiz_id: nouveau.id,
      ordre: i + 1,
      type: 'qcm',
      enonce: q.enonce,
      choix: q.choix,
      bonne_reponse: q.bonne_reponse,
      duree_secondes: 30,
    })),
  )
  if (erreurQuestions) {
    await supabase.from('quiz').delete().eq('id', nouveau.id) // on ne laisse pas un quiz vide
    throw erreurQuestions
  }
  return nouveau.id as string
}

/** Le quiz de démonstration déjà créé par ce formateur, s'il existe encore. */
export async function trouverQuizDemo(formateurId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('quiz')
    .select('id')
    .eq('formateur_id', formateurId)
    .in('titre', [QUIZ_DEMO.titre, QUIZ_DEMO.ancienTitre])
    .order('cree_le', { ascending: false })
    .limit(1)
  if (error) throw error
  return (data?.[0]?.id as string | undefined) ?? null
}

/** Titre d'un quiz qui n'en a pas encore : l'éditeur le montre comme un champ vide à remplir. */
export const SANS_TITRE = 'Sans titre'

export async function creerQuizVide(formateurId: string): Promise<string> {
  const { data, error } = await supabase.from('quiz').insert({ formateur_id: formateurId, titre: SANS_TITRE }).select('id').single()
  if (error) throw error
  return data.id as string
}
