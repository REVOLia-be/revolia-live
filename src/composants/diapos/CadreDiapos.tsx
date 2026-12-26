import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import type { Lecture, MouvementDiapo } from '../../lib/diapos/lireExport'

// Les slides en plein cadre. Le fichier de Claude est montré dans un cadre SANS script (sandbox) : c'est cette page
// qui joue les fondus et les apparitions, avec les réglages d'animation écrits dans le fichier.
// Le cadre garde toutes les slides prêtes : changer de slide est immédiat, même sans connexion.

const FONDU_MS = 400

export default function CadreDiapos({
  lecture,
  cle,
  pas,
  calme = false,
  onAvancer,
  className = '',
}: {
  lecture: Lecture
  /** Slide montrée ; null : aucune (le cadre reste prêt). */
  cle: string | null
  pas: number
  calme?: boolean
  /** Clic sur la slide, en dehors d'un lien. */
  onAvancer?: () => void
  className?: string
}) {
  const boite = useRef<HTMLDivElement>(null)
  const cadre = useRef<HTMLIFrameElement>(null)
  const [pret, setPret] = useState(false)
  const [zone, setZone] = useState({ l: 0, h: 0 })
  const precedent = useRef<{ cle: string | null; pas: number }>({ cle: null, pas: 0 })
  const { largeur, hauteur } = lecture
  const echelle = Math.min(zone.l / largeur, zone.h / hauteur)
  const mouvement = cle ? lecture.mouvements.get(cle) : undefined

  useLayoutEffect(() => {
    const b = boite.current
    if (!b) return
    const mesurer = () => setZone({ l: b.clientWidth, h: b.clientHeight })
    mesurer()
    const o = new ResizeObserver(mesurer)
    o.observe(b)
    return () => o.disconnect()
  }, [])

  useLayoutEffect(() => {
    const doc = cadre.current?.contentDocument
    if (!pret || !doc) return
    const avant = precedent.current
    precedent.current = { cle, pas }
    if (!cle || !mouvement) return
    const section = doc.getElementById(cle)
    if (!section) return
    const memeSlide = avant.cle === cle
    const suite = memeSlide && pas === avant.pas + 1
    poserEtat(section, mouvement, pas, suite ? (calme ? 'fondu' : 'joue') : 'fixe')
    if (memeSlide) return
    const sortante = avant.cle ? doc.getElementById(avant.cle) : null
    for (const s of doc.querySelectorAll<HTMLElement>('.montree')) if (s !== sortante) s.classList.remove('montree')
    section.classList.add('montree')
    if (!sortante) return
    section.getAnimations().forEach((a) => a.cancel())
    sortante.style.zIndex = '0'
    section.style.zIndex = '1'
    const cacher = () => {
      if (precedent.current.cle !== avant.cle) sortante.classList.remove('montree')
    }
    if (calme || mouvement.transition === 'none') return cacher()
    const fondu = section.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FONDU_MS, easing: 'ease' })
    fondu.onfinish = cacher
  }, [pret, cle, pas, mouvement, calme])

  // Le cadre laisse passer la souris (le clavier reste donc toujours à la page) : on retrouve nous-mêmes le lien sous le curseur.
  const lienSous = (e: MouseEvent) => {
    const r = cadre.current?.getBoundingClientRect()
    const doc = cadre.current?.contentDocument
    if (!r || !doc || !echelle) return null
    const sous = doc.elementFromPoint((e.clientX - r.left) / echelle, (e.clientY - r.top) / echelle)
    const lien = sous?.closest('a[href], [data-link]')
    const adresse = lien?.getAttribute('href') ?? lien?.getAttribute('data-link') ?? null
    return adresse && /^https?:\/\//i.test(adresse) ? adresse : null
  }

  return (
    <div
      ref={boite}
      data-slide={cle ?? undefined}
      data-pas={cle ? pas : undefined}
      className={`relative overflow-hidden ${className}`}
      style={{ background: mouvement?.fond }}
      onMouseMove={onAvancer && ((e) => (e.currentTarget.style.cursor = lienSous(e) ? 'pointer' : ''))}
      onClick={
        onAvancer &&
        ((e) => {
          const lien = lienSous(e)
          if (lien) window.open(lien, '_blank', 'noopener,noreferrer')
          else onAvancer()
        })
      }
    >
      <iframe
        ref={cadre}
        title="Slide projetée"
        sandbox="allow-same-origin"
        srcDoc={lecture.page}
        tabIndex={-1}
        onLoad={() => setPret(true)}
        className="pointer-events-none absolute border-0"
        style={{
          width: largeur,
          height: hauteur,
          left: (zone.l - largeur * echelle) / 2,
          top: (zone.h - hauteur * echelle) / 2,
          transform: `scale(${echelle || 0.001})`,
          transformOrigin: '0 0',
        }}
      />
    </div>
  )
}

function trouver(section: Element, repere: string): HTMLElement | null {
  const [bloc, noeud] = repere.split('\0')
  const b = section.querySelector<HTMLElement>(`[data-frame-id="${CSS.escape(bloc)}"]`)
  return noeud === undefined ? b : b?.querySelector<HTMLElement>(`[data-node-path="${CSS.escape(noeud)}"]`) ?? null
}

/** Met la slide dans l'état atteint après `pas` clics ; « joue » : l'animation du dernier clic se voit. */
function poserEtat(section: HTMLElement, m: MouvementDiapo, pas: number, maniere: 'fixe' | 'joue' | 'fondu') {
  const arrivee = m.arrets[Math.min(pas, m.arrets.length - 1)] ?? 0
  const depart = pas > 0 ? m.arrets[pas - 1] ?? 0 : 0
  section.querySelectorAll('[data-cachee]').forEach((e) => e.removeAttribute('data-cachee'))
  const animees = new Set(m.animations.map((a) => a.key))
  const etape = m.etapes[arrivee] ?? {}
  for (const k of [...(etape.hidden ?? []), ...(etape.unseen ?? []).filter((x) => !animees.has(x))]) trouver(section, k)?.setAttribute('data-cachee', '')

  const elements = new Map<string, HTMLElement | null>()
  for (const a of m.animations) {
    if (elements.has(a.key)) continue
    const e = trouver(section, a.key)
    e?.getAnimations().forEach((x) => x.cancel())
    elements.set(a.key, e)
  }
  let attente = 0
  for (let n = 0; n < m.etapes.length; n++) {
    let duree = 0
    for (const a of m.animations.filter((x) => x.step === n)) {
      const e = elements.get(a.key)
      if (!e || !a.spec) continue
      const enCours = n > depart && n <= arrivee && maniere !== 'fixe'
      try {
        const options = { ...a.spec.options }
        if (enCours && maniere === 'joue') options.delay = Number(options.delay ?? 0) + attente
        const lecture = e.animate(a.spec.keyframes, options)
        if (n > arrivee) {
          lecture.pause()
          lecture.currentTime = 0
        } else if (!enCours || maniere === 'fondu') lecture.finish()
        else {
          const fin = Number(lecture.effect?.getComputedTiming().endTime ?? 0)
          if (Number.isFinite(fin)) duree = Math.max(duree, fin - attente)
        }
        if (enCours && maniere === 'fondu') e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 })
      } catch {
        /* animation inconnue du navigateur (ou sans fin) : l'élément reste visible */
      }
    }
    attente += duree
  }
}
