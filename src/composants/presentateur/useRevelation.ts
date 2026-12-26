import { useEffect, useRef, useState, type RefObject } from 'react'
import { dureeChute, RASSEMBLEMENT_MS, RECHERCHE_MS, SILENCE_MS } from '../../lib/revelation'
import { sons } from '../../lib/sons'
import { useScene } from '../scene/Scene'
import { TEXTE, type Ancre } from '../scene/moteurScene'
import { dejaJoue, marquerJoue } from './elementsCelebration'

// Chorégraphie de la révélation, sur l'écran des résultats :
//   1. les lumières quittent leur place et se rassemblent, la scène s'assombrit ;
//   2. elles tombent une par une dans les propositions : une lumière, un vote (toutes identiques, personne n'est désigné) ;
//   3. un silence, puis un cadre cherche d'une proposition à l'autre ;
//   4. la bonne réponse s'allume, et les téléphones sont prévenus au même instant.
// Un sondage s'arrête après 2. Les autres types : les lumières éclatent et les réponses apparaissent.
// Animations calmes, ou question déjà révélée (rechargement, retour du classement) : état final tout de suite.

interface Options {
  cle: string
  question: string
  zone: RefObject<HTMLElement | null>
  /** Votes par proposition ; null si la question n'a pas de propositions. */
  repartition: number[] | null
  /** Indices des bonnes réponses ; vide pour un sondage. */
  bonnes: number[]
  reponses: number
}

export function useRevelation({ cle, question, zone, repartition, bonnes, reponses }: Options) {
  const { moteur, occuper, signaler } = useScene()
  const memoire = `revelation:${cle}`
  const [fini, setFini] = useState(() => !moteur || reponses === 0 || dejaJoue(memoire))
  const [comptes, setComptes] = useState<number[] | null>(() => (fini || !repartition ? null : repartition.map(() => 0)))
  const [vise, setVise] = useState<number | null>(null)
  const directe = useRef(fini) // pas de chorégraphie : les lumières sont posées à leur place
  const total = (repartition ?? []).reduce((a, b) => a + b, 0)
  const maximum = Math.max(1, ...(repartition ?? [0]))
  const lumieres = Boolean(moteur) && repartition !== null && total > 0

  useEffect(() => {
    if (!fini) return
    marquerJoue(memoire)
    signaler(question)
  }, [fini, memoire, question, signaler])

  useEffect(() => {
    if (!moteur) {
      setFini(true) // passage aux animations calmes en cours de route
      setComptes(null)
      setVise(null)
      return
    }
    const racine = zone.current
    if (!racine) return
    const piste = (i: number) => racine.querySelector(`[data-piste="${i}"]`)
    const rangee = (i: number) => racine.querySelector(`[data-rangee="${i}"]`)
    // La plus longue file tient dans sa piste ; les autres gardent la même échelle, donc les longueurs se comparent.
    const place = (rang: number) => (r: DOMRect): [number, number] => {
      const pas = Math.min(r.height * 2.1, r.width / maximum)
      return [r.left + pas * (rang + 0.5), r.top + r.height / 2]
    }
    const rayon = (r: DOMRect) => Math.max(2.2, Math.min(r.height * 0.62, (r.width / maximum) * 0.42))
    const votes: { i: number; rang: number }[] = []
    repartition?.forEach((n, i) => {
      for (let rang = 0; rang < n; rang++) votes.push({ i, rang })
    })
    const nom = (k: number) => `reponse-${k}`
    const allumer = () => {
      votes.forEach((v, k) => {
        if (bonnes.length === 0) return
        if (bonnes.includes(v.i)) moteur.regler(nom(k), { couleur: TEXTE, saut: directe.current ? 0 : 260 })
        else moteur.regler(nom(k), { alpha: 0.4 })
      })
    }
    const ranger = () => {
      // Les lumières « idee- » appartiennent à la carte des idées, posée juste avant (voir CarteIdees).
      for (const id of moteur.identifiants()) if (!id.startsWith('idee-') && (!id.startsWith('reponse-') || Number(id.slice(8)) >= votes.length)) moteur.retirer(id)
      votes.forEach((v, k) => {
        const el = piste(v.i)
        if (!el) return
        const ancre: Ancre = { el, ou: place(v.rang), rayon }
        if (moteur.existe(nom(k))) moteur.envoyer(nom(k), ancre)
        else moteur.poser(nom(k), ancre)
      })
    }

    if (directe.current) {
      ranger()
      allumer()
      return
    }

    const minuteurs: number[] = []
    const apres = (ms: number, f: () => void) => minuteurs.push(window.setTimeout(f, ms))
    // Ordre de chute mélangé : l'ordre d'arrivée des réponses ne dit rien de leur contenu.
    for (let k = votes.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1))
      ;[votes[k], votes[j]] = [votes[j], votes[k]]
    }

    // Tout à la fois : appelé à la fin de la chorégraphie, ou quand le formateur appuie sur « Suivant » pour l'abréger.
    let termine = false
    const terminer = (abrege: boolean) => {
      if (termine) return
      termine = true
      minuteurs.forEach((m) => window.clearTimeout(m))
      liberer()
      moteur.assombrir(0)
      if (repartition) {
        if (abrege) ranger()
        allumer()
      } else moteur.eteindre()
      setComptes(null)
      setVise(null)
      setFini(true)
      if (bonnes.length === 0) return
      sons.battement()
      sons.accord()
      bonnes.forEach((i, n) => {
        const el = rangee(i)
        if (!el) return
        moteur.ondeSur(el, 1000, 12)
        if (n === 0) moteur.eclater(el, 900)
      })
    }
    const liberer = occuper(() => terminer(true))

    // 1. Rassemblement
    const n = repartition ? votes.length : moteur.identifiants().length
    const nuage = (k: number): Ancre => {
      const a = k * 2.4
      const d = Math.sqrt((k + 0.5) / Math.max(1, n))
      return { el: racine, ou: (r) => [r.left + r.width * (0.76 + Math.cos(a) * d * 0.1), r.top + r.height * (0.55 + Math.sin(a) * d * 0.17)] }
    }
    for (const id of moteur.identifiants()) if (!id.startsWith('reponse-') || Number(id.slice(8)) >= n) moteur.retirer(id)
    for (let k = 0; k < n; k++) {
      const o = { k: 26, flotte: true }
      apres(k * Math.min(20, 300 / Math.max(1, n)), () => {
        if (moteur.existe(nom(k))) moteur.envoyer(nom(k), nuage(k), { ...o, elan: [250, -600] })
        else moteur.poser(nom(k), nuage(k), { flotte: true })
      })
    }
    moteur.assombrir(0.4)
    if (!repartition) {
      apres(RASSEMBLEMENT_MS, () => {
        moteur.onde(window.innerWidth / 2, window.innerHeight * 0.55, 900, 8)
        sons.battement()
        terminer(false)
      })
    } else {
      // 2. Chute
      const chute = dureeChute(votes.length)
      sons.montee((RASSEMBLEMENT_MS + chute) / 1000)
      const tas = repartition.map(() => 0)
      votes.forEach((v, k) =>
        apres(RASSEMBLEMENT_MS + (k / Math.max(1, votes.length)) * chute, () => {
          const el = piste(v.i)
          if (!el) return
          moteur.envoyer(nom(k), { el, ou: place(v.rang), rayon }, {
            k: 38, elan: [0, -420],
            impact: () => {
              if (termine) return
              tas[v.i]++
              setComptes([...tas])
              sons.tintement(v.rang)
            },
          })
        }),
      )
      const fin = RASSEMBLEMENT_MS + chute + 500
      if (bonnes.length === 0) apres(fin + 200, () => terminer(false))
      else {
        // 3. Silence, puis recherche : trois passages, de plus en plus lents, qui finissent sur la bonne réponse.
        const nb = repartition.length
        const parcours = [0, 1, 2, 3, 4].map((p) => (bonnes[0] + p + nb * 5 - 4) % nb)
        const instants = [0, 0.18, 0.38, 0.62, 0.86]
        parcours.forEach((i, p) =>
          apres(fin + SILENCE_MS + instants[p] * RECHERCHE_MS, () => {
            setVise(i)
            sons.recherche(p)
          }),
        )
        apres(fin + SILENCE_MS + RECHERCHE_MS, () => terminer(false))
      }
    }
    return () => {
      minuteurs.forEach((m) => window.clearTimeout(m))
      liberer()
      moteur.assombrir(0)
    }
    // Joué une fois par question (le composant est remonté à chaque question) et par moteur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moteur])

  return { phase: fini ? ('fini' as const) : ('suspense' as const), comptes, vise, lumieres }
}
