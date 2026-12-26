// Habillage REVOLia des emails : copie exacte de suivi-emails/gabarit.ts (chaque fonction se déploie seule).
// scripts/test-gabarit-apres.mjs vérifie que les deux restent pareils.
const POLICE = "'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const POLICE_TITRE = "Figtree,'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const ENCRE = '#111114'
const VERT = '#00824d'
const GRIS = '#55605a'
const FOND = '#f3f6f4'
const FILET = '#d9e2dd'
const FICHIERS = 'https://quiz.revolia.be'

export function echapper(valeur: unknown): string {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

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

export function paragraphe(t: string): string {
  return `<p style="margin:0 0 16px;">${t}</p>`
}

export function bouton(lien: string, texte: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td bgcolor="${VERT}" style="background:${VERT};border-radius:12px;">
<a href="${echapper(lien)}" style="display:inline-block;padding:15px 26px;font-family:${POLICE};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">${echapper(texte)}</a>
</td></tr></table>`
}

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
