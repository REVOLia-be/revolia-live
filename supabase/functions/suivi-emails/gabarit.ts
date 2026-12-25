// Gabarits des emails du suivi client (jalon 2). Fonctions pures, sans réseau : testées par
// scripts/test-gabarit-suivi.mjs. HTML en tableaux + styles en ligne (Gmail / Outlook),
// largeur 560, vouvoiement, couleurs REVOLia. Tout texte inséré est échappé.
// Jamais de lien de réunion, de montant ni de nom de formateur : les données reçues n'en contiennent pas.
// Les emails aux formateurs (types formateur_…) sont à part : tutoiement, voir emailFormateur.
// Les emails aux participants (types participant_…) sont dans gabarit-participants.ts, avec le même habillage.

const POLICE = "'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const POLICE_TITRE = "Figtree,'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const ENCRE = '#111114'
// Vert REVOLia (demande de JF, 21/12/2026) : seule couleur de marque des emails, texte blanc dessus (4,9:1).
const VERT = '#00824d'
// Mention « annulée » (demande de JF, 22/12/2026) : seul rouge des emails, sur fond blanc (6,5:1).
const ROUGE = '#b3261e'
const GRIS = '#55605a'
const FOND = '#f3f6f4'
const FILET = '#d9e2dd'
// Logo en PNG (Outlook et Gmail n'affichent pas le SVG), sur fond vert opaque : il reste lisible
// quand la messagerie inverse les couleurs en mode sombre. Fichier : public/marque/logo-email.png.
const FICHIERS = 'https://quiz.revolia.be'
const FUSEAU = 'Europe/Brussels'
export const SITE_SUIVI = 'https://suivi.revolia.be'

export type TypeEmail =
  | 'confirmation' | 'rappel_j7' | 'rappel_j2' | 'modification' | 'annulation'
  | 'formateur_j7' | 'formateur_j2' | 'formateur_modification' | 'formateur_annulation'

// Une séance telle qu'elle était, ou telle qu'elle est maintenant.
export interface EtatSeance {
  annulee?: boolean
  debut?: string | null
  fin?: string | null
  horaire_a_confirmer?: boolean
  lieu?: string | null
  modalite?: string | null
}

export interface SeanceEmail {
  titre: string
  sequence: string | null
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  lieu: string | null
  en_ligne: boolean
  participants_prevus: number | null
  numero_po: string | null
  inscriptions_par: 'client' | 'revolia' | null
  participants_remplis: boolean
}

export interface DonneesEmail {
  type: TypeEmail
  destinataire: { nom: string | null; email: string }
  organisme: string | null
  seances: SeanceEmail[]
  details?: { avant?: EtatSeance; apres?: EtatSeance }
  reglages: { signature: string | null }
  site?: string
}

export function echapper(valeur: unknown): string {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// --- Habillage REVOLia ---
// Volontairement identique dans suivi-emails/gabarit.ts et suivi-acces/gabarit.ts (chaque fonction
// se déploie seule) ; scripts/test-gabarit-suivi.mjs vérifie que les deux restent pareils.
// Polices : servies par notre site ; les messageries qui les ignorent prennent la police de repli.
export function tete(titre: string): string {
  const police = (nom: string, graisse: number, fichier: string) =>
    `@font-face{font-family:'${nom}';font-weight:${graisse};src:url(${FICHIERS}/fonts/${fichier}.woff2) format('woff2');}`
  return `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${echapper(titre)}</title>
<style>@media screen{${police('Figtree', 800, 'figtree-latin-800-normal')}${police('Instrument Sans', 400, 'instrument-sans-latin-400-normal')}${police('Instrument Sans', 700, 'instrument-sans-latin-700-normal')}}</style>
<!--[if mso]><style>td,p,a{font-family:Arial,sans-serif !important;}</style><![endif]--></head>`
}

export function entete(titre: string, surtitre = 'Suivi de vos formations'): string {
  return `<tr><td bgcolor="${VERT}" style="background:${VERT};border-radius:16px 16px 0 0;padding:24px 28px 28px;">
<img src="${FICHIERS}/marque/logo-email.png" width="140" height="50" alt="REVOLia" style="display:block;border:0;width:140px;height:50px;font-family:${POLICE_TITRE};font-size:22px;font-weight:800;color:#ffffff;">
<p style="margin:24px 0 6px;font-family:${POLICE};font-size:12px;line-height:1.4;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#ffffff;">${echapper(surtitre)}</p>
<p style="margin:0;font-family:${POLICE_TITRE};font-size:28px;line-height:1.15;font-weight:800;color:#ffffff;">${echapper(titre)}</p>
</td></tr>`
}

export function signatureMarque(): string {
  return `<p style="margin:0 0 8px;font-weight:700;color:${ENCRE};">REVOLia · formations à l’intelligence artificielle</p>`
}

// --- Dates (heure belge) ---
export function jourLong(iso: string | null | undefined): string {
  if (!iso) return 'date à confirmer'
  return new Date(iso).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: FUSEAU })
}
const heureTexte = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-BE', { hour: '2-digit', minute: '2-digit', timeZone: FUSEAU }).replace(':', 'h')

export function horaire(s: { debut?: string | null; fin?: string | null; horaire_a_confirmer?: boolean }): string {
  if (!s.debut || s.horaire_a_confirmer) return 'horaire à confirmer'
  return s.fin ? `de ${heureTexte(s.debut)} à ${heureTexte(s.fin)}` : `à partir de ${heureTexte(s.debut)}`
}

export function participantsPrevus(n: number | null): string {
  if (n === null || n === undefined) return 'Jusqu’à 15 participants'
  return n === 1 ? '1 participant prévu' : `${n} participants prévus`
}

function lieuTexte(s: { lieu?: string | null; en_ligne?: boolean; modalite?: string | null }): string {
  if (s.en_ligne || s.modalite === 'en_ligne') return 'En ligne'
  return s.lieu?.trim() || 'Lieu à confirmer'
}

export const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

// --- Sujets ---
function nomPrestation(d: DonneesEmail): string {
  const s = d.seances[0]
  if (d.seances.length > 1 && s?.sequence) return s.sequence
  return s?.titre || 'votre formation'
}

export function sujet(d: DonneesEmail): string {
  const nom = nomPrestation(d)
  const s = d.seances[0]
  switch (d.type) {
    case 'confirmation':
      return d.seances.length > 1 || !s?.debut ? `C’est confirmé : ${nom}` : `C’est confirmé : ${nom}, ${jourLong(s.debut)}`
    case 'rappel_j7':
      return `Dans quelques jours : ${nom}, ${jourLong(s?.debut)}`
    case 'rappel_j2':
      return `À très bientôt : ${nom}, ${jourLong(s?.debut)}`
    case 'modification':
      return `Du changement pour votre formation : ${nom}`
    case 'annulation':
      return `Annulation de votre formation : ${nom}, ${jourLong(s?.debut)}`
    case 'formateur_j7':
      return `Rappel : tu donnes « ${nom} » ${jourLong(s?.debut)}`
    case 'formateur_j2':
      return `C’est bientôt : « ${nom} », ${jourLong(s?.debut)}`
    case 'formateur_modification':
      return `${maintenue(d) ? 'Finalement maintenue' : 'Changement'} : « ${nom} », ${jourLong(s?.debut)}`
    case 'formateur_annulation':
      return `Annulée : « ${nom} », ${jourLong(d.details?.avant?.debut ?? s?.debut)}`
  }
}

// Grand titre de l'en-tête : ce qu'il faut retenir, en quelques mots.
export function titreEntete(d: DonneesEmail): string {
  switch (d.type) {
    case 'confirmation':
      return d.seances.length > 1 ? 'Votre parcours est confirmé' : 'Votre formation est confirmée'
    case 'rappel_j7':
      return 'Votre formation approche'
    case 'rappel_j2':
      return 'À très bientôt'
    case 'modification':
      return 'Du changement pour votre formation'
    case 'annulation':
      return 'Votre formation est annulée'
    case 'formateur_j7':
      return 'Ta formation approche'
    case 'formateur_j2':
      return 'C’est bientôt à toi'
    case 'formateur_modification':
      return maintenue(d) ? 'Ta formation est maintenue' : 'Ta formation a changé'
    case 'formateur_annulation':
      return 'Ta formation est annulée'
  }
}

// --- Blocs ---
function carteSeance(s: SeanceEmail, avecParticipants: boolean): string {
  const lignes = lignesDate(s)
  if (avecParticipants) lignes.push(['Participants', participantsPrevus(s.participants_prevus)])
  if (s.numero_po) lignes.push(['Bon de commande', s.numero_po])
  return carte(s.titre, lignes)
}

export function lignesDate(s: EtatSeance & { en_ligne?: boolean }): [string, string][] {
  return [
    ['Date', majuscule(jourLong(s.debut))],
    ['Horaire', majuscule(horaire(s))],
    ['Lieu', lieuTexte(s)],
  ]
}

export function carte(titre: string, lignes: [string, string][]): string {
  const contenu = lignes
    .map(
      ([t, v]) =>
        `<tr><td style="padding:3px 12px 3px 0;font-size:14px;color:${GRIS};white-space:nowrap;vertical-align:top;">${echapper(t)}</td>` +
        `<td style="padding:3px 0;font-size:15px;color:${ENCRE};">${echapper(v)}</td></tr>`,
    )
    .join('')
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};border:1px solid ${FILET};border-radius:14px;border-collapse:separate;margin:0 0 16px;">
<tr><td style="padding:16px 18px;font-family:${POLICE};">
<p style="margin:0 0 8px;font-family:${POLICE_TITRE};font-size:18px;line-height:1.3;font-weight:800;color:${ENCRE};">${echapper(titre)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="font-family:${POLICE};">${contenu}</table>
</td></tr></table>`
}

function carteTexte(s: SeanceEmail, avecParticipants: boolean): string {
  const l = [`• ${s.titre}`, `  ${majuscule(jourLong(s.debut))}, ${horaire(s)}`, `  ${lieuTexte(s)}`]
  if (avecParticipants) l.push(`  ${participantsPrevus(s.participants_prevus)}`)
  if (s.numero_po) l.push(`  Bon de commande : ${s.numero_po}`)
  return l.join('\n')
}

// Tableau « Avant / Maintenant » : seulement ce qui a changé.
export function changements(avant: EtatSeance, apres: EtatSeance): { html: string[]; text: string[] } {
  const quand = (e: EtatSeance) => `${majuscule(jourLong(e.debut))}, ${horaire(e)}`
  const lignes: [string, string, string][] = []
  if (quand(avant) !== quand(apres)) lignes.push(['Date et horaire', quand(avant), quand(apres)])
  if (lieuTexte(avant) !== lieuTexte(apres)) lignes.push(['Lieu', lieuTexte(avant), lieuTexte(apres)])
  if (!lignes.length) return { html: [], text: [] }
  const rangees = lignes
    .map(
      ([t, a, n]) =>
        `<tr><td style="padding:6px 12px 6px 0;font-size:14px;color:${GRIS};vertical-align:top;">${echapper(t)}</td>` +
        `<td style="padding:6px 12px 6px 0;font-size:14px;color:${GRIS};text-decoration:line-through;vertical-align:top;">${echapper(a)}</td>` +
        `<td style="padding:6px 0;font-size:15px;font-weight:700;color:${ENCRE};vertical-align:top;">${echapper(n)}</td></tr>`,
    )
    .join('')
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};border:1px solid ${FILET};border-radius:14px;border-collapse:separate;margin:0 0 16px;">
<tr><td style="padding:14px 18px;font-family:${POLICE};"><table role="presentation" cellpadding="0" cellspacing="0" style="font-family:${POLICE};">
<tr><td></td><td style="padding:0 12px 4px 0;font-size:12px;color:${GRIS};">Avant</td><td style="padding:0 0 4px;font-size:12px;color:${GRIS};">Maintenant</td></tr>
${rangees}</table></td></tr></table>`
  return { html: [html], text: lignes.map(([t, a, n]) => `${t} : ${n} (avant : ${a})`) }
}

// Annulation : « annulée » ressort en rouge sur une étiquette blanche, dans le titre du bandeau.
// Pas de rouge directement sur le vert : contraste de 1,3:1, illisible, surtout pour un daltonien.
export function enteteAnnulation(html: string): string {
  return html.replace('annulée</p>', `<span style="background:#ffffff;color:${ROUGE};border-radius:8px;padding:0 10px 2px;white-space:nowrap;">annulée</span></p>`)
}

export function paragraphe(t: string): string {
  return `<p style="margin:0 0 16px;">${t}</p>`
}

export function bouton(lien: string, texte: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td bgcolor="${VERT}" style="background:${VERT};border-radius:12px;">
<a href="${echapper(lien)}" style="display:inline-block;padding:15px 26px;font-family:${POLICE};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${echapper(texte)}</a>
</td></tr></table>`
}

function enveloppe(titre: string, corps: string, d: DonneesEmail): string {
  const organisme = d.organisme ? ` (${echapper(d.organisme)})` : ''
  const formateur = pourFormateur(d)
  const pied = formateur
    ? `Tu reçois cet email parce que cette formation t’est attribuée chez REVOLia.`
    : `Vous recevez cet email en tant que personne de contact pour cette formation${organisme}.
Vos coordonnées servent uniquement au suivi de vos formations et sont conservées 5&nbsp;ans.`
  const bandeau = formateur ? entete(titreEntete(d), estChangement(d) ? 'Info aux formateurs' : 'Rappel aux formateurs') : entete(titreEntete(d))
  return cadre(titre, estAnnulation(d) ? enteteAnnulation(bandeau) : bandeau, corps, `${formateur ? 'À bientôt' : 'Bien à vous'},<br>${echapper(d.reglages.signature || 'REVOLia')}`, pied)
}

// Page complète. Tout est déjà échappé, sauf le titre.
export function cadre(titre: string, bandeau: string, corps: string, salutation: string, pied: string): string {
  return `<!doctype html>
<html lang="fr">${tete(titre)}
<body style="margin:0;padding:0;background:${FOND};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;">
${bandeau}
<tr><td style="padding:28px;font-family:${POLICE};font-size:16px;line-height:1.55;color:${ENCRE};">
${corps}
<p style="margin:8px 0 0;">${salutation}</p>
</td></tr>
<tr><td style="padding:0 28px 28px;font-family:${POLICE};font-size:12px;line-height:1.5;color:${GRIS};">
<div style="border-top:1px solid ${FILET};font-size:0;line-height:0;height:20px;">&nbsp;</div>
${signatureMarque()}
${pied}
</td></tr>
</table>
</td></tr></table>
</body></html>`
}

const pourFormateur = (d: DonneesEmail) => d.type.startsWith('formateur_')
const estChangement = (d: DonneesEmail) => d.type === 'formateur_modification' || d.type === 'formateur_annulation'
const estAnnulation = (d: DonneesEmail) => d.type === 'annulation' || d.type === 'formateur_annulation'
// Annoncée annulée, puis confirmée à nouveau.
const maintenue = (d: DonneesEmail) => d.type === 'formateur_modification' && d.details?.avant?.annulee === true

// Email au formateur : ce qu'il doit savoir pour s'y rendre. Pas de bon de commande ni d'espace client.
function emailFormateur(d: DonneesEmail, bonjour: string): { sujet: string; html: string; text: string } {
  const s = d.seances[0]
  const avant = d.details?.avant ?? {}
  const annulation = d.type === 'formateur_annulation'
  const intro = annulation
    ? `La formation prévue ${jourLong(avant.debut ?? s?.debut)} est annulée. Tu ne dois donc plus la donner et tu peux libérer ton agenda. On est désolés pour ce contretemps.`
    : maintenue(d)
      ? 'Bonne nouvelle : cette formation avait été annulée, mais elle a finalement bien lieu. Et c’est toujours toi qui la donnes.'
      : d.type === 'formateur_modification'
        ? 'Une formation que tu donnes a changé depuis notre dernier email. Voici les nouvelles informations :'
        : d.type === 'formateur_j7'
          ? `Un petit mot pour te rappeler que tu donnes cette formation ${jourLong(s?.debut)}. Voici ce qui est prévu :`
          : `C’est presque le moment : tu donnes cette formation ${jourLong(s?.debut)}. Voici l’essentiel, pour arriver l’esprit tranquille :`
  const html = [paragraphe(echapper(bonjour)), paragraphe(echapper(intro))]
  const text = [bonjour, '', intro, '']
  if (d.type === 'formateur_modification' && !maintenue(d)) {
    const c = changements(avant, d.details?.apres ?? {})
    html.push(...c.html)
    text.push(...c.text, '')
  }
  for (const x of d.seances) {
    // Annulée : la date et le lieu qu'il connaît, même si la commande a encore bougé.
    const lignes = lignesDate(annulation && avant.debut ? avant : x)
    if (d.organisme) lignes.unshift(['Organisme', d.organisme])
    // Nombre inconnu : on ne l'invente pas.
    if (!annulation && x.participants_prevus !== null) lignes.push(['Participants', participantsPrevus(x.participants_prevus)])
    html.push(carte(x.titre, lignes))
    text.push(`• ${x.titre}`, ...lignes.map(([t, v]) => `  ${t} : ${v}`))
  }
  const suite = (t: string) => {
    html.push(paragraphe(t))
    text.push('', t)
  }
  if (!annulation && d.type !== 'formateur_modification' && d.seances.some((x) => x.en_ligne)) suite('Il te manque le lien de connexion ? Réponds à cet email.')
  switch (d.type) {
    case 'formateur_j7':
      suite('S’il te manque quelque chose pour la préparer, ou si tu as un empêchement, réponds simplement à cet email. Et merci de t’en occuper.')
      break
    case 'formateur_j2':
      suite('Un imprévu ou une question ? Réponds vite à cet email. Sinon, bonne formation, et merci !')
      break
    case 'formateur_modification':
      suite('Pense à mettre ton agenda à jour. Et si ça ne te convient pas, réponds vite à cet email : on cherchera une solution ensemble.')
      break
    default:
      suite('Une question ? Réponds simplement à cet email.')
  }
  text.push('', 'À bientôt,', d.reglages.signature || 'REVOLia')
  const titre = sujet(d)
  return { sujet: titre, html: enveloppe(titre, html.join('\n'), d), text: text.join('\n') }
}

// --- Email complet ---
export function construireEmail(d: DonneesEmail): { sujet: string; html: string; text: string } {
  const site = (d.site || SITE_SUIVI).replace(/\/$/, '')
  // Pas de salutation avec un libellé (« Nom: ») ni avec un nom de famille (tout en majuscules).
  const mot = String(d.destinataire.nom ?? '').trim().split(/\s+/)[0] ?? ''
  const prenom = mot.includes(':') || /^\p{Lu}{2,}$/u.test(mot.replace(/[^\p{L}]/gu, '')) ? '' : mot
  const bonjour = prenom ? `Bonjour ${prenom},` : 'Bonjour,'
  if (pourFormateur(d)) return emailFormateur(d, bonjour)
  const titre = sujet(d)
  const html: string[] = [paragraphe(echapper(bonjour))]
  const text: string[] = [bonjour, '']
  const plusieurs = d.seances.length > 1
  const suite = (t: string) => {
    html.push(paragraphe(t))
    text.push('', t)
  }
  const lienSuivi = () => {
    const t = 'Vos dates, horaires et lieux restent à portée de main dans votre espace de suivi. Il suffit d’indiquer votre adresse email.'
    html.push(paragraphe(t), bouton(site, 'Voir mon suivi'))
    text.push('', `${t} ${site}`)
  }

  switch (d.type) {
    case 'confirmation': {
      const intro = plusieurs
        ? 'Bonne nouvelle : votre parcours est confirmé, et nous nous en réjouissons. Voici les journées prévues :'
        : 'Bonne nouvelle : votre formation est confirmée, et nous nous en réjouissons. Voici ce qui est prévu :'
      html.push(paragraphe(intro))
      text.push(intro, '')
      for (const s of d.seances) {
        html.push(carteSeance(s, true))
        text.push(carteTexte(s, true))
      }
      suite('Un détail à corriger, une question ? Répondez simplement à cet email.')
      lienSuivi()
      break
    }
    case 'rappel_j7':
    case 'rappel_j2': {
      const s = d.seances[0]
      const intro =
        d.type === 'rappel_j7'
          ? `Rendez-vous ${jourLong(s?.debut)} pour votre formation. Voici un récapitulatif, pour tout avoir sous la main :`
          : `C’est presque le moment : votre formation a lieu ${jourLong(s?.debut)}. Voici l’essentiel :`
      html.push(paragraphe(echapper(intro)))
      text.push(intro, '')
      for (const x of d.seances) {
        html.push(carteSeance(x, d.type === 'rappel_j7'))
        text.push(carteTexte(x, d.type === 'rappel_j7'))
      }
      if (d.type === 'rappel_j7' && d.seances.some((x) => x.inscriptions_par === 'client' && !x.participants_remplis)) {
        const p = 'Si ce n’est pas encore fait, pouvez-vous nous transmettre la liste des participants ? Elle nous aide à bien préparer la formation. Merci d’avance !'
        html.push(paragraphe(`<b>${echapper(p)}</b>`))
        text.push('', p)
      }
      if (d.type === 'rappel_j2') {
        suite('Un imprévu ou une question d’ici là ? Répondez simplement à cet email. Nous nous réjouissons de vous retrouver.')
      } else {
        suite('Une question, un changement de votre côté ? Répondez simplement à cet email.')
        lienSuivi()
      }
      break
    }
    case 'modification': {
      const s = d.seances[0]
      const avant = d.details?.avant ?? {}
      const apres = d.details?.apres ?? {}
      const intro = `Il y a du changement pour votre formation « ${s?.titre ?? ''} ». Voici les nouvelles informations, pour vous organiser au mieux :`
      html.push(paragraphe(echapper(intro)))
      text.push(intro, '')
      const { html: tableau, text: liste } = changements(avant, { ...apres, horaire_a_confirmer: s?.horaire_a_confirmer })
      html.push(...tableau)
      text.push(...liste)
      if (s) {
        html.push(carteSeance(s, true))
        text.push('', carteTexte(s, true))
      }
      suite('Si ce changement vous pose problème, dites-le-nous en répondant à cet email : nous chercherons une solution ensemble.')
      lienSuivi()
      break
    }
    case 'annulation': {
      const intro = 'Nous vous confirmons que la formation suivante est annulée :'
      html.push(paragraphe(intro))
      text.push(intro, '')
      for (const s of d.seances) {
        html.push(carteSeance(s, false))
        text.push(carteTexte(s, false))
      }
      suite('Vous aimeriez en parler ou envisager une autre date ? Répondez simplement à cet email. Nous serons heureux de vous retrouver.')
      break
    }
  }
  text.push('', 'Bien à vous,', d.reglages.signature || 'REVOLia')
  return { sujet: titre, html: enveloppe(titre, html.join('\n'), d), text: text.join('\n') }
}
