// Place les prénoms de la salle d'attente autour du nombre de participants, sans que deux prénoms se touchent.
// Chaque prénom garde sa place quand d'autres arrivent. Si la salle se remplit, tout est rangé en plus petit ;
// au dernier palier, les plus anciens laissent la place (l'écran affiche alors « + N autres »).

export interface Place {
  x: number // centre du prénom, en px dans la zone
  y: number // centre de la lumière
}
export interface Constellation {
  palier: number
  police: number
  places: Map<string, Place>
}

/** Taille des prénoms, en % de la hauteur de l'écran, du plus aéré au plus serré. */
const PALIERS_VH = [2.9, 2.5, 2.1, 1.8, 1.5]
const POLICE_MINI = 11
const ESSAIS = 900
const ANGLE_OR = 2.399963

const tailleDe = (palier: number, hauteurEcran: number) => Math.max(POLICE_MINI, (PALIERS_VH[palier] * hauteurEcran) / 100)

/** Couleur personnelle (0 à 4) : la même sur le téléphone et sur l'écran, calculée depuis l'identifiant. */
export function couleurPersonnelle(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0
  return h % 5
}

export function disposer(
  personnes: { id: string; pseudo: string }[],
  zone: { l: number; h: number; ecran: number; centreL: number; centreH: number },
  largeurTexte: (texte: string, police: number) => number,
  avant: Constellation | null,
): Constellation {
  const depart = avant?.palier ?? 0
  for (let palier = depart; palier < PALIERS_VH.length; palier++) {
    const police = tailleDe(palier, zone.ecran)
    const dernier = palier === PALIERS_VH.length - 1
    const r = essayer(personnes, zone, police, largeurTexte, palier === depart ? avant : null, dernier)
    if (r) return { palier, police, places: r }
  }
  return { palier: 0, police: tailleDe(0, zone.ecran), places: new Map() }
}

function essayer(
  personnes: { id: string; pseudo: string }[],
  zone: { l: number; h: number; centreL: number; centreH: number },
  police: number,
  largeurTexte: (texte: string, police: number) => number,
  avant: Constellation | null,
  tolerer: boolean,
): Map<string, Place> | null {
  const places = new Map<string, Place>()
  const prises: [number, number, number, number][] = [
    [zone.l / 2 - zone.centreL / 2, zone.h / 2 - zone.centreH / 2, zone.l / 2 + zone.centreL / 2, zone.h / 2 + zone.centreH / 2],
  ]
  const boite = (p: Place, l: number): [number, number, number, number] => [p.x - l / 2 - police * 0.35, p.y - police * 0.65, p.x + l / 2 + police * 0.35, p.y + police * 1.9]
  const libre = (b: [number, number, number, number]) =>
    b[0] >= 0 && b[1] >= 0 && b[2] <= zone.l && b[3] <= zone.h && prises.every((q) => b[2] <= q[0] || b[0] >= q[2] || b[3] <= q[1] || b[1] >= q[3])

  // Les places déjà données d'abord : personne ne bouge quand quelqu'un arrive.
  const nouveaux: typeof personnes = []
  for (const p of personnes) {
    const place = avant?.places.get(p.id)
    const b = place && boite(place, Math.min(largeurTexte(p.pseudo, police), zone.l * 0.4))
    if (place && b && libre(b)) {
      places.set(p.id, place)
      prises.push(b)
    } else nouveaux.push(p)
  }
  // Au dernier palier, les plus récents passent en premier : ce sont eux qui cherchent leur prénom.
  for (const p of tolerer ? [...nouveaux].reverse() : nouveaux) {
    const l = Math.min(largeurTexte(p.pseudo, police), zone.l * 0.4)
    let trouve = false
    for (let i = 0; i < ESSAIS && !trouve; i++) {
      const t = Math.sqrt((i + 0.5) / ESSAIS)
      const a = i * ANGLE_OR
      // Étiré vers les coins : une ellipse seule laisserait les angles de la zone vides.
      const c = Math.cos(a)
      const s = Math.sin(a)
      const coin = 1 / Math.max(Math.abs(c), Math.abs(s))
      const e = 1 + (coin - 1) * 0.75
      const place = { x: zone.l / 2 + (c * e * t * zone.l) / 2, y: zone.h / 2 + (s * e * t * zone.h) / 2 }
      const b = boite(place, l)
      if (!libre(b)) continue
      places.set(p.id, place)
      prises.push(b)
      trouve = true
    }
    if (!trouve && !tolerer) return null
  }
  return places
}
