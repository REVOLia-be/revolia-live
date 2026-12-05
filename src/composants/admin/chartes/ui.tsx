// Petits éléments de la console « Chartes » (toujours aux couleurs REVOLia).
import type { ReactNode } from 'react'

export function Pastilles({ couleurs }: { couleurs: string[] }) {
  return (
    <span className="flex gap-1.5" aria-hidden>
      {couleurs.map((c, i) => (
        <span key={i} className="h-7 w-7 shrink-0 rounded-pilule border-2 border-vertFonce" style={{ background: c }} />
      ))}
    </span>
  )
}

export function Etiquette({ children, plein = false }: { children: ReactNode; plein?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-pilule border-[1.5px] px-2.5 py-0.5 text-sm font-bold ${
        plein ? 'border-vert bg-vert text-blanc' : 'border-vertFonce'
      }`}
    >
      {children}
    </span>
  )
}

export function Section({ num, titre, children }: { num: number; titre: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 border-t border-vertClair/60 pt-6">
      <h3 className="flex items-center gap-3 text-xl">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-pilule bg-vert text-base font-bold text-blanc font-texte">{num}</span>
        {titre}
      </h3>
      {children}
    </div>
  )
}

export function Radio({ actif, onChoisir, children, nom }: { actif: boolean; onChoisir: () => void; children: ReactNode; nom?: string }) {
  return (
    <div
      role="radio"
      aria-checked={actif}
      aria-label={nom}
      tabIndex={0}
      onClick={onChoisir}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onChoisir()
        }
      }}
      className="flex min-h-[44px] cursor-pointer items-start gap-3 text-base font-semibold"
    >
      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-pilule border-2 border-vert">
        {actif && <span className="h-3 w-3 rounded-pilule bg-vert" />}
      </span>
      <div className="flex-1">{children}</div>
    </div>
  )
}

export function Coche({ actif, onChange, children, centre = false }: { actif: boolean; onChange: (v: boolean) => void; children: ReactNode; centre?: boolean }) {
  return (
    <div
      role="checkbox"
      aria-checked={actif}
      tabIndex={0}
      onClick={() => onChange(!actif)}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onChange(!actif)
        }
      }}
      className={`flex min-h-[44px] cursor-pointer gap-3 text-base font-semibold ${centre ? 'items-center' : 'items-start'}`}
    >
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-[2.5px] border-vert text-blanc ${actif ? 'bg-vert' : 'bg-blanc'}`}>
        {actif && <IconeCoche />}
      </span>
      <div>{children}</div>
    </div>
  )
}

export function IconeCoche({ taille = 18 }: { taille?: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

export const CHAMP = 'w-full rounded-champ border-2 border-vert bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-discret'

export function Deroulant({
  valeur,
  onChange,
  options,
  etiquette,
  style,
}: {
  valeur: string
  onChange: (v: string) => void
  options: { valeur: string; libelle: string }[]
  etiquette: string
  style?: React.CSSProperties
}) {
  return (
    <div className="relative">
      <select
        aria-label={etiquette}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        style={style}
        className="min-h-[56px] w-full appearance-none rounded-champ border-2 border-vert bg-blanc px-4 pr-12 text-lg text-vertFonce"
      >
        {options.map((o) => (
          <option key={o.valeur} value={o.valeur}>
            {o.libelle}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 9l6 6 6-6" />
      </svg>
    </div>
  )
}

export const BOUTON_TEXTE = 'min-h-[44px] px-4 text-base font-semibold text-vertFonce underline disabled:opacity-60'
