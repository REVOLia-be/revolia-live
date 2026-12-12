import type { ReactNode } from 'react'
import LogosEnTete from './LogosEnTete'
import Mascotte, { type EtatMascotte } from './Mascotte'

// Bandeau d'accueil du téléphone (rejoindre, salle d'attente) : bande encre au bord arrondi en bas,
// une forme lilas simple derrière la mascotte, le logo et un titre court en blanc.
// Sous une charte partenaire : la bande prend le fond foncé de la charte, la forme son accent, et la mascotte
// n'apparaît pas (le composant Mascotte ne rend rien sous une charte). Le texte blanc sur ce fond est contrôlé
// dans la console des chartes. La forme décorative ne passe jamais sous le texte (elle reste à droite).
export default function BandeauParticipant({
  surtitre,
  titre,
  mascotte,
}: {
  surtitre?: ReactNode
  titre: ReactNode
  mascotte?: EtatMascotte
}) {
  return (
    <header className="relative overflow-hidden bg-bleuViolet text-blanc">
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-pilule bg-vertClair ${mascotte ? '-right-12 -top-14 h-48 w-48' : '-right-14 -top-20 h-36 w-36'}`}
      />
      <div className="relative mx-auto flex w-full max-w-md items-end gap-2 px-5 pb-9 pt-5">
        {/* Le texte s'arrête avant la forme lilas (jamais de texte blanc posé dessus). */}
        <div className={`min-w-0 flex-1 ${mascotte ? 'pr-[7.5rem]' : 'pr-16'}`}>
          <LogosEnTete variante="clair" className="h-6" />
          {surtitre && <p className="surtitre mt-5 text-vertClair [overflow-wrap:anywhere]">{surtitre}</p>}
          <h1 className={`${surtitre ? 'mt-1' : 'mt-5'} ${typeof titre === 'string' && titre.length > 22 ? 'text-[28px]' : 'text-[34px]'} leading-[1.05] [overflow-wrap:break-word]`}>{titre}</h1>
        </div>
        {mascotte && <Mascotte etat={mascotte} taille={112} anime className="absolute right-3 top-6" />}
      </div>
      {/* Bord arrondi : la surface claire du formulaire « mord » doucement sur la bande. */}
      <svg aria-hidden="true" viewBox="0 0 400 32" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 block h-7 w-full text-blanc">
        <path d="M0 32 L0 22 C 120 2, 260 0, 400 18 L400 32 Z" fill="currentColor" />
      </svg>
    </header>
  )
}
