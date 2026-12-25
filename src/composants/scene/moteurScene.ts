// Moteur de la « scène vivante » (écran projeté) : chaque participant est une lumière, l'écran est fait de grains.
// Canvas 2D, aucune dépendance. Il ne connaît ni React ni la session : les écrans lui disent quoi montrer.
//
//  - LUMIÈRES : une par personne. Chacune vise une « ancre », un point calculé à partir d'un élément de la page.
//    Les éléments sont relus régulièrement : si la mise en page bouge (fenêtre, police), les lumières suivent.
//  - GRAINS : de petits points qui forment un nombre, le contour de l'horloge, ou se dispersent.
//  - Tout est calculé en secondes (même rendu à 30 ou 60 images/s). La boucle s'arrête quand plus rien ne bouge.
//  - Si l'ordinateur peine, le nombre de grains baisse tout seul.
// Couleurs : variables de src/theme.css, lues sur le canvas (elles suivent donc la charte et le mode clair / foncé).

export type Point = [number, number]
/** Élément de la page et position voulue dans son rectangle. */
export interface Ancre {
  el: Element
  ou: (r: DOMRect) => Point
  /** Rayon de la lumière à cette place ; relu avec elle (la page peut encore se mettre en place). */
  rayon?: (r: DOMRect) => number
}

export interface Lumiere {
  x: number; y: number; vx: number; vy: number
  ancre: Ancre | null
  tx: number; ty: number
  /** Raideur du ressort : plus elle est grande, plus la lumière arrive vite. */
  k: number
  rayon: number
  couleur: number
  alpha: number; alphaVise: number
  flotte: boolean
  mourante: boolean
  phase: number
  trace: number[]
  impact: (() => void) | null
}

interface Grain {
  x: number; y: number; vx: number; vy: number; tx: number; ty: number
  k: number; retard: number; alpha: number; alphaVise: number; couleur: number; taille: number; phase: number
  /** 0 = éteint ou libre, 1 = tenu par une forme, 2 = tombe (sablier). */
  tenu: 0 | 1 | 2
}

/** Couleurs : 0 accent, 1 texte, 2 à 6 = couleurs personnelles (--lumiere-1 à 5). */
export const ACCENT = 0
export const TEXTE = 1
export const PERSONNELLE = 2

const TOUR = Math.PI * 2
const MAX_GRAINS = 3600
const alea = (a: number, b: number) => a + Math.random() * (b - a)

export class MoteurScene {
  private ctx: CanvasRenderingContext2D
  private couleurs: string[] = []
  private halos: HTMLCanvasElement[] = []
  private fond = '#000'
  private grains: Grain[] = []
  private lumieres = new Map<string, Lumiere>()
  private ondes: { x: number; y: number; t: number; r: number; e: number }[] = []
  private rects = new Map<Element, DOMRect>()
  private alveoles: { el: Element; ou: (i: number, r: DOMRect) => Point; total: number; rayon: () => number } | null = null
  private sablier: { el: Element; part: () => number } | null = null
  private forme: { el: Element; peindre: (x: CanvasRenderingContext2D, e: number, r: DOMRect) => void; o: { k?: number; retard?: number; fin?: boolean } } | null = null
  private piliers: { el: Element; de: number; places: Point[]; cadre: string }[] = []
  private formeRect = ''
  private voile = 0
  private voileVise = 0
  private temps = 0
  private raf = 0
  private dernier = 0
  private images = 0
  private calmeDepuis = 0
  private qualite = 1
  private durees: number[] = []
  private L = 1
  private H = 1
  private dpr = 1
  private echantillon = document.createElement('canvas')
  private observateur: ResizeObserver
  private veille: number

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas indisponible')
    this.ctx = ctx
    for (let i = 0; i < MAX_GRAINS; i++)
      this.grains.push({ x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, k: 60, retard: 0, alpha: 0, alphaVise: 0, couleur: 0, taille: 2, phase: Math.random() * TOUR, tenu: 0 })
    this.mesurer()
    this.lireCouleurs()
    this.observateur = new ResizeObserver(() => this.mesurer())
    this.observateur.observe(canvas)
    // Boucle endormie : on vérifie deux fois par seconde que la mise en page n'a pas bougé sous les lumières.
    this.veille = window.setInterval(() => {
      if (!this.raf && this.relireRects()) this.reveiller()
    }, 500)
  }

  /** Unité de la scène : 1 pour un écran de 1600 × 900. */
  get u() {
    return Math.min(this.L / 1600, this.H / 900)
  }

  private mesurer() {
    this.L = Math.max(1, this.canvas.clientWidth)
    this.H = Math.max(1, this.canvas.clientHeight)
    let d = Math.min(window.devicePixelRatio || 1, 2)
    while (this.L * d * this.H * d > 4_200_000 && d > 1) d -= 0.25
    this.dpr = d
    this.canvas.width = Math.round(this.L * d)
    this.canvas.height = Math.round(this.H * d)
    this.reveiller()
  }

  /** À rappeler quand l'écran change de mode (clair / foncé). */
  lireCouleurs() {
    const sonde = document.createElement('span')
    this.canvas.parentElement?.append(sonde)
    const pixel = document.createElement('canvas')
    pixel.width = pixel.height = 1
    const p = pixel.getContext('2d', { willReadFrequently: true })!
    const lire = (nom: string): string => {
      sonde.style.color = `var(${nom})`
      p.clearRect(0, 0, 1, 1)
      p.fillStyle = getComputedStyle(sonde).color
      p.fillRect(0, 0, 1, 1)
      const [r, v, b] = p.getImageData(0, 0, 1, 1).data
      return `${r},${v},${b}`
    }
    const brutes = ['--projete-jauge', '--projete-texte', '--lumiere-1', '--lumiere-2', '--lumiere-3', '--lumiere-4', '--lumiere-5'].map(lire)
    this.fond = `rgb(${lire('--projete-fond')})`
    sonde.remove()
    this.couleurs = brutes.map((c) => `rgb(${c})`)
    this.halos = brutes.map((c) => {
      const h = document.createElement('canvas')
      h.width = h.height = 128
      const x = h.getContext('2d')!
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
      g.addColorStop(0, `rgba(${c},1)`)
      g.addColorStop(0.18, `rgba(${c},0.6)`)
      g.addColorStop(0.5, `rgba(${c},0.13)`)
      g.addColorStop(1, `rgba(${c},0)`)
      x.fillStyle = g
      x.fillRect(0, 0, 128, 128)
      return h
    })
    this.reveiller()
  }

  // --- Lumières -------------------------------------------------------------------------------

  private rect(el: Element): DOMRect {
    let r = this.rects.get(el)
    if (!r) this.rects.set(el, (r = el.getBoundingClientRect()))
    return r
  }

  /** Relit la place des éléments suivis. Vrai si l'un d'eux a bougé. */
  private relireRects(): boolean {
    let change = false
    for (const [el, avant] of this.rects) {
      if (!el.isConnected) {
        this.rects.delete(el)
        continue
      }
      const r = el.getBoundingClientRect()
      if (Math.abs(r.left - avant.left) + Math.abs(r.top - avant.top) + Math.abs(r.width - avant.width) + Math.abs(r.height - avant.height) > 0.5) change = true
      this.rects.set(el, r)
    }
    return change
  }

  private viser(l: Lumiere) {
    if (!l.ancre?.el.isConnected) return // l'écran a changé : la lumière garde sa dernière place
    const r = this.rect(l.ancre.el)
    ;[l.tx, l.ty] = l.ancre.ou(r)
    if (l.ancre.rayon) l.rayon = l.ancre.rayon(r)
  }

  existe(id: string) {
    return this.lumieres.has(id)
  }

  /** Lumière posée tout de suite à sa place (apparition en fondu). */
  poser(id: string, ancre: Ancre, o: { couleur?: number; rayon?: number; flotte?: boolean } = {}) {
    const l = this.creer(id, o)
    l.ancre = ancre
    this.viser(l)
    l.x = l.tx
    l.y = l.ty
    this.reveiller()
  }

  /** Lumière lancée depuis le bas de l'écran ; `impact` est appelé quand elle touche sa place. */
  lancer(id: string, ancre: Ancre, o: { couleur?: number; rayon?: number; flotte?: boolean; impact?: () => void } = {}) {
    const l = this.creer(id, o)
    l.ancre = ancre
    this.viser(l)
    l.x = Math.min(this.L * 0.95, Math.max(this.L * 0.05, l.tx + alea(-0.25, 0.25) * this.L))
    l.y = this.H + 40 * this.u
    l.vx = alea(-450, 450) * this.u
    l.vy = -alea(1500, 1900) * this.u
    l.k = 20
    l.impact = o.impact ?? null
    this.reveiller()
  }

  private creer(id: string, o: { couleur?: number; rayon?: number; flotte?: boolean }): Lumiere {
    const l: Lumiere = {
      x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, ancre: null, k: 24, rayon: o.rayon ?? 9 * this.u, couleur: o.couleur ?? ACCENT,
      alpha: 0, alphaVise: 1, flotte: o.flotte ?? false, mourante: false, phase: Math.random() * TOUR, trace: [], impact: null,
    }
    this.lumieres.set(id, l)
    return l
  }

  /** Envoie une lumière existante vers une autre place, avec un élan facultatif (unités de la scène par seconde). */
  envoyer(id: string, ancre: Ancre, o: { k?: number; elan?: Point; rayon?: number; flotte?: boolean; impact?: () => void } = {}) {
    const l = this.lumieres.get(id)
    if (!l) return
    l.impact?.() // une arrivée encore en vol compte tout de suite
    l.ancre = ancre
    this.viser(l)
    l.k = o.k ?? 30
    l.flotte = o.flotte ?? false
    if (o.rayon) l.rayon = o.rayon
    if (o.elan) {
      l.vx += o.elan[0] * this.u
      l.vy += o.elan[1] * this.u
    }
    l.impact = o.impact ?? null
    this.reveiller()
  }

  /** Change l'aspect d'une lumière en place. */
  regler(id: string, o: { alpha?: number; couleur?: number; saut?: number }) {
    const l = this.lumieres.get(id)
    if (!l) return
    if (o.alpha !== undefined) l.alphaVise = o.alpha
    if (o.couleur !== undefined) l.couleur = o.couleur
    if (o.saut) l.vy -= o.saut * this.u
    this.reveiller()
  }

  retirer(id: string) {
    const l = this.lumieres.get(id)
    if (!l) return
    l.mourante = true
    l.alphaVise = 0
    l.impact = null
    this.reveiller()
  }

  identifiants(): string[] {
    return [...this.lumieres].filter(([, l]) => !l.mourante).map(([id]) => id)
  }

  /** Toutes les lumières se rejoignent au centre de l'écran et s'éteignent. */
  rassembler() {
    for (const l of this.lumieres.values()) {
      l.ancre = null
      l.tx = this.L / 2
      l.ty = this.H / 2
      l.k = 60
      l.flotte = false
      l.mourante = true
      l.alphaVise = 0
      l.impact = null
    }
    this.reveiller()
  }

  // --- Places des réponses, sablier, nombres ----------------------------------------------------

  /** Places vides dessinées sous les lumières (une par personne attendue). */
  definirAlveoles(a: { el: Element; ou: (i: number, r: DOMRect) => Point; total: number; rayon: () => number } | null) {
    this.alveoles = a
    this.reveiller()
  }

  /** Contour de l'horloge fait de grains : la part écoulée tombe comme du sable. */
  definirSablier(s: { el: Element; part: () => number } | null) {
    const avant = this.sablier
    this.sablier = s
    if (s) {
      this.forme = null
      this.piliers = []
      const r = this.rect(s.el)
      this.sablierRect = r
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      const part = s.part()
      const n = Math.round(760 * this.qualite)
      this.grains.forEach((g, i) => {
        if (i >= n) return this.liberer(g)
        const a = Math.random() * TOUR // depuis midi, dans le sens de la montre
        if (a > part * TOUR) return this.liberer(g)
        const d = r.width * alea(0.4, 0.48)
        g.phase = a
        this.tenir(g, cx + Math.sin(a) * d, cy - Math.cos(a) * d, { k: 50, taille: 2.6, retard: 0.45, couleur: ACCENT })
      })
    } else if (avant) for (const g of this.grains) if (g.tenu === 1) this.tomber(g)
    this.reveiller()
  }

  /** Forme un texte court (une ligne ou plusieurs) avec les grains, à la place et à la taille de l'élément donné. `fin` : grains plus petits, pour un nom. */
  ecrire(el: Element, texte: string, o: { k?: number; retard?: number; fin?: boolean } = {}) {
    this.former(
      el,
      (x, e, r) => {
        const style = getComputedStyle(el)
        x.font = `${style.fontWeight} ${parseFloat(style.fontSize) * e}px ${style.fontFamily}`
        x.textAlign = 'center'
        x.textBaseline = 'middle'
        const lignes = texte.split('\n')
        lignes.forEach((l, i) => x.fillText(l, (r.left + r.width / 2) * e, (r.top + (r.height * (i + 0.5)) / lignes.length) * e))
      },
      o,
    )
  }

  /** Forme la silhouette d'une image avec les grains, là où l'image est affichée. */
  silhouette(image: HTMLImageElement, o: { k?: number; retard?: number } = {}) {
    if (!image.complete || !image.naturalWidth) return
    this.former(
      image,
      (x, e, r) => {
        const [g, h, l, t] = [r.left * e, r.top * e, r.width * e, r.height * e].map(Math.round)
        x.drawImage(image, g, h, l, t)
        // Les parties claires (yeux, spirale) restent vides : c'est ce qui rend le dessin reconnaissable.
        const d = x.getImageData(g, h, Math.max(1, l), Math.max(1, t))
        for (let i = 0; i < d.data.length; i += 4) if (d.data[i] > 150 && d.data[i + 2] > 150) d.data[i + 3] = 0
        x.putImageData(d, g, h)
      },
      o,
    )
  }

  private former(el: Element, peindre: (x: CanvasRenderingContext2D, e: number, r: DOMRect) => void, o: { k?: number; retard?: number; fin?: boolean } = {}) {
    this.sablier = null
    this.piliers = []
    this.forme = { el, peindre, o }
    const r = this.rect(el)
    this.formeRect = `${r.left | 0},${r.top | 0},${r.height | 0}`
    const e = 0.5
    const s = this.echantillon
    s.width = Math.max(1, Math.ceil(this.L * e))
    s.height = Math.max(1, Math.ceil(this.H * e))
    const x = s.getContext('2d', { willReadFrequently: true })
    if (!x) return
    peindre(x, e, r)
    const x0 = Math.max(0, Math.floor((r.left - r.width) * e))
    const y0 = Math.max(0, Math.floor((r.top - r.height / 2) * e))
    const l = Math.min(s.width - x0, Math.ceil(r.width * 3 * e))
    const h = Math.min(s.height - y0, Math.ceil(r.height * 2 * e))
    if (l < 1 || h < 1) return
    const d = x.getImageData(x0, y0, l, h).data
    const points: Point[] = []
    for (let j = 0; j < h; j++) for (let i = 0; i < l; i++) if (d[(j * l + i) * 4 + 3] > 130) points.push([(x0 + i) / e, (y0 + j) / e])
    if (!points.length) return
    for (let i = points.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[points[i], points[j]] = [points[j], points[i]]
    }
    // Assez de grains pour que le nombre se lise du fond de la salle : ils couvrent la surface des chiffres.
    const surface = points.length / (e * e)
    const n = Math.round(Math.min(MAX_GRAINS, Math.max(500, surface / (o.fin ? 5 : 14))) * this.qualite)
    const taille = Math.max(2, Math.sqrt((surface / n) * 0.85))
    const cibles = Array.from({ length: n }, (_, i) => points[i % points.length]).sort((a, b) => a[0] - b[0])
    const lot = this.grains.slice(0, n).sort((a, b) => a.x - b.x)
    lot.forEach((g, i) => {
      if (g.alpha < 0.02 && !g.tenu) {
        g.x = cibles[i][0] + alea(-1, 1) * r.height
        g.y = cibles[i][1] + alea(-1, 1) * r.height
      }
      this.tenir(g, cibles[i][0] + alea(-1, 1), cibles[i][1] + alea(-1, 1), { k: (o.k ?? 110) * alea(0.7, 1.3), taille, retard: o.retard ?? 0, couleur: ACCENT })
    })
    for (let i = n; i < MAX_GRAINS; i++) this.liberer(this.grains[i])
    this.reveiller()
  }

  private tenir(g: Grain, x: number, y: number, o: { k: number; taille: number; retard: number; couleur: number }) {
    if (g.alpha < 0.02) {
      if (!g.x && !g.y) {
        g.x = x + alea(-300, 300) * this.u
        g.y = y + alea(-300, 300) * this.u
      }
      g.vx = g.vy = 0
    }
    g.tx = x
    g.ty = y
    g.tenu = 1
    g.k = o.k
    g.taille = o.taille
    g.couleur = o.couleur
    g.retard = Math.random() * o.retard
    g.alphaVise = 1
  }

  private liberer(g: Grain) {
    g.tenu = 0
    g.alphaVise = 0
  }

  private tomber(g: Grain) {
    g.tenu = 2
    g.alphaVise = 0
    g.vx = alea(-30, 30) * this.u
    g.vy = 30 * this.u
  }

  /**
   * Remplit un élément de grains montés depuis le bas de l'écran (une marche du podium).
   * Plusieurs marches tiennent ensemble. `trou` : élément dont le texte doit rester dégagé.
   */
  elever(el: Element, o: { part: number; couleur?: number; k?: number; trou?: Element | null }) {
    this.forme = null
    this.sablier = null
    const r = this.rect(el)
    const de = this.piliers.reduce((a, p) => Math.max(a, p.de + p.places.length), 0)
    const n = Math.min(MAX_GRAINS - de, Math.round(MAX_GRAINS * o.part))
    const t = o.trou?.getBoundingClientRect()
    const marge = 8 * this.u
    const places: Point[] = []
    for (let essais = n * 4; places.length < n && essais > 0; essais--) {
      const crete = Math.random() < 0.16 // le bord du haut, plus dense, dessine la marche
      const p: Point = [Math.random(), crete ? Math.random() * 0.02 : Math.pow(Math.random(), 1.25)]
      const x = r.left + p[0] * r.width
      const y = r.top + p[1] * r.height
      if (t && x > t.left - marge && x < t.right + marge && y > t.top - marge && y < t.bottom + marge) continue
      places.push(p)
    }
    const pilier = { el, de, places, cadre: '' }
    this.piliers.push(pilier)
    places.forEach((p, i) => {
      const g = this.grains[de + i]
      g.x = r.left + Math.random() * r.width
      g.y = this.H + alea(0, 60) * this.u
      g.vx = g.vy = 0
      g.alpha = 0.03
      this.tenir(g, 0, 0, { k: (o.k ?? 20) * alea(0.7, 1.4), taille: 4.2 * Math.max(0.7, this.u), retard: 0.4, couleur: Math.random() < 0.1 ? TEXTE : (o.couleur ?? ACCENT) })
      // Plus on descend, plus la marche se fond dans la scène.
      g.alphaVise = p[1] < 0.03 ? 1 : 1 - 0.65 * p[1] * alea(0.6, 1)
    })
    this.placerPilier(pilier)
    this.reveiller()
  }

  private cadre(el: Element) {
    const r = this.rect(el)
    return `${r.left | 0},${r.top | 0},${r.width | 0},${r.height | 0}`
  }

  private placerPilier(p: { el: Element; de: number; places: Point[]; cadre: string }) {
    const r = this.rect(p.el)
    p.cadre = this.cadre(p.el)
    p.places.forEach(([x, y], i) => {
      const g = this.grains[p.de + i]
      g.tx = r.left + x * r.width
      g.ty = r.top + y * r.height
    })
  }

  /** Fait tourner les grains autour d'un point, avant de former autre chose. */
  tourbillon(x: number, y: number) {
    this.forme = null
    for (const g of this.grains) {
      if (g.alpha < 0.05) continue
      const dx = g.x - x
      const dy = g.y - y
      const q = alea(0.5, 1.8)
      g.tenu = 0
      g.vx += (-dy * 4.2 + dx * 1.5) * q
      g.vy += (dx * 4.2 + dy * 1.5) * q
    }
    this.reveiller()
  }

  /** Les grains s'envolent dans toutes les directions. */
  disperser(force = 1500) {
    this.forme = null
    this.piliers = []
    this.sablier = null
    for (const g of this.grains) {
      if (g.alpha > 0.05) {
        const a = Math.random() * TOUR
        const v = force * this.u * alea(0.2, 1.2)
        g.vx += Math.cos(a) * v
        g.vy += Math.sin(a) * v
      }
      this.liberer(g)
    }
    this.reveiller()
  }

  /** Éclats qui partent du bord d'un élément (la bonne réponse). */
  eclater(el: Element, n = 700) {
    this.forme = null
    this.piliers = []
    const r = this.rect(el)
    const tour = 2 * (r.width + r.height)
    const total = Math.min(MAX_GRAINS, Math.round(n * this.qualite))
    for (let i = 0; i < total; i++) {
      const g = this.grains[i]
      let q = Math.random() * tour
      if (q < r.width) [g.x, g.y] = [r.left + q, r.top]
      else if ((q -= r.width) < r.height) [g.x, g.y] = [r.right, r.top + q]
      else if ((q -= r.height) < r.width) [g.x, g.y] = [r.right - q, r.bottom]
      else [g.x, g.y] = [r.left, r.bottom - (q - r.width)]
      const a = Math.atan2((g.y - r.top - r.height / 2) * 5, g.x - r.left - r.width / 2) + alea(-0.35, 0.35)
      const v = (150 + Math.random() * Math.random() * 1200) * this.u
      g.vx = Math.cos(a) * v
      g.vy = Math.sin(a) * v
      g.alpha = 1
      g.couleur = Math.random() < 0.3 ? TEXTE : ACCENT
      g.taille = alea(2, 4) * Math.max(0.8, this.u)
      this.liberer(g)
    }
    this.reveiller()
  }

  /** Pousse les grains autour d'un point. */
  choc(x: number, y: number, force: number, rayon: number) {
    const R = rayon * this.u
    for (const g of this.grains) {
      if (g.tenu !== 1) continue
      const dx = g.x - x
      const dy = g.y - y
      const d = Math.hypot(dx, dy) || 1
      if (d > R) continue
      const p = force * this.u * (1 - d / R) * alea(0.4, 1.4)
      g.vx += (dx / d) * p
      g.vy += (dy / d) * p
    }
  }

  onde(x: number, y: number, rayon: number, epaisseur = 5) {
    this.ondes.push({ x, y, t: 0, r: rayon * this.u, e: epaisseur * this.u })
    this.reveiller()
  }

  ondeSur(el: Element, rayon: number, epaisseur = 5) {
    const r = this.rect(el)
    this.onde(r.left + r.width / 2, r.top + r.height / 2, rayon, epaisseur)
  }

  /** Assombrit la scène (0 à 1) sous les lumières. */
  assombrir(v: number) {
    this.voileVise = v
    this.reveiller()
  }

  /** Tout s'éteint en douceur (écran sans mise en scène). */
  eteindre() {
    for (const id of this.lumieres.keys()) this.retirer(id)
    this.alveoles = null
    this.sablier = null
    this.forme = null
    this.piliers = []
    this.voileVise = 0
    for (const g of this.grains) this.liberer(g)
    this.reveiller()
  }

  // --- Boucle ------------------------------------------------------------------------------------

  private reveiller() {
    this.calmeDepuis = 0
    if (this.raf) return
    this.dernier = 0
    this.raf = requestAnimationFrame(this.image)
  }

  private image = (t: number) => {
    this.raf = 0
    const brut = this.dernier ? t - this.dernier : 16
    this.dernier = t
    this.surveiller(brut)
    // Après un blocage (onglet en arrière-plan), on ne rattrape pas plus d'un dixième de seconde.
    let reste = Math.min(0.1, brut / 1000)
    if (++this.images % 6 === 0 && this.relireRects()) this.calmeDepuis = 0
    let bouge = false
    while (reste > 0.0005) {
      const h = Math.min(1 / 60, reste)
      reste -= h
      bouge = this.avancer(h) || bouge
    }
    this.dessiner()
    this.calmeDepuis = bouge ? 0 : this.calmeDepuis + brut
    if (this.calmeDepuis < 700) this.raf = requestAnimationFrame(this.image)
  }

  private surveiller(ms: number) {
    if (ms > 250) return // onglet revenu au premier plan : pas une mesure
    this.durees.push(ms)
    if (this.durees.length < 40) return
    const m = this.durees.reduce((a, b) => a + b, 0) / this.durees.length
    this.durees = []
    if (m > 26 && this.qualite > 0.4) this.qualite *= 0.75
  }

  private avancer(h: number): boolean {
    this.temps += h
    let bouge = this.sablier !== null || this.ondes.length > 0

    if (this.forme?.el.isConnected) {
      const r = this.rect(this.forme.el)
      if (`${r.left | 0},${r.top | 0},${r.height | 0}` !== this.formeRect) this.former(this.forme.el, this.forme.peindre, { ...this.forme.o, retard: 0 })
    }
    for (const p of this.piliers) if (p.el.isConnected && this.cadre(p.el) !== p.cadre) this.placerPilier(p)
    if (this.sablier) {
      const limite = this.sablier.part() * TOUR
      const r = this.rect(this.sablier.el)
      const avant = this.sablierRect ?? r
      for (const g of this.grains) {
        if (g.tenu !== 1) continue
        if (g.phase > limite) this.tomber(g)
        else if (r !== avant) {
          // L'horloge a bougé ou changé de taille : l'anneau de grains la suit.
          g.tx = r.left + r.width / 2 + (g.tx - avant.left - avant.width / 2) * (r.width / avant.width)
          g.ty = r.top + r.height / 2 + (g.ty - avant.top - avant.height / 2) * (r.width / avant.width)
        }
      }
      this.sablierRect = r
    }

    for (const g of this.grains) {
      if (g.alpha < 0.01 && g.alphaVise === 0) {
        g.alpha = 0
        continue
      }
      if (g.retard > 0) {
        g.retard -= h
        bouge = true
        continue
      }
      if (g.tenu === 1) {
        const f = 1.75 * Math.sqrt(g.k)
        g.vx += ((g.tx - g.x) * g.k - g.vx * f) * h
        g.vy += ((g.ty - g.y) * g.k - g.vy * f) * h
      } else {
        const f = 1 - (g.tenu === 2 ? 0.4 : 2.4) * h
        g.vx *= f
        g.vy = g.vy * f + (g.tenu === 2 ? 260 : 90) * this.u * h
      }
      g.x += g.vx * h
      g.y += g.vy * h
      g.alpha += (g.alphaVise - g.alpha) * Math.min(1, h * (g.tenu === 1 ? 6 : g.tenu === 2 ? 6.5 : 1.9)) // le sable s'efface avant d'atteindre les propositions
      if (g.tenu !== 1 || Math.abs(g.vx) + Math.abs(g.vy) > 2 || Math.abs(g.alphaVise - g.alpha) > 0.02) bouge = true
    }

    for (const [id, l] of this.lumieres) {
      if (l.ancre) this.viser(l)
      const f = 1.5 * Math.sqrt(l.k)
      l.vx += ((l.tx - l.x) * l.k - l.vx * f) * h
      l.vy += ((l.ty - l.y) * l.k - l.vy * f) * h
      l.x += l.vx * h
      l.y += l.vy * h
      l.alpha += (l.alphaVise - l.alpha) * Math.min(1, h * (l.mourante ? 4 : 7))
      const v = Math.abs(l.vx) + Math.abs(l.vy)
      if (l.impact && Math.hypot(l.tx - l.x, l.ty - l.y) < 26 * this.u) {
        const fait = l.impact
        l.impact = null
        fait()
      }
      l.trace.push(l.x, l.y)
      if (l.trace.length > 30) l.trace.splice(0, 2)
      if (l.flotte || v > 2 || Math.abs(l.alphaVise - l.alpha) > 0.02) bouge = true
      if (l.mourante && l.alpha < 0.02) this.lumieres.delete(id)
    }
    for (const o of this.ondes) o.t += h
    this.ondes = this.ondes.filter((o) => o.t < 1.1)
    this.voile += (this.voileVise - this.voile) * Math.min(1, h * 4)
    if (Math.abs(this.voileVise - this.voile) > 0.01) bouge = true
    return bouge
  }
  /** Rectangle de l'horloge quand les grains ont reçu leur place. */
  private sablierRect: DOMRect | null = null

  private dessiner() {
    const c = this.ctx
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    c.globalAlpha = 1
    c.clearRect(0, 0, this.L, this.H)
    if (this.voile > 0.01) {
      c.globalAlpha = this.voile
      c.fillStyle = this.fond
      c.fillRect(0, 0, this.L, this.H)
    }

    if (this.alveoles?.el.isConnected) {
      const a = this.alveoles
      const r = this.rect(a.el)
      c.globalAlpha = 0.45
      c.strokeStyle = this.couleurs[TEXTE]
      c.lineWidth = Math.max(1.2, 2 * this.u)
      const rayon = a.rayon()
      for (let i = 0; i < a.total; i++) {
        const [x, y] = a.ou(i, r)
        c.beginPath()
        c.arc(x, y, rayon, 0, TOUR)
        c.stroke()
      }
    }

    // Grains regroupés par couleur et par transparence : quelques tracés au lieu de milliers.
    const lots: Grain[][] = []
    for (const g of this.grains) {
      if (g.alpha < 0.03) continue
      const cle = g.couleur * 4 + Math.min(3, Math.floor(g.alpha * 4))
      ;(lots[cle] ??= []).push(g)
    }
    c.lineCap = 'round'
    lots.forEach((lot, cle) => {
      c.globalAlpha = ((cle % 4) + 1) / 4
      c.fillStyle = c.strokeStyle = this.couleurs[Math.floor(cle / 4)]
      const vifs: Grain[] = []
      c.beginPath()
      for (const g of lot) {
        if (Math.abs(g.vx) + Math.abs(g.vy) > 260 * this.u) vifs.push(g)
        else c.rect(g.x - g.taille / 2, g.y - g.taille / 2, g.taille, g.taille)
      }
      c.fill()
      if (vifs.length) {
        c.lineWidth = 2.4 * Math.max(0.8, this.u)
        c.beginPath()
        for (const g of vifs) {
          c.moveTo(g.x, g.y)
          c.lineTo(g.x - g.vx * 0.022, g.y - g.vy * 0.022)
        }
        c.stroke()
      }
    })

    c.strokeStyle = this.couleurs[ACCENT]
    for (const o of this.ondes) {
      const q = 1 - Math.pow(1 - o.t / 1.1, 3)
      c.globalAlpha = (1 - o.t / 1.1) * 0.8
      c.lineWidth = o.e * (1 - q) + 0.5
      c.beginPath()
      c.arc(o.x, o.y, o.r * q, 0, TOUR)
      c.stroke()
    }

    for (const l of this.lumieres.values()) {
      if (l.alpha < 0.02) continue
      const n = l.trace.length
      c.strokeStyle = this.couleurs[l.couleur]
      for (let i = 2; i < n; i += 2) {
        if (Math.hypot(l.trace[i] - l.trace[i - 2], l.trace[i + 1] - l.trace[i - 1]) < 2.5) continue
        c.globalAlpha = (l.alpha * i * 0.6) / n
        c.lineWidth = (l.rayon * 1.5 * i) / n
        c.beginPath()
        c.moveTo(l.trace[i - 2], l.trace[i - 1])
        c.lineTo(l.trace[i], l.trace[i + 1])
        c.stroke()
      }
      const pouls = l.flotte ? 0.62 + 0.18 * Math.sin(this.temps * 1.8 + l.phase) : 0.72
      const R = l.rayon * 3.6
      c.globalAlpha = l.alpha * pouls
      c.drawImage(this.halos[l.couleur], l.x - R, l.y - R, 2 * R, 2 * R)
      c.globalAlpha = l.alpha
      c.fillStyle = this.couleurs[l.couleur]
      c.beginPath()
      c.arc(l.x, l.y, l.rayon, 0, TOUR)
      c.fill()
    }
    c.globalAlpha = 1
  }

  detruire() {
    if (this.raf) cancelAnimationFrame(this.raf)
    this.raf = 1 // plus aucun réveil possible
    window.clearInterval(this.veille)
    this.observateur.disconnect()
    this.lumieres.clear()
    this.rects.clear()
  }
}
