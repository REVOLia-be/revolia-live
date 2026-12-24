import { useRef, useState } from 'react'
import {
  classer,
  collerDans,
  COLONNES,
  decoderFichier,
  decouper,
  estClasseur,
  estVide,
  LIBELLES_COLONNES,
  lirePersonnes,
  MODELE_CSV,
  nettoyer,
  personneVide,
  type Colonne,
  type Inscrit,
  type Personne,
} from '../../lib/participants'
import { telecharger } from '../../lib/suiviVues'
import { Avis, BOUTON, BOUTON_LEGER, LIEN } from './Elements'

// Grille Nom / Prénom / Email : on y tape, on y colle un tableau Excel, ou on y verse un fichier CSV.
// Rien n'est enregistré avant « Ajouter » : la grille montre d'abord ce qui est nouveau, déjà inscrit ou à corriger.

const LIGNES_DEPART = 3
const MAX = 300

export default function GrilleParticipants({
  inscrits,
  ouvertes,
  tu,
  occupe,
  onAjouter,
  onAnnuler,
}: {
  inscrits: Inscrit[]
  /** Séances pas encore passées ; null si toutes le sont. */
  ouvertes: string[] | null
  tu: boolean
  occupe: boolean
  onAjouter: (personnes: Personne[]) => Promise<void>
  onAnnuler: () => void
}) {
  const [lignes, setLignes] = useState<Personne[]>(() => Array.from({ length: LIGNES_DEPART }, personneVide))
  const [avis, setAvis] = useState<{ texte: string; erreur: boolean } | null>(null)
  const fichier = useRef<HTMLInputElement>(null)
  const grille = useRef<HTMLDivElement>(null)
  const vous = (v: string, t: string) => (tu ? t : v)

  const etats = classer(lignes, inscrits, ouvertes)
  const nombre = (e: string) => etats.filter((x) => x.etat === e).length
  const [nouveaux, deja, aCorriger] = [nombre('nouveau'), nombre('deja'), nombre('a_corriger')]

  // Toujours une ligne libre en bas, pour continuer sans chercher un bouton.
  const poser = (l: Personne[]) => setLignes(l.length === 0 || !estVide(l[l.length - 1]) ? [...l, personneVide()] : l)
  const changer = (rang: number, colonne: Colonne, valeur: string) => poser(lignes.map((p, i) => (i === rang ? { ...p, [colonne]: valeur } : p)))

  function verser(personnes: Personne[]) {
    const remplies = lignes.filter((p) => !estVide(p))
    if (remplies.length + personnes.length > MAX) {
      setAvis({ texte: `${MAX} personnes maximum à la fois.`, erreur: true })
      return
    }
    poser([...remplies, ...personnes])
    setAvis({ texte: `${personnes.length} ${personnes.length > 1 ? 'lignes lues' : 'ligne lue'} dans le fichier. ${vous('Vérifiez, puis ajoutez.', 'Vérifie, puis ajoute.')}`, erreur: false })
  }

  async function lireFichier(f: File) {
    setAvis(null)
    const refuser = (texte: string) => setAvis({ texte, erreur: true })
    if (f.size > 1_000_000) return refuser('Ce fichier est trop lourd pour une liste de participants.')
    try {
      const octets = new Uint8Array(await f.arrayBuffer())
      if (estClasseur(octets)) {
        return refuser(
          vous(
            'C’est un classeur Excel. Copiez les cellules dans Excel et collez-les dans la première case ci-dessous, ou enregistrez-le au format CSV.',
            'C’est un classeur Excel. Copie les cellules dans Excel et colle-les dans la première case ci-dessous, ou enregistre-le au format CSV.',
          ),
        )
      }
      const personnes = lirePersonnes(decouper(decoderFichier(octets)))
      if (personnes.length === 0) return refuser(`Aucune personne trouvée dans ce fichier. ${vous('Utilisez', 'Utilise')} le modèle : trois colonnes, Nom, Prénom et Email.`)
      verser(personnes)
    } catch {
      refuser('Ce fichier n’a pas pu être lu.')
    }
  }

  // Entrée : ligne suivante, comme dans un tableur.
  function descendre(rang: number, colonne: Colonne) {
    const suivant = grille.current?.querySelector<HTMLInputElement>(`[data-case="${rang + 1}-${colonne}"]`)
    suivant?.focus()
  }

  return (
    <div className="flex flex-col gap-3 rounded-champ border border-trait bg-brume p-3 sm:p-4">
      <h4 className="text-base font-semibold">Ajouter des participants</h4>
      <p className="text-base">
        {vous('Tapez les noms, ou copiez vos cellules dans Excel et collez-les dans la première case « Nom ».', 'Tape les noms, ou copie tes cellules dans Excel et colle-les dans la première case « Nom ».')}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={() => fichier.current?.click()}>
          Importer un fichier CSV
        </button>
        <button type="button" className={LIEN} onClick={() => telecharger(MODELE_CSV, 'text/csv;charset=utf-8', 'modele-participants.csv')}>
          Télécharger le modèle
        </button>
        <input
          ref={fichier}
          type="file"
          accept=".csv,.txt,.tsv,text/csv,text/plain"
          className="hidden"
          aria-label="Fichier CSV des participants"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void lireFichier(f)
          }}
        />
      </div>
      {avis && <Avis erreur={avis.erreur}>{avis.texte}</Avis>}

      <div ref={grille} role="table" aria-label="Participants à ajouter" className="flex flex-col gap-2 sm:gap-1">
        <div role="row" className="hidden grid-cols-[1fr_1fr_1.5fr_44px] gap-1 text-sm font-semibold sm:grid">
          {COLONNES.map((c) => (
            <span key={c} role="columnheader" className="px-1">
              {LIBELLES_COLONNES[c]}
            </span>
          ))}
          <span role="columnheader" className="sr-only">
            Effacer
          </span>
        </div>
        {lignes.map((p, i) => {
          const e = etats[i]
          return (
            <div key={i} className="max-sm:rounded-champ max-sm:border max-sm:border-trait max-sm:bg-blanc max-sm:p-2">
              <div role="row" className="grid grid-cols-[1fr_1fr_44px] gap-1 sm:grid-cols-[1fr_1fr_1.5fr_44px]">
                {COLONNES.map((c) => (
                  <span key={c} role="cell" className={`min-w-0 ${c === 'email' ? 'max-sm:order-last max-sm:col-span-3' : ''}`}>
                    <input
                      data-case={`${i}-${c}`}
                      aria-label={`${LIBELLES_COLONNES[c]}, ligne ${i + 1}`}
                      placeholder={LIBELLES_COLONNES[c]}
                      aria-invalid={e.etat === 'a_corriger' || undefined}
                      autoComplete="off"
                      autoCapitalize={c === 'email' ? 'none' : 'words'}
                      inputMode={c === 'email' ? 'email' : undefined}
                      autoFocus={i === 0 && c === 'nom'}
                      value={p[c]}
                      disabled={occupe}
                      onChange={(ev) => changer(i, c, ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') {
                          ev.preventDefault()
                          descendre(i, c)
                        }
                      }}
                      onPaste={(ev) => {
                        const suite = collerDans(lignes, i, c, ev.clipboardData.getData('text/plain'))
                        if (!suite) return
                        ev.preventDefault()
                        if (suite.length > MAX + 1) {
                          setAvis({ texte: `${MAX} personnes maximum à la fois.`, erreur: true })
                          return
                        }
                        setAvis(null)
                        poser(suite)
                      }}
                      className={`min-h-[44px] w-full min-w-0 rounded-champ border bg-blanc px-2 text-base text-vertFonce placeholder:text-gris sm:placeholder:text-transparent ${e.etat === 'a_corriger' ? 'border-2 border-soleil' : 'border-trait'}`}
                    />
                  </span>
                ))}
                <span role="cell">
                  {!estVide(p) && (
                    <button
                      type="button"
                      aria-label={`Effacer la ligne ${i + 1}`}
                      disabled={occupe}
                      className="flex h-11 w-11 items-center justify-center rounded-champ text-gris hover:bg-neutre hover:text-encre"
                      onClick={() => poser(lignes.filter((_, r) => r !== i))}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  )}
                </span>
              </div>
              {e.message && <p className={`px-1 text-sm ${e.etat === 'a_corriger' ? 'font-semibold' : 'text-gris'}`}>{e.message}</p>}
            </div>
          )
        })}
      </div>

      {nouveaux + deja + aCorriger > 0 && (
        <p role="status" className="text-base">
          {[
            nouveaux > 0 && `${nouveaux} à ajouter`,
            deja > 0 && `${deja} déjà sur la liste`,
            aCorriger > 0 && `${aCorriger} à corriger ou à effacer`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${BOUTON} max-sm:flex-1`}
          disabled={occupe || nouveaux === 0 || aCorriger > 0}
          onClick={() => void onAjouter(lignes.filter((_, i) => etats[i].etat === 'nouveau').map(nettoyer))}
        >
          {occupe ? 'Enregistrement…' : nouveaux > 0 ? `Ajouter ${nouveaux} personne${nouveaux > 1 ? 's' : ''}` : 'Ajouter'}
        </button>
        <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={onAnnuler}>
          Annuler
        </button>
      </div>
    </div>
  )
}
