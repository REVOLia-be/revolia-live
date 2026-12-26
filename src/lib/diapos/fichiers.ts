// Fichiers des supports : stockage PRIVÉ de Supabase (« supports »), lisible seulement par leur auteur.
import { useEffect, useState } from 'react'
import { estErreurReseau } from '../erreurs'
import { garderSupport, lireSupport } from '../secours'
import { supabase } from '../supabase'
import { appelerRpc } from '../api'
import { ErreurSupport, lireExport, type Lecture } from './lireExport'

export const BUCKET_SUPPORTS = 'supports'
const TAILLE_MAX = 40 * 1024 * 1024

// Un support lu reste en mémoire tant que la page est ouverte : une coupure d'Internet n'arrête pas les slides.
const lectures = new Map<string, Promise<Lecture>>()

export async function lireFichier(fichier: File): Promise<{ html: string; lecture: Lecture }> {
  if (!/\.html?$/i.test(fichier.name) && fichier.type !== 'text/html') {
    throw new ErreurSupport(
      /\.(pptx?|pdf|key)$/i.test(fichier.name)
        ? "REVOLia Live lit l'export HTML de Claude, pas les fichiers PowerPoint ou PDF. Dans ton support : « Export », « More formats », puis « HTML »."
        : "Ce fichier n'est pas un fichier HTML. Dans ton support créé avec Claude : « Export », « More formats », puis « HTML ».",
    )
  }
  if (fichier.size > TAILLE_MAX) throw new ErreurSupport('Ce support est trop lourd (40 Mo maximum). Allège ses images dans Claude, puis exporte-le à nouveau.')
  const html = await fichier.text()
  return { html, lecture: lireExport(html) }
}

export async function envoyerSupport(html: string, lecture: Lecture, formateurId: string): Promise<string> {
  const chemin = `${formateurId}/${crypto.randomUUID()}.html`
  const { error } = await supabase.storage.from(BUCKET_SUPPORTS).upload(chemin, new Blob([html], { type: 'text/html' }), { contentType: 'text/html', upsert: false })
  if (error) throw new ErreurSupport("L'envoi du support a échoué. Vérifie ta connexion, puis réessaie.")
  lectures.set(chemin, Promise.resolve(lecture))
  return chemin
}

/** `garderPour` : session projetée ici. Le fichier reste alors sur l'ordinateur jusqu'à la fin de la session (secours.ts). */
export function chargerSupport(chemin: string, garderPour?: string): Promise<Lecture> {
  const connue = lectures.get(chemin)
  if (connue) return connue
  const lire = async () => {
    // La copie d'une session est figée au lancement : si elle est déjà là, inutile de la retélécharger.
    const garde = garderPour ? await lireSupport(garderPour) : null
    if (garde) return lireExport(garde)
    const { data, error } = await supabase.storage.from(BUCKET_SUPPORTS).download(chemin)
    if (error || !data) throw error ?? new Error('fichier absent')
    const html = await data.text()
    const lue = lireExport(html)
    if (garderPour) void garderSupport(garderPour, html)
    return lue
  }
  const lecture = lire()
  lectures.set(chemin, lecture)
  lecture.catch(() => lectures.delete(chemin)) // un échec ne reste pas en mémoire
  return lecture
}

/** Le support prêt à afficher ; réessaie seul si la connexion est mauvaise. */
export function useSupport(chemin: string | null | undefined, garderPour?: string): { lecture: Lecture | null; erreur: string | null } {
  const [resultat, setResultat] = useState<{ chemin: string; lecture: Lecture | null; erreur: string | null } | null>(null)
  useEffect(() => {
    if (!chemin) return
    let actif = true
    let minuteur: number | undefined
    const essayer = (essai: number) => {
      chargerSupport(chemin, garderPour).then(
        (lecture) => actif && setResultat({ chemin, lecture, erreur: null }),
        (e: unknown) => {
          if (!actif) return
          const definitive = e instanceof ErreurSupport
          setResultat({
            chemin,
            lecture: null,
            erreur: definitive ? e.message : estErreurReseau(e) ? 'Tes slides ne sont pas encore chargées (connexion faible) : nouvel essai en cours…' : "Tes slides n'ont pas pu être chargées : nouvel essai en cours…",
          })
          if (!definitive) minuteur = window.setTimeout(() => essayer(essai + 1), Math.min(15_000, 2000 * essai))
        },
      )
    }
    essayer(1)
    return () => {
      actif = false
      window.clearTimeout(minuteur)
    }
  }, [chemin, garderPour])
  return resultat && resultat.chemin === chemin ? resultat : { lecture: null, erreur: null }
}

/** Efface les fichiers de ce formateur qui ne servent plus à rien. Silencieux : un fichier de trop ne gêne personne. */
export async function rangerSupports(): Promise<void> {
  try {
    const inutiles = await appelerRpc<string[]>('supports_inutiles')
    if (inutiles?.length) await supabase.storage.from(BUCKET_SUPPORTS).remove(inutiles)
  } catch {
    /* prochain enregistrement */
  }
}
