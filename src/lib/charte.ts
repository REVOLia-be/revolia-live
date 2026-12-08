// Chartes graphiques (autres centres de formation) : types, appels au serveur, fichiers, contraste.
// Contrat : docs/SPEC-CHARTES.md. REVOLia = charte intégrée, représentée partout par `null` (pas de ligne en base).
import { appelerRpc } from './api'
import { supabase } from './supabase'

export type Adresse = 'tu' | 'vous'

export interface CouleursCharte {
  principale: string
  foncee: string
  accent: string
  fond: string
}

export interface FichierPolice {
  /** Chemin dans le bucket `chartes` : `<uuid charte>/<uuid>.(woff2|ttf|otf)`. */
  chemin: string
  graisse: number
  style: 'normal' | 'italic'
  /** URL publique complète (présente dans sessions.charte ; pour un brouillon : adresse locale du fichier). */
  url?: string
}

export type PoliceCharte =
  | { source: 'liste'; famille: string }
  | { source: 'fichiers'; famille: string; fichiers: FichierPolice[]; droit_web?: boolean }

/** Forme de `sessions.charte` (copie figée au lancement) et de `charte_par_code`. */
export interface ChartesSession {
  nom: string
  adresse: Adresse
  couleurs: CouleursCharte
  /** URL publiques complètes (ou null). */
  logo_clair: string | null
  logo_fonce: string | null
  police_titres: PoliceCharte
  police_texte: PoliceCharte
  graisse_titres: number
  /** Taille du logo en % (75 à 250, 100 par défaut). */
  taille_logo: number
}

/** Logo de l'organisateur figé dans `sessions.organisateur` (voir docs/SPEC-LOGO-ORGANISATEUR.md). Jamais présent avec une charte. */
export interface OrganisateurSession {
  /** URL publique complète du logo pour fond clair (obligatoire). */
  logo_clair: string
  /** URL publique complète du logo pour fond foncé (facultatif). */
  logo_fonce: string | null
  /** Taille en % (75 à 250, 100 par défaut). */
  taille: number
}

/** Ce qui habille une session : charte (null = REVOLia) et logo de l'organisateur (null = aucun). */
export interface HabillageDonnees {
  charte: ChartesSession | null
  organisateur: OrganisateurSession | null
}

/** Une charte telle que la console l'édite (chemins de stockage, formateurs attribués). */
export interface CharteAdmin {
  id: string
  nom: string
  adresse: Adresse
  couleurs: CouleursCharte
  /** Chemins dans le bucket `chartes`. */
  logo_clair: string | null
  logo_fonce: string | null
  police_titres: PoliceCharte
  police_texte: PoliceCharte
  graisse_titres: number
  taille_logo: number
  formateurs: string[]
  nb_quiz: number
}

/** Une charte proposée à un formateur (éditeur de quiz, connecteur) : `mes_chartes`. */
export interface CharteChoisissable extends ChartesSession {
  id: string
}

// --- Polices hébergées (public/fonts, licence OFL) ------------------------------------------

export const POLICES_LISTE: Record<string, { fichier: string; graisses: number[] }> = {
  Poppins: { fichier: 'poppins', graisses: [400, 600, 700] },
  Rubik: { fichier: 'rubik', graisses: [300, 400, 500, 700, 900] },
  Montserrat: { fichier: 'montserrat', graisses: [300, 400, 500, 700, 900] },
  Lato: { fichier: 'lato', graisses: [300, 400, 700, 900] },
  'Open Sans': { fichier: 'open-sans', graisses: [300, 400, 500, 700] },
  Nunito: { fichier: 'nunito', graisses: [300, 400, 500, 700, 900] },
  'Source Sans 3': { fichier: 'source-sans-3', graisses: [300, 400, 500, 700, 900] },
  Merriweather: { fichier: 'merriweather', graisses: [300, 400, 500, 700, 900] },
}
export const FAMILLES_LISTE = Object.keys(POLICES_LISTE)

export const GRAISSES_TITRES: { valeur: number; libelle: string }[] = [
  { valeur: 300, libelle: 'Léger (300)' },
  { valeur: 400, libelle: 'Normal (400)' },
  { valeur: 500, libelle: 'Medium (500)' },
  { valeur: 600, libelle: 'Demi-gras (600)' },
  { valeur: 700, libelle: 'Gras (700)' },
  { valeur: 800, libelle: 'Très gras (800)' },
  { valeur: 900, libelle: 'Noir (900)' },
]

export const TAILLE_LOGO_MIN = 75
export const TAILLE_LOGO_MAX = 250
export const TAILLE_LOGO_DEFAUT = 100

export const TAILLE_MAX_FICHIER = 2 * 1024 * 1024 // 2 Mo (limite du bucket)

const BUCKET = 'chartes'

export function urlPubliqueFichier(valeur: string | null | undefined): string | null {
  if (!valeur) return null
  if (/^(https?:|blob:|data:|\/)/.test(valeur)) return valeur
  return supabase.storage.from(BUCKET).getPublicUrl(valeur).data.publicUrl
}

// --- Polices : noms de famille CSS et @font-face ----------------------------------------------

/** Nom de famille CSS réellement déclaré. Pour des fichiers importés, il est propre à la charte (pas de collision). */
export function nomFamilleCss(police: PoliceCharte): string {
  if (police.source === 'liste') return police.famille
  const cle = (police.fichiers[0]?.chemin ?? 'x').split('/')[0].slice(0, 8)
  return `Charte ${cle} ${police.famille}`.replace(/['"\\]/g, '')
}

export function pileCss(police: PoliceCharte): string {
  return `'${nomFamilleCss(police)}', 'Poppins', system-ui, sans-serif`
}

const FORMATS: Record<string, string> = { woff2: 'woff2', ttf: 'truetype', otf: 'opentype' }

/** CSS @font-face d'une police (liste hébergée ou fichiers importés). Chaîne vide pour Poppins/iBrand déjà déclarées par theme.css. */
export function cssPolice(police: PoliceCharte): string {
  if (police.source === 'liste') {
    if (police.famille === 'Poppins') return ''
    const def = POLICES_LISTE[police.famille]
    if (!def) return ''
    return def.graisses
      .map(
        (g) =>
          `@font-face{font-family:'${police.famille}';font-style:normal;font-weight:${g};font-display:swap;src:url('/fonts/${def.fichier}-latin-${g}-normal.woff2') format('woff2')}`,
      )
      .join('\n')
  }
  const famille = nomFamilleCss(police)
  return police.fichiers
    .map((f) => {
      const url = f.url ?? urlPubliqueFichier(f.chemin)
      if (!url) return ''
      const ext = (f.chemin.split('.').pop() ?? 'woff2').toLowerCase()
      return `@font-face{font-family:'${famille}';font-style:${f.style === 'italic' ? 'italic' : 'normal'};font-weight:${f.graisse};font-display:swap;src:url('${url}') format('${FORMATS[ext] ?? 'woff2'}')}`
    })
    .join('\n')
}

// --- Contraste WCAG ---------------------------------------------------------------------------

export const estHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v)

export function luminance(hex: string): number {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

export function contraste(a: string, b: string): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** « 4,60 » : ratio écrit à la française. */
export const formaterRatio = (n: number) => n.toFixed(2).replace('.', ',')

function melanger(hex: string, t: number, vers: number): string {
  return (
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + vers * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()
  )
}

/** Teinte proche atteignant le ratio minimal : on éloigne la couleur modifiée (`qui`) de l'autre. null si impossible. */
export function suggererTeinte(fg: string, bg: string, min: number, qui: 'fg' | 'bg'): string | null {
  const cible = qui === 'bg' ? bg : fg
  const autre = qui === 'bg' ? fg : bg
  const vers = luminance(cible) > luminance(autre) ? 255 : 0
  for (let t = 0; t <= 1.0001; t += 0.01) {
    const c = melanger(cible, t, vers)
    if (contraste(c, autre) >= min) return c
  }
  return null
}

/** Règle d'adaptation automatique (écran projeté) : la principale ne se distingue pas du fond (< 3:1). */
export function doitAdapterProjete(c: CouleursCharte): boolean {
  if (!estHex(c.principale) || !estHex(c.fond)) return false
  return contraste(c.principale, c.fond) < 3
}

export type CleCouleur = keyof CouleursCharte

export interface ControleLisibilite {
  id: string
  titre: string
  detail: string
  fg: string
  bg: string
  min: number
  /** Champ de couleur à corriger. */
  champ: CleCouleur
  /** Côté qu'on modifie pour corriger : 'fg' (le texte) ou 'bg' (le fond). */
  qui: 'fg' | 'bg'
  /** Contrôle d'information (adaptation automatique) : jamais bloquant. */
  info: boolean
  probleme: string
  consequence: string
  ratio: number
  bon: boolean
}

export function controlesLisibilite(c: CouleursCharte): ControleLisibilite[] {
  const base = [
    {
      id: 'principale',
      titre: 'Texte blanc sur les boutons',
      detail: 'Boutons « Entrer dans la salle » et « Valider » sur les téléphones',
      fg: '#FFFFFF',
      bg: c.principale,
      min: 4.5,
      champ: 'principale' as const,
      qui: 'bg' as const,
      info: false,
      probleme: 'le texte blanc serait difficile à lire sur les boutons',
      consequence: 'Les boutons « Entrer dans la salle » et « Valider » seraient peu lisibles sur un téléphone, surtout en plein jour.',
    },
    {
      id: 'foncee',
      titre: 'Textes sur fond clair',
      detail: 'Questions, réponses et titres sur le fond blanc des téléphones',
      fg: c.foncee,
      bg: '#FFFFFF',
      min: 4.5,
      champ: 'foncee' as const,
      qui: 'fg' as const,
      info: false,
      probleme: 'les textes seraient difficiles à lire sur le fond blanc des téléphones',
      consequence: 'Les questions et les réponses seraient fatigantes à lire.',
    },
    {
      id: 'fond',
      titre: 'Texte blanc sur l’écran projeté (mode foncé)',
      detail: 'Questions et réponses projetées sur le fond choisi, quand le formateur passe l’écran en foncé',
      fg: '#FFFFFF',
      bg: c.fond,
      // 7:1 (niveau AAA) pour tout texte projeté : un projecteur en salle éclairée divise le contraste par deux à trois.
      min: 7,
      champ: 'fond' as const,
      qui: 'bg' as const,
      info: false,
      probleme: 'le texte blanc serait difficile à lire sur le fond de l’écran projeté',
      consequence: 'Depuis le fond de la salle, les questions seraient peu lisibles.',
    },
    {
      id: 'accent',
      titre: 'Accent sur l’écran projeté (mode foncé)',
      detail: 'Numéro de question, minuteur, pourcentages et code de la salle',
      fg: c.accent,
      bg: c.fond,
      min: 7,
      champ: 'accent' as const,
      qui: 'fg' as const,
      info: false,
      probleme: 'la couleur d’accent serait difficile à lire sur le fond de l’écran projeté',
      consequence: 'Le minuteur et les pourcentages se verraient mal.',
    },
    {
      id: 'relief',
      titre: 'Barres sur l’écran projeté (mode foncé)',
      detail: 'La couleur principale doit se distinguer du fond (minimum 3 : 1)',
      fg: c.principale,
      bg: c.fond,
      min: 3,
      champ: 'principale' as const,
      qui: 'fg' as const,
      info: true,
      probleme: '',
      consequence: '',
    },
  ]
  return base.map((k) => {
    const ratio = contraste(k.fg, k.bg)
    return { ...k, ratio, bon: ratio >= k.min }
  })
}

// --- Normalisation des réponses du serveur (tolère « couleurs » groupées ou colonnes à plat) -------

type Brut = Record<string, unknown>

function lireCouleurs(b: Brut): CouleursCharte {
  const g = (b.couleurs ?? {}) as Brut
  const v = (cle: string, plat: string, defaut: string) => String(g[cle] ?? b[plat] ?? defaut)
  return {
    principale: v('principale', 'couleur_principale', '#00824d'),
    foncee: v('foncee', 'couleur_foncee', '#004d3d'),
    accent: v('accent', 'couleur_accent', '#80bf9e'),
    fond: v('fond', 'couleur_fond', '#030159'),
  }
}

function lirePolice(v: unknown): PoliceCharte {
  const p = (v ?? {}) as Brut
  if (p.source === 'fichiers' && Array.isArray(p.fichiers)) {
    return {
      source: 'fichiers',
      famille: String(p.famille ?? 'Police de la charte'),
      droit_web: p.droit_web === true,
      fichiers: (p.fichiers as Brut[]).map((f) => ({
        chemin: String(f.chemin ?? ''),
        graisse: Number(f.graisse ?? 400),
        style: f.style === 'italic' ? 'italic' : 'normal',
        url: typeof f.url === 'string' ? f.url : undefined,
      })),
    }
  }
  return { source: 'liste', famille: String(p.famille ?? 'Poppins') }
}

function lireTailleLogo(v: unknown): number {
  const n = Number(v)
  if (v == null || !Number.isFinite(n)) return TAILLE_LOGO_DEFAUT
  return Math.min(TAILLE_LOGO_MAX, Math.max(TAILLE_LOGO_MIN, Math.round(n)))
}

function normaliserSession(b: Brut): ChartesSession {
  return {
    nom: String(b.nom ?? ''),
    adresse: b.adresse === 'vous' ? 'vous' : 'tu',
    couleurs: lireCouleurs(b),
    logo_clair: urlPubliqueFichier((b.logo_clair_url ?? b.logo_clair) as string | null),
    logo_fonce: urlPubliqueFichier((b.logo_fonce_url ?? b.logo_fonce) as string | null),
    police_titres: lirePolice(b.police_titres),
    police_texte: lirePolice(b.police_texte),
    graisse_titres: Number(b.graisse_titres ?? 400),
    taille_logo: lireTailleLogo(b.taille_logo),
  }
}

/** `sessions.charte` / `etat_session.charte` / `infos_session.charte` / `charte_par_code` → forme interne. null = REVOLia. */
export function charteDepuisServeur(brut: unknown): ChartesSession | null {
  if (!brut || typeof brut !== 'object') return null
  // `charte_par_code` renvoie {organisateur: …} (sans nom) pour un quiz REVOLia avec logo d'organisateur : ce n'est pas une charte.
  if (typeof (brut as Brut).nom !== 'string') return null
  return normaliserSession(brut as Brut)
}

/** `sessions.organisateur` / `etat_session.organisateur` / … → forme interne. null = pas de logo d'organisateur. */
export function organisateurDepuisServeur(brut: unknown): OrganisateurSession | null {
  if (!brut || typeof brut !== 'object') return null
  const b = brut as Brut
  const clair = urlPubliqueFichier(typeof b.logo_clair === 'string' ? b.logo_clair : null)
  if (!clair) return null
  return {
    logo_clair: clair,
    logo_fonce: urlPubliqueFichier(typeof b.logo_fonce === 'string' ? b.logo_fonce : null),
    taille: lireTailleLogo(b.taille),
  }
}

/** Habillage complet depuis un objet serveur portant `charte` et `organisateur` (etat_session, infos_session). */
function habillageDepuisChamps(brut: { charte?: unknown; organisateur?: unknown } | null | undefined): HabillageDonnees {
  const charte = charteDepuisServeur(brut?.charte)
  // Le serveur garantit déjà « charte ⇒ pas d'organisateur » ; on le garantit aussi ici.
  return { charte, organisateur: charte ? null : organisateurDepuisServeur(brut?.organisateur) }
}

function normaliserAdmin(b: Brut): CharteAdmin {
  const s = normaliserSession(b)
  const chemin = (cle: string): string | null => {
    const v = (b[cle] ?? null) as string | null
    return v ? v : null
  }
  return {
    id: String(b.id),
    nom: s.nom,
    adresse: s.adresse,
    couleurs: s.couleurs,
    logo_clair: chemin('logo_clair'),
    logo_fonce: chemin('logo_fonce'),
    police_titres: s.police_titres,
    police_texte: s.police_texte,
    graisse_titres: s.graisse_titres,
    taille_logo: s.taille_logo,
    formateurs: Array.isArray(b.formateurs) ? (b.formateurs as unknown[]).map(String) : [],
    nb_quiz: Number(b.nb_quiz ?? 0),
  }
}

// --- Appels au serveur ---------------------------------------------------------------------------

export async function listerChartesAdmin(): Promise<CharteAdmin[]> {
  const lignes = await appelerRpc<Brut[] | null>('admin_lister_chartes')
  return (lignes ?? []).map(normaliserAdmin)
}

/** Données envoyées à `admin_enregistrer_charte` (colonnes de la table `chartes`). */
export interface DonneesCharte {
  nom: string
  adresse: Adresse
  couleur_principale: string
  couleur_foncee: string
  couleur_accent: string
  couleur_fond: string
  logo_clair: string | null
  logo_fonce: string | null
  police_titres: PoliceCharte
  police_texte: PoliceCharte
  graisse_titres: number
  taille_logo: number
}

export async function enregistrerCharte(id: string | null, donnees: DonneesCharte): Promise<string> {
  const retour = await appelerRpc<string>('admin_enregistrer_charte', { p_id: id, p_donnees: donnees })
  return String(retour)
}

export async function supprimerCharte(id: string): Promise<void> {
  await appelerRpc('admin_supprimer_charte', { p_id: id })
}

export async function attribuerCharte(charteId: string, formateurs: string[]): Promise<void> {
  await appelerRpc('admin_attribuer_charte', { p_charte: charteId, p_formateurs: formateurs })
}

export async function mesChartes(): Promise<CharteChoisissable[]> {
  const lignes = await appelerRpc<Brut[] | null>('mes_chartes')
  return (lignes ?? []).map((b) => ({ id: String(b.id), ...normaliserSession(b) }))
}

/** `charte_par_code` : la charte (avec la clé `organisateur`), ou {organisateur} seul, ou null (REVOLia sans logo). */
export async function charteParCode(code: string): Promise<HabillageDonnees> {
  const brut = await appelerRpc<unknown>('charte_par_code', { p_code: code })
  const charte = charteDepuisServeur(brut)
  const organisateur = charte ? null : organisateurDepuisServeur((brut as Brut | null)?.organisateur)
  return { charte, organisateur }
}

// --- Fichiers du bucket `chartes` -------------------------------------------------------------------

const TYPES_LOGO = ['image/svg+xml', 'image/png']
const EXTENSIONS_POLICE = ['woff2', 'ttf', 'otf']

export function verifierLogo(f: File): string | null {
  const ext = f.name.split('.').pop()?.toLowerCase()
  if (!TYPES_LOGO.includes(f.type) && ext !== 'svg' && ext !== 'png') return 'Ce fichier n’est pas un logo accepté. Choisis un fichier SVG ou PNG.'
  if (f.size > TAILLE_MAX_FICHIER) return 'Ce logo pèse plus de 2 Mo. Choisis un fichier plus léger.'
  return null
}

export function verifierFichierPolice(f: File): string | null {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  if (!EXTENSIONS_POLICE.includes(ext)) return 'Ce fichier n’est pas une police acceptée. Choisis un fichier WOFF2, TTF ou OTF.'
  if (f.size > TAILLE_MAX_FICHIER) return 'Cette police pèse plus de 2 Mo. Choisis un fichier plus léger.'
  return null
}

const TYPES_MIME: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
}

/** Envoie un fichier dans `<uuid charte>/<uuid>.<ext>` et renvoie le chemin. */
export async function televerserFichierCharte(charteId: string, fichier: File): Promise<string> {
  const ext = (fichier.name.split('.').pop() ?? '').toLowerCase()
  const chemin = `${charteId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(chemin, fichier, {
    contentType: TYPES_MIME[ext] ?? fichier.type,
    upsert: false,
  })
  if (error) throw error
  return chemin
}

// Aucun fichier du bucket n'est jamais supprimé : les sessions déjà lancées (charte figée) pointent vers eux.

/** Chemins de stockage utilisés par une charte (logos + fichiers de polices). */
export function cheminsUtilises(c: Pick<CharteAdmin, 'logo_clair' | 'logo_fonce' | 'police_titres' | 'police_texte'>): string[] {
  const liste: string[] = []
  if (c.logo_clair) liste.push(c.logo_clair)
  if (c.logo_fonce) liste.push(c.logo_fonce)
  for (const p of [c.police_titres, c.police_texte]) if (p.source === 'fichiers') liste.push(...p.fichiers.map((f) => f.chemin))
  return liste
}

/** Version « session » d'une charte de la console (pour l'aperçu en direct et la carte de l'éditeur). */
export function chartePourAffichage(c: CharteAdmin): ChartesSession {
  return {
    nom: c.nom,
    adresse: c.adresse,
    couleurs: c.couleurs,
    logo_clair: urlPubliqueFichier(c.logo_clair),
    logo_fonce: urlPubliqueFichier(c.logo_fonce),
    police_titres: c.police_titres,
    police_texte: c.police_texte,
    graisse_titres: c.graisse_titres,
    taille_logo: c.taille_logo,
  }
}

export const ADRESSE_REVOLIA = 'tu' as const
export const COULEURS_REVOLIA: CouleursCharte = {
  principale: '#00824d',
  foncee: '#004d3d',
  accent: '#80bf9e',
  fond: '#030159',
}

// --- Habillage d'une session : charte + logo de l'organisateur (cache léger, partagé par les écrans participant et présentateur) ----------

const TTL_CACHE_MS = 60_000
const cache = new Map<string, { le: number; habillage: HabillageDonnees }>()

function lireCache(cle: string): HabillageDonnees | null {
  const e = cache.get(cle)
  if (!e || Date.now() - e.le > TTL_CACHE_MS) return null
  return e.habillage
}
function ecrireCache(cle: string, habillage: HabillageDonnees) {
  cache.set(cle, { le: Date.now(), habillage })
}

/** Habillage déjà connu pour ce code / cette session (sans appel réseau), ou undefined. */
export function habillageEnCache(cle: string): HabillageDonnees | undefined {
  return lireCache(cle) ?? undefined
}

/** Écran participant : `infos_session` (copie figée de la session en cours), sinon `charte_par_code` (quiz pas encore lancé). */
export async function chargerHabillageParCode(code: string, assurerConnexion: () => Promise<void>): Promise<HabillageDonnees> {
  const cle = `code:${code}`
  const connu = lireCache(cle)
  if (connu) return connu
  let habillage: HabillageDonnees
  try {
    await assurerConnexion()
    const infos = await appelerRpc<{ charte?: unknown; organisateur?: unknown } | null>('infos_session', { p_code: code })
    habillage = habillageDepuisChamps(infos)
  } catch {
    // Pas de session : le quiz existe peut-être sans être lancé. Si cet appel échoue aussi, on lance l'erreur au demandeur.
    habillage = await charteParCode(code)
  }
  ecrireCache(cle, habillage)
  return habillage
}

/** Écran présentateur : `etat_session` contient la charte et l'organisateur (copies figées). */
export async function chargerHabillageParSession(sessionId: string): Promise<HabillageDonnees> {
  const cle = `session:${sessionId}`
  const connu = lireCache(cle)
  if (connu) return connu
  const etat = await appelerRpc<{ charte?: unknown; organisateur?: unknown } | null>('etat_session', { p_session: sessionId, p_vue: 'auto' })
  const habillage = habillageDepuisChamps(etat)
  ecrireCache(cle, habillage)
  return habillage
}
