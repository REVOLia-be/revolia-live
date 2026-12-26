import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Lecture } from '../../lib/diapos/lireExport'

// Petite image fidèle d'une slide, dessinée par le navigateur (tout ce qui apparaît au clic est visible).
// Seules les vignettes à l'écran sont dessinées.
export default function Vignette({ lecture, cle, titre, className = '' }: { lecture: Lecture | null; cle: string; titre: string; className?: string }) {
  const boite = useRef<HTMLDivElement>(null)
  const [vue, setVue] = useState(false)
  const [largeur, setLargeur] = useState(0)
  useLayoutEffect(() => {
    const b = boite.current
    if (!b) return
    const o = new ResizeObserver(() => setLargeur(b.clientWidth))
    setLargeur(b.clientWidth)
    o.observe(b)
    return () => o.disconnect()
  }, [])
  useEffect(() => {
    const b = boite.current
    if (!b) return
    const o = new IntersectionObserver((e) => setVue(e[e.length - 1].isIntersecting), { rootMargin: '300px' })
    o.observe(b)
    return () => o.disconnect()
  }, [])
  const l = lecture?.largeur ?? 1920
  const h = lecture?.hauteur ?? 1080
  return (
    <div
      ref={boite}
      role="img"
      aria-label={`Slide : ${titre}`}
      className={`relative w-full overflow-hidden rounded-[6px] border border-trait bg-brume ${className}`}
      style={{ aspectRatio: `${l} / ${h}`, background: lecture?.mouvements.get(cle)?.fond }}
    >
      {lecture && vue && largeur > 0 && (
        <iframe
          key={cle}
          title=""
          aria-hidden
          sandbox=""
          srcDoc={lecture.vignette(cle)}
          tabIndex={-1}
          className="pointer-events-none absolute left-0 top-0 border-0"
          style={{ width: l, height: h, transform: `scale(${largeur / l})`, transformOrigin: '0 0' }}
        />
      )}
    </div>
  )
}
