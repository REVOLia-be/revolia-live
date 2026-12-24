// Liste des participants d'une formation : lecture d'un fichier CSV ou d'un copier-coller de tableur, et vérifications.
// Sans accès au serveur, testé par scripts/test-participants.mjs. La base revérifie tout (suivi_participants_agir).

export interface Personne {
  nom: string
  prenom: string
  email: string
}
export interface Inscrit {
  id: string
  prenom: string
  nom: string
  email: string | null
  /** Séances de la formation auxquelles la personne est attendue. */
  seances: string[]
  /** L'adresse sert déjà à une autre personne : pas d'accès à « Mes formations ». */
  partage?: boolean
  ajoute_le: string
  ajoute_par: string
}
export interface JourFormation {
  id: string
  titre: string
  debut: string | null
  finie: boolean
}
export interface ListeParticipants {
  modifiable: boolean
  /** Nombre prévu dans Notion, null s'il n'est pas indiqué. */
  places: number | null
  complete: { le: string; par: string } | null
  /** Lien d'inscription : possible pour une formation confirmée ; null s'il n'y en a pas d'actif. */
  lien_possible?: boolean
  lien?: { jeton: string; cree_le: string; etat: 'ouvert' | 'complet' | 'ferme'; en_attente: number } | null
  seances: JourFormation[]
  inscrits: Inscrit[]
  /** REVOLia Live écrit aux participants de cet organisme (inscription, rappels, changements). */
  emails_actifs?: boolean
  /** Inscrits dont l'adresse ne marche pas. */
  injoignables?: string[]
  /** Emails déjà partis, le plus récent d'abord. `jour` : la séance concernée, null pour l'email d'inscription. */
  envois?: { type: string; le: string; nombre: number; jour: string | null }[]
  /** Pour l'administration seulement. */
  historique: { id: number; quoi: string; personne: string | null; role: string; par: string; le: string; jour: string | null }[] | null
  /** Après un ajout. */
  fait?: { ajoutes?: number; deja?: number; emails?: number }
}

export const PLACES_PAR_DEFAUT = 15
export const COLONNES = ['nom', 'prenom', 'email'] as const
export type Colonne = (typeof COLONNES)[number]
export const LIBELLES_COLONNES: Record<Colonne, string> = { nom: 'Nom', prenom: 'Prénom', email: 'Email' }
export const personneVide = (): Personne => ({ nom: '', prenom: '', email: '' })

// Modèle à télécharger : « ; » et BOM pour qu'Excel en français montre trois colonnes et les accents.
export const MODELE_CSV = '\uFEFFNom;Prénom;Email\r\n'

const sansAccents = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
const net = (t: string) =>
  t
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

// Un fichier Excel français est souvent en Windows-1252, un fichier « Unicode » en UTF-16 : les accents survivent dans tous les cas.
export function decoderFichier(octets: Uint8Array): string {
  if (octets[0] === 0xff && octets[1] === 0xfe) return new TextDecoder('utf-16le').decode(octets)
  if (octets[0] === 0xfe && octets[1] === 0xff) return new TextDecoder('utf-16be').decode(octets)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets)
  } catch {
    return new TextDecoder('windows-1252').decode(octets)
  }
}

// Classeur Excel ou Numbers (archive « PK », ancien .xls) : pas un CSV.
export const estClasseur = (octets: Uint8Array) => (octets[0] === 0x50 && octets[1] === 0x4b) || (octets[0] === 0xd0 && octets[1] === 0xcf)

// Séparateur : celui qui apparaît le plus dans la première ligne remplie (tabulation pour un copier-coller).
function separateur(texte: string): string {
  const ligne = texte.split(/\r\n|\r|\n/).find((l) => l.trim()) ?? ''
  if (ligne.includes('\t')) return '\t'
  return ligne.split(';').length >= ligne.split(',').length ? ';' : ','
}

// Découpe en cellules ; les guillemets protègent séparateurs et retours à la ligne.
export function decouper(brut: string): string[][] {
  let texte = brut.replace(/^\uFEFF/, '')
  // Excel ajoute parfois cette ligne pour indiquer son séparateur.
  const indique = /^sep=(.)(\r\n|\r|\n)/i.exec(texte)
  if (indique) texte = texte.slice(indique[0].length)
  const sep = indique?.[1] ?? separateur(texte)
  const lignes: string[][] = []
  let ligne: string[] = []
  let cellule = ''
  let guillemets = false
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i]
    if (guillemets) {
      if (c !== '"') cellule += c
      else if (texte[i + 1] === '"') {
        cellule += '"'
        i++
      } else guillemets = false
    } else if (c === '"' && cellule === '') guillemets = true
    else if (c === sep) {
      ligne.push(cellule)
      cellule = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texte[i + 1] === '\n') i++
      lignes.push([...ligne, cellule])
      ligne = []
      cellule = ''
    } else cellule += c
  }
  if (cellule !== '' || ligne.length > 0) lignes.push([...ligne, cellule])
  return lignes.map((l) => l.map(net)).filter((l) => l.some(Boolean))
}

const EN_TETES: [Colonne, RegExp][] = [
  ['email', /^(e-?mail|mail|courriel|adresse( e-?mail| mail| electronique)?)s?$/],
  ['prenom', /^(prenom|first ?name|voornaam)s?$/],
  ['nom', /^(nom|nom de famille|last ?name|name|surname|naam|achternaam)s?$/],
]
const colonneDe = (t: string): Colonne | null => EN_TETES.find(([, motif]) => motif.test(sansAccents(t).replace(/[._*:]/g, ' ').trim()))?.[0] ?? null

/** Personnes lues dans un tableau. Avec des titres de colonnes, l'ordre est libre ; sans titres : Nom, Prénom, Email. */
export function lirePersonnes(lignes: string[][]): Personne[] {
  if (lignes.length === 0) return []
  const titres = lignes[0].map(colonneDe)
  const avecTitres = titres.filter(Boolean).length >= 2
  const donnees = avecTitres ? lignes.slice(1) : lignes
  let place: Record<Colonne, number>
  if (avecTitres) {
    place = { nom: titres.indexOf('nom'), prenom: titres.indexOf('prenom'), email: titres.indexOf('email') }
  } else {
    // L'adresse se reconnaît à son @ ; les deux autres colonnes sont, dans l'ordre, le nom puis le prénom.
    const largeur = Math.max(...donnees.map((l) => l.length))
    const colonnes = [...Array(largeur).keys()]
    const email = colonnes.find((c) => donnees.some((l) => l[c]?.includes('@')))
    const reste = colonnes.filter((c) => c !== email && donnees.some((l) => l[c]))
    place = { nom: reste[0] ?? -1, prenom: reste[1] ?? -1, email: email ?? reste[2] ?? -1 }
  }
  return donnees
    .map((l) => ({ nom: l[place.nom] ?? '', prenom: l[place.prenom] ?? '', email: l[place.email] ?? '' }))
    .filter((p) => p.nom || p.prenom || p.email)
}

/**
 * Coller dans la grille, à partir d'une cellule. Null : rien de spécial, le navigateur colle le texte normalement.
 * Collé dans la première colonne, un tableau de plusieurs colonnes est reconnu comme un fichier (titres, ordre libre).
 */
export function collerDans(lignes: Personne[], rang: number, colonne: Colonne, texte: string): Personne[] | null {
  const propre = texte.replace(/[\r\n]+$/, '')
  if (!/[\t\r\n]/.test(propre)) return null
  const cellules = decouper(propre)
  if (cellules.length === 0) return null
  const depart = COLONNES.indexOf(colonne)
  const resultat = lignes.slice()
  if (depart === 0 && cellules.some((l) => l.filter(Boolean).length > 1)) {
    lirePersonnes(cellules).forEach((p, i) => {
      resultat[rang + i] = p
    })
  } else {
    // Une colonne copiée avec son titre : le titre n'est pas une personne.
    const sansTitre = cellules.length > 1 && colonneDe(cellules[0][0] ?? '') === colonne ? cellules.slice(1) : cellules
    sansTitre.forEach((l, i) => {
      const p = { ...(resultat[rang + i] ?? personneVide()) }
      l.slice(0, COLONNES.length - depart).forEach((v, c) => {
        p[COLONNES[depart + c]] = v
      })
      resultat[rang + i] = p
    })
  }
  return resultat
}

export const estVide = (p: Personne) => !net(p.nom) && !net(p.prenom) && !net(p.email)
const MOTIF_EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]{2,}$/

/** « Jeanne Test <jeanne@exemple.be> » ou « mailto:… », copié depuis une messagerie : on garde l'adresse. */
export function nettoyerEmail(t: string): string {
  const v = net(t).replace(/^mailto:/i, '')
  return (/<([^<>\s]+@[^<>\s]+)>/.exec(v)?.[1] ?? v).toLowerCase()
}
export const nettoyer = (p: Personne): Personne => ({ nom: net(p.nom), prenom: net(p.prenom), email: nettoyerEmail(p.email) })

export type EtatLigne = { etat: 'vide' | 'nouveau' | 'deja' | 'a_corriger'; message?: string }

const cleNom = (p: { nom: string; prenom: string }) => `${net(p.prenom).toLowerCase()}|${net(p.nom).toLowerCase()}`

/** Ce qui va se passer pour chaque ligne de la grille, avant d'enregistrer. Mêmes règles que la base. */
export function classer(lignes: Personne[], inscrits: Inscrit[], ouvertes: string[] | null = null): EtatLigne[] {
  // Personne présente seulement un jour déjà passé : elle peut être ajoutée à nouveau.
  const connus = inscrits
    .filter((i) => ouvertes === null || i.seances.some((s) => ouvertes.includes(s)))
    .map((i) => ({ cle: cleNom(i), email: i.email ?? '' }))
  return lignes.map((brute) => {
    if (estVide(brute)) return { etat: 'vide' }
    const p = nettoyer(brute)
    if (!p.nom || !p.prenom) return { etat: 'a_corriger', message: !p.nom && !p.prenom ? 'Il manque le nom et le prénom.' : p.nom ? 'Il manque le prénom.' : 'Il manque le nom.' }
    if (p.nom.length > 80 || p.prenom.length > 80) return { etat: 'a_corriger', message: 'Le nom ou le prénom est trop long.' }
    if (p.email && (p.email.length > 254 || !MOTIF_EMAIL.test(p.email))) return { etat: 'a_corriger', message: 'L’adresse email ne semble pas correcte.' }
    const cle = cleNom(p)
    const meme = connus.find((c) => c.cle === cle && (c.email === p.email || !c.email || !p.email))
    if (meme) {
      if (!meme.email && p.email) {
        meme.email = p.email
        return { etat: 'nouveau', message: 'Déjà sur la liste : son adresse sera ajoutée.' }
      }
      return { etat: 'deja', message: 'Déjà sur la liste.' }
    }
    const partagee = p.email !== '' && connus.some((c) => c.email === p.email)
    connus.push({ cle, email: p.email })
    if (partagee) return { etat: 'nouveau', message: 'Cette adresse sert déjà à une autre personne.' }
    return { etat: 'nouveau', message: p.email ? undefined : 'Sans email.' }
  })
}

/** Jours auxquels la personne n'est pas attendue, parmi ceux de la formation. */
export const joursAbsents = (i: Inscrit, jours: JourFormation[]) => jours.filter((j) => !i.seances.includes(j.id))

/** Texte que l'organisme peut transmettre aux participants (RGPD). */
export const TEXTE_INFORMATION =
  'Pour organiser votre formation, nous communiquons votre nom, votre prénom et votre adresse email à REVOLia, qui l’anime. Ces informations servent uniquement à l’organisation de la formation. Elles sont effacées 12 mois après la dernière séance et ne sont jamais utilisées pour de la publicité.'
