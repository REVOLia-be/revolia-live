// Emails aux participants inscrits (docs/SPEC-PARTICIPANTS.md, étape 3). Fonctions pures, testées par
// scripts/test-gabarit-participants.mjs. Vouvoiement, même habillage que les autres emails.
// Chacun ne voit que ses propres séances ; jamais les autres inscrits, ni montant, ni nom de formateur.
// C'est le seul email qui peut contenir un lien de réunion.

import { bouton, cadre, carte, changements, echapper, entete, enteteAnnulation, jourLong, lignesDate, paragraphe, type EtatSeance } from './gabarit.ts'

export type TypeParticipant = 'participant_inscription' | 'participant_j7' | 'participant_j2' | 'participant_modification' | 'participant_annulation'

export interface SeanceParticipant {
  id: string
  titre: string
  sequence: string | null
  debut: string | null
  fin: string | null
  horaire_a_confirmer: boolean
  lieu: string | null
  en_ligne: boolean
  lien: string | null
}

export interface DonneesParticipant {
  type: TypeParticipant
  organisme: string | null
  prenom: string
  seances: SeanceParticipant[]
  details?: { avant?: EtatSeance & { lien?: string | null }; apres?: EtatSeance & { lien?: string | null } }
}

export function construireEmailParticipant(d: DonneesParticipant, site: string): { sujet: string; html: string; text: string } {
  const s = d.seances[0]
  const avant = d.details?.avant ?? {}
  const annulation = d.type === 'participant_annulation'
  const maintenue = d.type === 'participant_modification' && avant.annulee === true
  const lienChange = Boolean(avant.lien && d.details?.apres?.lien && avant.lien !== d.details.apres.lien)
  const tableau = d.type === 'participant_modification' && !maintenue ? changements(avant, d.details?.apres ?? {}) : { html: [], text: [] }
  const jour = jourLong(annulation ? (avant.debut ?? s?.debut) : s?.debut)
  const nom = (d.seances.length > 1 && s?.sequence) || s?.titre || 'votre formation'
  const par = d.organisme ? `, organisée par ${d.organisme},` : ''

  const [sujet, titre, intro] = ((): [string, string, string] => {
    switch (d.type) {
      case 'participant_inscription':
        return [`Votre inscription est enregistrée : ${nom}`, 'Votre inscription est enregistrée', `Bienvenue ! Votre inscription à cette formation${par} est bien enregistrée. Voici ${d.seances.length > 1 ? 'vos dates' : 'les informations utiles'} :`]
      case 'participant_j7':
        return [`Dans quelques jours : ${nom}, ${jour}`, 'Votre formation approche', `Votre formation${par} a lieu ${jour}. Voici de quoi vous organiser tranquillement :`]
      case 'participant_j2':
        return [`À très bientôt : ${nom}, ${jour}`, 'À très bientôt', `C’est presque le moment : votre formation a lieu ${jour}. Voici tout ce qu’il vous faut pour y participer l’esprit tranquille :`]
      case 'participant_modification':
        if (maintenue) return [`Finalement maintenue : ${nom}, ${jour}`, 'Votre formation est maintenue', 'Bonne nouvelle : cette formation avait été annulée, mais elle a finalement bien lieu. Voici les informations utiles :']
        if (!tableau.html.length && lienChange) return [`Nouveau lien de connexion : ${nom}, ${jour}`, 'Le lien de connexion a changé', 'Le lien pour rejoindre votre formation a changé. L’ancien ne sert plus, voici le nouveau :']
        return [`Changement : ${nom}, ${jour}`, 'Votre formation a changé', 'Il y a du changement pour une formation à laquelle vous participez. Voici les nouvelles informations, pour vous organiser au mieux :']
      case 'participant_annulation':
        return [`Annulée : ${nom}, ${jour}`, 'Votre formation est annulée', `La formation prévue ${jour}${par} est annulée. Vous ne devez donc pas vous déplacer ni vous connecter. Nous sommes désolés pour ce contretemps.`]
    }
  })()

  const bonjour = d.prenom.trim() ? `Bonjour ${d.prenom.trim()},` : 'Bonjour,'
  const html = [paragraphe(echapper(bonjour)), paragraphe(echapper(intro)), ...tableau.html]
  const text = [bonjour, '', intro, '', ...tableau.text]
  for (const x of d.seances) {
    // Annulée : la date et le lieu que la personne connaît, même si la commande a encore bougé.
    const lignes = lignesDate(annulation && avant.debut ? avant : x)
    html.push(carte(x.titre, lignes))
    text.push(`• ${x.titre}`, ...lignes.map(([t, v]) => `  ${t} : ${v}`))
    if (!annulation && x.lien && /^https:\/\//.test(x.lien)) {
      const adresse = `<a href="${echapper(x.lien)}" style="color:#00824d;word-break:break-all;">${echapper(x.lien)}</a>`
      html.push(bouton(x.lien, 'Rejoindre la réunion'), `<p style="margin:-8px 0 20px;font-size:14px;">Le bouton ne s’ouvre pas ? Copiez cette adresse : ${adresse}<br>Elle est réservée aux personnes inscrites : merci de la garder pour vous.</p>`)
      text.push(`  Rejoindre la réunion : ${x.lien}`, '  (adresse réservée aux personnes inscrites)')
    }
  }
  const suite = (t: string) => {
    html.push(paragraphe(echapper(t)))
    text.push('', t)
  }
  if (!annulation) {
    if (d.seances.some((x) => x.en_ligne && !x.lien)) suite('Le lien de connexion vous sera envoyé par email peu avant la formation. Vous n’avez rien à faire d’ici là.')
    if (d.type === 'participant_inscription' || d.type === 'participant_j7') suite('Venez avec vos questions, même les plus simples : elles sont toutes les bienvenues.')
    suite(`Un empêchement ou une question ? Répondez simplement à cet email.${d.type === 'participant_j2' ? ' Nous nous réjouissons de vous accueillir.' : ''}`)
    html.push(paragraphe('Vos dates, horaires et lieux restent à portée de main dans «\u00a0Mes formations\u00a0». Il suffit d’indiquer votre adresse email.'), bouton(site, 'Voir mes formations'))
    text.push('', `Vos dates, horaires et lieux restent à portée de main dans «\u00a0Mes formations\u00a0». Il suffit d’indiquer votre adresse email : ${site}`)
  } else suite('Une question ? Répondez simplement à cet email.')

  const signature = d.organisme ? `REVOLia, pour ${d.organisme}` : 'REVOLia'
  const salutation = annulation ? 'Bien à vous,' : 'À bientôt,'
  const pied = `Vous recevez cet email parce que vous participez à cette formation${d.organisme ? `, organisée par ${d.organisme}` : ''}. Vos nom, prénom et adresse email servent uniquement à l’organisation de vos formations et sont effacés 12 mois après la dernière séance.`
  text.push('', salutation, signature, '', pied)
  const bandeau = entete(titre, 'Votre formation')
  return {
    sujet: sujet.replace(/\s+/g, ' '),
    html: cadre(sujet, annulation ? enteteAnnulation(bandeau) : bandeau, html.join('\n'), `${salutation}<br>${echapper(signature)}`, echapper(pied)),
    text: text.join('\n'),
  }
}
