// Sons de la projection, fabriqués par le navigateur : aucun fichier, aucun service.
// Coupés au départ (src/lib/reglageScene.ts). Un navigateur n'autorise le son qu'après un clic ou une touche
// dans la fenêtre : tant que ce n'est pas arrivé, rien ne joue, et rien ne casse.
import { sonActif } from './reglageScene'

let contexte: AudioContext | null = null
let bus: GainNode | null = null

/** À appeler depuis un clic ou une touche : débloque le son. */
export function debloquerSon() {
  if (!sonActif() || typeof AudioContext === 'undefined') return
  if (!contexte) {
    contexte = new AudioContext()
    bus = contexte.createGain()
    bus.gain.value = 0.5
    const echo = contexte.createDelay(1)
    const retour = contexte.createGain()
    echo.delayTime.value = 0.27
    retour.gain.value = 0.3
    bus.connect(contexte.destination)
    bus.connect(echo)
    echo.connect(retour)
    retour.connect(echo)
    retour.connect(contexte.destination)
  }
  if (contexte.state === 'suspended') void contexte.resume().catch(() => {})
}

function note(f: number, duree = 0.5, volume = 0.1, type: OscillatorType = 'sine', dans = 0, vers?: number) {
  if (!sonActif() || !contexte || !bus || contexte.state !== 'running') return
  const t = contexte.currentTime + dans
  const o = contexte.createOscillator()
  const v = contexte.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (vers) o.frequency.exponentialRampToValueAtTime(vers, t + duree)
  v.gain.setValueAtTime(0, t)
  v.gain.linearRampToValueAtTime(volume, t + 0.012)
  v.gain.exponentialRampToValueAtTime(0.0001, t + duree)
  o.connect(v)
  v.connect(bus)
  o.start(t)
  o.stop(t + duree + 0.05)
}

const GAMME = [523, 587, 659, 784, 880, 1047, 1175, 1319]
let dernierTintement = 0

export const sons = {
  /** Une lumière se pose. Pas plus d'une note toutes les 45 ms, même si toute la salle répond d'un coup. */
  tintement(i: number) {
    const t = performance.now()
    if (t - dernierTintement < 45) return
    dernierTintement = t
    note(GAMME[Math.abs(i) % 8], 0.6, 0.07)
  },
  battement() {
    note(110, 1.1, 0.4, 'sine', 0, 38)
    note(220, 0.25, 0.08, 'triangle')
  },
  depart: () => note(1047, 1.2, 0.1),
  recherche: (i: number) => note(196 + i * 12, 0.18, 0.12, 'triangle'),
  montee(duree: number) {
    note(70, duree, 0.2, 'sine', 0, 150)
    note(140, duree, 0.05, 'sawtooth', 0, 300)
  },
  accord: () => [262, 330, 392, 523, 659, 784].forEach((f, i) => note(f, 2.4, 0.09, 'triangle', i * 0.05)),
  complet: () => [523, 659, 880, 1319].forEach((f, i) => note(f, 0.8, 0.08, 'triangle', i * 0.07)),
}
