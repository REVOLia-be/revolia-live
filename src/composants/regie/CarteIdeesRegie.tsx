import { useEffect, useState } from 'react'
import { MAX_IDEES, MIN_REPONSES, TITRE_MAX, type CarteIdeesSession, type GroupeIdees } from '../../lib/idees'

// Carte des idées, côté régie : demander le rangement, le relire, puis le projeter.
// Tout est modifiable avant et pendant la projection : le titre, la place d'une réponse, deux idées à réunir.

const BOUTON = 'min-h-[44px] rounded-pilule border-2 px-4 text-base font-semibold transition-colors disabled:opacity-60'
const PLEIN = `${BOUTON} border-bouton bg-bouton text-surBouton hover:bg-boutonSurvol`
const CONTOUR = `${BOUTON} border-boutonContour bg-blanc hover:bg-fond`
const LISTE = 'min-h-[44px] max-w-full rounded-champ border-2 border-trait bg-blanc px-2 text-base'

export default function CarteIdeesRegie({ carte, nbReponses }: { carte: CarteIdeesSession; nbReponses: number }) {
  const { idees, enCours, erreur, prete, projetee } = carte
  const groupes: GroupeIdees[] = idees.map((i) => ({ titre: i.titre, reponses: i.reponses.map((r) => r.id) }))
  const enregistrer = (g: GroupeIdees[]) => void carte.enregistrer(g.filter((x) => x.reponses.length > 0))

  function deplacer(id: string, vers: number) {
    const g = groupes.map((x) => ({ ...x, reponses: x.reponses.filter((r) => r !== id) }))
    if (vers === g.length) g.push({ titre: 'Nouvelle idée', reponses: [id] })
    else g[vers].reponses.push(id)
    enregistrer(g)
  }
  function reunir(de: number, vers: number) {
    enregistrer(groupes.map((x, i) => (i === vers ? { ...x, reponses: [...x.reponses, ...groupes[de].reponses] } : i === de ? { ...x, reponses: [] } : x)))
  }
  function refaire() {
    if (window.confirm('Refaire le rangement remplace la carte actuelle et tes modifications. Continuer ?')) void carte.ranger()
  }

  return (
    <div className="flex flex-col gap-4">
      {!prete && (
        <p className="text-base">
          Les réponses qui disent la même chose sont regroupées par idée. Elles sont envoyées à Claude sans pseudo, et rien ne s'affiche à l'écran avant ton accord.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {prete ? (
          <>
            <button type="button" className={PLEIN} disabled={enCours} onClick={() => void carte.projeter(!projetee)}>
              {projetee ? 'Revenir aux réponses' : 'Projeter la carte'}
            </button>
            <button type="button" className={CONTOUR} disabled={enCours} onClick={refaire}>
              Refaire le rangement
            </button>
            {!enCours && <span className="text-base font-semibold">{projetee ? "La carte est à l'écran." : 'Relis la carte, puis projette-la.'}</span>}
          </>
        ) : (
          <>
            <button type="button" className={PLEIN} disabled={enCours || !carte.possible} onClick={() => void carte.ranger()}>
              Ranger par idées
            </button>
            {!carte.possible && (
              <span className="text-base font-semibold">
                Il faut au moins {MIN_REPONSES} réponses affichées. Tu en as {nbReponses}.
              </span>
            )}
          </>
        )}
        {enCours && (
          <span role="status" className="text-base font-semibold">
            Claude range {nbReponses} réponses…
          </span>
        )}
      </div>
      {erreur && (
        <p role="alert" className="rounded-champ border-2 border-bouton px-3 py-2 text-base font-semibold">
          {erreur}
        </p>
      )}
      {prete && (
        <ol className="flex flex-col gap-2">
          {idees.map((idee, i) => (
            <li key={i} className="rounded-champ border border-trait p-3">
              <div className="flex items-center gap-3">
                <span className="min-w-[2ch] shrink-0 text-right font-titre text-xl font-extrabold tabular-nums">{idee.reponses.length}</span>
                <ChampTitre
                  titre={idee.titre}
                  numero={i + 1}
                  desactive={enCours}
                  onChanger={(titre) => enregistrer(groupes.map((x, k) => (k === i ? { ...x, titre } : x)))}
                />
              </div>
              <details className="mt-1">
                <summary className="flex min-h-[44px] cursor-pointer items-center text-base font-semibold underline underline-offset-4">
                  Voir et déplacer les réponses<span className="sr-only"> de l'idée {idee.titre}</span>
                </summary>
                <ul className="flex flex-col">
                  {idee.reponses.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-trait py-2">
                      <p className="min-w-0 flex-1 basis-60 text-base [overflow-wrap:anywhere]">{r.texte}</p>
                      <select aria-label={`Déplacer « ${r.texte.slice(0, 60)} » vers une autre idée`} value={i} disabled={enCours} onChange={(e) => deplacer(r.id, Number(e.target.value))} className={LISTE}>
                        {idees.map((x, k) => (
                          <option key={k} value={k}>
                            {x.titre}
                          </option>
                        ))}
                        {idees.length < MAX_IDEES && idee.reponses.length > 1 && <option value={idees.length}>+ Nouvelle idée</option>}
                      </select>
                    </li>
                  ))}
                </ul>
                {idees.length > 1 && (
                  <select aria-label={`Réunir l'idée « ${idee.titre} » avec une autre`} value="" disabled={enCours} onChange={(e) => reunir(i, Number(e.target.value))} className={`${LISTE} mt-1`}>
                    <option value="" disabled>
                      Réunir toute cette idée avec…
                    </option>
                    {idees.map((x, k) =>
                      k === i ? null : (
                        <option key={k} value={k}>
                          {x.titre}
                        </option>
                      ),
                    )}
                  </select>
                )}
              </details>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// Le titre est enregistré quand on quitte le champ (ou avec Entrée) ; vide, il reprend l'ancien.
function ChampTitre({ titre, numero, desactive, onChanger }: { titre: string; numero: number; desactive: boolean; onChanger: (titre: string) => void }) {
  const [texte, setTexte] = useState(titre)
  useEffect(() => setTexte(titre), [titre])
  function valider() {
    const propre = texte.trim()
    if (!propre) setTexte(titre)
    else if (propre !== titre) onChanger(propre)
  }
  return (
    <input
      aria-label={`Titre de l'idée ${numero}`}
      value={texte}
      maxLength={TITRE_MAX}
      disabled={desactive}
      onChange={(e) => setTexte(e.target.value)}
      onBlur={valider}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="min-h-[44px] w-full min-w-0 rounded-champ border-2 border-trait bg-blanc px-3 text-lg font-semibold"
    />
  )
}
