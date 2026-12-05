// Brouillon d'une charte dans la console : ce que l'admin est en train de modifier, avant « Enregistrer ».
// Les fichiers choisis restent en mémoire (adresse locale pour l'aperçu) et ne partent dans le bucket qu'à l'enregistrement.
import {
  COULEURS_REVOLIA,
  estHex,
  televerserFichierCharte,
  urlPubliqueFichier,
  type Adresse,
  type CharteAdmin,
  type ChartesSession,
  type CouleursCharte,
  type DonneesCharte,
  type PoliceCharte,
} from '../../../lib/charte'

export interface LogoBrouillon {
  chemin?: string
  fichier?: File
  url: string
  nom: string
  taille?: number
}

export interface FichierBrouillon {
  cle: string
  chemin?: string
  fichier?: File
  url: string
  nom: string
  graisse: number
}

export interface PoliceBrouillon {
  mode: 'liste' | 'fichiers'
  famille: string
  nomFichiers: string
  fichiers: FichierBrouillon[]
  droitWeb: boolean
}

export interface Brouillon {
  /** null = nouvelle charte (pas encore en base). */
  id: string | null
  /** Identifiant choisi côté client pour une nouvelle charte : les fichiers sont déposés sous `<id>/…` avant l'enregistrement. */
  idClient: string
  nom: string
  adresse: Adresse
  couleurs: CouleursCharte
  logoClair: LogoBrouillon | null
  logoFonce: LogoBrouillon | null
  titres: PoliceBrouillon
  texte: PoliceBrouillon
  graisse: number
  tailleLogo: number
  formateurs: string[]
}

const policeListe = (famille: string): PoliceBrouillon => ({ mode: 'liste', famille, nomFichiers: '', fichiers: [], droitWeb: false })

export function brouillonVide(): Brouillon {
  return {
    id: null,
    idClient: crypto.randomUUID(),
    nom: '',
    adresse: 'tu',
    couleurs: { ...COULEURS_REVOLIA },
    logoClair: null,
    logoFonce: null,
    titres: policeListe('Poppins'),
    texte: policeListe('Poppins'),
    graisse: 400,
    tailleLogo: 100,
    formateurs: [],
  }
}

function logoDepuis(chemin: string | null): LogoBrouillon | null {
  if (!chemin) return null
  return { chemin, url: urlPubliqueFichier(chemin) ?? '', nom: chemin.split('/').pop() ?? chemin }
}

function policeDepuis(p: PoliceCharte): PoliceBrouillon {
  if (p.source === 'liste') return policeListe(p.famille)
  return {
    mode: 'fichiers',
    famille: 'Poppins',
    nomFichiers: p.famille,
    droitWeb: p.droit_web === true,
    fichiers: p.fichiers.map((f) => ({
      cle: f.chemin,
      chemin: f.chemin,
      url: f.url ?? urlPubliqueFichier(f.chemin) ?? '',
      nom: f.chemin.split('/').pop() ?? f.chemin,
      graisse: f.graisse,
    })),
  }
}

export function brouillonDepuis(c: CharteAdmin): Brouillon {
  return {
    id: c.id,
    idClient: c.id,
    nom: c.nom,
    adresse: c.adresse,
    couleurs: { ...c.couleurs },
    logoClair: logoDepuis(c.logo_clair),
    logoFonce: logoDepuis(c.logo_fonce),
    titres: policeDepuis(c.police_titres),
    texte: policeDepuis(c.police_texte),
    graisse: c.graisse_titres,
    tailleLogo: c.taille_logo,
    formateurs: [...c.formateurs],
  }
}

function policeVersCharte(p: PoliceBrouillon): PoliceCharte {
  if (p.mode === 'liste' || p.fichiers.length === 0) return { source: 'liste', famille: p.mode === 'liste' ? p.famille : 'Poppins' }
  return {
    source: 'fichiers',
    famille: p.nomFichiers.trim() || 'Police de la charte',
    droit_web: p.droitWeb,
    fichiers: p.fichiers.map((f) => ({
      chemin: f.chemin ?? `brouillon/${f.cle}.${(f.nom.split('.').pop() ?? 'woff2').toLowerCase()}`,
      graisse: f.graisse,
      style: 'normal' as const,
      url: f.url,
    })),
  }
}

/** Version « session » du brouillon, pour l'aperçu en direct (couleurs invalides : on garde la dernière valeur valable). */
export function brouillonVersSession(b: Brouillon, dernieresCouleurs: CouleursCharte): ChartesSession {
  const c = b.couleurs
  const couleurs: CouleursCharte = {
    principale: estHex(c.principale) ? c.principale : dernieresCouleurs.principale,
    foncee: estHex(c.foncee) ? c.foncee : dernieresCouleurs.foncee,
    accent: estHex(c.accent) ? c.accent : dernieresCouleurs.accent,
    fond: estHex(c.fond) ? c.fond : dernieresCouleurs.fond,
  }
  return {
    nom: b.nom || 'Ma charte',
    adresse: b.adresse,
    couleurs,
    logo_clair: b.logoClair?.url ?? null,
    logo_fonce: b.logoFonce?.url ?? null,
    police_titres: policeVersCharte(b.titres),
    police_texte: policeVersCharte(b.texte),
    graisse_titres: b.graisse,
    taille_logo: b.tailleLogo,
  }
}

/** Phrase d'erreur (ou null si tout est bon) avant l'envoi au serveur. */
export function validerBrouillon(b: Brouillon): string | null {
  if (!b.nom.trim()) return 'Donne un nom à la charte.'
  const c = b.couleurs
  if (![c.principale, c.foncee, c.accent, c.fond].every(estHex)) return 'Une des couleurs n’est pas valide : écris un code comme #00824D.'
  if (!b.logoClair && !b.logoFonce) return 'Ajoute au moins un logo (fond clair ou fond foncé).'
  for (const [p, nom] of [[b.titres, 'des titres'], [b.texte, 'du texte']] as const) {
    if (p.mode === 'fichiers') {
      if (p.fichiers.length === 0) return `Ajoute au moins un fichier pour la police ${nom}, ou choisis une police de la liste.`
      if (p.fichiers.length > 8) return `Une police ne peut pas avoir plus de 8 fichiers (police ${nom}).`
      if (!p.droitWeb) return `Coche la case « droit d’utiliser cette police sur le web » pour la police ${nom}.`
      if (!p.nomFichiers.trim()) return `Donne un nom à la police ${nom}.`
    }
  }
  return null
}

/** Dépose les fichiers choisis dans le bucket et renvoie les données à enregistrer. Aucun fichier existant n'est supprimé. */
export async function preparerDonnees(b: Brouillon): Promise<{ id: string; donnees: DonneesCharte }> {
  const id = b.id ?? b.idClient
  const logo = async (l: LogoBrouillon | null): Promise<string | null> => {
    if (!l) return null
    if (l.fichier) return televerserFichierCharte(id, l.fichier)
    return l.chemin ?? null
  }
  const police = async (p: PoliceBrouillon): Promise<PoliceCharte> => {
    if (p.mode === 'liste' || p.fichiers.length === 0) return { source: 'liste', famille: p.mode === 'liste' ? p.famille : 'Poppins' }
    const fichiers = []
    for (const f of p.fichiers) {
      const chemin = f.fichier ? await televerserFichierCharte(id, f.fichier) : (f.chemin as string)
      fichiers.push({ chemin, graisse: f.graisse, style: 'normal' as const })
    }
    return { source: 'fichiers', famille: p.nomFichiers.trim(), droit_web: true, fichiers }
  }
  const donnees: DonneesCharte & { id?: string } = {
    nom: b.nom.trim(),
    adresse: b.adresse,
    couleur_principale: b.couleurs.principale.toUpperCase(),
    couleur_foncee: b.couleurs.foncee.toUpperCase(),
    couleur_accent: b.couleurs.accent.toUpperCase(),
    couleur_fond: b.couleurs.fond.toUpperCase(),
    logo_clair: await logo(b.logoClair),
    logo_fonce: await logo(b.logoFonce),
    police_titres: await police(b.titres),
    police_texte: await police(b.texte),
    graisse_titres: b.graisse,
    taille_logo: b.tailleLogo,
  }
  if (!b.id) donnees.id = id
  return { id, donnees }
}
