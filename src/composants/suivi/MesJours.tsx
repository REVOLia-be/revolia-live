import { useEffect, useRef, useState } from 'react'
import { messageErreur } from '../../lib/erreurs'
import { cleJour, cleMois, jourLong, libelleMois, LIBELLES_JOUR, lireMesJours, marquerJour, moisVoisin, semainesDuMois, type EtatJour, type SeanceFormateur } from '../../lib/suivi'
import { Avis, BOUTON_LEGER, Choix } from './Elements'

// « Mes jours » : le formateur choisit une marque, puis touche ses jours. Chaque jour est enregistré tout de suite.
// Un jour sans marque veut dire « pas indiqué ». Une couleur ne suffit jamais : le mot (ou son signe, sur téléphone) est écrit.

const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche']
const TONS: Record<EtatJour, string> = { libre: 'bg-selectionDoux text-vertFonce ring-1 ring-inset ring-vert', reserve: 'bg-vert text-surVert' }
const SIGNES: Record<EtatJour, string> = { libre: '✓', reserve: 'R' }
const COURTS: Record<EtatJour, string> = { libre: 'Libre', reserve: 'Réservé' }

export default function MesJours({ seances, maintenant }: { seances: SeanceFormateur[]; maintenant: number }) {
  const [jours, setJours] = useState<Record<string, EtatJour> | null>(null)
  const [marque, setMarque] = useState<EtatJour>('libre')
  const [mois, setMois] = useState(cleMois(maintenant))
  const [erreur, setErreur] = useState<string | null>(null)
  const enCours = useRef(new Set<string>())

  useEffect(() => {
    let actif = true
    lireMesJours()
      .then((j) => actif && setJours(j))
      .catch((e) => actif && setErreur(messageErreur(e)))
    return () => {
      actif = false
    }
  }, [])

  const aujourdhui = cleJour(maintenant)
  const formations = new Set(seances.filter((s) => s.debut && s.statut !== 'annulee').map((s) => cleJour(s.debut as string)))

  async function toucher(jour: string) {
    // Un second appui avant la réponse du serveur est ignoré : l'écran et la base restent d'accord.
    if (!jours || enCours.current.has(jour)) return
    const avant = jours[jour]
    const apres = avant === marque ? null : marque
    const poser = (etat: EtatJour | null | undefined) =>
      setJours((j) => {
        const copie = { ...j }
        if (etat) copie[jour] = etat
        else delete copie[jour]
        return copie
      })
    enCours.current.add(jour)
    setErreur(null)
    poser(apres)
    try {
      await marquerJour(jour, apres)
    } catch (e) {
      poser(avant)
      setErreur(`Le ${jourLong(`${jour}T12:00:00Z`).toLowerCase()} n’a pas été enregistré. ${messageErreur(e)}`)
    } finally {
      enCours.current.delete(jour)
    }
  }

  return (
    <section aria-label="Mes jours" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-base">
          Choisis une marque, puis touche tes jours. Touche à nouveau un jour pour l’effacer. Un jour sans marque veut dire « pas indiqué ».
        </p>
        <Choix
          libelle="Marque à poser"
          valeur={marque}
          onChange={setMarque}
          options={(['libre', 'reserve'] as EtatJour[]).map((e) => ({ cle: e, libelle: `${SIGNES[e]}  ${LIBELLES_JOUR[e]}` }))}
        />
      </div>
      {erreur && <Avis erreur>{erreur}</Avis>}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${BOUTON_LEGER} w-11 !px-0`} aria-label="Mois précédent" disabled={mois <= cleMois(maintenant)} onClick={() => setMois(moisVoisin(mois, -1))}>
          ‹
        </button>
        <h2 aria-live="polite" className="min-w-[10.5rem] text-center text-xl">
          {libelleMois(mois)}
        </h2>
        <button type="button" className={`${BOUTON_LEGER} w-11 !px-0`} aria-label="Mois suivant" onClick={() => setMois(moisVoisin(mois, 1))}>
          ›
        </button>
      </div>

      {!jours ? (
        !erreur && <p className="text-base">Un instant…</p>
      ) : (
        <table className="w-full max-w-3xl table-fixed border-separate border-spacing-1">
          <thead>
            <tr>
              {JOURS.map((j) => (
                <th key={j} scope="col" className="py-1 text-center text-sm font-semibold text-gris">
                  <abbr title={j} className="no-underline">
                    {j.slice(0, 3)}.
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {semainesDuMois(mois).map((semaine) => (
              <tr key={semaine[0]}>
                {semaine.map((jour) => {
                  if (!jour.startsWith(mois)) return <td key={jour} />
                  const etat = jours[jour]
                  const formation = formations.has(jour)
                  return (
                    <td key={jour}>
                      <button
                        type="button"
                        disabled={jour < aujourdhui}
                        onClick={() => void toucher(jour)}
                        aria-label={[jourLong(`${jour}T12:00:00Z`), etat ? LIBELLES_JOUR[etat] : 'pas indiqué', formation && 'tu donnes une formation'].filter(Boolean).join(', ')}
                        className={`flex h-16 w-full flex-col items-center justify-center gap-0.5 rounded-champ text-base font-semibold tabular-nums transition-colors disabled:bg-transparent disabled:text-gris disabled:opacity-60 ${
                          etat ? TONS[etat] : 'bg-blanc ring-1 ring-inset ring-trait enabled:hover:ring-vert'
                        }`}
                      >
                        {Number(jour.slice(8))}
                        <span className="h-4 text-xs leading-4">
                          {etat && (
                            <>
                              <span className="sm:hidden">{SIGNES[etat]}</span>
                              <span className="hidden sm:inline">{COURTS[etat]}</span>
                            </>
                          )}
                          {formation && <span aria-hidden>{etat ? ' ' : ''}●</span>}
                        </span>
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-sm text-gris">
        <span aria-hidden>● </span>Tu donnes déjà une formation ce jour-là. Tes jours sont visibles par REVOLia, jamais par les clients.
      </p>
    </section>
  )
}
