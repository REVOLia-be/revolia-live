import { GUIDE, type PageGuide } from '../lib/guide'

// Lien discret vers la page du guide qui explique l'écran affiché. Nouvel onglet : le travail en cours reste ouvert.
// Réservé à l'espace formateur : jamais sur la projection ni sur le téléphone des participants.
export default function LienAide({ page, sujet, className = '' }: { page: PageGuide; sujet: string; className?: string }) {
  if (!GUIDE[page]) return null
  return (
    <a
      href={GUIDE[page]}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Aide : ${sujet} (nouvel onglet)`}
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 text-base font-semibold text-gris underline-offset-4 hover:text-vertFonce hover:underline ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9.5" />
        <path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.8.4-1.3 1-1.3 1.9M12 17h.01" />
      </svg>
      Aide
    </a>
  )
}
