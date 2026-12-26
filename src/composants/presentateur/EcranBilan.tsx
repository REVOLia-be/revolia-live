import { Fragment, useRef, useState } from 'react'
import Mascotte from '../Mascotte'
import { Compteur } from './Classement'
import Final from './Final'
import Podium from './Podium'
import { useDeroule } from './useDeroule'
import ZonesEcran from './ZonesEcran'
import ContenuAjuste from './ContenuAjuste'
import { PseudoProjete } from './BoutonMasquer'
import NuageDeMots from './NuageDeMots'
import { useMasquage } from '../../lib/masquage'
import { sons } from '../../lib/sons'
import { SceneEteinte } from '../scene/Scene'
import type { Ancre } from '../scene/moteurScene'
import { formaterScore } from '../../lib/session'
import type { Bilan, EtatSession, NomMention, ParticipantListe } from '../../lib/session'

// Bilan de salle festif. Hors mode compétition : AUCUN classement, aucun chiffre individuel.
// En mode compétition seulement, le podium (5 premières places) ouvre le bilan. Ensuite, on célèbre ce que la salle a fait ensemble, les mentions positives,
// et le bilan se termine sur l'image finale : toute la salle réunie (Final.tsx).

const LIBELLES: Record<NomMention, string> = {
  a_repondu_a_tout: 'Ont répondu à tout',
  plus_belle_progression: 'Plus belle progression',
  coup_de_coeur: 'Réponse coup de cœur',
}

export type Section = 'podium' | 'jauge' | 'chiffres' | 'nuage' | 'coeurs' | 'mentions' | 'final'

/** Noms des sections, pour la régie. */
export const NOMS_SECTIONS: Record<Section, string> = {
  podium: 'Podium',
  jauge: 'Jauge de la salle',
  chiffres: 'Chiffres de la salle',
  nuage: 'Les mots de la journée',
  coeurs: 'Coups de cœur',
  mentions: 'Bravo à…',
  final: 'Image finale',
}

// Seules les sections qui ont du contenu sont présentées.
export function sectionsDuBilan(bilan: Bilan): Section[] {
  const sections: Section[] = bilan.podium && bilan.podium.length > 0 ? ['podium', 'jauge', 'chiffres'] : ['jauge', 'chiffres']
  if (bilan.nuage.length > 0) sections.push('nuage')
  if (bilan.mentions.some((m) => m.type === 'coup_de_coeur' && m.texte)) sections.push('coeurs')
  if (bilan.mentions.length > 0) sections.push('mentions')
  sections.push('final')
  return sections
}

interface Props {
  etat: EtatSession
  participants: ParticipantListe[]
  /** Section affichée, choisie dans la régie (Précédent / Suite). Absente : début du bilan, ou la fin si le quiz est terminé. */
  indice?: number | null
}

/** Section du bilan affichée par défaut (avant tout choix de la régie). */
export function indiceParDefaut(etat: EtatSession): number {
  const n = etat.bilan ? sectionsDuBilan(etat.bilan).length : 1
  return etat.etat === 'terminee' ? n - 1 : 0
}

export default function EcranBilan({ etat, participants, indice: choisi }: Props) {
  const bilan = etat.bilan
  const sections = bilan ? sectionsDuBilan(bilan) : []
  const derniere = sections.length - 1
  // Pas de défilement automatique : le formateur commente à son rythme (Précédent / Suite, dans la régie).
  const indice = Math.max(0, Math.min(choisi ?? indiceParDefaut(etat), derniere))

  if (!bilan) return <p>Un instant…</p>
  // `key` : chaque section rejoue son animation d'apparition.
  const section = sections[indice]

  return (
    <ZonesEcran>
      <div className="flex shrink-0 items-end justify-between gap-[3vw]">
        <div className="min-w-0">
          <p className="font-titre text-[0.42em] !font-extrabold uppercase tracking-[0.1em] text-pAccent">
            {etat.titre} · {indice + 1} / {sections.length}
          </p>
          <h1 className="text-[1.3em] !font-black leading-tight">{etat.etat === 'terminee' ? 'Session terminée. Merci à tous !' : 'Bilan de la salle'}</h1>
        </div>
        {section !== 'final' && section !== 'podium' && <Mascotte etat="celebration" taille="24vh" anime className="shrink-0" />}
      </div>

      <div key={section} className="fondu-doux min-h-0 flex-1 overflow-hidden">
        {section === 'podium' && bilan.podium && <Podium cle={etat.session_id} podium={bilan.podium} participants={bilan.nb_participants} />}
        {section === 'jauge' && <SectionJauge cle={etat.session_id} bilan={bilan} />}
        {section === 'chiffres' && <SectionChiffres cle={etat.session_id} bilan={bilan} />}
        {section === 'nuage' && (
          <>
            <p className="mb-[2vh] font-semibold text-pAccent">Les mots de la journée</p>
            <NuageDeMots mots={bilan.nuage} />
          </>
        )}
        {section === 'coeurs' && (
          <div className="flex h-full flex-col">
            <ContenuAjuste cle="coeurs" plancherEm={0.7}>{() => <SectionCoeurs bilan={bilan} />}</ContenuAjuste>
          </div>
        )}
        {section === 'mentions' && <SectionMentions bilan={bilan} />}
        {section === 'final' && <Final cle={etat.session_id} participants={participants} reponses={bilan.nb_reponses} />}
        {(section === 'nuage' || section === 'coeurs' || section === 'mentions') && <SceneEteinte />}
      </div>
    </ZonesEcran>
  )
}

// Les lumières de la salle entrent une par une dans la jauge, qui se remplit au même rythme.
function SectionJauge({ cle, bilan }: { cle: string; bilan: Bilan }) {
  const barre = useRef<HTMLDivElement>(null)
  const { points, maximum } = bilan.jauge
  const part = maximum > 0 ? Math.min(1, Math.max(0, points / maximum)) : 0
  const [remplie, setRemplie] = useState(0)
  const fini = useDeroule(`jauge:${cle}`, ({ moteur, direct, apres, finir }) => {
    moteur.eteindre()
    if (direct || !barre.current) return finir()
    const el = barre.current
    const n = Math.max(8, Math.min(60, bilan.nb_participants))
    const pas = Math.min(110, 2600 / n)
    const nom = (i: number) => `jauge-${i}`
    let arrivees = 0
    sons.montee((n * pas + 900) / 1000)
    for (let i = 0; i < n; i++) {
      const ancre: Ancre = { el, ou: (r) => [r.left + (r.width * part * (i + 0.5)) / n, r.top + r.height / 2] }
      apres(300 + i * pas, () =>
        moteur.lancer(nom(i), ancre, {
          impact: () => {
            arrivees++
            setRemplie(arrivees / n)
            sons.tintement(arrivees)
            moteur.retirer(nom(i))
          },
        }),
      )
    }
    apres(300 + n * pas + 1100, finir)
    return () => {
      for (let i = 0; i < n; i++) moteur.retirer(nom(i))
      sons.complet()
      moteur.ondeSur(el, 900, 10)
    }
  })
  return (
    <div className="flex h-full flex-col justify-center gap-[4vh] pb-[8vh]">
      <p className="text-[1.1em] font-bold">Ce que la salle a construit ensemble</p>
      <div
        ref={barre}
        role="progressbar"
        aria-label="Jauge de la salle"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(part * 100)}
        className="h-[7vh] w-full overflow-hidden rounded-pilule bg-pPiste"
      >
        <div className="h-full rounded-pilule bg-pJauge transition-[width] duration-300 ease-out" style={{ width: `${part * (fini ? 1 : remplie) * 100}%` }} />
      </div>
      <p className={`font-titre text-[1.6em] !font-black leading-tight text-pAccent transition-opacity duration-500 ${fini ? '' : 'opacity-0'}`}>Bravo à toute la salle !</p>
    </div>
  )
}

// Les chiffres montent l'un après l'autre, chacun salué par une onde.
function SectionChiffres({ cle, bilan }: { cle: string; bilan: Bilan }) {
  const zone = useRef<HTMLDivElement>(null)
  const chiffres = [
    { valeur: bilan.nb_participants, unite: '', libelle: bilan.nb_participants > 1 ? 'participants' : 'participant' },
    { valeur: bilan.nb_reponses, unite: '', libelle: bilan.nb_reponses > 1 ? 'réponses' : 'réponse' },
    ...(bilan.taux_reussite_qcm != null ? [{ valeur: bilan.taux_reussite_qcm, unite: ' %', libelle: 'de bonnes réponses' }] : []),
  ]
  // Le nombre le plus long (« 100 % ») doit tenir dans son cadre : les trois rétrécissent ensemble, à la même taille.
  const longueur = Math.max(...chiffres.map((c) => `${formaterScore(c.valeur)}${c.unite}`.length))
  const taille = `min(3em, ${Math.floor(100 / (longueur * 0.64))}cqw)`
  const [montrees, setMontrees] = useState(0)
  const fini = useDeroule(`chiffres:${cle}`, ({ moteur, direct, apres, finir }) => {
    moteur.eteindre()
    if (direct) return finir()
    chiffres.forEach((_, i) => {
      apres(300 + i * 1300, () => {
        setMontrees(i + 1)
        sons.recherche(i * 3)
      })
      apres(300 + i * 1300 + 850, () => {
        const el = zone.current?.children[i]
        if (el) moteur.ondeSur(el, 420, 7)
        sons.battement()
      })
    })
    apres(300 + chiffres.length * 1300, finir)
  })
  return (
    <div ref={zone} className={`grid h-full content-center gap-[2vw] pb-[8vh] ${chiffres.length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {chiffres.map((c, i) => (
        <div
          key={c.libelle}
          className={`flex flex-col items-center gap-[1vh] rounded-carte border-2 border-pVoileTrait bg-pVoile px-[2vw] py-[6vh] [container-type:inline-size] text-center transition-opacity duration-300 ${fini || i < montrees ? '' : 'opacity-0'}`}
        >
          <span className="whitespace-nowrap font-titre text-[3em] !font-black leading-none text-pAccent" style={{ fontSize: taille }}>
            {fini ? <span className="tabular-nums">{formaterScore(c.valeur)}</span> : i < montrees ? <Compteur valeur={c.valeur} delaiMs={0} dureeMs={850} /> : '0'}
            {c.unite}
          </span>
          <span className="text-[0.8em]">{c.libelle}</span>
        </div>
      ))}
    </div>
  )
}

// Les coups de cœur : textes seuls, sans pseudo.
function SectionCoeurs({ bilan }: { bilan: Bilan }) {
  const textes = bilan.mentions.filter((m) => m.type === 'coup_de_coeur' && m.texte).map((m) => m.texte as string)
  return (
    <div className="flex flex-col gap-[2vh]">
      <p className="font-semibold text-pAccent">♥ Les coups de cœur</p>
      <ul className="grid grid-cols-2 gap-[1.5vh] text-[0.7em]">
        {textes.map((t, i) => (
          <li key={i} style={{ animationDelay: `${i * 160}ms` }} className="mot-pose rounded-carte border-2 border-pBordCarte bg-pCarte p-[1.2vw] text-pSurCarte">
            {t}
          </li>
        ))}
      </ul>
    </div>
  )
}

// Cartes chaleureuses groupées par type de mention.
function SectionMentions({ bilan }: { bilan: Bilan }) {
  const { pseudoMasque } = useMasquage()
  const groupes = (Object.keys(LIBELLES) as NomMention[])
    .map((type) => ({ type, pseudos: [...new Set(bilan.mentions.filter((m) => m.type === type && !pseudoMasque(m.pseudo)).map((m) => m.pseudo))] }))
    .filter((g) => g.pseudos.length > 0)
  return (
    <div className="flex flex-col gap-[2vh]">
      <p className="font-semibold text-pAccent">{groupes.length > 0 ? 'Bravo à…' : 'Bravo à toute la salle !'}</p>
      <ul className="grid grid-cols-2 gap-[2vh]">
        {groupes.map((g, i) => (
          <li key={g.type} style={{ animationDelay: `${i * 350}ms` }} className={`mot-pose ${g.pseudos.length > 14 ? 'col-span-2' : ''} rounded-carte border-2 border-pVoileTrait bg-pVoile p-[1.5vw]`}>
            <p className="mb-[1vh] text-[0.8em] font-bold text-pAccent">{LIBELLES[g.type]}</p>
            <p className={g.pseudos.length > 70 ? 'text-[0.55em]' : 'text-[0.75em]'}>
              {g.pseudos.map((p, i) => (
                <Fragment key={p}>
                  {i > 0 && ' · '}
                  <PseudoProjete pseudo={p} />
                </Fragment>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}
