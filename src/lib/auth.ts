import { useEffect, useState } from 'react'
import { appelerRpc } from './api'
import { estErreurReseau } from './erreurs'
import { effacerTousLesSecours } from './secours'
import { supabase } from './supabase'

// --- Participants : connexion anonyme, invisible -----------------------------------------
// supabase-js garde la session dans le navigateur : un rechargement retrouve le même participant.

let connexionEnCours: Promise<void> | null = null

export function assurerConnexionAnonyme(): Promise<void> {
  // On mémorise l'appel pour ne jamais créer deux identités si deux écrans démarrent en même temps.
  if (!connexionEnCours) {
    connexionEnCours = (async () => {
      const { data } = await supabase.auth.getSession()
      if (data.session) return
      const { error } = await supabase.auth.signInAnonymously()
      if (error) throw error
    })().catch((e) => {
      connexionEnCours = null
      throw e
    })
  }
  return connexionEnCours
}

// --- Formateur : lien magique + présence dans la table `formateurs` ----------------------

// Déconnexion : la copie de secours de la projection (slides, notes) ne reste pas sur l'ordinateur.
supabase.auth.onAuthStateChange((evenement) => {
  if (evenement === 'SIGNED_OUT') void effacerTousLesSecours()
})

export type StatutFormateur =
  | { statut: 'chargement' }
  | { statut: 'deconnecte' }
  /** email : l'adresse utilisée, pour que la personne voie si elle s'est trompée. */
  | { statut: 'non_autorise'; email: string }
  | { statut: 'erreur'; erreur: unknown }
  /** nouveau : le compte vient d'être créé grâce à une invitation. */
  | { statut: 'ok'; id: string; email: string; est_admin: boolean; nouveau: boolean }

export function useFormateur(): StatutFormateur {
  const [etat, setEtat] = useState<StatutFormateur>({ statut: 'chargement' })

  useEffect(() => {
    let actif = true
    async function verifier() {
      try {
        const { data, error: refus } = await supabase.auth.getSession()
        if (refus && estErreurReseau(refus)) throw refus // sans connexion, on ne sait pas : ce n'est pas une déconnexion
        const utilisateur = data.session?.user
        if (!utilisateur || utilisateur.is_anonymous) {
          if (actif) setEtat({ statut: 'deconnecte' })
          return
        }
        // Un admin peut lire plusieurs fiches : on cible explicitement la sienne.
        const lireFiche = () => supabase.from('formateurs').select('id, email, est_admin, actif').eq('id', utilisateur.id).maybeSingle()
        let { data: fiche, error } = await lireFiche()
        // Pas encore formateur : une invitation attend peut-être cette adresse (l'application la vérifie côté serveur).
        let nouveau = false
        if (!error && !fiche) {
          nouveau = await appelerRpc<boolean>('formateur_accepter_invitation')
          if (nouveau) ({ data: fiche, error } = await lireFiche())
        }
        if (!actif) return
        if (error) setEtat({ statut: 'erreur', erreur: error })
        else if (!fiche || !fiche.actif) setEtat({ statut: 'non_autorise', email: utilisateur.email ?? '' })
        else setEtat({ statut: 'ok', id: fiche.id, email: fiche.email, est_admin: !!fiche.est_admin, nouveau })
      } catch (e) {
        if (actif) setEtat({ statut: 'erreur', erreur: e })
      }
    }
    void verifier()
    return () => {
      actif = false
    }
  }, [])

  return etat
}
