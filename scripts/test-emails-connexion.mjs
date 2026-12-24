// Emails de connexion des formateurs (supabase/templates/) et lecture de leur lien (src/lib/lienConnexion.ts).
// Lancer : node --experimental-strip-types scripts/test-emails-connexion.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { lireLienConnexion } from '../src/lib/lienConnexion.ts'

const SITE = 'https://quiz.revolia.be'
for (const fichier of ['lien-magique', 'confirmation-inscription']) {
  const html = readFileSync(new URL(`../supabase/templates/${fichier}.html`, import.meta.url), 'utf8')
  const liens = [...html.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(liens, [`${SITE}/formateur/entrer#jeton={{ .TokenHash }}&amp;suite={{ .RedirectTo }}`], `${fichier} : un seul lien, vers notre site`)
  assert.ok(!/supabase\.co|ConfirmationURL/.test(html), `${fichier} : aucune adresse technique`)
  assert.ok(html.includes('#00824d') && !html.includes('#030159'), `${fichier} : vert REVOLia`)
  for (const [, image] of html.matchAll(/src="https:\/\/quiz\.revolia\.be\/([^"]+)"/g)) {
    assert.ok(existsSync(new URL(`../public/${image}`, import.meta.url)), `${fichier} : ${image} existe`)
  }
}

const lire = (suite) => lireLienConnexion(`#jeton=abc123${suite === undefined ? '' : `&suite=${suite}`}`, SITE)
assert.deepEqual(lire(`${SITE}/formateur`), { jeton: 'abc123', suite: '/formateur' })
const consentement = `${SITE}/oauth/consent?authorization_id=x1&etat=y`
assert.equal(lire(consentement).suite, '/oauth/consent?authorization_id=x1&etat=y', 'adresse brute')
assert.equal(lire(encodeURIComponent(consentement)).suite, '/oauth/consent?authorization_id=x1&etat=y', 'adresse encodée')
// Un lien trafiqué ne sort jamais du site.
for (const piege of ['https://pirate.example/x', '//pirate.example', 'javascript:alert(1)', 'https://quiz.revolia.be.pirate.example/', 'https%3A%2F%2Fpirate.example', '%', '', undefined]) {
  assert.equal(lire(piege).suite, '/formateur', `piège : ${piege}`)
}
assert.equal(lire(`${SITE}//pirate.example`).suite, '/pirate.example')
assert.equal(lireLienConnexion('', SITE).jeton, '')
console.log('Emails de connexion : tout est bon.')
