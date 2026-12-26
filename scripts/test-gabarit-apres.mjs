// Tests des emails d'après session (supabase/functions/apres-session/gabarit.ts).
// Lancer : node --experimental-strip-types scripts/test-gabarit-apres.mjs [dossier-apercus]
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { construireEmail } from '../supabase/functions/apres-session/gabarit.ts'
import * as ici from '../supabase/functions/apres-session/habillage.ts'
import * as suivi from '../supabase/functions/suivi-emails/gabarit.ts'

for (const [nom, args] of Object.entries({ tete: ['T'], entete: ['T', 'S'], signatureMarque: [], carte: ['T', [['a', 'b']]], paragraphe: ['p'], bouton: ['https://x.be', 'b'], cadre: ['T', 'b', 'c', 's', 'p'] })) {
  assert.equal(ici[nom](...args), suivi[nom](...args), `habillage identique : ${nom}`)
}

const base = {
  id: '1', email: 'camille@exemple.be', jeton: '11111111-1111-4111-8111-111111111111', titre: 'Bien démarrer avec l’IA', date: '2027-01-14T08:00:00Z', adresse: 'tu',
  dates: ['2027-01-15', '2027-01-18', '2027-01-21'], action: 'Reformuler un email délicat', pseudo: 'Camille', formateur: 'Alex',
  enonce: 'Classe', jour3: 'Reformule un vrai email', repondre_a: 'bonjour@exemple.be', url_confidentialite: 'https://exemple.be/confidentialite',
}
const dossier = process.argv[2]
for (const numero of [0, 1, 2, 3]) {
  for (const adresse of ['tu', 'vous']) {
    const e = construireEmail({ ...base, numero, adresse }, 'https://quiz.exemple.be')
    assert.ok(e.html.includes(`/fiche/${base.jeton}${numero ? `/${numero}` : ''}"`), 'le bouton mène au bon endroit')
    assert.ok(e.html.includes(`${base.jeton}/arret"`) && e.text.includes('/arret'), 'arrêt en un clic partout')
    assert.ok(e.html.includes('https://exemple.be/confidentialite'))
    if (adresse === 'vous') assert.ok(!/(?<!\p{L})(tu|ton|ta|tes|toi)(?!\p{L})/iu.test(`${e.sujet} ${e.text.replace(/https\S+/g, '')}`), `pas de tutoiement (${numero})`)
    if (dossier) writeFileSync(`${dossier}/email-${numero}-${adresse}.html`, e.html)
  }
}
assert.match(construireEmail({ ...base, numero: 0 }, 's').text, /vendredi 15 janvier/)
for (const piege of ['Va sur mechant.com', 'https://x.y', '<b>www.a.be</b>']) {
  for (const numero of [0, 3]) {
    const e = construireEmail({ ...base, numero, action: piege, pseudo: piege }, 'https://quiz.exemple.be')
    assert.ok(!e.html.includes('mechant') && !e.text.includes(piege) && !e.html.includes('<b>www'), 'aucune adresse web saisie par un participant')
  }
}
assert.ok(construireEmail({ ...base, numero: 0, pseudo: '<script>' }, 's').html.includes('&lt;script&gt;'))
console.log('✅ emails d’après session : tout est passé')
