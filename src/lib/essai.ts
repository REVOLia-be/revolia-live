import { useLocation } from 'react-router-dom'

/** Fin d'une session : où revenir. « ?essai » est ajouté par l'essai de « Bien démarrer » (PanneauLancement) ;
 * `suffixe` le transmet quand on passe de la projection à la régie, ou l'inverse. */
export function useRetourFin(): { adresse: string; libelle: string; suffixe: string } {
  const essai = new URLSearchParams(useLocation().search).has('essai')
  return essai ? { adresse: '/formateur/bien-demarrer', libelle: 'Revenir à Bien démarrer', suffixe: '?essai' } : { adresse: '/formateur', libelle: 'Mes présentations', suffixe: '' }
}
