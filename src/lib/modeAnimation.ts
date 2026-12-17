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

/** Où reprendre une session en cours : la projection (un écran) ou la régie (deux écrans). */
export function lienReprise(sessionId: string): { adresse: string; libelle: string } {
  return lireModeAnimation() === 'un_ecran'
    ? { adresse: `/presenter/${sessionId}`, libelle: 'Reprendre la projection' }
    : { adresse: `/formateur/regie/${sessionId}`, libelle: 'Reprendre la régie' }
}
