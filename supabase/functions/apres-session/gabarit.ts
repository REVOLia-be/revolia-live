// Emails d'après session : la fiche (0), puis les exercices J+1, J+3 et J+7 (1 à 3).
// Fonctions pures, testées par scripts/test-gabarit-apres.mjs. Tutoiement ou vouvoiement selon la charte.
// Des exercices, rien d'autre : jamais d'offre ni de lien commercial dans ces emails.
import { bouton, cadre, carte, echapper, entete, paragraphe } from './habillage.ts'

export interface EnvoiApres {
  id: string
  numero: 0 | 1 | 2 | 3
  email: string
  jeton: string
  titre: string
  date: string
  adresse: 'tu' | 'vous'
  dates: string[]
  action: string
  pseudo: string | null
  formateur: string | null
  enonce: string | null
  jour3: string | null
  repondre_a: string | null
  url_confidentialite: string | null
}

const jour = (date: string) =>
  new Date(`${date.slice(0, 10)}T12:00:00Z`).toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

// Le pseudo et la première action sont des textes libres : rien qui ressemble à une adresse web ne part par email.
const sansLien = (t: string | null) => {
  const s = (t ?? '').replace(/\s+/g, ' ').trim()
  return /:\/\/|www\.|@|[\p{L}\d]\.[\p{L}]{2,}/iu.test(s) ? '' : s
}

export function construireEmail(e: EnvoiApres, site: string): { sujet: string; html: string; text: string; arret: string } {
  const t = (tu: string, vous: string) => (e.adresse === 'vous' ? vous : tu)
  const fiche = `${site}/fiche/${e.jeton}`
  const arret = `${fiche}/arret`
  const action = sansLien(e.action)
  const pseudo = sansLien(e.pseudo)

  const [sujet, titre, phrases, lien, texteBouton] = ((): [string, string, string[], string, string] => {
    switch (e.numero) {
      case 0:
        return [
          t('Ta fiche et tes 3 exercices', 'Votre fiche et vos 3 exercices'),
          t('Ta fiche est prête', 'Votre fiche est prête'),
          [t('Merci pour ta participation. Ta fiche reste ici, à portée de main. Et 3 exercices de 3 minutes t’attendent cette semaine :', 'Merci pour votre participation. Votre fiche reste ici, à portée de main. Et 3 exercices de 3 minutes vous attendent cette semaine :')],
          fiche,
          t('Voir ma fiche', 'Voir ma fiche'),
        ]
      case 1:
        return [
          t('Exercice 1 sur 3 : que te reste-t-il ?', 'Exercice 1 sur 3 : que vous reste-t-il ?'),
          t('Que te reste-t-il ?', 'Que vous reste-t-il ?'),
          [t('Trois minutes pour retrouver l’essentiel de la formation. Essaie de tête, sans rouvrir ta fiche : c’est ce qui aide à retenir.', 'Trois minutes pour retrouver l’essentiel de la formation. Essayez de tête, sans rouvrir votre fiche : c’est ce qui aide à retenir.')],
          `${fiche}/1`,
          'Faire l’exercice',
        ]
      case 2:
        return [
          `Exercice 2 sur 3 : ${(e.jour3 ?? '').trim() || t('essaie pour de vrai', 'essayez pour de vrai')}`,
          (e.jour3 ?? '').trim() || t('Essaie pour de vrai', 'Essayez pour de vrai'),
          [t('Aujourd’hui, on passe à la pratique, sur ton vrai travail. Le prompt est prêt à copier.', 'Aujourd’hui, on passe à la pratique, sur votre vrai travail. Le prompt est prêt à copier.')],
          `${fiche}/2`,
          'Commencer',
        ]
      default:
        return [
          t('Exercice 3 sur 3 : où en es-tu ?', 'Exercice 3 sur 3 : où en êtes-vous ?'),
          t('Une semaine déjà', 'Une semaine déjà'),
          [
            action
              ? t(`Tu voulais essayer : « ${action} ». Où en es-tu ? Une seule question, et c’est le dernier exercice.`, `Vous vouliez essayer : « ${action} ». Où en êtes-vous ? Une seule question, et c’est le dernier exercice.`)
              : t('Où en es-tu avec ta première action ? Une seule question, et c’est le dernier exercice.', 'Où en êtes-vous avec votre première action ? Une seule question, et c’est le dernier exercice.'),
          ],
          `${fiche}/3`,
          t('Faire le point', 'Faire le point'),
        ]
    }
  })()

  const bonjour = pseudo ? `Bonjour ${pseudo},` : 'Bonjour,'
  const html = [paragraphe(echapper(bonjour)), ...phrases.map((p) => paragraphe(echapper(p)))]
  const text = [bonjour, '', ...phrases]
  if (e.numero === 0) {
    const lignes = e.dates.map((d, i): [string, string] => [`Exercice ${i + 1}`, jour(d)])
    html.push(carte(e.titre, lignes))
    text.push('', e.titre, ...lignes.map(([a, b]) => `  ${a} : ${b}`))
    if (action) {
      const phrase = t(`Ta première action : ${action}`, `Votre première action : ${action}`)
      html.push(paragraphe(`<strong>${echapper(phrase)}</strong>`))
      text.push('', phrase)
    }
  }
  html.push(bouton(lien, texteBouton))
  text.push('', `${texteBouton} : ${lien}`)
  if (e.repondre_a) {
    const question = t('Une question ? Réponds simplement à cet email.', 'Une question ? Répondez simplement à cet email.')
    html.push(paragraphe(question))
    text.push('', question)
  }

  const raison = t(
    `Tu reçois cet email parce que tu as demandé tes 3 exercices à la fin de la session « ${e.titre} ». Ton adresse ne sert qu’à cela et elle est effacée 30 jours après le dernier.`,
    `Vous recevez cet email parce que vous avez demandé vos 3 exercices à la fin de la session « ${e.titre} ». Votre adresse ne sert qu’à cela et elle est effacée 30 jours après le dernier.`,
  )
  const lienPied = (url: string, texte: string) => `<a href="${echapper(url)}" style="color:#00824d;text-decoration:underline;">${texte}</a>`
  const politique = /^https:\/\//.test(e.url_confidentialite ?? '') ? e.url_confidentialite : null
  const pied = `${echapper(raison)}<br><br>${lienPied(arret, 'Arrêter les emails, en un clic')}${politique ? ` · ${lienPied(politique, 'Confidentialité')}` : ''}`
  const signature = e.formateur?.trim() ? `${e.formateur.trim()}, REVOLia` : 'REVOLia'
  text.push('', 'À bientôt,', signature, '', raison, `Arrêter les emails : ${arret}`)
  if (politique) text.push(`Confidentialité : ${politique}`)

  return {
    sujet: sujet.replace(/\s+/g, ' '),
    html: cadre(sujet, entete(titre, e.numero ? `Exercice ${e.numero} sur 3 · 3 minutes` : 'Après la formation'), html.join('\n'), `À bientôt,<br>${echapper(signature)}`, pied),
    text: text.join('\n'),
    arret,
  }
}
