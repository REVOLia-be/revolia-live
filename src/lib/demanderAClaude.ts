import { messageErreur } from './erreurs'
import { supabase } from './supabase'

// Appelle une de nos fonctions serveur qui interroge Claude, puis note les jetons consommés dans le journal d'utilisation.
// En cas d'échec, l'erreur lancée porte une phrase en français, prête à afficher.
export async function demanderAClaude<T>(fonction: string, corps: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fonction, { body: corps })
  if (error) throw new Error(await messageDepuisFonction(error))
  void journaliser(data?.usage)
  return data as T
}

// La fonction serveur renvoie { error: "phrase en français" } : on la récupère telle quelle.
async function messageDepuisFonction(erreur: unknown): Promise<string> {
  const contexte = (erreur as { context?: unknown } | null)?.context
  if (contexte instanceof Response) {
    try {
      const corps = await contexte.json()
      if (typeof corps?.error === 'string' && corps.error) return corps.error
    } catch {
      /* corps illisible : message générique ci-dessous */
    }
    return "Le service n'a pas répondu comme prévu. Réessaie dans un instant."
  }
  return messageErreur(erreur)
}

// Silencieux : un échec ne gêne jamais le formateur.
async function journaliser(usage: { input_tokens?: number; output_tokens?: number } | undefined) {
  if (!usage) return
  try {
    await supabase.rpc('journaliser_generation', { p_tokens_entree: usage.input_tokens, p_tokens_sortie: usage.output_tokens })
  } catch {
    /* journalisation ratée : on ignore */
  }
}
