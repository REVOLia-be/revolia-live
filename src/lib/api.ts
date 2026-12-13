import { supabase } from './supabase'

// Appelle une fonction du serveur (RPC). En cas d'erreur, l'erreur est lancée :
// utilise messageErreur() (voir erreurs.ts) pour obtenir la phrase à afficher.
// Aperçu de l'éditeur : aucune fonction du serveur n'est jamais appelée (pas de session, pas de réponse envoyée).
let reseauBloque = false
export function bloquerAppelsServeur() {
  reseauBloque = true
}

export async function appelerRpc<T>(nom: string, parametres?: Record<string, unknown>): Promise<T> {
  if (reseauBloque) throw new Error('Aperçu : aucune action possible.')
  const { data, error } = await supabase.rpc(nom, parametres)
  if (error) throw error
  return data as T
}
