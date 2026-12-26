import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Titre de l'onglet du navigateur : s'y retrouver quand la régie, la projection et l'éditeur sont ouverts en même temps.
// Les participants gardent « REVOLia Live » tout court.
const SITE = 'REVOLia Live'

const TITRES: [RegExp, string][] = [
  [/^\/formateur\/?$/, 'Mes présentations'],
  [/^\/formateur\/bien-demarrer/, 'Bien démarrer'],
  [/^\/formateur\/sessions/, 'Mes sessions'],
  [/^\/formateur\/resultats/, 'Résultats'],
  [/^\/formateur\/planning/, 'Mon planning'],
  [/^\/formateur\/utilisation/, 'Statistiques'],
  [/^\/formateur\/preferences/, 'Préférences'],
  [/^\/formateur\/connexions/, 'Connexions'],
  [/^\/formateur\/connexion/, 'Connexion'],
  [/^\/formateur\/entrer/, 'Connexion'],
  [/^\/formateur\/quiz\/[^/]+\/apres/, 'Après la session'],
  [/^\/formateur\/quiz\//, 'Éditeur'],
  [/^\/formateur\/regie\//, 'Régie'],
  [/^\/presenter\/[^/]+\/suivi/, "Suivi de l'atelier"],
  [/^\/presenter\//, 'Projection'],
  [/^\/admin/, 'Administration'],
]

/** Titre selon l'adresse. À placer AVANT les pages dans App : une page qui pose son propre titre passe ainsi après. */
export function TitreSelonAdresse() {
  const { pathname } = useLocation()
  useEffect(() => {
    const page = TITRES.find(([motif]) => motif.test(pathname))?.[1]
    document.title = page ? `${page} – ${SITE}` : SITE
  }, [pathname])
  return null
}

/** Titre précis d'une page, une fois son contenu chargé (« Régie – Mon quiz »). */
export function useTitreOnglet(page: string, sujet: string | undefined) {
  const { pathname } = useLocation()
  useEffect(() => {
    if (sujet) document.title = `${page} – ${sujet}`
  }, [page, sujet, pathname])
}
