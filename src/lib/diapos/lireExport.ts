// Lecture d'un export HTML de Claude (menu « Export » d'un support créé avec Claude Design).
//
// Le fichier contient les slides, leurs notes, leurs apparitions (bloc « deck-motion ») et le programme de lecture de Claude.
// Ce programme n'est JAMAIS exécuté : le fichier est nettoyé, montré dans un cadre sans script, et c'est REVOLia Live
// qui joue les fondus et les apparitions (src/composants/diapos/CadreDiapos.tsx). Rien n'est chargé depuis Internet.

import type { DiapoLue } from './modele'

interface Etape {
  hidden?: string[]
  unseen?: string[]
  auto?: boolean
}
export interface Animation {
  key: string
  step: number
  spec?: { keyframes: Keyframe[] | PropertyIndexedKeyframes; options: KeyframeAnimationOptions }
}
export interface MouvementDiapo {
  transition: string
  fond: string
  etapes: Etape[]
  animations: Animation[]
  /** Étape du fichier atteinte après 0, 1, 2… clics (les étapes automatiques s'enchaînent sans clic). */
  arrets: number[]
}

export interface Lecture {
  largeur: number
  hauteur: number
  diapos: DiapoLue[]
  mouvements: Map<string, MouvementDiapo>
  /** Page complète, nettoyée, pour la projection. */
  page: string
  /** Page d'une seule slide, avec le strict nécessaire (vignettes). */
  vignette: (cle: string) => string
  /** Slides contenant une vidéo ou une page intégrée : elles ne peuvent pas s'afficher ici. */
  integrations: string[]
}

export class ErreurSupport extends Error {}

const PAS_UN_EXPORT =
  "Ce fichier n'est pas un export HTML de Claude. Dans ton support, ouvre « Export », puis « More formats », choisis « HTML », et dépose le fichier obtenu ici."

export const PROTECTION =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; media-src data:; style-src 'unsafe-inline'\">"

/** Les règles du cadre : une seule slide visible, les autres prêtes derrière. */
const HABILLAGE = `<style>
html,body{margin:0;padding:0;background:transparent;overflow:hidden}
section.deck-slide.deck-slide{display:none;position:absolute;inset:0;margin:0}
section.deck-slide.deck-slide.montree{display:block}
.deck-pager,.deck-nav,.deck-menu{display:none!important}
[data-cachee]{visibility:hidden!important}
*{scrollbar-width:none}
</style>`

const INTERDITS = 'script,link,base,iframe,object,embed,form,noscript,template,portal,meta[http-equiv]'

function nettoyer(doc: Document) {
  doc.querySelectorAll(INTERDITS).forEach((e) => e.remove())
  for (const e of doc.querySelectorAll('*')) {
    for (const a of [...e.attributes]) {
      if (/^on/i.test(a.name) || a.name === 'srcdoc' || /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name)
    }
  }
}

const texteDe = (e: Element) => {
  const copie = e.cloneNode(true) as Element
  copie.querySelectorAll('style').forEach((s) => s.remove())
  // Une espace entre les blocs, sinon deux mots voisins se collent.
  copie.querySelectorAll('*').forEach((x) => x.append(' '))
  return (copie.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function lireExport(html: string): Lecture {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const sections = [...doc.querySelectorAll<HTMLElement>('section.deck-slide')]
  if (sections.length === 0) throw new ErreurSupport(PAS_UN_EXPORT)
  if (sections.length > 500) throw new ErreurSupport('Ce support dépasse 500 slides : découpe-le en plusieurs fichiers.')

  let mouvement: { w?: number; h?: number; slides?: Record<string, unknown>[] } = {}
  try {
    mouvement = JSON.parse(doc.getElementById('deck-motion')?.textContent ?? '{}') ?? {}
  } catch {
    /* sans ce bloc : les slides s'affichent, sans apparitions */
  }
  const integrations: string[] = []
  sections.forEach((s, i) => {
    const embeds = mouvement.slides?.[i]?.embeds
    if (s.querySelector('iframe,video,object,embed') || (Array.isArray(embeds) && embeds.length > 0)) integrations.push(s.dataset.label || `Slide ${i + 1}`)
  })
  nettoyer(doc)

  const mouvements = new Map<string, MouvementDiapo>()
  const diapos = sections.map((s, i): DiapoLue => {
    const cle = s.id || String(i + 1)
    s.id = cle
    const m = mouvement.slides?.[i] ?? {}
    const etapes = Array.isArray(m.steps) && m.steps.length > 0 ? (m.steps as Etape[]) : [{}]
    const arrets = etapes.flatMap((_, e) => (etapes[e + 1]?.auto ? [] : [e]))
    mouvements.set(cle, {
      transition: typeof m.transition === 'string' ? m.transition : 'fade',
      fond: typeof m.bg === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d., %]+\))$/i.test(m.bg) ? m.bg : 'rgb(0, 0, 0)',
      etapes,
      animations: Array.isArray(m.plays) ? (m.plays as Animation[]) : [],
      arrets,
    })
    const texte = texteDe(s)
    const titre = (s.dataset.label ?? '').trim() || texte.slice(0, 80) || `Slide ${i + 1}`
    return { cle, titre: titre.slice(0, 200), notes: (s.dataset.speakerNotes ?? '').trim().slice(0, 8000), pas: arrets.length - 1, texte }
  })
  if (new Set(diapos.map((d) => d.cle)).size !== diapos.length) throw new ErreurSupport(PAS_UN_EXPORT)

  const corps = doc.querySelector('main') ?? doc.body
  const styles = [...doc.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n')
  const ouverture = (corps.cloneNode(false) as Element).outerHTML.replace(/<\/[a-z]+>$/i, '')
  const page = (css: string, contenu: string) =>
    `<!DOCTYPE html><html><head><meta charset="utf-8">${PROTECTION}<style>${css.replace(/<\/style/gi, '')}</style>${HABILLAGE}</head><body>${ouverture}${contenu}</${corps.tagName.toLowerCase()}></body></html>`

  let allege: string | null = null
  const parCle = new Map(sections.map((s) => [s.id, s]))
  return {
    largeur: Number(mouvement.w) || 1920,
    hauteur: Number(mouvement.h) || 1080,
    diapos,
    mouvements,
    page: page(styles, sections.map((s) => s.outerHTML).join('')),
    vignette: (cle) => {
      allege ??= alleger(styles, doc)
      const s = parCle.get(cle)?.cloneNode(true) as Element | undefined
      s?.classList.add('montree')
      s?.removeAttribute('data-speaker-notes')
      return page(allege, s?.outerHTML ?? '')
    },
    integrations,
  }
}

/** Garde seulement les règles utiles aux slides : l'export contient aussi tout l'habillage de l'application de Claude. */
function alleger(css: string, doc: Document): string {
  let feuille: CSSStyleSheet
  try {
    feuille = new CSSStyleSheet()
    feuille.replaceSync(css)
  } catch {
    return css
  }
  const sert = (selecteur: string) => {
    if (/:root|:host|\bhtml\b|\bbody\b/.test(selecteur)) return true
    try {
      return doc.querySelector(selecteur.replace(/::?(before|after|marker|first-letter|first-line|placeholder|selection|backdrop)\b/g, '') || '*') !== null
    } catch {
      return true
    }
  }
  const trier = (regles: CSSRuleList): string[] =>
    [...regles].flatMap((r) => {
      if (r instanceof CSSStyleRule) return sert(r.selectorText) ? [r.cssText] : []
      if (r instanceof CSSMediaRule) return [`@media ${r.conditionText}{${trier(r.cssRules).join('')}}`]
      if (r instanceof CSSSupportsRule) return [`@supports ${r.conditionText}{${trier(r.cssRules).join('')}}`]
      return [r.cssText]
    })
  const gardees = trier(feuille.cssRules)

  // Variables définies mais jamais utilisées : des centaines dans chaque export.
  const lire = (texte: string) => [...texte.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1])
  const definitions = new Map<string, string[]>()
  for (const r of gardees) for (const m of r.matchAll(/(--[\w-]+)\s*:([^;}]*)/g)) definitions.set(m[1], [...(definitions.get(m[1]) ?? []), m[2]])
  const utiles = new Set<string>()
  const attente = [...lire(doc.body.innerHTML), ...gardees.flatMap((r) => lire(r.replace(/--[\w-]+\s*:[^;}]*/g, '')))]
  while (attente.length > 0) {
    const v = attente.pop()!
    if (utiles.has(v)) continue
    utiles.add(v)
    for (const d of definitions.get(v) ?? []) attente.push(...lire(d))
  }
  return gardees.map((r) => r.replace(/(--[\w-]+)\s*:[^;}]*;?/g, (tout, nom: string) => (utiles.has(nom) ? tout : ''))).join('\n')
}
