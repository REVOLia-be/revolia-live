import { useCallback, useEffect, useRef } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router-dom'

const MESSAGE = 'Tu as des modifications non enregistrées. Quitter quand même ?'

// Protège une saisie non enregistrée : bouton « Retour » du navigateur, liens de l'application,
// fermeture ou rechargement de l'onglet. À utiliser une seule fois par page (limite de react-router).
export function useGardeSortie(actif: boolean) {
  const accorde = useRef(false) // l'accord vient d'être donné : on ne le redemande pas

  const garde = useBlocker(
    useCallback<BlockerFunction>(
      ({ currentLocation: ici, nextLocation: suite }) =>
        actif && !accorde.current && (ici.pathname !== suite.pathname || ici.search !== suite.search) && !window.confirm(MESSAGE),
      [actif],
    ),
  )
  useEffect(() => {
    if (garde.state === 'blocked') garde.reset()
  }, [garde])

  useEffect(() => {
    if (!actif) return
    accorde.current = false
    const avantFermeture = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', avantFermeture)
    return () => window.removeEventListener('beforeunload', avantFermeture)
  }, [actif])

  /** Pour une action qui mène dehors après coup (se déconnecter) : demande tout de suite. */
  return useCallback(() => {
    if (!actif) return true
    accorde.current = window.confirm(MESSAGE)
    return accorde.current
  }, [actif])
}
