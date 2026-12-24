// Façon d'animer, mémorisée sur cet ordinateur (décision de JF du 16/12/2026) :
//   - « un écran » : l'ordinateur est branché au projecteur en recopie d'écran. Le lancement ouvre directement
//     la projection, qui porte une barre de commandes discrète (et répond à la télécommande) ;
//   - « deux écrans » : la régie reste sur l'ordinateur, la projection est ouverte sur le projecteur (comportement du 12/12).
// Rien n'est envoyé au serveur : c'est un réglage de l'ordinateur, comme « Écran clair / Écran foncé ».

export type ModeAnimation = 'un_ecran' | 'deux_ecrans'

const CLE = 'revolia-live:animation'

export function lireModeAnimation(): ModeAnimation {
  try {
    return window.localStorage.getItem(CLE) === 'un_ecran' ? 'un_ecran' : 'deux_ecrans'
  } catch {
    return 'deux_ecrans'
  }
}

export function memoriserModeAnimation(mode: ModeAnimation) {
  try {
    window.localStorage.setItem(CLE, mode)
  } catch {
    /* navigation privée : le choix vaut pour ce lancement seulement */
  }
}

const REPRISES = {
  projection: { libelle: 'Reprendre la projection', adresse: (id: string) => `/presenter/${id}`, fenetre: (id: string) => `revolia-projection-${id}` },
  regie: { libelle: 'Reprendre la régie', adresse: (id: string) => `/formateur/regie/${id}`, fenetre: (id: string) => `revolia-regie-${id}` },
}

/** Où reprendre une session en cours : d'abord la vue habituelle de cet ordinateur (projection en un écran, régie en deux), puis l'autre. */
export function reprises(sessionId: string): { libelle: string; adresse: string; fenetre: string }[] {
  const ordre = lireModeAnimation() === 'un_ecran' ? [REPRISES.projection, REPRISES.regie] : [REPRISES.regie, REPRISES.projection]
  return ordre.map((r) => ({ libelle: r.libelle, adresse: r.adresse(sessionId), fenetre: r.fenetre(sessionId) }))
}
