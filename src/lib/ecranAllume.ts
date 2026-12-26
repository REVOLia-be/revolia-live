import { useEffect } from 'react'

/** Garde l'écran du téléphone allumé tant que la page est visible (notes de la régie). Sans effet si le navigateur ne sait pas le faire. */
export function useEcranAllume() {
  useEffect(() => {
    let verrou: WakeLockSentinel | null = null
    let actif = true
    const demander = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      try {
        const v = await navigator.wakeLock.request('screen')
        if (actif) verrou = v
        else void v.release()
      } catch {
        /* économie d'énergie : le téléphone garde son réglage */
      }
    }
    void demander()
    document.addEventListener('visibilitychange', demander) // le navigateur retire le verrou quand on change d'application
    return () => {
      actif = false
      document.removeEventListener('visibilitychange', demander)
      void verrou?.release().catch(() => {})
    }
  }, [])
}
