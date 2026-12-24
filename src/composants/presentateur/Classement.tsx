import { useEffect, useState } from 'react'
import { Etincelle, mouvementReduit } from './elementsCelebration'
import { PseudoProjete } from './BoutonMasquer'
import { formaterScore, type LigneClassement } from '../../lib/session'

// Briques du mode compétition sur l'écran projeté : top 5 animé et podium.
// Jamais plus de 5 places : la base n'envoie ni la liste complète ni les derniers.

/** Nombre qui monte de 0 à `valeur` (valeur finale directe si les animations sont réduites). */
function Compteur({ valeur, delaiMs, dureeMs = 1100 }: { valeur: number; delaiMs: number; dureeMs?: number }) {
  const [affiche, setAffiche] = useState(mouvementReduit() ? valeur : 0)
  useEffect(() => {
    if (mouvementReduit()) {
      setAffiche(valeur)
      return
    }
    let image = 0
    const minuteur = window.setTimeout(() => {
      const debut = performance.now()
      const pas = (t: number) => {
        const x = Math.min(1, (t - debut) / dureeMs)
        setAffiche(Math.round(valeur * (1 - Math.pow(1 - x, 3))))
        if (x < 1) image = requestAnimationFrame(pas)
      }
      image = requestAnimationFrame(pas)
    }, delaiMs)
    return () => {
      window.clearTimeout(minuteur)
      cancelAnimationFrame(image)
    }
  }, [valeur, delaiMs, dureeMs])
  return <span className="tabular-nums">{formaterScore(affiche)}</span>
}

/** Top 5 en cartes avec barre de score. Les places arrivent de la 5e à la 1re : la 1re clôt le suspense. */
export function TopClassement({ top }: { top: LigneClassement[] }) {
  const places = top.slice(0, 5)
  const maximum = Math.max(1, ...places.map((l) => l.score))
  const [barres, setBarres] = useState(false)
  useEffect(() => {
    const m = window.setTimeout(() => setBarres(true), 150)
    return () => window.clearTimeout(m)
  }, [])
  const n = places.length
  return (
    <ol className="flex min-h-0 flex-1 flex-col justify-center gap-[1vh] text-[0.66em]">
      {places.map((l, i) => {
        const premiere = l.rang === 1
        const delai = (n - 1 - i) * 450 // la dernière place apparaît d'abord
        return (
          <li
            key={`${l.rang}-${l.pseudo}`}
            className={`entree-classement relative flex shrink-0 items-center gap-[1.6vw] overflow-hidden rounded-carte px-[1.6vw] ${
              premiere ? 'eclat-premiere border-2 border-pBordCarte bg-pCarte py-[1.2vh] text-pSurCarte' : 'border-2 border-pVoileTrait bg-pVoile py-[0.8vh]'
            }`}
            style={{ animationDelay: `${delai}ms`,  }}
          >
            <span
              className={`flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center rounded-pilule font-titre ${
                premiere ? 'bg-vertFonce text-blanc' : 'bg-pPastille text-pSurPastille'
              }`}
            >
              {l.rang}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`flex items-center gap-[0.8vw] leading-tight ${premiere ? 'text-[1em] font-bold' : 'text-[0.8em] font-semibold'}`}>
                <PseudoProjete pseudo={l.pseudo} />
                {premiere && <Etincelle className="h-[0.8em] w-[0.8em] shrink-0 text-principale" />}
              </p>
              <div className={`mt-[0.6vh] h-[0.35em] overflow-hidden rounded-pilule ${premiere ? 'bg-doux' : 'bg-pVoileTrait'}`}>
                <div
                  className={`h-full rounded-pilule transition-[width] duration-1000 ease-out ${premiere ? 'bg-principale' : 'bg-pJauge'}`}
                  style={{ width: barres ? `${(l.score / maximum) * 100}%` : '0%', transitionDelay: `${delai + 300}ms` }}
                />
              </div>
            </div>
            <span className={`shrink-0 text-right font-titre ${premiere ? 'text-[1.1em]' : 'text-[0.9em]'}`}>
              <Compteur valeur={l.score} delaiMs={delai + 300} />
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/** Podium du bilan : 3 marches (2e, 1re, 3e) puis 4e et 5e en dessous. */
export function Podium({ podium }: { podium: LigneClassement[] }) {
  const trois = podium.slice(0, 3)
  const suite = podium.slice(3, 5)
  const ordre = [trois[1], trois[0], trois[2]] // 2e, 1re, 3e
  const hauteurs = ['h-[18vh]', 'h-[26vh]', 'h-[13vh]']
  const delais = [700, 1400, 0]
  return (
    <div className="flex h-full min-h-0 flex-col gap-[2vh]">
      <p className="shrink-0 font-semibold text-pAccent">Le podium</p>
      <div className="flex min-h-0 flex-1 items-end justify-center gap-[1.5vw]">
        {ordre.map((l, i) =>
          l ? (
            <div key={`${l.rang}-${l.pseudo}`} className="flex w-[26%] flex-col items-center">
              <div className="entree-classement mb-[1vh] flex max-w-full flex-col items-center text-center" style={{ animationDelay: `${delais[i] + 500}ms` }}>
                {l.rang === 1 && <Etincelle className="mb-[0.4vh] h-[0.9em] w-[0.9em] text-pAccent" />}
                <PseudoProjete pseudo={l.pseudo} className={`font-bold ${l.rang === 1 ? 'text-[1.05em]' : 'text-[0.8em]'}`} />
                <span className="font-titre text-[0.8em] text-pAccent">
                  <Compteur valeur={l.score} delaiMs={delais[i] + 500} />
                </span>
              </div>
              <div
                className={`montee-marche flex w-full items-start justify-center rounded-t-carte pt-[1vh] font-titre text-[1.4em] ${hauteurs[i]} ${
                  l.rang === 1 ? 'border-2 border-b-0 border-pBordCarte bg-pCarte text-pSurCarte' : 'border-2 border-b-0 border-pVoileTrait bg-pVoile'
                }`}
                style={{ animationDelay: `${delais[i]}ms` }}
              >
                {l.rang}
              </div>
            </div>
          ) : (
            <div key={i} className="w-[26%]" />
          ),
        )}
      </div>
      {suite.length > 0 && (
        <ul className="grid shrink-0 grid-cols-2 gap-[1.5vw]">
          {suite.map((l) => (
            <li key={`${l.rang}-${l.pseudo}`} className="entree-classement flex items-center gap-[1vw] rounded-carte border-2 border-pVoileTrait bg-pVoile px-[1.2vw] py-[1vh]" style={{ animationDelay: '1900ms' }}>
              <span className="flex h-[1.4em] w-[1.4em] shrink-0 items-center justify-center rounded-pilule bg-pPastille text-[0.7em] font-bold text-pSurPastille">{l.rang}</span>
              <span className="min-w-0 flex-1 text-[0.7em] font-semibold">
                <PseudoProjete pseudo={l.pseudo} />
              </span>
              <span className="shrink-0 font-titre text-[0.7em] text-pAccent">{formaterScore(l.score)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
