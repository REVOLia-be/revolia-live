// Slides et questions dans un seul déroulé : opérations de l'éditeur, sans écran ni réseau (testées par scripts/test-diapos.mjs).
//
// Une slide sait seulement après quelle question elle vient (`apres`, null = avant la première).
// Ici, tout se fait sur la liste complète (slides et questions mélangées) : on la modifie, puis on recalcule les places.

export interface Diapo {
  /** Repère de la slide dans le fichier importé. */
  cle: string
  titre: string
  notes: string
  /** Nombre d'apparitions déclenchées par un clic. */
  pas: number
  apres: string | null
  masquee?: boolean
  /** Notes corrigées dans l'application : gardées quand le support est remplacé. */
  notes_modifiees?: boolean
}

export interface Support {
  nom: string
  /** Chemin du fichier dans le stockage privé. */
  fichier: string
  diapos: Diapo[]
}

/** Slide telle qu'elle est lue dans un fichier, avec son texte (pour reconnaître les slides au remplacement). */
export interface DiapoLue {
  cle: string
  titre: string
  notes: string
  pas: number
  texte: string
}

export type Element<Q extends { id: string }> = { genre: 'question'; question: Q } | { genre: 'diapo'; diapo: Diapo }

export const idElement = <Q extends { id: string }>(e: Element<Q>) => (e.genre === 'question' ? e.question.id : idDiapo(e.diapo.cle))
export const idDiapo = (cle: string) => `diapo:${cle}`

/** Liste complète du déroulé. Une slide dont la question a disparu suit la slide précédente. */
export function aplatir<Q extends { id: string }>(questions: Q[], diapos: Diapo[]): Element<Q>[] {
  const rangs = new Map(questions.map((q, i) => [q.id, i + 1]))
  const blocs: Diapo[][] = Array.from({ length: questions.length + 1 }, () => [])
  let dernier = 0
  for (const d of diapos) {
    dernier = d.apres === null ? 0 : rangs.get(d.apres) ?? dernier
    blocs[dernier].push(d)
  }
  return blocs.flatMap((bloc, i) => [
    ...(i > 0 ? [{ genre: 'question' as const, question: questions[i - 1] }] : []),
    ...bloc.map((diapo) => ({ genre: 'diapo' as const, diapo })),
  ])
}

export function recomposer<Q extends { id: string }>(elements: Element<Q>[]): { questions: Q[]; diapos: Diapo[] } {
  const questions: Q[] = []
  const diapos: Diapo[] = []
  for (const e of elements) {
    if (e.genre === 'question') questions.push(e.question)
    else {
      const apres = questions[questions.length - 1]?.id ?? null
      diapos.push(e.diapo.apres === apres ? e.diapo : { ...e.diapo, apres })
    }
  }
  return { questions, diapos }
}

/** Déplace l'élément `id` juste avant l'élément `avant` (null = à la fin). */
export function deplacerAvant<Q extends { id: string }>(elements: Element<Q>[], id: string, avant: string | null): Element<Q>[] {
  const element = elements.find((e) => idElement(e) === id)
  if (!element || id === avant) return elements
  const reste = elements.filter((e) => e !== element)
  const i = avant === null ? reste.length : reste.findIndex((e) => idElement(e) === avant)
  if (i < 0) return elements
  return [...reste.slice(0, i), element, ...reste.slice(i)]
}

export function deplacerDUnCran<Q extends { id: string }>(elements: Element<Q>[], id: string, sens: 1 | -1): Element<Q>[] {
  const i = elements.findIndex((e) => idElement(e) === id)
  const j = i + sens
  if (i < 0 || j < 0 || j >= elements.length) return elements
  const liste = [...elements]
  ;[liste[i], liste[j]] = [liste[j], liste[i]]
  return liste
}

/** Insère des questions juste après l'élément `apres` (absent = à la fin). */
export function insererApres<Q extends { id: string }>(elements: Element<Q>[], questions: Q[], apres: string | null): Element<Q>[] {
  const i = apres === null ? -1 : elements.findIndex((e) => idElement(e) === apres)
  const place = i < 0 ? elements.length : i + 1
  return [...elements.slice(0, place), ...questions.map((question) => ({ genre: 'question' as const, question })), ...elements.slice(place)]
}

export const diapoNeuve = (d: DiapoLue): Diapo => ({ cle: d.cle, titre: d.titre, notes: d.notes, pas: d.pas, apres: null })

// --- Slides « REVOLia Live » : elles annonçaient une question à lancer dans l'application --------------------------

export interface Proposition {
  cle: string
  titre: string
  /** Question qui semble correspondre (null : aucune trouvée). */
  question: string | null
}

const mots = (texte: string) =>
  new Set(
    texte
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((m) => m.length > 2),
  )

/** Part des mots en commun, de 0 à 1. */
export function ressemblance(a: string, b: string): number {
  const ma = mots(a)
  const mb = mots(b)
  if (ma.size === 0 && mb.size === 0) return 1
  let communs = 0
  for (const m of ma) if (mb.has(m)) communs++
  return communs / (ma.size + mb.size - communs)
}

/** Part des mots de `a` présents dans `b`. */
function contenu(a: string, b: string): number {
  const ma = mots(a)
  const mb = mots(b)
  if (ma.size === 0) return 0
  let communs = 0
  for (const m of ma) if (mb.has(m)) communs++
  return communs / ma.size
}

/**
 * Slides qui renvoient vers REVOLia Live (nom de l'outil avec un numéro de question, ou lien pour rejoindre).
 * Chaque question n'est proposée qu'une fois : d'abord par son texte, sinon par son numéro.
 */
export function reperer(diapos: DiapoLue[], questions: { id: string; enonce: string }[]): Proposition[] {
  const reperees = diapos.filter((d) => /revolia\s*live\W{0,5}(q|question)\s*\d/i.test(d.texte) || /\/rejoindre\/[a-z0-9]{4,10}/i.test(d.texte))
  const prises = new Set<string>()
  const choix = new Map<string, string>()
  const paires = reperees
    .flatMap((d) => questions.map((q) => ({ cle: d.cle, id: q.id, note: contenu(q.enonce, d.texte) })))
    .filter((p) => p.note >= 0.5)
    .sort((a, b) => b.note - a.note)
  for (const p of paires) {
    if (choix.has(p.cle) || prises.has(p.id)) continue
    choix.set(p.cle, p.id)
    prises.add(p.id)
  }
  for (const d of reperees) {
    if (choix.has(d.cle)) continue
    const numero = Number(/\bq(?:uestion)?\s*(\d{1,2})\b/i.exec(d.texte)?.[1] ?? 0)
    const q = questions[numero - 1]
    if (q && !prises.has(q.id)) {
      choix.set(d.cle, q.id)
      prises.add(q.id)
    }
  }
  return reperees.map((d) => ({ cle: d.cle, titre: d.titre, question: choix.get(d.cle) ?? null }))
}

/** Remplace des slides par des questions : la slide est masquée (jamais supprimée) et la question prend sa place. */
export function placerQuestions<Q extends { id: string }>(elements: Element<Q>[], choix: { cle: string; question: string | null }[]): Element<Q>[] {
  let liste = elements
  for (const c of choix) {
    liste = liste.map((e) => (e.genre === 'diapo' && e.diapo.cle === c.cle ? { genre: 'diapo', diapo: { ...e.diapo, masquee: true } } : e))
    const i = liste.findIndex((e) => idElement(e) === idDiapo(c.cle))
    const suivant = liste[i + 1]
    if (c.question && i >= 0 && !(suivant && idElement(suivant) === c.question)) liste = deplacerAvant(liste, c.question, suivant ? idElement(suivant) : null)
  }
  return liste
}

// --- Remplacement par une version corrigée ---------------------------------------------------------------------

export interface Remplacement<Q extends { id: string }> {
  elements: Element<Q>[]
  nouvelles: { cle: string; titre: string }[]
  disparues: { titre: string }[]
  /** Slides retrouvées, dont le contenu a changé. */
  modifiees: { cle: string; titre: string }[]
  /** Pour chaque question : la slide qui la précède. `aVerifier` : son ancienne slide a disparu. */
  places: { question: string; apres: string | null; aVerifier: boolean }[]
  /** L'ordre des slides avait été changé dans l'application : c'est celui du nouveau fichier qui compte. */
  ordreRepris: boolean
}

const cleTitre = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ')

/** Pour chaque nouvelle slide, l'ancienne qui lui correspond : même contenu, sinon même titre, sinon texte proche. */
export function rapprocher(anciennes: DiapoLue[], nouvelles: DiapoLue[]): Map<string, string> {
  const libres = new Map(anciennes.map((d) => [d.cle, d]))
  const trouvees = new Map<string, string>()
  const passer = (memes: (a: DiapoLue, n: DiapoLue) => boolean) => {
    for (const n of nouvelles) {
      if (trouvees.has(n.cle)) continue
      for (const a of libres.values()) {
        if (!memes(a, n)) continue
        trouvees.set(n.cle, a.cle)
        libres.delete(a.cle)
        break
      }
    }
  }
  passer((a, n) => cleTitre(a.titre) === cleTitre(n.titre) && a.texte === n.texte)
  passer((a, n) => a.texte !== '' && a.texte === n.texte)
  const compter = (liste: DiapoLue[], t: string) => liste.filter((d) => cleTitre(d.titre) === t).length
  passer((a, n) => {
    const t = cleTitre(n.titre)
    return t !== '' && cleTitre(a.titre) === t && compter(anciennes, t) === 1 && compter(nouvelles, t) === 1
  })
  const paires = nouvelles
    .filter((n) => !trouvees.has(n.cle))
    .flatMap((n) => [...libres.values()].map((a) => ({ a: a.cle, n: n.cle, note: ressemblance(`${a.titre} ${a.texte}`, `${n.titre} ${n.texte}`) })))
    .filter((p) => p.note >= 0.5)
    .sort((x, y) => y.note - x.note)
  for (const p of paires) {
    if (trouvees.has(p.n) || !libres.has(p.a)) continue
    trouvees.set(p.n, p.a)
    libres.delete(p.a)
  }
  return trouvees
}

export function remplacer<Q extends { id: string }>(elements: Element<Q>[], anciennes: DiapoLue[], nouvelles: DiapoLue[]): Remplacement<Q> {
  const trouvees = rapprocher(anciennes, nouvelles)
  const versNouvelle = new Map([...trouvees].map(([n, a]) => [a, n]))
  const reglages = new Map(elements.flatMap((e) => (e.genre === 'diapo' ? [[e.diapo.cle, e.diapo] as const] : [])))
  const texteAncien = new Map(anciennes.map((d) => [d.cle, d.texte]))

  // Chaque question reste derrière la même slide ; si elle a disparu, derrière la plus proche qui la précédait.
  const parAncre = new Map<string | null, Q[]>()
  const aVerifier = new Set<string>()
  let ancre: string | null = null
  let perdue = false
  for (const e of elements) {
    if (e.genre === 'diapo') {
      const n = versNouvelle.get(e.diapo.cle)
      if (n) ancre = n
      perdue = !n
    } else {
      parAncre.set(ancre, [...(parAncre.get(ancre) ?? []), e.question])
      if (perdue) aVerifier.add(e.question.id)
    }
  }

  const resultat: Element<Q>[] = (parAncre.get(null) ?? []).map((question) => ({ genre: 'question', question }))
  for (const n of nouvelles) {
    const avant = reglages.get(trouvees.get(n.cle) ?? '')
    const diapo = diapoNeuve(n)
    if (avant?.masquee) diapo.masquee = true
    if (avant?.notes_modifiees) {
      diapo.notes = avant.notes
      diapo.notes_modifiees = true
    }
    resultat.push({ genre: 'diapo', diapo })
    for (const question of parAncre.get(n.cle) ?? []) resultat.push({ genre: 'question', question })
  }
  const { questions, diapos } = recomposer(resultat)
  const finale = aplatir(questions, diapos)
  const places = finale.flatMap((e, i) => {
    if (e.genre !== 'question') return []
    const precedente = finale.slice(0, i).reverse().find((x) => x.genre === 'diapo')
    return [{ question: e.question.id, apres: precedente?.genre === 'diapo' ? precedente.diapo.titre : null, aVerifier: aVerifier.has(e.question.id) }]
  })
  const ordreApplication = elements.flatMap((e) => (e.genre === 'diapo' ? [e.diapo.cle] : []))
  const ordreFichier = anciennes.map((d) => d.cle).filter((c) => reglages.has(c))
  return {
    elements: finale,
    nouvelles: nouvelles.filter((n) => !trouvees.has(n.cle)).map(({ cle, titre }) => ({ cle, titre })),
    disparues: anciennes.filter((a) => !versNouvelle.has(a.cle)).map((a) => ({ titre: reglages.get(a.cle)?.titre ?? a.titre })),
    modifiees: nouvelles.filter((n) => trouvees.has(n.cle) && texteAncien.get(trouvees.get(n.cle)!) !== n.texte).map(({ cle, titre }) => ({ cle, titre })),
    places,
    ordreRepris: ordreApplication.join('|') !== ordreFichier.join('|'),
  }
}
