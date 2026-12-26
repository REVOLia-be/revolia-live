import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Idee } from '../../lib/idees'
import { useMasquage } from '../../lib/masquage'
import type { ResultatsQuestion } from '../../lib/session'
import { sons } from '../../lib/sons'
import type { Ancre, Point } from '../scene/moteurScene'
import { useScene } from '../scene/Scene'
import BoutonMasquer from './BoutonMasquer'
import { MurDeCartes } from './ResultatsLibres'
import { useDeroule } from './useDeroule'

// Carte des idées : chaque idée est une île, chaque réponse une lumière. Toutes les lumières ont la même taille
// et la même couleur, d'une île à l'autre : un essaim plus grand veut dire plus de réponses, rien d'autre.
//
// Arrivée (une seule fois, abrégée par « Suivant ») : des phrases apparaissent en désordre, se changent en lumières,
// puis les lumières se rassemblent idée par idée. Ensuite : page 0 = la carte entière, page i = toutes les réponses
// de l'idée i. Mêmes commandes que le mur de réponses (événements `mur-page` et `mur-etat`).
// Animations calmes ou aperçu : les mêmes îles, avec des points immobiles.

interface Props {
  question: string
  version: number
  idees: Idee[]
  resultats: ResultatsQuestion
}

const PHRASES_MAX = 12
const ECLOSION_MS = 2300
const ENVOL_MS = 3100

/** Place de la k-ième lumière d'un essaim, en fraction du côté de son cadre (spirale de tournesol). */
function place(k: number, maximum: number): Point {
  const a = k * 2.39996
  const d = ecart(maximum) * Math.sqrt(k + 0.5)
  return [0.5 + Math.cos(a) * d, 0.5 + Math.sin(a) * d]
}
const ecart = (maximum: number) => Math.min(0.17, 0.45 / Math.sqrt(maximum))
const rayon = (maximum: number) => ecart(maximum) * 0.52

const INTERLIGNE = 1.3
const COLONNES = [1, 1, 2, 3, 2, 3, 3, 4, 4]
const nomLumiere = (id: string) => `idee-${id}`

export default function CarteIdees({ question, version, idees, resultats }: Props) {
  const { moteur } = useScene()
  const racine = useRef<HTMLDivElement>(null)
  const maximum = Math.max(1, ...idees.map((i) => i.reponses.length))
  const total = idees.reduce((n, i) => n + i.reponses.length, 0)
  const personnes = resultats.nb_participants_ayant_repondu

  // --- Pages : la carte, puis une idée à la fois (elle-même en plusieurs pages si elle a beaucoup de réponses) ---
  const [vue, setVue] = useState({ page: 0, sous: 0 })
  const [nbSous, setNbSous] = useState(1)
  const page = Math.min(vue.page, idees.length)
  const idee = page > 0 ? idees[page - 1] : null

  // --- Arrivée ---
  const [moment, setMoment] = useState<'phrases' | 'lumieres'>('phrases')
  const [arrivees, setArrivees] = useState<number[]>([]) // par idée : lumières déjà posées ; absente = île pas encore née
  const essaim = (i: number) => racine.current?.querySelector(`[data-essaim="${i}"]`) ?? null
  const ancre = useCallback((el: Element, k: number): Ancre => {
    const [x, y] = place(k, maximum)
    return { el, ou: (r) => [r.left + x * r.width, r.top + y * r.height], rayon: (r) => Math.max(2, rayon(maximum) * r.width) }
  }, [maximum])

  // Phrases montrées au début : une par idée, puis une deuxième… pour donner à voir toute la variété des réponses.
  const phrases = useMemo(() => {
    const choisies: Idee['reponses'] = []
    for (let rang = 0; choisies.length < PHRASES_MAX && rang < maximum; rang++)
      for (const i of idees) if (i.reponses[rang] && choisies.length < PHRASES_MAX) choisies.push(i.reponses[rang])
    // Ordre d'affichage sans lien avec le rangement, sinon la salle verrait déjà les groupes.
    return choisies.sort((a, b) => (a.id < b.id ? -1 : 1))
  }, [idees, maximum])

  const fini = useDeroule(`idees:${question}:${version}`, ({ moteur, direct, apres, finir }) => {
    if (direct) return
    let conclu = false
    const debut = racine.current
    apres(ECLOSION_MS, () => {
      if (!debut) return
      setMoment('lumieres')
      sons.battement()
      idees.forEach((i) =>
        i.reponses.forEach((r) => {
          const phrase = debut.querySelector(`[data-phrase="${r.id}"]`)
          const [x, y] = [0.08 + Math.random() * 0.84, 0.1 + Math.random() * 0.8]
          moteur.poser(nomLumiere(r.id), phrase ? { el: phrase, ou: (b) => [b.left + b.width / 2, b.top + b.height / 2] } : { el: debut, ou: (b) => [b.left + x * b.width, b.top + y * b.height] }, { rayon: 7 * moteur.u, flotte: true })
        }),
      )
    })
    const pas = Math.min(950, 4800 / idees.length)
    idees.forEach((i, n) =>
      apres(ENVOL_MS + n * pas, () => {
        const el = essaim(n)
        if (!el) return
        setArrivees((a) => {
          const b = [...a]
          b[n] = 0
          return b
        })
        moteur.ondeSur(el, 420, 6)
        i.reponses.forEach((r, k) =>
          apres(k * Math.min(45, 450 / i.reponses.length), () =>
            moteur.envoyer(nomLumiere(r.id), ancre(el, k), {
              k: 34,
              elan: [(Math.random() - 0.5) * 500, -350],
              impact: () => {
                if (conclu) return
                sons.tintement(n + k)
                setArrivees((a) => {
                  const b = [...a]
                  b[n] = (b[n] ?? 0) + 1
                  return b
                })
              },
            }),
          ),
        )
      }),
    )
    apres(ENVOL_MS + idees.length * pas + 1100, finir)
    return () => {
      conclu = true
      sons.accord()
    }
  })

  // Place exacte des lumières une fois l'arrivée terminée, et à chaque changement de page ou de rangement.
  const signature = idees.map((i) => i.reponses.map((r) => r.id).join()).join('|')
  useLayoutEffect(() => {
    if (!moteur || !fini) return
    const vivantes = new Set<string>()
    idees.forEach((i, n) =>
      i.reponses.forEach((r, k) => {
        const id = nomLumiere(r.id)
        vivantes.add(id)
        const el = essaim(n)
        if (!el) return moteur.regler(id, { alpha: 0 }) // l'île n'est pas à l'écran : sa lumière attend, éteinte
        if (moteur.existe(id)) moteur.envoyer(id, ancre(el, k), { k: 40 })
        else moteur.poser(id, ancre(el, k))
        moteur.regler(id, { alpha: 1 })
      }),
    )
    for (const id of moteur.identifiants()) if (id.startsWith('idee-') && !vivantes.has(id)) moteur.retirer(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moteur, fini, page, signature, ancre])
  useEffect(() => {
    if (!moteur) return
    return () => {
      for (const id of moteur.identifiants()) if (id.startsWith('idee-')) moteur.retirer(id)
    }
  }, [moteur])

  // --- Défilement demandé par la télécommande, la régie ou la barre de commandes ---
  const nbPages = idees.length + 1
  const aller = useCallback(
    (sens: number) => {
      if (!fini) return
      setVue((v) => {
        const p = Math.min(v.page, nbPages - 1)
        if (p > 0 && v.sous + sens >= 0 && v.sous + sens < nbSous) return { page: p, sous: v.sous + sens }
        return { page: (p + sens + nbPages) % nbPages, sous: 0 }
      })
      setNbSous(1)
    },
    [fini, nbPages, nbSous],
  )
  useEffect(() => {
    const ecouteur = (e: Event) => aller((e as CustomEvent<number>).detail)
    window.addEventListener('mur-page', ecouteur)
    return () => window.removeEventListener('mur-page', ecouteur)
  }, [aller])
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('mur-etat', { detail: { pages: nbPages, page } }))
    return () => void window.dispatchEvent(new CustomEvent('mur-etat', { detail: { pages: 1, page: 0 } }))
  }, [nbPages, page])
  const reponsesIdee = useMemo(() => ({ reponses: idee?.reponses ?? [] }) as unknown as ResultatsQuestion, [idee])

  const colonnes = COLONNES[idees.length] ?? 4
  const rangs = Math.ceil(idees.length / colonnes)
  // Peu d'idées : grands essaims. Deux rangées : essaim plus petit. Quatre colonnes : le titre passe sous l'essaim, en pleine largeur.
  const etroit = colonnes >= 4
  const cote = etroit ? 'min(2.1em, 36cqh)' : rangs > 1 ? 'min(2.6em, 55cqh)' : 'min(4.4em, 45cqh)'
  const tailleTitre = etroit ? '0.56em' : rangs > 1 ? '0.62em' : '0.78em'
  return (
    <div ref={racine} data-carte-idees className="relative flex min-h-0 flex-1 flex-col gap-[1.2vh]">
      {idee ? (
        <div key={page} className="fondu-doux flex min-h-0 flex-1 flex-col gap-[1.5vh]">
          <div className="flex shrink-0 items-center gap-[1.5vw]">
            <Essaim numero={page - 1} nombre={idee.reponses.length} maximum={maximum} anime={Boolean(moteur)} cote="min(3.2em, 16vh)" />
            <EnTete idee={idee} nombre={idee.reponses.length} taille="1em" />
          </div>
          <MurDeCartes resultats={reponsesIdee} pilote={{ page: vue.sous, surPages: setNbSous }} />
        </div>
      ) : (
        <ul data-ignorer-debordement className="flex min-h-0 flex-1 flex-wrap content-stretch justify-center gap-[1.2vw] overflow-hidden">
          {idees.map((i, n) => {
            const nee = fini || arrivees[n] !== undefined
            return (
              <li
                key={n}
                data-ignorer-debordement
                className={`flex min-h-0 min-w-0 flex-col gap-[1vh] overflow-hidden rounded-carte border-2 p-[1vw] transition-[background-color,border-color] duration-500 ${nee ? 'border-pVoileTrait bg-pVoile' : 'border-transparent'}`}
                style={{ containerType: 'size', width: `calc((100% - ${(colonnes - 1) * 1.2}vw - 1px) / ${colonnes})`, height: `calc((100% - ${(rangs - 1) * 1.2}vw) / ${rangs})` }}
              >
                <div className="flex shrink-0 items-center gap-[1vw]">
                  <Essaim numero={n} nombre={i.reponses.length} maximum={maximum} anime={Boolean(moteur)} cote={cote} />
                  {nee && (etroit ? <Nombre nombre={fini ? i.reponses.length : arrivees[n]} /> : <EnTete idee={i} nombre={fini ? i.reponses.length : arrivees[n]} taille={tailleTitre} lignes={rangs > 1 ? 2 : 4} />)}
                </div>
                {etroit && nee && <Titre taille={tailleTitre}>{i.titre}</Titre>}
                {fini && <Citations idee={i} />}
              </li>
            )
          })}
        </ul>
      )}
      <p className={`flex shrink-0 flex-wrap justify-between gap-x-[2vw] text-pAccent [font-size:max(0.5em,14px)] ${fini ? 'fondu-doux' : 'invisible'}`}>
        <span>
          {personnes !== undefined && `${personnes} personne${personnes > 1 ? 's' : ''} · `}
          {total} réponse{total > 1 ? 's' : ''}
          {idee && nbSous > 1 && ` · Idée ${page}, page ${Math.min(vue.sous + 1, nbSous)} sur ${nbSous}`}
        </span>
        <span>Idées regroupées avec l'aide de l'IA</span>
      </p>
      {!fini && <PhrasesEparses phrases={phrases} parties={moment === 'lumieres'} />}
    </div>
  )
}

/** Cadre carré d'un essaim. Les lumières y sont dessinées par la scène ; sans animations, par des points immobiles. */
function Essaim({ numero, nombre, maximum, anime, cote }: { numero: number; nombre: number; maximum: number; anime: boolean; cote: string }) {
  return (
    <div data-essaim={numero} aria-hidden className="shrink-0" style={{ width: cote, height: cote }}>
      {!anime && (
        <svg viewBox="0 0 1 1" className="h-full w-full overflow-visible" fill="var(--projete-jauge)">
          {Array.from({ length: nombre }, (_, k) => {
            const [x, y] = place(k, maximum)
            return <circle key={k} cx={x} cy={y} r={rayon(maximum)} />
          })}
        </svg>
      )}
    </div>
  )
}

function EnTete({ idee, nombre, taille, lignes = 2 }: { idee: Idee; nombre: number; taille: string; lignes?: number }) {
  return (
    <div className="min-w-0">
      <Nombre nombre={nombre} />
      <Titre taille={taille} lignes={lignes}>{idee.titre}</Titre>
    </div>
  )
}

function Nombre({ nombre }: { nombre: number }) {
  return (
    <p className="fondu-doux font-titre text-[1.15em] !font-black leading-none tabular-nums text-pAccent">
      {nombre}
      <span className="sr-only"> réponse{nombre > 1 ? 's' : ''}</span>
    </p>
  )
}

function Titre({ taille, lignes = 2, children }: { taille: string; lignes?: number; children: string }) {
  return (
    <h2 data-texte-principal data-ignorer-debordement className="fondu-doux line-clamp-2 shrink-0 leading-tight [overflow-wrap:break-word]" style={{ fontSize: taille, WebkitLineClamp: lignes }}>
      {children}
    </h2>
  )
}

// Des réponses entières, autant que la place le permet : celles qui ne tiennent pas passent dans une colonne invisible.
// La suite se lit en ouvrant l'idée. Les coups de cœur du formateur passent devant.
function Citations({ idee }: { idee: Idee }) {
  const { masquerReponse } = useMasquage()
  const zone = useRef<HTMLUListElement>(null)
  // Lignes visibles : jamais une ligne coupée en deux. S'il n'y a pas la place d'une ligne, les réponses se lisent dans l'idée.
  const [lignes, setLignes] = useState(0)
  useLayoutEffect(() => {
    const z = zone.current
    if (!z) return
    const mesurer = () => setLignes(Math.min(3, Math.floor((z.clientHeight + 1) / (parseFloat(getComputedStyle(z).fontSize) * INTERLIGNE))))
    mesurer()
    const o = new ResizeObserver(mesurer)
    o.observe(z)
    return () => o.disconnect()
  }, [])
  const ordre = [...idee.reponses].sort((a, b) => Number(b.coup_de_coeur) - Number(a.coup_de_coeur)).slice(0, 6)
  return (
    <ul ref={zone} data-ignorer-debordement className="fondu-doux flex min-h-0 flex-1 flex-col flex-wrap gap-[0.8vh] overflow-hidden [font-size:max(0.52em,15px)]" style={{ lineHeight: INTERLIGNE }}>
      {lignes > 0 && ordre.map((r) => (
        <li key={r.id} data-ignorer-debordement className={`masquable relative w-full border-l-4 pl-[0.7vw] ${r.coup_de_coeur ? 'border-pAccent font-semibold' : 'border-pVoileTrait'}`}>
          <p data-ignorer-debordement className="line-clamp-3 [overflow-wrap:anywhere]" style={{ WebkitLineClamp: lignes }}>{r.texte}</p>
          {masquerReponse && (
            <BoutonMasquer onMasquer={() => masquerReponse(r.id)} quoi="cette réponse" className="right-0 top-0 min-h-[32px] rounded-pilule px-3 text-[max(13px,1.5vh)]" />
          )}
        </li>
      ))}
    </ul>
  )
}

// Les phrases du début, posées dans les cases d'une grille puis décalées : en désordre, mais jamais l'une sur l'autre.
function PhrasesEparses({ phrases, parties }: { phrases: Idee['reponses']; parties: boolean }) {
  const colonnes = phrases.length > 8 ? 4 : phrases.length > 4 ? 3 : 2
  return (
    <ul aria-hidden data-ignorer-debordement className="absolute inset-0 grid overflow-hidden" style={{ gridTemplateColumns: `repeat(${colonnes}, minmax(0, 1fr))` }}>
      {phrases.map((r, i) => (
        <li key={r.id} data-ignorer-debordement className="flex min-w-0 items-center justify-center p-[1vw]">
          <p
            data-phrase={r.id}
            data-ignorer-debordement
            className={`phrase-eparse line-clamp-3 max-w-full text-center text-[0.72em] font-semibold leading-snug [overflow-wrap:anywhere] ${parties ? 'phrase-partie' : ''}`}
            style={{ animationDelay: parties ? '0ms' : `${i * 110}ms`, ['--dx' as string]: `${((i * 37) % 5) - 2}vw`, ['--dy' as string]: `${((i * 53) % 7) - 3}vh` } as CSSProperties}
          >
            {r.texte}
          </p>
        </li>
      ))}
    </ul>
  )
}
