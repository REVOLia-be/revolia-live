// Déroulé de slides et de questions : navigation, déplacement, remplacement d'un support.
// Lancer : node --experimental-strip-types scripts/test-diapos.mjs
import assert from 'node:assert/strict'
import { suivant, precedent } from '../src/lib/diapos/deroule.ts'
import { aplatir, deplacerAvant, deplacerDUnCran, idDiapo, insererApres, placerQuestions, recomposer, remplacer, reperer } from '../src/lib/diapos/modele.ts'

let n = 0
const verifier = (nom, f) => {
  f()
  n++
  console.log(`ok  ${nom}`)
}

// --- Navigation : slides a, b (2 apparitions) | Q1 | c | Q2 | Q3 | d
const diapos = [
  { cle: 'a', pas: 0, apres: 0 },
  { cle: 'b', pas: 2, apres: 0 },
  { cle: 'c', pas: 1, apres: 1 },
  { cle: 'd', pas: 0, apres: 3 },
].map((d) => ({ titre: d.cle, notes: '', ...d }))
const ctx = (courante, posees = []) => ({ etat: courante ? 'resultats' : 'attente', courante, nbQuestions: 3, posees: new Set(posees), diapos })
const dire = (m) => (!m ? 'rien' : m.type === 'montrer' ? (m.position.genre === 'prets' ? `prets${m.position.avant}` : `${m.position.cle}${m.position.pas}`) : m.type === 'question' ? `${m.ouvre ? 'ouvre' : 'resultats'}${m.numero}` : m.type)
const D = (cle, pas = 0) => ({ genre: 'diapo', cle, pas })
const P = (avant) => ({ genre: 'prets', avant })

verifier('avancer depuis le début', () => {
  assert.deepEqual([null, D('a'), D('b'), D('b', 1), D('b', 2), P(1)].map((p) => dire(suivant(ctx(0), p))), ['a0', 'b0', 'b1', 'b2', 'prets1', 'ouvre1'])
})
verifier('après une question : slides suivantes, puis « Prêts ? » ; sans slide entre deux questions, la suivante s’ouvre directement', () => {
  assert.deepEqual([null, D('c'), D('c', 1), P(2)].map((p) => dire(suivant(ctx(1, [1]), p))), ['c0', 'c1', 'prets2', 'ouvre2'])
  assert.equal(dire(suivant(ctx(2, [1, 2]), null)), 'ouvre3')
  assert.equal(dire(suivant(ctx(2, [1, 2, 3]), null)), 'resultats3')
  assert.equal(dire(suivant({ ...ctx(0), diapos: [] }, null)), 'prets1') // depuis l'accueil : annoncée
  assert.deepEqual([null, D('d')].map((p) => dire(suivant(ctx(3, [1, 2, 3]), p))), ['d0', 'bilan'])
})
verifier('reculer : jamais une question rouverte', () => {
  assert.deepEqual([null, D('d')].map((p) => dire(precedent(ctx(3, [1, 2, 3]), p))), ['resultats2', 'etape'])
  assert.deepEqual([null, D('c', 1), D('c'), P(2)].map((p) => dire(precedent(ctx(2, [1, 2]), p))), ['c1', 'c0', 'resultats1', 'c1'])
  assert.deepEqual([null, D('b', 2), D('b'), D('a')].map((p) => dire(precedent(ctx(1, [1]), p))), ['b2', 'b1', 'a0', 'rien'])
  assert.deepEqual([null, D('a')].map((p) => dire(precedent(ctx(0), p))), ['rien', 'etape'])
})
verifier('revenir en avant après un retour : résultats des questions déjà posées', () => {
  assert.equal(dire(suivant(ctx(1, [1, 2]), D('c', 1))), 'resultats2')
  assert.equal(dire(suivant(ctx(2, [1, 2]), D('c', 1))), 'etape')
  assert.equal(dire(precedent(ctx(3, [1, 3]), null)), 'prets2') // question sautée : annoncée, pas ouverte
})
verifier('support sans question', () => {
  const seul = { ...ctx(0), nbQuestions: 0, diapos: diapos.slice(0, 1) }
  assert.deepEqual([null, D('a')].map((p) => dire(suivant(seul, p))), ['a0', 'bilan'])
})

// --- Composer
const Q = (id, enonce = id) => ({ id, enonce })
const S = (cle, apres = null, plus = {}) => ({ cle, titre: `Titre ${cle}`, notes: '', pas: 0, apres, ...plus })
const ordre = (e) => e.map((x) => (x.genre === 'question' ? x.question.id : x.diapo.cle)).join(' ')
const base = aplatir([Q('q1'), Q('q2')], [S('1'), S('2', 'q1'), S('3', 'disparue'), S('4', 'q2')])

verifier('liste complète, question disparue comprise', () => assert.equal(ordre(base), '1 q1 2 3 q2 4'))
verifier('déplacer et insérer', () => {
  assert.equal(ordre(deplacerAvant(base, 'q2', idDiapo('1'))), 'q2 1 q1 2 3 4')
  assert.equal(ordre(deplacerAvant(base, idDiapo('1'), null)), 'q1 2 3 q2 4 1')
  assert.equal(ordre(deplacerDUnCran(base, 'q1', -1)), 'q1 1 2 3 q2 4')
  assert.equal(ordre(insererApres(base, [Q('n')], idDiapo('2'))), '1 q1 2 n 3 q2 4')
  const r = recomposer(deplacerDUnCran(base, 'q1', 1))
  assert.deepEqual(r.diapos.map((d) => d.apres), [null, null, 'q1', 'q2'])
})

// --- Slides « REVOLia Live »
const L = (cle, titre, texte = titre) => ({ cle, titre, notes: '', pas: 0, texte })
verifier('slides « REVOLia Live » repérées et remplacées', () => {
  const lues = [L('1', 'Accueil'), L('2', 'A', 'REVOLia Live · Q1 Votre outil préféré ? quiz.revolia.be/rejoindre/ABC123'), L('3', 'B', 'REVOLia Live · Q2 Votre métier'), L('4', 'C', 'Découvrir REVOLia Live')]
  const p = reperer(lues, [Q('x', 'Quel est votre métier ?'), Q('y', 'Tout autre texte sans rapport')])
  assert.deepEqual(p.map((v) => [v.cle, v.question]), [['2', null], ['3', 'x']])
  const p2 = reperer(lues, [Q('y', 'Choisir un logiciel'), Q('x', 'Votre métier ?')])
  assert.deepEqual(p2.map((v) => [v.cle, v.question]), [['2', 'y'], ['3', 'x']])
  const e = placerQuestions(aplatir([Q('y'), Q('x')], lues.map((l) => S(l.cle, 'x'))), p2)
  assert.equal(ordre(e), '1 2 y 3 x 4')
  assert.deepEqual(e.filter((x) => x.genre === 'diapo').map((x) => !!x.diapo.masquee), [false, true, true, false])
})

// --- Remplacer
verifier('support corrigé : questions en place, masquées et notes corrigées gardées', () => {
  const avant = [L('1', 'Accueil'), L('2', 'Méthode', 'la méthode en trois étapes'), L('3', 'Exemple', 'un exemple chiffré complet avec tableau'), L('4', 'Fin')]
  const e = aplatir([Q('q1'), Q('q2'), Q('q3')], [S('1'), S('2', null, { notes: 'corrigée', notes_modifiees: true }), S('3', 'q1', { masquee: true }), S('4', 'q2')])
  // nouvelle slide au début, Méthode retouchée, Exemple renommé, Fin disparue
  const apres = [L('1', 'Accueil'), L('2', 'Nouvelle', 'contenu inédit'), L('3', 'Méthode', 'la méthode en quatre étapes'), L('4', 'Cas réel', 'un exemple chiffré complet avec tableau simple')]
  const r = remplacer(e, avant, apres)
  assert.equal(ordre(r.elements), '1 2 3 q1 4 q2 q3')
  assert.deepEqual(r.nouvelles.map((x) => x.titre), ['Nouvelle'])
  assert.deepEqual(r.disparues.map((x) => x.titre), ['Titre 4'])
  assert.deepEqual(r.modifiees.map((x) => x.cle), ['3', '4'])
  assert.deepEqual(r.places.map((p) => p.aVerifier), [false, false, true])
  const parCle = Object.fromEntries(r.elements.filter((x) => x.genre === 'diapo').map((x) => [x.diapo.cle, x.diapo]))
  assert.equal(parCle['3'].notes, 'corrigée')
  assert.equal(parCle['4'].masquee, true)
  assert.equal(r.ordreRepris, false)
})
console.log(`\n${n} vérifications réussies.`)
