// Planning au format agenda (iCalendar, RFC 5545) lu par Google Agenda, Outlook et Apple.
// Testé par scripts/test-suivi-agenda.mjs. L'export ponctuel de la page de suivi est à part (src/lib/suiviVues.ts).

export interface SeanceFlux {
  id: string
  titre: string
  annulee: boolean
  debut: string
  fin: string | null
  horaire_a_confirmer: boolean
  en_ligne: boolean
  lieu: string | null
  modifie_le: string
  /** Présents seulement dans l'agenda d'un formateur. */
  formateur?: boolean
  organisme?: string | null
}

// Une ligne fait 75 octets au plus : la suite va sur une ligne qui commence par une espace.
function plier(ligne: string): string {
  const octets = new TextEncoder()
  const lignes: string[] = []
  let courante = ''
  let taille = 0
  for (const c of ligne) {
    const n = octets.encode(c).length
    if (taille + n > (lignes.length ? 74 : 75)) {
      lignes.push(courante)
      courante = ''
      taille = 0
    }
    courante += c
    taille += n
  }
  lignes.push(courante)
  return lignes.join('\r\n ')
}
const texte = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n')
const instant = (d: string) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '')
// Jour belge « 20270114 », décalé de n jours.
function jour(d: string, n = 0): string {
  const j = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))
  return new Date(Date.parse(`${j}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10).replace(/-/g, '')
}

export function construireFlux(seances: SeanceFlux[], adresse: string): string {
  const evenements = seances.flatMap((s) => [
    'BEGIN:VEVENT',
    // Identifiant stable : une séance déplacée remplace l'ancienne au lieu de s'ajouter.
    `UID:${s.id}@suivi.revolia.be`,
    `DTSTAMP:${instant(s.modifie_le)}`,
    `LAST-MODIFIED:${instant(s.modifie_le)}`,
    `SEQUENCE:${Math.floor(Date.parse(s.modifie_le) / 60_000)}`,
    ...(s.horaire_a_confirmer
      ? [`DTSTART;VALUE=DATE:${jour(s.debut)}`, `DTEND;VALUE=DATE:${jour(s.debut, 1)}`]
      : [`DTSTART:${instant(s.debut)}`, ...(s.fin ? [`DTEND:${instant(s.fin)}`] : [])]),
    `SUMMARY:${texte(s.annulee ? `Annulée : ${s.titre}` : s.titre)}`,
    `LOCATION:${texte(s.en_ligne ? 'En ligne' : s.lieu || 'Lieu à confirmer')}`,
    `DESCRIPTION:${texte([s.organisme ? `Organisme : ${s.organisme}` : '', s.horaire_a_confirmer ? 'Horaire à confirmer.' : '', `Informations à jour : ${adresse}`].filter(Boolean).join('\n'))}`,
    // Pas de STATUS:CANCELLED : des agendas feraient disparaître la séance sans rien dire.
    // Elle reste visible, titre « Annulée », et ne bloque plus la plage horaire.
    'STATUS:CONFIRMED',
    `TRANSP:${s.annulee ? 'TRANSPARENT' : 'OPAQUE'}`,
    `X-MICROSOFT-CDO-BUSYSTATUS:${s.annulee ? 'FREE' : 'BUSY'}`,
    'END:VEVENT',
  ])
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//REVOLia//Suivi des formations//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'NAME:Formations REVOLia',
    'X-WR-CALNAME:Formations REVOLia',
    // Fréquence souhaitée : chaque agenda décide de la suivre ou non.
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...evenements,
    'END:VCALENDAR',
  ]
    .map(plier)
    .join('\r\n')
    .concat('\r\n')
}
