import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import LogoMarque from './LogoMarque'
import { usePlaceAccueil } from '../lib/accueil'
import { GUIDE } from '../lib/guide'
import { supabase } from '../lib/supabase'

// Mise en page commune de l'espace formateur : navigation persistante (barre latérale encre sur ordinateur,
// menu repliable en haut sur téléphone) + zone de travail claire.
// Les liens visibles dépendent des droits existants (Administration seulement pour un admin).

export type RubriqueFormateur = 'accueil' | 'quiz' | 'sessions' | 'planning' | 'utilisation' | 'connexions' | 'preferences' | 'suivi' | 'admin'

interface Lien {
  cle: RubriqueFormateur
  libelle: string
  vers: string
}

// Premiers pas : en tête du menu tant que le parcours est en cours, en bas ensuite, absent si la personne l'a masqué.
const ACCUEIL: Lien = { cle: 'accueil', libelle: 'Bien démarrer', vers: '/formateur/bien-demarrer' }
const PRINCIPAUX: Lien[] = [
  { cle: 'quiz', libelle: 'Mes quiz', vers: '/formateur' },
  { cle: 'sessions', libelle: 'Sessions', vers: '/formateur/sessions' },
  { cle: 'planning', libelle: 'Mon planning', vers: '/formateur/planning' },
]
const SECONDAIRES: Lien[] = [
  { cle: 'utilisation', libelle: 'Utilisation', vers: '/formateur/utilisation' },
  { cle: 'connexions', libelle: 'Applications connectées', vers: '/formateur/connexions' },
  { cle: 'preferences', libelle: 'Préférences', vers: '/formateur/preferences' },
]

export default function EspaceFormateur({
  rubrique,
  estAdmin,
  children,
  /** Demande l'accord avant de se déconnecter s'il reste des modifications (les liens sont retenus par useGardeSortie). */
  avantDeconnexion,
  pleineLargeur = false,
}: {
  rubrique: RubriqueFormateur
  estAdmin: boolean
  children: ReactNode
  avantDeconnexion?: () => boolean
  pleineLargeur?: boolean
}) {
  const [menuOuvert, setMenuOuvert] = useState(false)
  const boutonMenu = useRef<HTMLButtonElement>(null)
  const { pathname } = useLocation()

  // Le menu du téléphone se referme quand on change de page.
  useEffect(() => setMenuOuvert(false), [pathname])

  const liens = (
    <Navigation rubrique={rubrique} estAdmin={estAdmin} avantDeconnexion={avantDeconnexion} />
  )

  return (
    <div className="min-h-dvh bg-brume lg:flex">
      {/* Ordinateur : barre latérale fixe. */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:gap-8 lg:bg-encre lg:px-4 lg:py-6">
        <Link to="/formateur" className="px-3" aria-label="REVOLia, Mes quiz">
          <LogoMarque variante="clair" cadre="telephone" className="h-7" />
        </Link>
        {liens}
      </aside>

      {/* Téléphone et petite largeur : bandeau + menu. */}
      <header className="sticky top-0 z-30 border-b border-surfaceSombre bg-encre px-4 py-2 lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <Link to="/formateur" aria-label="REVOLia, Mes quiz">
            <LogoMarque variante="clair" cadre="telephone" className="h-6" />
          </Link>
          <button
            ref={boutonMenu}
            type="button"
            aria-expanded={menuOuvert}
            aria-controls="menu-formateur"
            onClick={() => setMenuOuvert((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setMenuOuvert(false)
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-champ px-3 font-semibold text-blanc hover:bg-surfaceSombre"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
              {menuOuvert ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
            Menu
          </button>
        </div>
        {menuOuvert && (
          <div
            id="menu-formateur"
            className="pb-3 pt-2"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setMenuOuvert(false)
                boutonMenu.current?.focus()
              }
            }}
          >
            {liens}
          </div>
        )}
      </header>

      <div className={`min-w-0 flex-1 ${pleineLargeur ? '' : 'px-4 py-6 sm:px-8 lg:py-8'}`}>{children}</div>
    </div>
  )
}

function Navigation({
  rubrique,
  estAdmin,
  avantDeconnexion,
}: {
  rubrique: RubriqueFormateur
  estAdmin: boolean
  avantDeconnexion?: () => boolean
}) {
  const navigate = useNavigate()
  // « Suivi clients » : la deuxième porte d'entrée, à côté des quiz (administration seulement).
  const place = usePlaceAccueil()
  const principaux: Lien[] = [...(place === 'tete' ? [ACCUEIL] : []), ...PRINCIPAUX, ...(estAdmin ? [{ cle: 'suivi' as const, libelle: 'Suivi clients', vers: '/admin/suivi' }] : [])]
  const secondaires: Lien[] = [...SECONDAIRES, ...(place === 'bas' ? [ACCUEIL] : []), ...(estAdmin ? [{ cle: 'admin' as const, libelle: 'Administration', vers: '/admin' }] : [])]

  async function sortir() {
    if (avantDeconnexion && !avantDeconnexion()) return
    await supabase.auth.signOut()
    navigate('/formateur/connexion')
  }

  const lien = (l: Lien) => {
    const actif = l.cle === rubrique
    return (
      <li key={l.cle}>
        <Link
          to={l.vers}
          aria-current={actif ? 'page' : undefined}
          className={`flex min-h-[44px] items-center rounded-champ px-3 text-base font-semibold transition-colors ${
            actif ? 'bg-lilas text-encre' : 'text-blanc hover:bg-surfaceSombre'
          }`}
        >
          {l.libelle}
        </Link>
      </li>
    )
  }

  return (
    <nav aria-label="Espace formateur" className="flex flex-1 flex-col gap-4">
      <ul className="flex flex-col gap-1">{principaux.map(lien)}</ul>
      <ul className="flex flex-col gap-1 border-t border-surfaceSombre pt-4">
        {secondaires.map(lien)}
        {GUIDE.sommaire && (
          <li>
            <a
              href={GUIDE.sommaire}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Guide (nouvel onglet)"
              className="flex min-h-[44px] items-center rounded-champ px-3 text-base font-semibold text-blanc transition-colors hover:bg-surfaceSombre"
            >
              Guide
            </a>
          </li>
        )}
      </ul>
      <button
        type="button"
        onClick={() => void sortir()}
        className="mt-auto flex min-h-[44px] items-center rounded-champ px-3 text-left text-base text-grisSombre hover:bg-surfaceSombre hover:text-blanc"
      >
        Me déconnecter
      </button>
    </nav>
  )
}
