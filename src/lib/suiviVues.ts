// Suivi client : dates (heure belge), regroupements, calendrier du mois et exports (agenda, tableur).
// Aucun accès au serveur ici : testé par scripts/test-suivi-vues.mjs.

export type StatutClient = 'confirmee' | 'realisee' | 'annulee'

// --- Affichage des dates (heure belge, quel que soit le fuseau de l'appareil) ---
const FUSEAU = 'Europe/Brussels'

export function jourLong(iso: string | null): string {
  if (!iso) return 'Date à confirmer'
  const d = new Date(iso)
  const t = d.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: FUSEAU })
  return t.charAt(0).toUpperCase() + t.slice(1)
}

export function jourCourt(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('fr-BE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: FUSEAU })
}

const heureTexte = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU }).replace(':', 'h')

export function horaire(s: { debut: string | null; fin: string | null; horaire_a_confirmer: boolean }): string {
  if (!s.debut || s.horaire_a_confirmer) return 'Horaire à confirmer'
  return s.fin ? `${heureTexte(s.debut)} – ${heureTexte(s.fin)}` : `À partir de ${heureTexte(s.debut)}`
}

// « jusqu'à 15 » quand le nombre n'est pas encore connu (décision de JF du 20/12/2026).
export function participantsPrevus(n: number | null): string {
  if (n === null || n === undefined) return 'Jusqu’à 15 participants'
  return n === 1 ? '1 participant prévu' : `${n} participants prévus`
}

export const LIBELLES_STATUT: Record<StatutClient, string> = {
  confirmee: 'Confirmée',
  realisee: 'Réalisée',
  annulee: 'Annulée',
}

// Ce que le client lit partout (page, fichiers, console) : une séance confirmée dont l'horaire ou le lieu manque est « À confirmer ».
type SeanceStatut = { statut: StatutClient; debut: string | null; horaire_a_confirmer: boolean; lieu: string | null; en_ligne: boolean }
const REUNION = /https?:\/\/|www\.|zoom|teams\.|meet\.google/i
/** Une adresse de réunion encodée à la place du lieu : la séance est en ligne, et l'adresse ne se montre jamais. */
export const estAdresseReunion = (lieu: string | null) => REUNION.test(lieu ?? '')
export const lieuInconnu = (s: { lieu: string | null; en_ligne: boolean }) =>
  !s.en_ligne && !estAdresseReunion(s.lieu) && (!s.lieu || /confirmer/i.test(s.lieu))
export function elementsManquants(s: SeanceStatut): string[] {
  if (s.statut !== 'confirmee') return []
  return [!s.debut ? 'date' : s.horaire_a_confirmer ? 'horaire' : '', lieuInconnu(s) ? 'lieu' : ''].filter(Boolean)
}
export function statutTexte(s: SeanceStatut): string {
  const manque = elementsManquants(s)
  return manque.length ? `À confirmer (${manque.join(' et ')} manquant${manque.length > 1 ? 's' : manque[0] === 'date' ? 'e' : ''})` : LIBELLES_STATUT[s.statut]
}

// --- Jours et mois ---
// Jour belge d'une date : « 2027-01-14 » (sert de clé dans le calendrier et de repère pour les délais).
export function cleJour(d: string | number | Date): string {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: FUSEAU, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(d))
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('year')}-${v('month')}-${v('day')}`
}

const ecartJours = (de: string, a: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000)

// Nombre de jours (calendrier belge) avant une séance ; négatif si elle est passée, null sans date.
export const joursAvant = (iso: string | null, maintenant: number): number | null =>
  iso ? ecartJours(cleJour(maintenant), cleJour(iso)) : null

export function delai(iso: string | null, maintenant: number): string {
  const n = joursAvant(iso, maintenant)
  if (n === null || n < 0) return ''
  if (n === 0) return 'Aujourd’hui'
  if (n === 1) return 'Demain'
  if (n < 14) return `Dans ${n} jours`
  return n < 60 ? `Dans ${Math.round(n / 7)} semaines` : `Dans ${Math.round(n / 30.4)} mois`
}

// Morceaux d'une date pour le petit bloc « 14 / janv. ».
export function morceauxDate(iso: string): { jourSemaine: string; jour: string; mois: string; annee: string } {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-BE', { ...o, timeZone: FUSEAU }).format(new Date(iso))
  return { jourSemaine: f({ weekday: 'short' }), jour: f({ day: 'numeric' }), mois: f({ month: 'short' }), annee: f({ year: 'numeric' }) }
}

// Mois « 2027-01 » : libellé, voisin, et semaines du lundi au dimanche (jours des mois voisins compris).
export const cleMois = (d: string | number | Date) => cleJour(d).slice(0, 7)
export function libelleMois(mois: string): string {
  const t = new Date(`${mois}-15T12:00:00Z`).toLocaleDateString('fr-BE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return t.charAt(0).toUpperCase() + t.slice(1)
}
export function moisVoisin(mois: string, pas: number): string {
  const [a, m] = mois.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1 + pas, 1)).toISOString().slice(0, 7)
}
export function semainesDuMois(mois: string): string[][] {
  const [a, m] = mois.split('-').map(Number)
  const decalage = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7
  const nbJours = new Date(Date.UTC(a, m, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((decalage + nbJours) / 7) }, (_, s) =>
    Array.from({ length: 7 }, (_, j) => new Date(Date.UTC(a, m - 1, 1 - decalage + s * 7 + j)).toISOString().slice(0, 10)),
  )
}

// Recherche sans accents ni majuscules : « federation » trouve « Fédération ».
export const normaliser = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[’‘]/g, "'")
    .toLowerCase()
    .trim()
// Tous les mots tapés doivent se trouver dans le texte, dans n'importe quel ordre.
export function correspond(texte: string, recherche: string): boolean {
  const t = normaliser(texte)
  return normaliser(recherche)
    .split(/\s+/)
    .every((mot) => t.includes(mot))
}

// --- Exports (jamais de montant, de lien de connexion ni de nom de formateur) ---
export interface SeanceExport {
  id: string
  titre: string
  sequence: string | null
  statut: StatutClient
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  lieu: string | null
  en_ligne: boolean
  participants_prevus: number | null
  numero_po: string | null
}

const lieuTexte = (s: { en_ligne: boolean; lieu: string | null }) => (s.en_ligne ? 'En ligne' : (s.lieu ?? 'Lieu à confirmer'))

// Une ligne d'un fichier agenda fait 75 octets au plus : la suite va sur une ligne qui commence par une espace.
function plier(ligne: string): string {
  const octets = new TextEncoder()
  const lignes: string[] = []
  let courante = ''
  for (const c of ligne) {
    if (octets.encode(courante + c).length > (lignes.length ? 74 : 75)) {
      lignes.push(courante)
      courante = ''
    }
    courante += c
  }
  lignes.push(courante)
  return lignes.join('\r\n ')
}
const texteIcs = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const instantIcs = (d: string | number) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '')

// Fichier agenda (.ics) : une copie à l'instant du téléchargement. L'identifiant de chaque séance est stable,
// pour qu'un nouvel import remplace l'ancien rendez-vous au lieu d'en créer un second.
export function construireIcs(seances: SeanceExport[], maintenant: number, adresse: string): string {
  const evenements = seances
    .filter((s) => s.debut)
    .flatMap((s) => {
      const debut = s.debut as string
      const jour = cleJour(debut)
      const dates = s.horaire_a_confirmer
        ? [
            `DTSTART;VALUE=DATE:${jour.replace(/-/g, '')}`,
            `DTEND;VALUE=DATE:${new Date(Date.parse(`${jour}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')}`,
          ]
        : [`DTSTART:${instantIcs(debut)}`, ...(s.fin ? [`DTEND:${instantIcs(s.fin)}`] : [])]
      const details = [
        s.sequence ? `Parcours : ${s.sequence}` : '',
        elementsManquants(s).length ? statutTexte(s) : horaire(s) === 'Horaire à confirmer' ? 'Horaire à confirmer' : '',
        participantsPrevus(s.participants_prevus),
        s.numero_po ? `Bon de commande : ${s.numero_po}` : '',
        `Informations à jour : ${adresse}`,
      ].filter(Boolean)
      return [
        'BEGIN:VEVENT',
        `UID:${s.id}@suivi.revolia.be`,
        `DTSTAMP:${instantIcs(maintenant)}`,
        `SEQUENCE:${Math.floor(maintenant / 60_000)}`,
        ...dates,
        // Plusieurs agendas ignorent STATUS:CANCELLED : le titre le dit aussi.
        `SUMMARY:${texteIcs(s.statut === 'annulee' ? `Annulée : ${s.titre}` : s.titre)}`,
        `LOCATION:${texteIcs(lieuTexte(s))}`,
        `DESCRIPTION:${texteIcs(details.join('\n'))}`,
        `STATUS:${s.statut === 'annulee' ? 'CANCELLED' : elementsManquants(s).length ? 'TENTATIVE' : 'CONFIRMED'}`,
        'END:VEVENT',
      ]
    })
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//REVOLia//Suivi des formations//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...evenements, 'END:VCALENDAR']
    .map(plier)
    .join('\r\n')
    .concat('\r\n')
}

// Tableur : même format que les autres exports (« ; », accents lisibles par Excel).
// Une cellule qui commence comme une formule est précédée d'une apostrophe.
const cellule = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`
export function construireCsvSuivi(lignes: { organisme: string; seance: SeanceExport }[]): string {
  const entete = ['Date', 'Horaire', 'Formation', 'Parcours', 'Organisme', 'Lieu', 'Participants prévus', 'Bon de commande', 'Statut']
  const corps = lignes.map(({ organisme, seance: s }) => [
    s.debut ? cleJour(s.debut).split('-').reverse().join('/') : 'À confirmer',
    horaire(s),
    s.titre,
    s.sequence ?? '',
    organisme,
    lieuTexte(s),
    s.participants_prevus === null ? 'Jusqu’à 15' : String(s.participants_prevus),
    s.numero_po ?? '',
    statutTexte(s),
  ])
  return '\ufeff' + [entete, ...corps].map((l) => l.map(cellule).join(';')).join('\r\n') + '\r\n'
}

export function telecharger(contenu: string, type: string, nomFichier: string): void {
  const url = URL.createObjectURL(new Blob([contenu], { type: `${type};charset=utf-8` }))
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nomFichier
  document.body.appendChild(lien)
  lien.click()
  lien.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
