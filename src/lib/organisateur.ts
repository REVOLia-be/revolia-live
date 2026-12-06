// Logo de l'organisateur (co-marquage REVOLia × Organisateur) : fichiers du bucket public `organisateurs`.
// Contrat : docs/SPEC-LOGO-ORGANISATEUR.md. Les fichiers ne sont JAMAIS supprimés du stockage :
// une session déjà lancée (ou un quiz copié) pointe vers eux.
import { supabase } from './supabase'
import { TAILLE_LOGO_DEFAUT, TAILLE_LOGO_MAX, TAILLE_LOGO_MIN, TAILLE_MAX_FICHIER, verifierLogo, type OrganisateurSession } from './charte'

export const BUCKET_ORGANISATEURS = 'organisateurs'
export { TAILLE_LOGO_DEFAUT, TAILLE_LOGO_MAX, TAILLE_LOGO_MIN, TAILLE_MAX_FICHIER, verifierLogo }

/** Adresse publique d'un logo de l'organisateur à partir de son chemin (`<uuid formateur>/<uuid>.(svg|png)`). */
export function urlLogoOrganisateur(chemin: string | null | undefined): string | null {
  if (!chemin) return null
  return supabase.storage.from(BUCKET_ORGANISATEURS).getPublicUrl(chemin).data.publicUrl
}

/** Envoie le logo dans `<uuid formateur>/<uuid>.<ext>` et renvoie le chemin à enregistrer dans le quiz. */
export async function televerserLogoOrganisateur(formateurId: string, fichier: File): Promise<string> {
  const ext = (fichier.name.split('.').pop() ?? '').toLowerCase() === 'svg' || fichier.type === 'image/svg+xml' ? 'svg' : 'png'
  const chemin = `${formateurId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET_ORGANISATEURS).upload(chemin, fichier, {
    contentType: ext === 'svg' ? 'image/svg+xml' : 'image/png',
    upsert: false,
  })
  if (error) throw new Error("L'envoi du logo a échoué. Vérifie ta connexion, puis réessaie.")
  return chemin
}

/** Aperçu de l'éditeur : les chemins du quiz (ou l'adresse locale d'un fichier en cours d'envoi) → forme « session ». */
export function organisateurPourApercu(clair: string | null, fonce: string | null, taille: number): OrganisateurSession | null {
  if (!clair) return null
  return { logo_clair: clair, logo_fonce: fonce, taille }
}
