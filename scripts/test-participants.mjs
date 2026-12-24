// Tests de la lecture des listes de participants (src/lib/participants.ts) : CSV, copier-coller, doublons. Noms fictifs.
// Lancer : node --experimental-strip-types scripts/test-participants.mjs
import assert from 'node:assert/strict'
import * as P from '../src/lib/participants.ts'

const lire = (t) => P.lirePersonnes(P.decouper(t))
const ana = { nom: 'Élise-Test', prenom: 'Ana', email: 'ana@exemple.be' }
const bob = { nom: 'Van den Test', prenom: 'Bob', email: '' }

// Modèle rempli dans Excel, séparateurs, guillemets, BOM, fins de ligne.
assert.deepEqual(lire(`${P.MODELE_CSV}Élise-Test;Ana;ana@exemple.be\r\nVan den Test;Bob;\r\n;;\r\n`), [ana, bob])
assert.deepEqual(lire(P.MODELE_CSV), [])
assert.deepEqual(lire('Nom,Prénom,Email\n"Élise-Test",Ana,ana@exemple.be'), [ana])
assert.deepEqual(lire('sep=,\nNom,Prénom,Email\nÉlise-Test,Ana,ana@exemple.be'), [ana])
assert.deepEqual(lire('Nom;Prénom;Email\n"Test; ""dit"" T";Ana;a@b.be')[0].nom, 'Test; "dit" T')
// Colonnes dans un autre ordre, ou en trop, avec des titres.
assert.deepEqual(lire('Société;Adresse e-mail;PRENOM;Nom de famille\nX;ana@exemple.be;Ana;Élise-Test'), [ana])
assert.deepEqual(lire('Prénom;Nom\nBob;Van den Test'), [bob])
// Sans titres : Nom, Prénom ; l'adresse se reconnaît où qu'elle soit.
assert.deepEqual(lire('Élise-Test\tAna\tana@exemple.be'), [ana])
assert.deepEqual(lire('ana@exemple.be;Élise-Test;Ana\n;Van den Test;Bob'), [ana, bob])

// Accents : UTF-8, Windows-1252, UTF-16 ; classeur Excel refusé.
const octets = (t, enc) => new Uint8Array(Buffer.from(t, enc))
assert.equal(P.decoderFichier(octets('Prénom', 'utf8')), 'Prénom')
assert.equal(P.decoderFichier(octets('Prénom', 'latin1')), 'Prénom')
assert.equal(P.decoderFichier(new Uint8Array([0xff, 0xfe, ...octets('Prénom', 'utf16le')])), 'Prénom')
assert.ok(P.estClasseur(octets('PK\x03\x04', 'latin1')) && !P.estClasseur(octets('Nom;', 'utf8')))

// Coller dans la grille.
const vide = [P.personneVide(), P.personneVide()]
assert.equal(P.collerDans(vide, 0, 'nom', 'Dupont'), null, 'une seule valeur : collage normal')
assert.equal(P.collerDans(vide, 0, 'nom', 'Dupont\r\n'), null, 'une seule cellule Excel')
assert.deepEqual(P.collerDans(vide, 0, 'nom', 'Élise-Test\tAna\tana@exemple.be\r\nVan den Test\tBob\t\r\n'), [ana, bob])
assert.deepEqual(P.collerDans(vide, 1, 'nom', 'Prénom\tNom\tEmail\nAna\tÉlise-Test\tana@exemple.be'), [P.personneVide(), ana], 'titres reconnus')
assert.deepEqual(P.collerDans([ana, bob], 0, 'email', 'Email\nx@exemple.be\ny@exemple.be').map((p) => [p.nom, p.email]), [['Élise-Test', 'x@exemple.be'], ['Van den Test', 'y@exemple.be']], 'une colonne')
assert.deepEqual(P.collerDans(vide, 0, 'prenom', 'Ana\ta@b.be\ten trop\nBob\t')[0], { nom: '', prenom: 'Ana', email: 'a@b.be' })

// Ce qui va se passer pour chaque ligne.
const inscrit = (prenom, nom, email, seances = ['s1']) => ({ id: prenom, prenom, nom, email, seances, ajoute_le: '', ajoute_par: '' })
const liste = [inscrit('Ana', 'Élise-Test', 'ana@exemple.be'), inscrit('Bob', 'Van den Test', null), inscrit('Zoé', 'Partie', 'zoe@exemple.be', ['s0'])]
const etats = (l) => P.classer(l, liste, ['s1', 's2']).map((e) => e.etat)
assert.deepEqual(etats([{ nom: ' élise-test ', prenom: 'ANA', email: 'Ana@Exemple.be' }, bob, P.personneVide()]), ['deja', 'deja', 'vide'])
assert.deepEqual(etats([{ nom: 'Partie', prenom: 'Zoé', email: 'zoe@exemple.be' }]), ['nouveau'], 'jour passé seulement : peut revenir')
assert.match(P.classer([{ ...bob, email: 'bob@exemple.be' }], liste)[0].message, /sera ajoutée/)
assert.match(P.classer([{ nom: 'Test', prenom: 'Cleo', email: 'ana@exemple.be' }], liste)[0].message, /autre personne/)
assert.deepEqual(etats([{ nom: 'Test', prenom: 'Cleo', email: 'c@exemple.be' }, { nom: 'Test', prenom: 'Cleo', email: '' }]), ['nouveau', 'deja'], 'doublon dans le fichier')
for (const email of ['x', 'x@y', 'a b@exemple.be', 'a@exemple.be;b@exemple.be', 'a@exemple.']) assert.deepEqual(etats([{ nom: 'T', prenom: 'T', email }]), ['a_corriger'], email)
assert.match(P.classer([{ nom: '', prenom: 'T', email: '' }], [])[0].message, /manque le nom/)
assert.equal(P.nettoyerEmail('Ana Test <Ana@Exemple.be>'), 'ana@exemple.be')
assert.equal(P.nettoyerEmail(' mailto:ana@exemple.be '), 'ana@exemple.be')
console.log('✅ Listes de participants : tous les tests sont passés.')
