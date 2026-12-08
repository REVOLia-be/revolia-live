// Aperçu en direct d'une charte : une question sur l'écran projeté et sur un téléphone, en miniature.
// Copie réduite des maquettes validées ; elle applique la charte avec HabillageCharte, comme les vrais écrans.
import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import HabillageCharte from '../../HabillageCharte'
import LogoMarque from '../../LogoMarque'
import { useTexte } from '../../../lib/adresse'
import type { ChartesSession } from '../../../lib/charte'
import type { ModeProjection } from '../../../lib/projection'
import './apercu.css'

const CHOIX = [
  'Une idée de titre pour une newsletter',
  'Le contrat signé d’un client, avec ses coordonnées',
  'Un texte de présentation de votre entreprise',
  'Un tableau avec les dates des prochaines formations',
]
const ENONCE = 'Laquelle de ces informations faut-il éviter de coller dans un assistant IA public ?'

// Réduit le texte de la zone jusqu'à ce que tout tienne (même principe que l'écran projeté réel).
function useAjuste(ref: React.RefObject<HTMLElement>, cle: unknown) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let annule = false
    const ajuster = () => {
      if (annule || !el) return
      let e = 1
      el.style.fontSize = ''
      while (el.scrollHeight > el.clientHeight + 1 && e > 0.6) {
        e -= 0.02
        el.style.fontSize = `${e.toFixed(2)}em`
      }
    }
    ajuster()
    void (document.fonts?.ready ?? Promise.resolve()).then(ajuster)
    return () => {
      annule = true
    }
  }, [ref, cle])
}

function EcranProjete({ cle, mode }: { cle: unknown; mode: ModeProjection }) {
  const t = useTexte()
  const zone = useRef<HTMLDivElement>(null)
  useAjuste(zone, cle)
  return (
    <div className="ecran-projete" data-projection={mode}>
      <div className="p-logo">
        <LogoMarque variante={mode === 'clair' ? 'vif' : 'clair'} cadre="projete" className="logo-mini" />
      </div>
      <div className="p-haut">
        <div className="jauge">
          <div className="lib">
            <span>{t('Jauge de la salle', 'Jauge de la salle')}</span>
          </div>
          <div className="barre" role="progressbar" aria-valuenow={62}>
            <div className="rempli" style={{ width: '62%' }} />
          </div>
        </div>
      </div>
      <main className="p-main">
        <div className="zones">
          <div className="zones-contenu">
            <div className="ajuste" ref={zone}>
              <div className="entete-q">
                <div style={{ minWidth: 0 }}>
                  <p className="surtitre">Question 3 sur 8</p>
                  <h1 className="enonce">{ENONCE}</h1>
                  <p className="consigne">{t('Réponds sur ton téléphone', 'Répondez sur votre téléphone')}</p>
                </div>
                <p className="minuteur" role="timer">18</p>
              </div>
              <ul className="choix">
                {CHOIX.map((c, i) => (
                  <li key={c}>
                    <span className="lettre">{'ABCD'[i]}</span>
                    <span className="txt">{c}</span>
                  </li>
                ))}
              </ul>
              <p className="compte">13 / 24 réponses</p>
            </div>
          </div>
          <footer className="pied">
            <div className="rappel">
              <div className="qr-boite">
                <QRCodeSVG value="https://quiz.revolia.be/FORM24" size={96} className="qr" bgColor="#ffffff" fgColor="currentColor" />
              </div>
              <p>
                <span style={{ display: 'block' }}>{t('Rejoins', 'Rejoignez')} : quiz.revolia.be</span>
                <span className="code">FORM24</span>
              </p>
            </div>
            <div className="pied-col">
              <div className="bouton secondaire">Voir les résultats maintenant</div>
              <div className="bouton retour">← Question précédente</div>
            </div>
          </footer>
        </div>
      </main>
    </div>
  )
}

function EcranTelephone() {
  return (
    <div className="tel">
      <div className="t-logo">
        <LogoMarque variante="vif" className="logo-mini" />
      </div>
      <div className="t-haut">
        <div className="t-num">
          <b>
            Question 3 <span>/ 8</span>
          </b>
          <span className="t-chrono" role="timer">18</span>
        </div>
        <div className="t-segs">
          {Array.from({ length: 8 }, (_, i) => (
            <i key={i} className={i < 3 ? 'f' : ''} />
          ))}
        </div>
        <TelSalle />
      </div>
      <main className="t-main">
        <h1 className="t-enonce">{ENONCE}</h1>
        <div className="t-choix">
          {CHOIX.map((c, i) => (
            <button key={c} type="button" tabIndex={-1}>
              <span className="l">{'ABCD'[i]}</span>
              <span style={{ minWidth: 0 }}>{c}</span>
            </button>
          ))}
        </div>
      </main>
    </div>
  )
}

function TelSalle() {
  const t = useTexte()
  return (
    <div className="t-salle">
      <span>{t('La salle', 'La salle')}</span>
      <div className="t-jauge">
        <div style={{ width: '62%' }} />
      </div>
    </div>
  )
}

/** `charte = null` : aperçu aux couleurs REVOLia. `largeurProjete` en pixels (la miniature garde le format 16:9). */
export default function ApercuCharte({
  charte,
  largeurProjete = 560,
  largeurTelephone = 188,
  legendes = true,
  libelleProjete = 'Écran projeté (question)',
  libelleTelephone = 'Téléphone (question)',
}: {
  charte: ChartesSession | null
  largeurProjete?: number
  largeurTelephone?: number
  legendes?: boolean
  libelleProjete?: string
  libelleTelephone?: string
}) {
  const hP = Math.round((largeurProjete * 9) / 16)
  const sP = largeurProjete / 1920
  const hT = Math.round(largeurTelephone * (844 / 390)) + 12
  const sT = (largeurTelephone - 12) / 390
  const [mode, setMode] = useState<ModeProjection>('clair')
  const cle = charte ? JSON.stringify([charte.couleurs, charte.police_titres, charte.police_texte, charte.graisse_titres, charte.adresse]) : 'revolia'
  return (
    <div className="apch flex flex-wrap items-start gap-6 rounded-carte bg-doux p-5">
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-3">
          {legendes && <div className="legende" style={{ marginTop: 0 }}>{libelleProjete}</div>}
          {/* Les deux modes de l'écran projeté : clair (par défaut) et foncé (salle très sombre). */}
          <div role="group" aria-label="Mode de l’écran projeté" className="flex gap-1 text-sm font-semibold">
            {(['clair', 'fonce'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`min-h-[36px] rounded-pilule border-2 border-vertFonce px-3 ${mode === m ? 'bg-vertFonce text-blanc' : 'bg-blanc text-vertFonce'}`}
              >
                {m === 'clair' ? 'Clair' : 'Foncé'}
              </button>
            ))}
          </div>
        </div>
        <div style={{ width: largeurProjete, height: hP }} className="relative shrink-0 overflow-hidden rounded-[10px] border border-trait">
          <div style={{ position: 'absolute', left: 0, top: 0, transform: `scale(${sP})`, transformOrigin: '0 0' }}>
            <HabillageCharte charte={charte} zone="projete" className="cadre-projete mini">
              <EcranProjete cle={cle} mode={mode} />
            </HabillageCharte>
          </div>
        </div>
      </div>
      <div>
        {legendes && <div className="legende" style={{ marginTop: 0, marginBottom: 8 }}>{libelleTelephone}</div>}
        <div
          style={{ width: largeurTelephone, height: hT, borderWidth: 6, borderStyle: 'solid', borderColor: 'var(--couleur-vert-fonce)', borderRadius: 22 }}
          className="relative shrink-0 overflow-hidden bg-blanc"
        >
          <div style={{ position: 'absolute', left: 0, top: 0, transform: `scale(${sT})`, transformOrigin: '0 0' }}>
            <HabillageCharte charte={charte} zone="telephone" className="bloc-tel">
              <EcranTelephone />
            </HabillageCharte>
          </div>
        </div>
      </div>
    </div>
  )
}
