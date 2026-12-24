import { useEffect, type ReactNode } from 'react'
import LogoMarque from '../LogoMarque'

// Cadre commun aux pages simples du suivi (connexion, inscription, « Mes formations ») : en-tête vert, vouvoiement.

export function useNePasIndexer() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    const ref = document.createElement('meta')
    ref.name = 'referrer'
    ref.content = 'no-referrer'
    document.head.append(meta, ref)
    return () => {
      meta.remove()
      ref.remove()
    }
  }, [])
}

/** Jeton reçu par email, placé après « # » : il quitte aussitôt la barre d'adresse (historique, partage d'écran). */
export function jetonDeLAdresse(): string {
  try {
    return decodeURIComponent(window.location.hash.replace(/^#/, ''))
  } catch {
    return ''
  }
}
export function useJetonHorsAdresse() {
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
  }, [])
}

export function Cadre({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="habillage-suivi flex min-h-dvh flex-col bg-fond text-encre">
      <header className="bg-vert text-blanc">
        <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-x-4 px-5 py-5">
          <LogoMarque variante="clair" className="h-8" />
          {actions}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-8 sm:py-10">{children}</main>
    </div>
  )
}

export function Attente() {
  return (
    <div className="habillage-suivi flex min-h-dvh items-center justify-center bg-fond text-encre">
      <p className="text-lg">Un instant…</p>
    </div>
  )
}
