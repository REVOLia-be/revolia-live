import type { ReactNode } from 'react'
import { morceauxDate } from '../../lib/suiviVues'

// Petits éléments communs aux deux tableaux de bord du suivi (page de l'organisme et console).

export const BOUTON =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-champ bg-bouton px-5 text-base font-semibold text-surBouton transition-colors hover:bg-boutonSurvol disabled:cursor-not-allowed disabled:bg-filet disabled:text-gris'
export const BOUTON_LEGER =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-champ border border-trait bg-blanc px-4 text-base font-semibold text-vertFonce transition-colors hover:border-vert hover:text-vert disabled:cursor-not-allowed disabled:text-gris'
export const LIEN = 'min-h-[44px] text-base font-semibold text-vert underline underline-offset-4 disabled:opacity-60'

export function BlocDate({ iso, attenue = false }: { iso: string | null; attenue?: boolean }) {
  const d = iso ? morceauxDate(iso) : null
  return (
    <span
      aria-hidden
      className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-champ leading-none ${attenue ? 'bg-neutre text-gris' : 'bg-selectionDoux text-vertFonce'}`}
    >
      <span className="font-titre text-xl">{d?.jour ?? '?'}</span>
      <span className="mt-0.5 text-xs font-semibold">{d?.mois ?? 'date'}</span>
    </span>
  )
}

// Compteur cliquable : le chiffre ouvre la liste correspondante.
export function Compteur({
  valeur,
  libelle,
  detail,
  actif = false,
  attention = false,
  enLigne = false,
  onClick,
}: {
  /** null : pas encore lu (ou lecture impossible), jamais affiché comme un zéro. */
  valeur: number | null
  libelle: string
  detail?: string
  actif?: boolean
  attention?: boolean
  /** Sur ordinateur, chiffre et libellé côte à côte (compteurs empilés). */
  enLigne?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={actif}
      className={`flex min-w-0 flex-col items-start rounded-carte border bg-blanc p-3 text-left transition-colors hover:border-vert sm:p-4 ${enLigne ? 'lg:grid lg:grid-cols-[4rem_minmax(0,1fr)] lg:items-center lg:content-center lg:px-5 lg:py-3' : ''} ${actif ? 'border-vert ring-1 ring-vert' : 'border-trait'}`}
    >
      <span className="flex items-center gap-2 font-titre text-3xl tabular-nums leading-none">
        {valeur ?? '—'}
        {attention && (valeur ?? 0) > 0 && <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full bg-soleil ring-1 ring-encre" />}
      </span>
      <span className={`mt-1.5 ${enLigne ? 'lg:mt-0' : ''}`}>
        <span className="block text-sm font-semibold leading-tight sm:text-base">{libelle}</span>
        {detail && <span className="mt-0.5 hidden text-sm text-gris sm:block">{detail}</span>}
      </span>
    </button>
  )
}

// Choix exclusif, toujours visible (vues, filtres).
export function Choix<T extends string>({
  libelle,
  options,
  valeur,
  onChange,
}: {
  libelle: string
  options: { cle: T; libelle: string; nombre?: number }[]
  valeur: T
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={libelle} className="flex w-fit max-w-full shrink-0 self-start overflow-x-auto rounded-champ bg-blanc p-1 ring-1 ring-inset ring-trait">
      {options.map((o) => (
        <button
          key={o.cle}
          type="button"
          aria-pressed={valeur === o.cle}
          onClick={() => onChange(o.cle)}
          className={`min-h-[40px] whitespace-nowrap rounded-champ px-2.5 text-sm font-semibold transition-colors sm:px-4 ${valeur === o.cle ? 'bg-selectionDoux text-vertFonce' : 'text-gris hover:text-vertFonce'}`}
        >
          {o.libelle}
          {o.nombre !== undefined && <span className="ml-1.5 tabular-nums text-gris">{o.nombre}</span>}
        </button>
      ))}
    </div>
  )
}

export function Recherche({ valeur, onChange, exemple }: { valeur: string; onChange: (v: string) => void; exemple: string }) {
  return (
    <input
      type="search"
      aria-label="Rechercher"
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
      placeholder={exemple}
      className="min-h-[48px] w-full min-w-0 rounded-champ border border-trait bg-blanc px-4 text-base text-vertFonce placeholder:text-gris sm:w-auto sm:flex-1"
    />
  )
}

export function Lignes({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-trait rounded-champ border border-trait text-base">{children}</dl>
}
export function Ligne({ terme, children }: { terme: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3 px-4 py-2.5">
      <dt className="text-gris">{terme}</dt>
      <dd className="font-semibold [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

export function Avis({ children, erreur = false }: { children: ReactNode; erreur?: boolean }) {
  return (
    <p role={erreur ? 'alert' : 'status'} className={`rounded-champ px-4 py-3 text-base font-semibold ${erreur ? 'border-2 border-soleil bg-blanc' : 'bg-selectionDoux'}`}>
      {children}
    </p>
  )
}
