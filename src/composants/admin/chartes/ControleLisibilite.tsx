// Contrôle de lisibilité en direct : ratios WCAG, alerte claire et suggestion de teinte à appliquer d'un clic.
import {
  controlesLisibilite,
  estHex,
  formaterRatio,
  luminance,
  contraste,
  suggererTeinte,
  type CleCouleur,
  type CouleursCharte,
} from '../../../lib/charte'
import { controlesProjectionClaire } from '../../../lib/projection'
import { IconeCoche } from './ui'

const IconeAttention = ({ t = 20 }: { t?: number }) => (
  <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.4h.01" />
  </svg>
)
const IconeInfo = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden>
    <path d="M12 11v6M12 7.5h.01" />
  </svg>
)

export default function ControleLisibilite({
  couleurs,
  onAppliquer,
}: {
  couleurs: CouleursCharte
  onAppliquer: (champ: CleCouleur, valeur: string) => void
}) {
  if (![couleurs.principale, couleurs.foncee, couleurs.accent, couleurs.fond].every(estHex)) {
    return <p className="text-base">Écris les quatre couleurs sous la forme #00824D pour voir le contrôle de lisibilité.</p>
  }
  const liste = controlesLisibilite(couleurs)
  const virgule = (n: number) => String(n).replace('.', ',')
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {liste.map((k) => {
          const etat = k.bon
            ? k.info
              ? 'Se distingue bien du fond : la couleur principale est utilisée.'
              : 'Lisible'
            : k.info
              ? 'Adaptation automatique : sur l’écran projeté, la bonne réponse, les barres et les boutons du formateur passent en couleur d’accent.'
              : 'À corriger'
          const mal = !k.bon && !k.info
          return (
            <div
              key={k.id}
              className={`grid grid-cols-[36px_1fr_auto] items-center gap-3 rounded-champ px-3.5 py-2.5 ${
                mal ? 'border-2 border-l-8 border-vertFonce' : 'border-[1.5px] border-trait'
              }`}
            >
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-pilule ${
                  k.bon ? 'bg-vert text-blanc' : k.info ? 'border-2 border-vert bg-blanc text-vert' : 'bg-vertFonce text-blanc'
                }`}
              >
                {k.bon ? <IconeCoche /> : k.info ? <IconeInfo /> : <IconeAttention />}
              </span>
              <div>
                <div className="text-base font-semibold leading-snug">{k.titre}</div>
                <div className="text-sm">{k.detail}</div>
                <div className="text-sm font-bold">{etat}</div>
              </div>
              <div className="text-right text-sm">
                <b className="block text-xl tabular-nums leading-6">{formaterRatio(k.ratio)} : 1</b>
                minimum {virgule(k.min)} : 1
              </div>
            </div>
          )
        })}
      </div>
      {liste
        .filter((k) => !k.bon && !k.info)
        .map((k) => {
          const s = suggererTeinte(k.fg, k.bg, k.min, k.qui)
          const actuelle = couleurs[k.champ]
          return (
            <div key={k.id} role="alert" className="flex gap-4 rounded-champ border-2 border-l-8 border-vertFonce bg-blanc px-5 py-4">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pilule bg-vertFonce text-blanc">
                <IconeAttention t={24} />
              </span>
              <div className="flex-1">
                <h4 className="mb-1 font-titre text-xl leading-7">Attention : {k.probleme}.</h4>
                <p className="text-base">
                  La couleur {actuelle.toUpperCase()} donne un contraste de {formaterRatio(k.ratio)} : 1 ; il en faut au moins {String(k.min).replace('.', ',')} : 1 pour qu’un texte se lise bien. {k.consequence}
                </p>
                {s && (
                  <div className="mt-3 flex flex-wrap items-center gap-3.5 rounded-xl bg-doux px-3.5 py-3">
                    <span className="h-9 w-9 shrink-0 rounded-pilule border-2 border-vertFonce" style={{ background: s }} aria-hidden />
                    <span className="min-w-[200px] flex-1 font-semibold">
                      Suggestion : un ton un peu plus {luminance(s) < luminance(actuelle) ? 'foncé' : 'clair'}, <b>{s}</b>, donne{' '}
                      {formaterRatio(k.qui === 'bg' ? contraste(k.fg, s) : contraste(s, k.bg))} : 1.
                    </span>
                    <button
                      type="button"
                      onClick={() => onAppliquer(k.champ, s)}
                      className="min-h-[44px] rounded-pilule border-2 border-vert bg-blanc px-4 text-base font-semibold text-vert hover:bg-vert hover:text-blanc"
                    >
                      Utiliser {s}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      <ProjectionClaire couleurs={couleurs} />
    </div>
  )
}

// Écran projeté en mode clair (par défaut) : les couleurs sont calculées à partir de la charte pour tenir 7:1 (src/lib/projection.ts).
// Rien à corriger : on montre seulement le résultat, pour rassurer.
function ProjectionClaire({ couleurs }: { couleurs: CouleursCharte }) {
  const liste = controlesProjectionClaire(couleurs)
  if (liste.length === 0) return null
  return (
    <div className="rounded-champ border-[1.5px] border-trait px-3.5 py-2.5">
      <div className="text-base font-semibold leading-snug">Écran projeté en mode clair (par défaut)</div>
      <p className="mb-2 text-sm">Fond très clair à la couleur de la charte. Les couleurs du texte sont ajustées automatiquement pour rester lisibles sur n’importe quel projecteur.</p>
      <ul className="flex flex-col gap-1 text-sm">
        {liste.map((k) => (
          <li key={k.libelle} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span className="h-5 w-5 shrink-0 rounded-pilule border border-trait" style={{ background: k.fg }} aria-hidden />
              {k.libelle}
            </span>
            <b className="tabular-nums">
              {formaterRatio(k.ratio)} : 1 {k.bon ? '✓' : `(minimum ${String(k.min).replace('.', ',')} : 1)`}
            </b>
          </li>
        ))}
      </ul>
    </div>
  )
}
