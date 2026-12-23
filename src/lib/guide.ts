// Adresses des pages du guide du formateur (Notion). Correspondance écrans ↔ pages : docs/GUIDE-FORMATEUR.md.
// Adresse vide = page pas encore publiée : le lien « Aide » ne s'affiche pas.

export type PageGuide = 'sommaire' | 'quiz' | 'ia' | 'connecteur' | 'animer' | 'atelier' | 'resultats' | 'planning' | 'depannage'

export const GUIDE: Record<PageGuide, string> = {
  sommaire: '',
  quiz: '',
  ia: '',
  connecteur: '',
  animer: '',
  atelier: '',
  resultats: '',
  planning: '',
  depannage: '',
}
