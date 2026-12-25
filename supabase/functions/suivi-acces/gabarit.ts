// Gabarits des emails « Votre lien de connexion » et « Confirmez votre inscription ». Fonctions pures, sans réseau.
// HTML en tableaux + styles en ligne (Gmail / Outlook), largeur 560, vouvoiement.
// Tout texte inséré est échappé.

const POLICE = "'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const POLICE_TITRE = "Figtree,'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const ENCRE = '#111114'
// Vert REVOLia (demande de JF, 21/12/2026) : seule couleur de marque des emails, texte blanc dessus (4,9:1).
const VERT = '#00824d'
const GRIS = '#55605a'
const FOND = '#f3f6f4'
const FILET = '#d9e2dd'
// Logo en PNG (Outlook et Gmail n'affichent pas le SVG), sur fond vert opaque : il reste lisible
// quand la messagerie inverse les couleurs en mode sombre. Fichier : public/marque/logo-email.png.
const FICHIERS = 'https://quiz.revolia.be'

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

export function entete(titre: string): string {
  return `<tr><td bgcolor="${VERT}" style="background:${VERT};border-radius:16px 16px 0 0;padding:24px 28px 28px;">
<img src="${FICHIERS}/marque/logo-email.png" width="140" height="50" alt="REVOLia" style="display:block;border:0;width:140px;height:50px;font-family:${POLICE_TITRE};font-size:22px;font-weight:800;color:#ffffff;">
<p style="margin:24px 0 6px;font-family:${POLICE};font-size:12px;line-height:1.4;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#ffffff;">Suivi de vos formations</p>
<p style="margin:0;font-family:${POLICE_TITRE};font-size:28px;line-height:1.15;font-weight:800;color:#ffffff;">${echapper(titre)}</p>
</td></tr>`
}

export function signatureMarque(): string {
  return `<p style="margin:0 0 8px;font-weight:700;color:${ENCRE};">REVOLia · formations à l’intelligence artificielle</p>`
}

// Corps commun : un message, un bouton, des précisions. `message` et `precisions` sont du texte simple, échappé ici.
function construire(d: { sujet: string; titre: string; prenom: string; message: string; bouton: string; lien: string; precisions: string[] }) {
  const bonjour = d.prenom ? `Bonjour ${d.prenom},` : 'Bonjour,'
  const html = `<!doctype html>
<html lang="fr">${tete(d.sujet)}
<body style="margin:0;padding:0;background:${FOND};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FOND};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;">
${entete(d.titre)}
<tr><td style="padding:28px;font-family:${POLICE};font-size:16px;line-height:1.55;color:${ENCRE};">
<p style="margin:0 0 16px;">${echapper(bonjour)}</p>
<p style="margin:0 0 24px;">${echapper(d.message)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${VERT}" style="background:${VERT};border-radius:12px;">
<a href="${echapper(d.lien)}" style="display:inline-block;padding:15px 26px;font-family:${POLICE};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${echapper(d.bouton)}</a>
</td></tr></table>
${d.precisions.map((t, i) => `<p style="margin:${i ? 12 : 24}px 0 0;font-size:14px;color:${GRIS};">${echapper(t)}</p>`).join('\n')}
</td></tr>
<tr><td style="padding:0 28px 20px;font-family:${POLICE};font-size:12px;line-height:1.5;color:${GRIS};">
<div style="border-top:1px solid ${FILET};font-size:0;line-height:0;height:20px;">&nbsp;</div>
${signatureMarque()}
</td></tr>
</table>
</td></tr></table>
</body></html>`
  return { sujet: d.sujet, html, text: [bonjour, '', d.message, '', `${d.bouton} : ${d.lien}`, '', ...d.precisions].join('\n') }
}

export function construireEmail(d: { nom?: string | null; lien: string; minutes: number }) {
  // Pas de salutation avec un libellé (« Nom: ») ni avec un nom de famille (tout en majuscules).
  const mot = String(d.nom ?? '').trim().split(/\s+/)[0] ?? ''
  const prenom = mot.includes(':') || /^\p{Lu}{2,}$/u.test(mot.replace(/[^\p{L}]/gu, '')) ? '' : mot
  return construire({
    sujet: 'Votre lien de connexion au suivi REVOLia',
    titre: 'Votre lien de connexion',
    prenom,
    message: 'Voici votre lien pour retrouver vos formations avec REVOLia\u00a0: dates, horaires, lieux et confirmations. Pas de mot de passe à retenir.',
    bouton: 'Ouvrir mon suivi',
    lien: d.lien,
    precisions: [
      `Ce lien est valable ${d.minutes}\u00a0minutes et ne fonctionne qu'une seule fois. Trop tard\u00a0? Demandez-en simplement un nouveau. Il est personnel\u00a0: merci de le garder pour vous. La connexion reste ensuite ouverte 30\u00a0jours sur cet appareil.`,
      "Vous n'avez rien demandé\u00a0? Pas d'inquiétude, vous pouvez ignorer cet email.",
    ],
  })
}

// Demande faite avec le lien commun d'une formation. Le nom tapé dans le formulaire n'est pas repris :
// tant que la boîte mail n'est pas confirmée, n'importe qui a pu l'écrire.
export function construireInscription(d: { titre: string; organisme: string; lien: string }) {
  return construire({
    sujet: `Confirmez votre inscription\u00a0: ${d.titre.replace(/\s+/g, ' ').slice(0, 120)}`,
    titre: 'Confirmez votre inscription',
    prenom: '',
    message: `Nous avons reçu une demande d’inscription à la formation «\u00a0${d.titre}\u00a0», organisée par ${d.organisme}, avec votre adresse email. Plus qu’une étape\u00a0: confirmer que c’est bien vous.`,
    bouton: 'Confirmer mon inscription',
    lien: d.lien,
    precisions: [
      "Ce lien est valable 24\u00a0heures et ne fonctionne qu'une seule fois. Il est personnel\u00a0: merci de le garder pour vous.",
      "Vous n'avez rien demandé\u00a0? Pas d'inquiétude, vous pouvez ignorer cet email\u00a0: sans confirmation, personne n'est inscrit.",
    ],
  })
}
