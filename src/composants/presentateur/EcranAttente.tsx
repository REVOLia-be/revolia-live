import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import Mascotte from '../Mascotte'
import ZonesEcran from './ZonesEcran'
import ContenuAjuste from './ContenuAjuste'
import { Prenoms, useConstellation } from './Constellation'
import { useMasquage } from '../../lib/masquage'
import type { EtatSession, ParticipantListe } from '../../lib/session'
import { useTexte } from '../../lib/adresse'
import { couleurPersonnelle } from '../../lib/constellation'
import { sons } from '../../lib/sons'
import { useScene } from '../scene/Scene'
import { PERSONNELLE } from '../scene/moteurScene'

interface Props {
  etat: EtatSession
  participants: ParticipantListe[]
}

// Écran d'attente en zones fixes : en-tête / zone principale (2 colonnes) / pied de page.
// Aucune commande ici : « Première question » est dans la régie.
export default function EcranAttente({ etat, participants: tous }: Props) {
  // Un pseudo masqué quitte la liste ; la personne reste dans la salle et compte toujours dans le nombre affiché.
  const { pseudoMasque } = useMasquage()
  const participants = useMemo(() => tous.filter((p) => !pseudoMasque(p.pseudo)), [tous, pseudoMasque])
  const t = useTexte()
  const lien = `${window.location.origin}/rejoindre/${etat.code}`
  const n = etat.nb_participants
  const total = Math.max(n - (tous.length - participants.length), participants.length)

  return (
    <ZonesEcran>
     <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-[2vh]">
      {/* En-tête : titre du quiz */}
      <header className="flex min-w-0 items-start justify-between gap-[2vw]">
       <div className="min-w-0 flex-1">
        {/* Titre long : la police se réduit pour que tout le titre reste visible (jamais coupé). */}
        <p className="font-titre text-[0.42em] !font-extrabold uppercase tracking-[0.1em] text-pAccent">{t('Rejoins la session', 'Rejoignez la session')}</p>
        <ContenuAjuste cle={`titre-${etat.titre}`} plancherEm={0.85} className="max-h-[20vh]">
          {() => <h1 data-texte-principal className="text-[1.15em] !font-black leading-[1.02] [overflow-wrap:anywhere]">{etat.titre}</h1>}
        </ContenuAjuste>
        {etat.competition && <p className="mt-[0.6vh] text-[0.5em] font-semibold text-pAccent">Session avec points : les premiers pseudos seront affichés.</p>}
       </div>
       <Mascotte etat="bienvenue" taille="13vh" anime className="shrink-0" />
      </header>

      {/* Zone principale : le QR code à gauche, la salle à droite */}
      <div className="grid min-h-0 grid-cols-[2fr_3fr] gap-[3vw]">
        <section className="flex min-h-0 min-w-0 flex-col items-center justify-center gap-[1.5vh]">
          <div className="flex min-h-0 w-full flex-1 items-center justify-center">
            <div className="aspect-square h-full max-w-full rounded-carte bg-blanc p-[1.8vh]">
              <QRCodeSVG value={lien} size={320} bgColor="var(--couleur-blanc)" fgColor="var(--couleur-bleu-violet)" className="h-full w-full" />
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-[0.8vh] text-center">
            <p className="text-[0.45em] font-semibold leading-tight">
              {t('Scanne le QR code, ou va sur', 'Scannez le QR code, ou allez sur')}{' '}
              <span className="text-pAccent">{window.location.host}</span> {t('et tape le code', 'et tapez le code')}
            </p>
            <p aria-label={`Code ${etat.code.split('').join(' ')}`} className="flex gap-[0.5vw]">
              {etat.code.split('').map((c, i) => (
                <span
                  key={i}
                  aria-hidden
                  className="flex h-[1.5em] w-[1.15em] items-center justify-center rounded-[0.25em] bg-pPastille font-titre text-[1.15em] !font-black leading-none text-pSurPastille"
                >
                  {c}
                </span>
              ))}
            </p>
          </div>
        </section>

        <Salle participants={participants} total={total} nombre={n} />
      </div>

    </div>
    </ZonesEcran>
  )
}

// La salle : le nombre au centre, un prénom par personne autour, chacun avec sa lumière.
// Animations vivantes : la lumière part du bas de l'écran, frappe sa place, et le nombre se reforme.
// Animations calmes : mêmes places, mêmes couleurs, simple fondu.
function Salle({ participants, total, nombre }: { participants: ParticipantListe[]; total: number; nombre: number }) {
  const { moteur } = useScene()
  const zone = useRef<HTMLDivElement>(null)
  const centre = useRef<HTMLParagraphElement>(null)
  const bloc = useRef<HTMLDivElement>(null)
  const salle = useConstellation(zone, bloc, participants)
  const [enVol, setEnVol] = useState<ReadonlySet<string>>(new Set())
  const premiere = useRef(true)

  // Les lumières suivent les prénoms affichés.
  useLayoutEffect(() => {
    const z = zone.current
    if (!moteur || !salle || !z) return
    const connues = new Set(moteur.identifiants())
    const parties: string[] = []
    let rang = 0
    for (const id of salle.places.keys()) {
      const el = z.querySelector(`[data-lumiere="${id}"]`)
      if (!el) continue
      const ancre = { el, ou: (r: DOMRect): [number, number] => [r.left + r.width / 2, r.top + r.height / 2] }
      const o = { couleur: PERSONNELLE + couleurPersonnelle(id), rayon: Math.max(5, salle.police * 0.34), flotte: true }
      if (connues.has(id)) moteur.envoyer(id, ancre, o)
      else if (premiere.current) moteur.poser(id, ancre, o)
      else {
        const numero = rang++
        parties.push(id)
        const arrivee = () => {
          setEnVol((v) => new Set([...v].filter((x) => x !== id)))
          sons.tintement(couleurPersonnelle(id) + numero)
          const r = el.getBoundingClientRect()
          moteur.onde(r.left, r.top, 120, 4)
          moteur.choc(r.left, r.top, 480, 420)
        }
        window.setTimeout(() => moteur.lancer(id, ancre, { ...o, impact: arrivee }), numero * 120)
        // Filet de sécurité : fenêtre en arrière-plan ou écran changé pendant le vol, le prénom s'affiche quand même.
        window.setTimeout(() => setEnVol((v) => (v.has(id) ? new Set([...v].filter((x) => x !== id)) : v)), 2500 + numero * 120)
      }
    }
    if (parties.length) setEnVol((v) => new Set([...v, ...parties]))
    for (const id of connues) if (!salle.places.has(id)) moteur.retirer(id)
    premiere.current = false
  }, [moteur, salle])

  // Le nombre monte quand la lumière touche l'écran, pas avant.
  const affiche = moteur ? Math.max(0, nombre - enVol.size) : nombre
  useEffect(() => {
    if (!moteur || !centre.current) return
    if (affiche > 0) moteur.ecrire(centre.current, String(affiche))
    else moteur.disperser(300)
  }, [moteur, affiche])

  const caches = salle ? total - salle.places.size : 0
  return (
    <section className="flex min-h-0 min-w-0 flex-col">
      <div ref={zone} className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={bloc} className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center px-[1vw] text-center">
          {nombre === 0 ? (
            <p className="max-w-[16em] text-[0.7em] font-semibold">En attente des premiers participants…</p>
          ) : (
            <>
              <p ref={centre} className={`font-titre text-[3.6em] !font-black leading-none tabular-nums ${moteur ? 'text-transparent' : 'text-pAccent'}`}>
                {affiche || '\u00a0'}
              </p>
              <p className="text-[0.55em] font-semibold">participant{nombre > 1 ? 's' : ''} dans la salle</p>
            </>
          )}
        </div>
        {salle && <Prenoms salle={salle} participants={participants} visible={(id) => !enVol.has(id)} />}
      </div>
      {caches > 0 && (
        <p className="shrink-0 text-right text-[0.5em] font-semibold text-pAccent">
          + {caches} autre{caches > 1 ? 's' : ''}
        </p>
      )}
    </section>
  )
}
