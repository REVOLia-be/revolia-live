// Ouvrir un nouvel onglet dont l'adresse n'est connue qu'après un appel au serveur (quiz créé, session lancée).
// À appeler directement dans le clic : ouvert plus tard, l'onglet serait bloqué par le navigateur.
export interface NouvelOnglet {
  /** Affiche l'adresse dans l'onglet. Faux si le navigateur l'a bloqué : la page doit alors s'ouvrir sur place. */
  aller: (chemin: string) => boolean
  fermer: () => void
}

export function preparerOnglet(): NouvelOnglet {
  const onglet = window.open('', '_blank')
  if (onglet) onglet.document.title = 'Un instant…'
  return {
    aller: (chemin) => {
      if (!onglet || onglet.closed) return false
      onglet.location.replace(new URL(chemin, window.location.origin).href)
      return true
    },
    fermer: () => onglet?.close(),
  }
}
