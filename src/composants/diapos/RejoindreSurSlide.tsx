import { QRCodeSVG } from 'qrcode.react'
import { useTexte } from '../../lib/adresse'

// Pour les retardataires : le code dans un coin de la slide. Un clic (ou la touche Q) montre un grand QR code ; un autre le referme.

const CLE = 'revolia-live:code-sur-slides'
export function lireCodeVisible(): boolean {
  try {
    return window.localStorage.getItem(CLE) !== 'non'
  } catch {
    return true
  }
}
export function memoriserCodeVisible(visible: boolean) {
  try {
    window.localStorage.setItem(CLE, visible ? 'oui' : 'non')
  } catch {
    /* navigation privée : le choix vaut pour cette fois */
  }
}

export function PetitCode({ code, onOuvrir }: { code: string; onOuvrir: () => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        e.currentTarget.blur() // la télécommande reprend la main
        onOuvrir()
      }}
      aria-label={`Montrer le grand QR code (code ${code.split('').join(' ')})`}
      className="absolute bottom-[1.6vh] left-[1vw] z-10 flex items-center gap-[0.6em] rounded-[0.6em] bg-pPastille px-[0.7em] py-[0.35em] leading-none text-pSurPastille opacity-90 hover:opacity-100"
      style={{ fontSize: 'max(11px, 1.7vh)' }}
    >
      <span className="font-semibold">{window.location.host}</span>
      <span className="font-titre !font-extrabold tracking-[0.12em]">{code}</span>
    </button>
  )
}

export function GrandQr({ code, onFermer }: { code: string; onFermer: () => void }) {
  const t = useTexte()
  return (
    <div data-grand-qr onClick={onFermer} className="absolute inset-0 z-20 flex cursor-pointer flex-col items-center justify-center gap-[3vh] bg-pFond text-pTexte">
      <div className="aspect-square h-[62vh] rounded-carte bg-blanc p-[2.5vh]">
        <QRCodeSVG value={`${window.location.origin}/rejoindre/${code}`} size={320} bgColor="var(--couleur-blanc)" fgColor="var(--couleur-bleu-violet)" className="h-full w-full" />
      </div>
      <p className="text-center font-semibold" style={{ fontSize: '4vh' }}>
        {t('Scanne le QR code, ou va sur', 'Scannez le QR code, ou allez sur')} <span className="text-pAccent">{window.location.host}</span> {t('et tape le code', 'et tapez le code')}
      </p>
      <p className="font-titre !font-black leading-none tracking-[0.15em] text-pAccent" style={{ fontSize: '9vh' }}>
        {code}
      </p>
    </div>
  )
}
