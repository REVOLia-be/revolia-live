import { useCallback, useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

// Vue, filtres et fiche ouverte vivent dans l'adresse : recharger la page ou revenir en arrière garde l'endroit où on était.
// Ouvrir une fiche ajoute une étape (« Retour » la referme) ; un filtre remplace l'adresse sans en ajouter.
export function useParametres() {
  const [params, setParams] = useSearchParams()
  const { state, key } = useLocation()
  const naviguer = useNavigate()
  const lire = useCallback((cle: string) => params.get(cle) ?? '', [params])
  const changer = useCallback(
    (valeurs: Record<string, string | null>, etape = false) =>
      setParams(
        (avant) => {
          const p = new URLSearchParams(avant)
          for (const [cle, v] of Object.entries(valeurs)) {
            if (v) p.set(cle, v)
            else p.delete(cle)
          }
          return p
        },
        { replace: !etape, preventScrollReset: true, state: etape ? { etape: true } : state },
      ),
    [setParams, state],
  )

  // Fermer une fiche ouverte depuis la page défait son étape : « Retour » ne tombe jamais sur une étape sans effet.
  // Arrivé par un lien direct, il n'y a pas d'étape à défaire : on enlève seulement la fiche de l'adresse.
  const retourDemande = useRef(false)
  useEffect(() => {
    retourDemande.current = false
  }, [key])
  const fermerFiche = useCallback(
    (cles: string[]) => {
      if (retourDemande.current) return
      if ((state as { etape?: boolean } | null)?.etape) {
        retourDemande.current = true
        naviguer(-1)
      } else changer(Object.fromEntries(cles.map((c) => [c, null])))
    },
    [state, naviguer, changer],
  )
  return { lire, changer, fermerFiche }
}
