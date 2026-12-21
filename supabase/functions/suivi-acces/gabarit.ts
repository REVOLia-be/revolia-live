// Gabarit de l'email « Votre lien de connexion » (suivi client). Fonction pure, sans réseau.
// HTML en tableaux + styles en ligne (Gmail / Outlook), largeur 560, vouvoiement.
// Tout texte inséré est échappé.

const POLICE = "'Instrument Sans',Poppins,'Trebuchet MS',Arial,Helvetica,sans-serif"
const ENCRE = '#111114'
const VIOLET = '#5b3fd1'
const GRIS = '#55556a'

export function echapper(valeur: unknown): string {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function construireEmail(d: { nom?: string | null; lien: string; minutes: number }): {
  sujet: string
  html: string
  text: string
} {
  // Pas de salutation avec un libellé (« Nom: ») ni avec un nom de famille (tout en majuscules).
  const mot = String(d.nom ?? '').trim().split(/\s+/)[0] ?? ''
  const prenom = mot.includes(':') || /^\p{Lu}{2,}$/u.test(mot.replace(/[^\p{L}]/gu, '')) ? '' : mot
  const salutation = prenom ? `Bonjour ${echapper(prenom)},` : 'Bonjour,'
  const sujet = 'Votre lien de connexion au suivi REVOLia'
  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${sujet}</title></head>
<body style="margin:0;padding:0;background:#f4f3f8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f3f8;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;">
<tr><td style="background:${ENCRE};border-radius:12px 12px 0 0;padding:20px 28px;font-family:${POLICE};font-size:18px;font-weight:800;color:#ffffff;">REVOLia · Suivi de vos formations</td></tr>
<tr><td style="padding:28px;font-family:${POLICE};font-size:16px;line-height:1.55;color:${ENCRE};">
<p style="margin:0 0 16px;">${salutation}</p>
<p style="margin:0 0 24px;">Voici votre lien pour consulter le suivi de vos formations avec REVOLia&nbsp;: dates, horaires, lieux et confirmations.</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${VIOLET};border-radius:10px;">
<a href="${echapper(d.lien)}" style="display:inline-block;padding:14px 24px;font-family:${POLICE};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;">Ouvrir mon suivi</a>
</td></tr></table>
<p style="margin:24px 0 0;font-size:14px;color:${GRIS};">Ce lien est valable ${d.minutes}&nbsp;minutes et ne fonctionne qu'une seule fois. Il est personnel&nbsp;: merci de ne pas le transférer. Vous resterez connecté pendant 30&nbsp;jours sur cet appareil.</p>
<p style="margin:12px 0 0;font-size:14px;color:${GRIS};">Vous n'avez rien demandé&nbsp;? Ignorez simplement cet email.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`
  const text = [
    prenom ? `Bonjour ${prenom},` : 'Bonjour,',
    '',
    'Voici votre lien pour consulter le suivi de vos formations avec REVOLia :',
    d.lien,
    '',
    `Ce lien est valable ${d.minutes} minutes et ne fonctionne qu'une seule fois. Il est personnel : merci de ne pas le transférer. Vous resterez connecté pendant 30 jours sur cet appareil.`,
    "Vous n'avez rien demandé ? Ignorez simplement cet email.",
  ].join('\n')
  return { sujet, html, text }
}
