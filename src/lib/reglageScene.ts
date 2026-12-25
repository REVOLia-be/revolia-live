// Réglages de la scène projetée, mémorisés sur cet ordinateur (comme « Écran clair / Écran foncé ») :
//   - animations « vivantes » ou « calmes » (fondus simples, sans vol ni éclats). Sans choix : le réglage
//     « moins d'animations » de l'ordinateur décide ;
//   - son, coupé au départ.
import { useSyncExternalStore } from 'react'
import { mouvementReduit } from '../composants/presentateur/elementsCelebration'

const CLE_CALME = 'revolia-live:animations'
const CLE_SON = 'revolia-live:son'
const abonnes = new Set<() => void>()

function lire(cle: string): string | null {
  try {
    return window.localStorage.getItem(cle)
  } catch {
    return null
  }
}
let calme = lire(CLE_CALME) ? lire(CLE_CALME) === 'calmes' : mouvementReduit()
let son = lire(CLE_SON) === 'oui'

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CLE_CALME) calme = e.newValue ? e.newValue === 'calmes' : mouvementReduit()
    else if (e.key === CLE_SON) son = e.newValue === 'oui'
    else return
    abonnes.forEach((f) => f())
  })
}
function ecrire(cle: string, valeur: string) {
  try {
    window.localStorage.setItem(cle, valeur)
  } catch {
    /* navigation privée : le choix vaut pour cette page seulement */
  }
  abonnes.forEach((f) => f())
}
const suivre = (f: () => void) => {
  abonnes.add(f)
  return () => void abonnes.delete(f)
}

export const useAnimationsCalmes = () => useSyncExternalStore(suivre, () => calme)
export const useSon = () => useSyncExternalStore(suivre, () => son)
export const sonActif = () => son
export function changerAnimationsCalmes(v: boolean) {
  calme = v
  ecrire(CLE_CALME, v ? 'calmes' : 'vivantes')
}
export function changerSon(v: boolean) {
  son = v
  ecrire(CLE_SON, v ? 'oui' : 'non')
}
