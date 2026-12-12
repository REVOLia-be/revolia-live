// Tests des calculs d'affichage de l'horloge ronde (src/lib/horloge.ts).
// Lancer : node --experimental-strip-types scripts/test-horloge.mjs
import assert from 'node:assert/strict'
import { dernieresSecondes, dureeEffective, partRestante, texteHorloge } from '../src/lib/horloge.ts'

// Durée réelle : écart ouverture → fin fixé par le serveur ; à défaut, la durée du quiz.
assert.equal(dureeEffective({ duree_secondes: 30, ouverte_le: '2026-12-13T10:00:00.123456+00:00', fin_reponses_le: '2026-12-13T10:00:45.123456+00:00' }), 45)
assert.equal(dureeEffective({ duree_secondes: 30, ouverte_le: null, fin_reponses_le: null }), 30)
assert.equal(dureeEffective({ duree_secondes: 0 }), 1)
assert.equal(dureeEffective({ duree_secondes: 20, ouverte_le: '2026-12-13T10:00:10Z', fin_reponses_le: '2026-12-13T10:00:00Z' }), 20) // incohérent : repli

// Part restante bornée entre 0 et 1.
assert.equal(partRestante(45, 45), 1)
assert.equal(partRestante(0, 45), 0)
assert.equal(partRestante(90, 45), 1)
assert.equal(partRestante(-3, 45), 0)
assert.equal(partRestante(null, 45), 0)
assert.equal(partRestante(10, 0), 0)
assert.ok(Math.abs(partRestante(22, 44) - 0.5) < 1e-9)

// Texte : secondes sous 100, m:ss au-delà.
assert.deepEqual(texteHorloge(24), { valeur: '24', unite: 's' })
assert.deepEqual(texteHorloge(99), { valeur: '99', unite: 's' })
assert.deepEqual(texteHorloge(100), { valeur: '1:40', unite: null })
assert.deepEqual(texteHorloge(600), { valeur: '10:00', unite: null })
assert.deepEqual(texteHorloge(0), { valeur: '0', unite: 's' })

// Dernières secondes : 5 s (3 s pour une question très courte), jamais à zéro.
assert.equal(dernieresSecondes(5, 30), true)
assert.equal(dernieresSecondes(6, 30), false)
assert.equal(dernieresSecondes(0, 30), false)
assert.equal(dernieresSecondes(4, 10), false)
assert.equal(dernieresSecondes(3, 10), true)

console.log('horloge : tous les tests passent')
