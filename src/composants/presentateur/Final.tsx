import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useCharteCourante } from '../HabillageCharte'
import Mascotte from '../Mascotte'
import { useScene } from '../scene/Scene'
import { PERSONNELLE, type Ancre } from '../scene/moteurScene'
import { couleurPersonnelle } from '../../lib/constellation'
import { useMasquage } from '../../lib/masquage'
import { formaterScore, type ParticipantListe } from '../../lib/session'
import { sons } from '../../lib/sons'
import { Prenoms, useConstellation } from './Constellation'
import { useDeroule } from './useDeroule'

// Image finale : les réponses de la séance forment leur nombre, puis le caméléon (ou le nom de l'organisme sous une
// charte partenaire, jamais la mascotte), et chaque prénom s'allume autour. Tout le monde est sur la photo.

/** Un nom long passe sur deux lignes, coupé au plus près du milieu, pour rester grand. */
function enLignes(nom: string): string[] {
  if (nom.length < 18) return [nom]
  const milieu = nom.length / 2
  const espaces = [...nom.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - milieu) - Math.abs(b - milieu))
  return espaces.length ? [nom.slice(0, espaces[0]), nom.slice(espaces[0] + 1)] : [nom]
}

type Etape = 'rien' | 'nombre' | 'dessin'

export default function Final({ cle, participants: tous, reponses }: { cle: string; participants: ParticipantListe[]; reponses: number }) {
  const { moteur } = useScene()
  const { charte } = useCharteCourante()
  const { pseudoMasque } = useMasquage()
  const participants = useMemo(() => tous.filter((p) => !pseudoMasque(p.pseudo)), [tous, pseudoMasque])
  const zone = useRef<HTMLDivElement>(null)
  const bloc = useRef<HTMLDivElement>(null)
  const dessin = useRef<HTMLDivElement>(null)
  const nombre = useRef<HTMLParagraphElement>(null)
  const salle = useConstellation(zone, bloc, participants)
  const [etape, setEtape] = useState<Etape>('rien')
  const lignes = enLignes(charte?.nom ?? '')

  const fini = useDeroule(`final:${cle}`, ({ moteur: m, direct, apres, finir }) => {
    m.eteindre()
    if (direct) return finir()
    let t = 300
    if (reponses > 0) {
      apres(t, () => {
        if (nombre.current) m.ecrire(nombre.current, formaterScore(reponses), { k: 14, retard: 0.9 })
        sons.montee(1.8)
      })
      apres(t + 2000, () => {
        setEtape('nombre')
        if (nombre.current) m.ondeSur(nombre.current, 800, 9)
        sons.battement()
      })
      apres(t + 4300, () => {
        setEtape('rien')
        const r = nombre.current?.getBoundingClientRect()
        if (r) m.tourbillon(r.left + r.width / 2, r.top + r.height / 2)
        sons.montee(1.6)
      })
      t += 4750
    }
    apres(t, () => {
      const el = dessin.current
      const image = el?.querySelector('img')
      if (image) m.silhouette(image, { k: 40, retard: 0.3 })
      else if (el?.firstElementChild) m.ecrire(el.firstElementChild, lignes.join('\n'), { k: 40, retard: 0.3, fin: true })
    })
    apres(t + 2100, finir)
    return () => {
      setEtape('dessin')
      m.disperser(320)
      if (dessin.current) m.ondeSur(dessin.current, 1100, 12)
      sons.battement()
      sons.accord()
    }
  })

  // Les prénoms : les lumières jaillissent du dessin et chacune rejoint le sien.
  const enVol = moteur && etape === 'dessin'
  useLayoutEffect(() => {
    const z = zone.current
    const centre = dessin.current
    if (!moteur || !salle || !z || !centre || !fini) return
    const presents = new Set(salle.places.keys())
    for (const id of moteur.identifiants()) if (!presents.has(id)) moteur.retirer(id)
    let rang = 0
    for (const id of presents) {
      const el = z.querySelector(`[data-lumiere="${id}"]`)
      if (!el) continue
      const ancre: Ancre = { el, ou: (r) => [r.left + r.width / 2, r.top + r.height / 2] }
      const o = { couleur: PERSONNELLE + couleurPersonnelle(id), rayon: Math.max(5, salle.police * 0.34), flotte: true }
      if (moteur.existe(id)) moteur.envoyer(id, ancre, o)
      else if (!enVol) moteur.poser(id, ancre, o)
      else {
        const a = rang++ * 2.4
        moteur.poser(id, { el: centre, ou: (r) => [r.left + r.width / 2, r.top + r.height / 2] }, o)
        moteur.envoyer(id, ancre, { k: 10 + (rang % 5) * 2, flotte: true, elan: [Math.cos(a) * 1300, Math.sin(a) * 900], impact: () => sons.tintement(rang) })
      }
    }
  }, [moteur, salle, fini, enVol])
  // On quitte l'image finale (retour à une section, animations coupées) : ses lumières s'éteignent.
  useEffect(() => () => moteur?.eteindre(), [moteur])

  const caches = salle ? participants.length - salle.places.size : 0
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={zone} className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={bloc} className="absolute left-1/2 top-1/2 flex max-w-[64%] -translate-x-1/2 -translate-y-1/2 flex-col items-center px-[1.5vw] text-center">
          <div ref={dessin} className={`transition-opacity duration-700 ${fini ? '' : 'opacity-0'}`}>
            {charte ? (
              <p className="whitespace-nowrap font-titre leading-tight text-pAccent" style={{ fontSize: `min(${lignes.length > 1 ? 13 : 17}vh, ${(92 / Math.max(6, ...lignes.map((l) => l.length))).toFixed(2)}vw)` }}>
                {lignes.map((l) => (
                  <span key={l} className="block">{l}</span>
                ))}
              </p>
            ) : (
              <Mascotte etat="celebration" taille="46vh" />
            )}
          </div>
          <p className={`mt-[1.5vh] font-titre text-[1.15em] !font-black leading-tight transition-opacity duration-700 ${fini ? '' : 'opacity-0'}`}>Merci à toute la salle</p>
          {reponses > 0 && (
            <p className={`text-[0.6em] font-semibold text-pAccent transition-opacity duration-700 ${fini ? '' : 'opacity-0'}`}>
              {formaterScore(reponses)} réponse{reponses > 1 ? 's données' : ' donnée'} ensemble
            </p>
          )}
        </div>
        {/* Le grand nombre du début : ses chiffres sont dessinés par les grains, le texte sert de gabarit. */}
        {moteur && !fini && (
          <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
            <p ref={nombre} className="font-titre text-[38vh] !font-black leading-none text-transparent">{formaterScore(reponses)}</p>
            <p className={`text-[1.1em] font-bold transition-opacity duration-500 ${etape === 'nombre' ? '' : 'opacity-0'}`}>réponse{reponses > 1 ? 's données' : ' donnée'} ensemble</p>
          </div>
        )}
        {salle && <Prenoms salle={salle} participants={participants} visible={() => fini} />}
      </div>
      {caches > 0 && fini && (
        <p className="shrink-0 text-right text-[0.5em] font-semibold text-pAccent">
          + {caches} autre{caches > 1 ? 's' : ''}
        </p>
      )}
    </div>
  )
}
