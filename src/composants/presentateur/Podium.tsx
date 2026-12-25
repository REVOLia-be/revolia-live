import { useRef, useState } from 'react'
import { useScene } from '../scene/Scene'
import { ACCENT, PERSONNELLE } from '../scene/moteurScene'
import { formaterScore, type LigneClassement } from '../../lib/session'
import { sons } from '../../lib/sons'
import { PseudoProjete } from './BoutonMasquer'
import { Compteur } from './Classement'
import { Etincelle } from './elementsCelebration'
import { useDeroule } from './useDeroule'

// Podium du bilan (mode compétition seulement) : 3 marches (2e, 1re, 3e), puis 4e et 5e en dessous.
// Animations vivantes : 5e et 4e, 3e, 2e, la salle s'assombrit, un silence, et la première marche monte d'un seul élan.
// Deux personnes à égalité ont la même marche et montent ensemble.

const HAUTEURS: Record<number, string> = { 1: 'h-[42vh]', 2: 'h-[29vh]', 3: 'h-[19vh]' }
const GRAINS: Record<number, number> = { 1: 0.36, 2: 0.27, 3: 0.19 }
const COULEURS: Record<number, number> = { 1: ACCENT, 2: PERSONNELLE + 1, 3: PERSONNELLE + 4 }

export default function Podium({ cle, podium, participants }: { cle: string; podium: LigneClassement[]; participants: number }) {
  const { moteur: vivant } = useScene()
  const zone = useRef<HTMLDivElement>(null)
  const [visibles, setVisibles] = useState<ReadonlySet<number>>(new Set())
  const [hautes, setHautes] = useState<ReadonlySet<number>>(new Set())
  const trois = podium.slice(0, 3)
  const suite = podium.slice(3, 5)
  const ordre = [1, 0, 2].filter((i) => trois[i]) // 2e, 1re, 3e

  const fini = useDeroule(`podium:${cle}`, ({ moteur, direct, apres, finir }) => {
    moteur.eteindre()
    const marche = (i: number) => zone.current?.querySelector(`[data-marche="${i}"]`) ?? null
    const montees = new Set<number>()
    const monter = (i: number, k: number) => {
      const el = marche(i)
      if (!el || montees.has(i)) return
      montees.add(i)
      setHautes((v) => new Set([...v, i]))
      const rang = Math.min(3, trois[i].rang)
      // La part de grains suit la place dans la liste : à égalité, le total ne dépasse jamais la réserve.
      moteur.elever(el, { part: GRAINS[i + 1], couleur: COULEURS[rang], k, trou: el.querySelector('[data-rang]') })
    }
    if (direct) {
      trois.forEach((_, i) => monter(i, 60))
      return finir()
    }
    const montrer = (...l: number[]) => setVisibles((v) => new Set([...v, ...l]))
    const saluer = (i: number, rayon: number, epaisseur: number) => {
      const r = marche(i)?.getBoundingClientRect()
      if (r) moteur.onde(r.left + r.width / 2, r.top, rayon, epaisseur)
    }
    let t = 500
    const enBas = [3, 4].filter((i) => podium[i] && podium[i].rang > 3)
    if (enBas.length) {
      apres(t, () => {
        montrer(...enBas)
        sons.tintement(2)
      })
      t += 1100
    }
    for (const rang of [...new Set(trois.map((l) => l.rang))].filter((n) => n > 1).sort((a, b) => b - a)) {
      const places = trois.map((_, i) => i).filter((i) => trois[i].rang === rang)
      apres(t, () => {
        places.forEach((i) => monter(i, 20))
        sons.recherche(rang === 2 ? 11 : 6)
      })
      apres(t + 900, () => {
        montrer(...[...podium.keys()].filter((i) => podium[i].rang === rang)) // à égalité, 4e et 5e lignes comprises
        places.forEach((i) => saluer(i, 220, 5))
      })
      t += 1900
    }
    const premieres = trois.map((_, i) => i).filter((i) => trois[i].rang === 1)
    apres(t, () => {
      moteur.assombrir(0.72)
      sons.montee(2)
    })
    apres(t + 2100, () => {
      moteur.assombrir(0)
      premieres.forEach((i) => monter(i, 48))
      sons.battement()
    })
    apres(t + 2850, finir)
    // Le bouquet final : toutes les lumières de la salle jaillissent de la première marche.
    return () => {
      moteur.assombrir(0)
      trois.forEach((_, i) => monter(i, 48))
      sons.accord()
      const n = Math.max(12, Math.min(60, participants))
      const racine = zone.current
      premieres.forEach((i) => {
        saluer(i, 1000, 14)
        saluer(i, 600, 6)
        const r = marche(i)?.getBoundingClientRect()
        if (r) moteur.choc(r.left + r.width / 2, r.top, 700, 420)
      })
      const depart = marche(premieres[0] ?? 0)
      if (!racine || !depart) return
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2
        const nom = `bouquet-${k}`
        moteur.poser(nom, { el: depart, ou: (r) => [r.left + r.width / 2, r.top] }, { couleur: PERSONNELLE + (k % 5) })
        moteur.envoyer(
          nom,
          { el: racine, ou: (r) => [r.left + r.width / 2 + Math.cos(a) * r.width * (0.36 + 0.12 * (k % 2)), r.top + r.height * 0.4 + Math.sin(a) * r.height * 0.55] },
          { k: 3, elan: [Math.cos(a) * 1500, Math.sin(a) * 1000] },
        )
        window.setTimeout(() => moteur.retirer(nom), 1400 + (k % 7) * 90)
      }
    }
  })

  const montre = (i: number) => fini || visibles.has(i)
  const fondu = (i: number) => `transition-opacity duration-500 ${montre(i) ? '' : 'opacity-0'}`
  return (
    <div ref={zone} className="flex h-full min-h-0 flex-col gap-[2vh]">
      <div className="flex min-h-0 flex-1 items-end justify-center gap-[1.5vw]">
        {ordre.map((i) => {
          const l = trois[i]
          const premiere = l.rang === 1
          return (
            <div key={i} className="flex w-[27%] flex-col items-center">
              <div className={`mb-[1.2vh] flex max-w-full flex-col items-center text-center ${fondu(i)}`}>
                {premiere && <Etincelle className="mb-[0.4vh] h-[0.9em] w-[0.9em] text-pAccent" />}
                <PseudoProjete pseudo={l.pseudo} className={`font-titre !font-black leading-tight ${premiere ? 'text-[1.5em]' : 'text-[1em]'}`} />
                <span className="font-titre text-[0.75em] text-pAccent">
                  {montre(i) ? <Compteur valeur={l.score} delaiMs={0} fixe={!vivant} /> : '0'}
                </span>
              </div>
              <div
                data-marche={i}
                className={`relative flex w-full items-start justify-center pt-[2.4vh] font-titre !font-black ${HAUTEURS[Math.min(3, l.rang)]} ${
                  vivant ? '' : premiere ? 'rounded-t-carte border-2 border-b-0 border-pBordCarte bg-pCarte text-pSurCarte' : 'rounded-t-carte border-2 border-b-0 border-pVoileTrait bg-pVoile'
                }`}
              >
                {vivant && (
                  <span
                    aria-hidden
                    className={`absolute inset-0 -z-10 origin-bottom rounded-t-carte bg-pVoile transition-transform ease-out ${premiere ? 'duration-500' : 'duration-1000'} ${hautes.has(i) ? '' : 'scale-y-0'}`}
                  />
                )}
                <span data-rang className={`leading-none ${premiere ? 'text-[2.4em]' : 'text-[1.6em]'} ${fondu(i)}`}>{l.rang}</span>
              </div>
            </div>
          )
        })}
      </div>
      {suite.length > 0 && (
        <ul className="grid shrink-0 grid-cols-2 gap-[1.5vw]">
          {suite.map((l, j) => (
            <li key={j} className={`flex items-center gap-[1vw] rounded-carte border-2 border-pVoileTrait bg-pVoile px-[1.2vw] py-[1vh] ${fondu(3 + j)}`}>
              <span className="flex h-[1.4em] w-[1.4em] shrink-0 items-center justify-center rounded-pilule bg-pPastille text-[0.7em] font-bold text-pSurPastille">{l.rang}</span>
              <span className="min-w-0 flex-1 text-[0.7em] font-semibold">
                <PseudoProjete pseudo={l.pseudo} />
              </span>
              <span className="shrink-0 font-titre text-[0.7em] text-pAccent">{formaterScore(l.score)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
