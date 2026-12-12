import { createContext, useContext, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

// Écran projeté en zones fixes : contenu (qui se partage la hauteur) / pied de page fixe.
// Depuis la régie (12/12/2026), l'écran projeté n'a plus AUCUNE commande : le pied ne contient que
// le rappel « Rejoindre » et, si le réseau est coupé, un message clair. Les commandes sont dans la régie.
// Fourni par la page de projection : vrai si le réseau est coupé.
export const ConnexionPerdueContext = createContext(false)

interface Props {
  children: ReactNode
  /** Rappel permanent « Rejoindre » en coin (absent sur l'écran d'attente, qui a déjà le grand QR code). */
  code?: string
}

export default function ZonesEcran({ children, code }: Props) {
  const connexionPerdue = useContext(ConnexionPerdueContext)
  if (!code && !connexionPerdue) {
    return <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-[2vh] overflow-hidden">{children}</div>
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[2vh]">
      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-[2vh] overflow-hidden">{children}</div>
      <footer className={`relative z-10 flex shrink-0 items-end gap-[3vw] text-[0.6em] ${code ? 'justify-between' : 'justify-center'}`}>
        {code && <RappelRejoindre code={code} />}
        <div className="flex max-w-xl flex-col gap-[1vh]">
          {connexionPerdue && (
            <p role="status" className="rounded-carte border-4 border-pTrait bg-pFond px-[1.2vw] py-[1vh] text-[0.8em] font-semibold leading-snug">
              Connexion perdue. On réessaie…
            </p>
          )}
        </div>
      </footer>
    </div>
  )
}

// Petit rappel permanent pour les retardataires : mini QR code + adresse + code.
function RappelRejoindre({ code }: { code: string }) {
  const lien = `${window.location.origin}/rejoindre/${code}`
  return (
    <div className="flex min-w-0 shrink items-center gap-[1.2vw]" style={{ fontSize: 'max(16px, 2.6vh)' }}>
      <div className="aspect-square h-[9vh] shrink-0 rounded-champ border-2 border-pBordCarte bg-blanc p-[0.6vh]">
        <QRCodeSVG value={lien} size={96} bgColor="var(--couleur-blanc)" fgColor="var(--couleur-bleu-violet)" className="h-full w-full" />
      </div>
      <p className="min-w-0 leading-tight">
        <span className="block">Rejoindre : {window.location.host}</span>
        <span className="block font-bold tracking-[0.15em] text-pAccent">{code}</span>
      </p>
    </div>
  )
}
