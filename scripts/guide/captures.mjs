// Refait toutes les captures du guide du formateur, sur une base locale et des données fictives.
// Usage : scripts/guide/refaire.sh [début du nom des captures, ex. « quiz »]. Voir docs/GUIDE-FORMATEUR.md.
import { mkdirSync } from 'node:fs'
import pg from 'pg'
import { chromium } from 'playwright'

const SITE = 'http://quiz.revolia.be' // résolu vers le site local : l'adresse affichée est la bonne, rien ne sort de la machine
const SORTIE = process.env.SORTIE ?? '/tmp/guide-captures/'
const F = '00000000-0000-0000-0000-0000000000f1'
const QUIZ = 'd0000000-0000-0000-0000-000000000001'
const seulement = process.argv[2] ?? ''
mkdirSync(SORTIE, { recursive: true })

const db = new pg.Pool({ host: '127.0.0.1', database: 'revolia_guide', user: 'postgres', password: 'banc' })
const nav = await chromium.launch({
  args: ['--host-resolver-rules=MAP quiz.revolia.be:80 127.0.0.1:5173', '--no-proxy-server'],
})
const ORDINATEUR = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'fr-BE', timezoneId: 'Europe/Brussels' }
const TELEPHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-BE', timezoneId: 'Europe/Brussels' }
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
const problemes = []

async function ouvrir(options, connecte = true) {
  const ctx = await nav.newContext(options)
  if (connecte) {
    const session = await (await fetch(`http://localhost:54321/demo/session?id=${F}`)).text()
    await ctx.addInitScript((v) => localStorage.getItem('sb-localhost-auth-token') || localStorage.setItem('sb-localhost-auth-token', v), session)
  }
  // Le site local est en http : le navigateur y retire cette fonction, présente sur le vrai site (https).
  await ctx.addInitScript(() => { crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)) })
  const p = await ctx.newPage()
  p.setDefaultTimeout(10000)
  p.on('pageerror', (e) => problemes.push(e.message))
  return p
}
async function photo(p, nom) {
  await pause(500)
  // En ligne, l'adresse est en https : on l'affiche ainsi.
  await p.evaluate(() => {
    const t = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (t.nextNode()) if (t.currentNode.data.includes('http://quiz.')) t.currentNode.data = t.currentNode.data.replace('http://quiz.', 'https://quiz.')
  })
  await p.screenshot({ path: `${SORTIE}${nom}.png` })
  console.log('  ', nom)
}
const bouton = (p, nom, exact = true) => p.getByRole('button', { name: nom, exact })

const SERIES = {
  async debut() {
    const c = await ouvrir(ORDINATEUR, false)
    await c.goto(SITE + '/formateur/connexion')
    await c.getByLabel('Ton adresse email').fill('camille@exemple.be')
    await photo(c, 'debut-1-connexion')
    const p = await ouvrir(ORDINATEUR)
    await p.goto(SITE + '/formateur/bien-demarrer')
    await p.getByText('étape').first().waitFor()
    await photo(p, 'debut-2-bien-demarrer')
  },

  async quiz() {
    const p = await ouvrir(ORDINATEUR)
    await p.goto(SITE + '/formateur')
    await p.getByText('Repérer une arnaque').waitFor()
    await photo(p, 'quiz-1-mes-quiz')
    await p.goto(`${SITE}/formateur/quiz/${QUIZ}`)
    await p.getByRole('tab', { name: /Questions/ }).waitFor()
    await pause(1500)
    await photo(p, 'quiz-2-editeur')
    await p.getByRole('tab', { name: /Apparence/ }).click()
    await pause(1200)
    await photo(p, 'quiz-3-apparence')
    await p.getByRole('tab', { name: /Accès/ }).click()
    await photo(p, 'quiz-4-acces')
  },

  async ia() {
    const p = await ouvrir({ ...ORDINATEUR, viewport: { width: 1680, height: 1500 } })
    // Réponse d'exemple : aucune demande n'est envoyée à Claude.
    await p.route('**/functions/v1/generer-questions', (r) =>
      r.request().method() === 'OPTIONS'
        ? r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': r.request().headers()['access-control-request-headers'] ?? '*' } })
        : r.fulfill({
            headers: { 'access-control-allow-origin': '*' },
            json: {
              questions: [
                { type: 'qcm', niveau: 'decouverte', enonce: 'Qu’est-ce qu’un prompt ?', choix: ['La demande écrite à l’IA', 'Le nom du logiciel', 'La réponse de l’IA'], bonne_reponse: 0, libelle_min: null, libelle_max: null, duree_secondes: 30, explication: 'Le prompt est la demande que tu écris. Plus elle est précise, plus la réponse est utile.' },
                { type: 'ouverte', niveau: 'decouverte', enonce: 'Quelle tâche aimerais-tu confier à l’IA ?', choix: null, bonne_reponse: null, libelle_min: null, libelle_max: null, duree_secondes: 60, explication: null },
              ],
            },
          }),
    )
    await p.goto(`${SITE}/formateur/quiz/${QUIZ}`)
    await bouton(p, /Proposer des questions/, false).click()
    const titre = p.getByRole('heading', { name: 'Proposer des questions' })
    await p.getByRole('tab', { name: 'Coller un texte' }).click()
    await p.locator('#texte-source').fill('Notes de la formation : un prompt est la demande écrite que l’on adresse à une IA…')
    await bouton(p, /Découverte/, false).click()
    const panneau = titre.locator('xpath=../..')
    await panneau.screenshot({ path: `${SORTIE}ia-1-reglages.png` })
    await bouton(p, /✨ Proposer des questions/, false).click()
    await p.getByText('Claude te propose').waitFor()
    await pause(800)
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })) // l'en-tête fixe recouvrirait le panneau
    await panneau.screenshot({ path: `${SORTIE}ia-2-propositions.png` })
  },

  async connecteur() {
    const p = await ouvrir({ ...ORDINATEUR, viewport: { width: 1000, height: 800 } })
    const entetes = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    await p.route('**/auth/v1/oauth/authorizations/**', (r) =>
      r.fulfill({ headers: entetes, json: { authorization_id: 'exemple', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', client: { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, user: { id: F, email: 'camille@exemple.be' }, scope: 'email' } }))
    await p.route('**/auth/v1/user/oauth/grants**', (r) =>
      r.fulfill({ headers: entetes, json: [{ client: { id: 'c1', name: 'Claude', uri: 'https://claude.ai', logo_uri: '' }, scopes: ['email'], granted_at: new Date().toISOString() }] }))
    await p.goto(SITE + '/oauth/consent?authorization_id=exemple')
    await bouton(p, 'Autoriser').waitFor()
    await photo(p, 'connecteur-1-autoriser')
    await p.setViewportSize({ width: 1280, height: 560 })
    await p.goto(SITE + '/formateur/connexions')
    await bouton(p, "Retirer l'accès").waitFor()
    await photo(p, 'connecteur-2-applications')
  },

  async animer() {
    const p = await ouvrir(ORDINATEUR)
    await p.goto(SITE + '/formateur')
    await p.locator('li').filter({ hasText: 'Premiers pas avec l’IA' }).or(p.locator('li').filter({ hasText: "Premiers pas avec l'IA" })).getByRole('button', { name: 'Lancer', exact: true }).click()
    await p.getByLabel(/Deux écrans/).check()
    await photo(p, 'animer-1-lancer')
    await bouton(p, 'Lancer maintenant').click()
    await p.waitForURL(/\/regie\//)
    const id = p.url().split('/').pop()
    const code = (await db.query('select code from public.sessions where id = $1', [id])).rows[0].code
    const [proj] = await Promise.all([p.waitForEvent('popup'), bouton(p, 'Ouvrir la projection').click()])
    await proj.setViewportSize({ width: 1280, height: 720 })
    const tels = []
    for (const pseudo of ['Amina', 'Bruno', 'Chloé']) {
      const t = await ouvrir(TELEPHONE, false)
      await t.goto(`${SITE}/rejoindre/${code}`)
      await t.getByPlaceholder(/pseudo/i).fill(pseudo)
      if (pseudo === 'Amina') await photo(t, 'depannage-1-rejoindre')
      await t.locator('button[type=submit]').click()
      await t.waitForURL(/\/jouer\//)
      tels.push(t)
    }
    await pause(4500)
    await photo(proj, 'animer-3-projection-accueil')
    await p.bringToFront()
    await photo(p, 'animer-2-regie')
    await bouton(p, 'Lancer la première question').click()
    await tels[2].getByText(/que vérifier en premier/).waitFor()
    await photo(tels[2], 'animer-5-telephone')
    await tels[0].getByRole('button', { name: /Les faits/ }).click()
    await tels[1].getByRole('button', { name: /Le ton/ }).click()
    await pause(3500)
    await photo(proj, 'animer-4-projection-question')
    await tels[2].context().setOffline(true)
    await tels[2].getByText(/Connexion (perdue|interrompue)/i).first().waitFor({ timeout: 40000 })
    await photo(tels[2], 'depannage-2-connexion')
    await tels[2].context().setOffline(false)
    await bouton(p, 'Voir les résultats maintenant').click()
    await pause(6000)
    await photo(proj, 'animer-6-projection-resultats')

    // Un seul écran : la barre de commandes, au mouvement de souris.
    await proj.bringToFront()
    await proj.mouse.move(400, 300)
    await proj.mouse.move(420, 310)
    await photo(proj, 'animer-7-un-seul-ecran')
    await p.bringToFront()
    await bouton(p, 'Question suivante').click() // sondage
    await pause(800)
    await bouton(p, 'Voir les résultats maintenant').click()
    await pause(800)
    await bouton(p, 'Question suivante').click() // question ouverte
    for (const [t, texte] of [[tels[0], 'Résumer mes longs e-mails'], [tels[1], 'Préparer mes réunions'], [tels[2], 'Traduire une offre']]) {
      await t.locator('textarea, input[type=text]').first().fill(texte)
      await bouton(t, 'Envoyer').click()
    }
    await pause(1500)
    await bouton(p, 'Voir les résultats maintenant').click()
    await p.getByText('Réponses projetées (3)').waitFor()
    await bouton(p, 'Coup de cœur').first().click()
    await pause(1500)
    await p.getByText('Réponses projetées (3)').scrollIntoViewIfNeeded()
    await photo(p, 'animer-8-moderation')

    // Atelier
    await bouton(p, 'Question suivante').click()
    await tels[0].getByText('Lire l’exemple').or(tels[0].getByText("Lire l'exemple")).first().waitFor()
    await pause(800)
    await photo(tels[0], 'atelier-2-telephone')
    await tels[1].getByRole('button', { name: /Étape suivante/ }).click()
    await tels[2].getByRole('button', { name: 'Je suis bloqué' }).click()
    const s = await p.context().newPage()
    await s.goto(`${SITE}/presenter/${id}/suivi`)
    await s.getByText('Chloé').first().waitFor()
    await photo(s, 'atelier-3-suivi')
    await s.close()
    await pause(2500)
    await photo(proj, 'atelier-4-projection')
    await bouton(p, "Terminer l'atelier").click()
    await pause(1000)
    await bouton(p, 'Question suivante').click()
    await pause(800)
    await bouton(p, 'Voir les résultats maintenant').click()
    await pause(800)
    await bouton(p, 'Voir le bilan').click()
    await pause(3500)
    await photo(proj, 'animer-9-bilan')
    await db.query('select public.cloturer_session($1)', [id])
  },

  async atelier() {
    const p = await ouvrir(ORDINATEUR)
    await p.goto(`${SITE}/formateur/quiz/${QUIZ}`)
    await p.getByRole('navigation', { name: 'Questions du quiz' }).getByRole('button', { name: /premier prompt/ }).click()
    await pause(1500)
    await photo(p, 'atelier-1-editeur')
  },

  async resultats() {
    const p = await ouvrir(ORDINATEUR)
    await p.goto(SITE + '/formateur/sessions')
    await p.getByText('ARNAQUE').first().waitFor()
    await photo(p, 'resultats-1-sessions')
    await bouton(p, 'Consulter').first().click()
    await photo(p, 'resultats-2-detail')
  },

  async planning() {
    const p = await ouvrir(ORDINATEUR)
    await p.goto(SITE + '/formateur/planning')
    await p.getByText('jour 1').waitFor()
    await photo(p, 'planning-1-a-venir')
    await bouton(p, 'Synchroniser mon agenda').click()
    await photo(p, 'planning-2-synchroniser')
    await p.keyboard.press('Escape')
    await bouton(p, 'Mes jours').click()
    await bouton(p, 'Mois suivant').click()
    const jours = p.locator('table button:enabled')
    for (const n of [6, 7, 13]) await jours.nth(n).click()
    await bouton(p, /Réservé à REVOLia/, false).first().click()
    for (const n of [10, 17]) await jours.nth(n).click()
    await photo(p, 'planning-3-mes-jours')
  },
}

async function lancer(nom) {
  if (!nom.startsWith(seulement)) return
  try {
    await SERIES[nom]()
  } catch (e) {
    problemes.push(`${nom} : ${e.message}`)
  }
}
// Les pages au repos en même temps, puis l'animation (elle crée une session).
await Promise.all(Object.keys(SERIES).filter((n) => n !== 'animer').map(lancer))
await lancer('animer')
await nav.close()
await db.end()
if (problemes.length) {
  console.error('À vérifier :\n' + problemes.join('\n'))
  process.exit(1)
}
console.log('Captures dans ' + SORTIE)
