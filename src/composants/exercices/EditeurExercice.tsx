// Éditeur du contenu d'un exercice (phrases à trous, relier, classer, chasse à l'erreur).
import { useRef, type ClipboardEvent } from 'react'
import ChampExtensible from '../edition/ChampExtensible'
import {
  LIMITES_EXERCICE as L,
  decouperTexte,
  type ClasserAuteur,
  type ErreurAuteur,
  type ExerciceAuteur,
  type RelierAuteur,
  type TrousAuteur,
  type TypeExercice,
} from '../../lib/exercices'

const CHAMP = 'w-full rounded-champ border-2 border-vert bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-discret'
const PETIT_BOUTON =
  'min-h-[44px] rounded-pilule border-2 border-vert bg-blanc px-4 text-base font-semibold text-vert transition-colors hover:bg-vert hover:text-blanc disabled:opacity-40 disabled:hover:bg-blanc disabled:hover:text-vert'

function Retirer({ libelle, onClick, disabled }: { libelle: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={`${PETIT_BOUTON} w-11 shrink-0 !px-0`} onClick={onClick} disabled={disabled} aria-label={libelle} title={libelle}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mx-auto block"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></svg>
    </button>
  )
}

interface Props<E> {
  id: string
  exercice: E
  onChange: (e: ExerciceAuteur) => void
}

export default function EditeurExercice({ type, erreur, ...props }: Props<ExerciceAuteur> & { type: TypeExercice; erreur?: string }) {
  return (
    <div>
      {type === 'trous' && <EditeurTrous {...props} exercice={props.exercice as TrousAuteur} />}
      {type === 'relier' && <EditeurRelier {...props} exercice={props.exercice as RelierAuteur} />}
      {type === 'classer' && <EditeurClasser {...props} exercice={props.exercice as ClasserAuteur} />}
      {type === 'erreur' && <EditeurErreur {...props} exercice={props.exercice as ErreurAuteur} />}
      {erreur && (
        <p role="alert" className="mt-2 text-base font-semibold">
          {erreur}
        </p>
      )}
    </div>
  )
}

function EditeurTrous({ id, exercice, onChange }: Props<TrousAuteur>) {
  const zone = useRef<HTMLDivElement>(null)
  const { mots } = decouperTexte(exercice.texte)
  const champ = () => zone.current?.querySelector('textarea') ?? null

  // Le mot sélectionné devient un trou ; sans sélection, c'est le mot où se trouve le curseur.
  function creerTrou() {
    const c = champ()
    if (!c) return
    const texte = exercice.texte
    let debut = c.selectionStart
    let fin = c.selectionEnd
    if (debut === fin) {
      while (debut > 0 && /[\p{L}\p{N}'’-]/u.test(texte[debut - 1])) debut--
      while (fin < texte.length && /[\p{L}\p{N}'’-]/u.test(texte[fin])) fin++
    }
    while (debut < fin && /\s/.test(texte[debut])) debut++
    while (fin > debut && /\s/.test(texte[fin - 1])) fin--
    const mot = texte.slice(debut, fin)
    // Rien à retirer, ou déjà dans un trou : on ne touche à rien.
    if (!mot || /[[\]]/.test(mot) || texte.lastIndexOf('[', debut - 1) > texte.lastIndexOf(']', debut - 1)) {
      c.focus()
      return
    }
    onChange({ ...exercice, texte: `${texte.slice(0, debut)}[${mot}]${texte.slice(fin)}` })
    c.focus()
  }
  function rendre(indice: number) {
    let i = -1
    onChange({ ...exercice, texte: exercice.texte.replace(/\[([^[\]]+)\]/g, (tout, mot) => (++i === indice ? mot : tout)) })
  }

  return (
    <div ref={zone} className="flex flex-col gap-4">
      <div>
        <label className="mb-1 block text-base font-semibold" htmlFor={`trous-${id}`}>Texte à compléter</label>
        <p id={`aide-trous-${id}`} className="mb-1 text-sm">
          Écris le texte complet, sélectionne un mot important, puis touche « Retirer le mot sélectionné ». Il se met entre crochets et devient un trou.
        </p>
        <ChampExtensible
          id={`trous-${id}`}
          rows={3}
          maxLength={L.texte + 50}
          aria-describedby={`aide-trous-${id}`}
          value={exercice.texte}
          onChange={(e) => onChange({ ...exercice, texte: e.target.value })}
          className={CHAMP}
          placeholder="ex. Un bon prompt donne un rôle, du contexte et un exemple."
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {/* onMouseDown : le champ garde sa sélection quand on touche le bouton. */}
          <button type="button" className={PETIT_BOUTON} onMouseDown={(e) => e.preventDefault()} onClick={creerTrou} disabled={mots.length >= L.trous || !exercice.texte.trim()}>
            Retirer le mot sélectionné
          </button>
          <span className="text-sm tabular-nums">
            {mots.length} / {L.trous} trous
          </span>
        </div>
        {mots.length > 0 && (
          <ul aria-label="Mots à retrouver" className="mt-3 flex flex-wrap gap-2">
            {mots.map((m, i) => (
              <li key={i}>
                <button type="button" onClick={() => rendre(i)} title="Remettre ce mot dans le texte" aria-label={`Remettre « ${m} » dans le texte`} className="flex min-h-[44px] items-center gap-2 rounded-champ border-2 border-vert bg-selectionDoux px-3 text-left text-base font-semibold text-vertFonce [overflow-wrap:anywhere]">
                  {m} <span aria-hidden>×</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <fieldset>
        <legend className="mb-1 text-base font-semibold">Mots en trop (facultatif)</legend>
        <p className="mb-2 text-sm">Des mots plausibles qui ne vont nulle part : on ne peut plus trouver par élimination.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: L.intrus }, (_, i) => (
            <input
              key={i}
              value={exercice.intrus[i] ?? ''}
              maxLength={L.mot}
              onChange={(e) => onChange({ ...exercice, intrus: Array.from({ length: L.intrus }, (_, j) => (j === i ? e.target.value : exercice.intrus[j] ?? '')) })}
              className={CHAMP}
              placeholder={`Mot en trop ${i + 1}`}
              aria-label={`Mot en trop ${i + 1}`}
            />
          ))}
        </div>
      </fieldset>
    </div>
  )
}

function EditeurRelier({ exercice, onChange }: Props<RelierAuteur>) {
  const { paires } = exercice
  const maj = (i: number, partiel: Partial<RelierAuteur['paires'][number]>) => onChange({ paires: paires.map((p, j) => (j === i ? { ...p, ...partiel } : p)) })
  return (
    <fieldset>
      <legend className="mb-1 text-base font-semibold">Paires à relier</legend>
      <p className="mb-2 text-sm">Écris chaque paire sur la même ligne. La colonne de droite est mélangée toute seule au lancement.</p>
      <div className="flex flex-col gap-3">
        {paires.map((p, i) => (
          <div key={i} className="flex items-start gap-2">
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <ChampExtensible uneLigne value={p.gauche} maxLength={L.mot} onChange={(e) => maj(i, { gauche: e.target.value })} className={`${CHAMP} block`} placeholder={`Élément ${i + 1}`} aria-label={`Paire ${i + 1}, élément de gauche`} />
              <ChampExtensible uneLigne value={p.droite} maxLength={L.droite} onChange={(e) => maj(i, { droite: e.target.value })} className={`${CHAMP} block`} placeholder="Ce qui lui correspond" aria-label={`Paire ${i + 1}, élément de droite`} />
            </div>
            <Retirer libelle={`Retirer la paire ${i + 1}`} disabled={paires.length <= L.pairesMin} onClick={() => onChange({ paires: paires.filter((_, j) => j !== i) })} />
          </div>
        ))}
      </div>
      <button type="button" className={`${PETIT_BOUTON} mt-3`} disabled={paires.length >= L.pairesMax} onClick={() => onChange({ paires: [...paires, { gauche: '', droite: '' }] })}>
        + Ajouter une paire
      </button>
      {paires.length >= L.pairesMax && <span className="ml-3 text-sm">{L.pairesMax} paires au maximum.</span>}
    </fieldset>
  )
}

function EditeurClasser({ exercice, onChange }: Props<ClasserAuteur>) {
  const { cases, cartes } = exercice
  const majCarte = (i: number, partiel: Partial<ClasserAuteur['cartes'][number]>) => onChange({ cases, cartes: cartes.map((c, j) => (j === i ? { ...c, ...partiel } : c)) })
  // Les cartes de la case retirée passent dans la première.
  function retirerCase(i: number) {
    onChange({ cases: cases.filter((_, j) => j !== i), cartes: cartes.map((c) => ({ ...c, case: c.case === i ? 0 : c.case > i ? c.case - 1 : c.case })) })
  }
  return (
    <div className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-1 text-base font-semibold">Cases</legend>
        <div className="flex flex-col gap-2">
          {cases.map((c, i) => (
            <div key={i} className="flex items-start gap-2">
              <input value={c} maxLength={L.case} onChange={(e) => onChange({ cases: cases.map((x, j) => (j === i ? e.target.value : x)), cartes })} className={CHAMP} placeholder={['ex. Je peux', 'ex. Je ne peux pas', 'ex. Je demande'][i]} aria-label={`Nom de la case ${i + 1}`} />
              <Retirer libelle={`Retirer la case ${i + 1}`} disabled={cases.length <= L.casesMin} onClick={() => retirerCase(i)} />
            </div>
          ))}
        </div>
        <button type="button" className={`${PETIT_BOUTON} mt-3`} disabled={cases.length >= L.casesMax} onClick={() => onChange({ cases: [...cases, ''], cartes })}>
          + Ajouter une case
        </button>
      </fieldset>
      <fieldset>
        <legend className="mb-1 text-base font-semibold">Cartes à ranger</legend>
        <p className="mb-2 text-sm">Écris chaque carte et choisis sa case. L'ordre est mélangé tout seul au lancement.</p>
        <div className="flex flex-col gap-3">
          {cartes.map((c, i) => (
            <div key={i} className="flex items-start gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <ChampExtensible uneLigne value={c.texte} maxLength={L.carte} onChange={(e) => majCarte(i, { texte: e.target.value })} className={`${CHAMP} block`} placeholder={`Carte ${i + 1}`} aria-label={`Texte de la carte ${i + 1}`} />
                <select value={c.case} onChange={(e) => majCarte(i, { case: Number(e.target.value) })} aria-label={`Case de la carte ${i + 1}`} className="min-h-[56px] w-full min-w-0 rounded-champ border-2 border-vert bg-blanc px-3 text-lg text-vertFonce">
                  {cases.map((nom, j) => (
                    <option key={j} value={j}>
                      {nom.trim() || `Case ${j + 1}`}
                    </option>
                  ))}
                </select>
              </div>
              <Retirer libelle={`Retirer la carte ${i + 1}`} disabled={cartes.length <= L.cartesMin} onClick={() => onChange({ cases, cartes: cartes.filter((_, j) => j !== i) })} />
            </div>
          ))}
        </div>
        <button type="button" className={`${PETIT_BOUTON} mt-3`} disabled={cartes.length >= L.cartesMax} onClick={() => onChange({ cases, cartes: [...cartes, { texte: '', case: 0 }] })}>
          + Ajouter une carte
        </button>
        {cartes.length >= L.cartesMax && <span className="ml-3 text-sm">{L.cartesMax} cartes au maximum.</span>}
      </fieldset>
    </div>
  )
}

function EditeurErreur({ id, exercice, onChange }: Props<ErreurAuteur>) {
  const { source, passages } = exercice
  const nb = passages.filter((p) => p.erreur).length
  const maj = (i: number, partiel: Partial<ErreurAuteur['passages'][number]>) => onChange({ source, passages: passages.map((p, j) => (j === i ? { ...p, ...partiel } : p)) })
  // Un texte de plusieurs lignes collé dans un passage : une ligne par passage.
  function coller(i: number, e: ClipboardEvent) {
    const lignes = e.clipboardData.getData('text').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (lignes.length < 2) return
    e.preventDefault()
    const suivants = [...passages]
    lignes.slice(0, L.passagesMax - i).forEach((texte, k) => {
      suivants[i + k] = { ...(suivants[i + k] ?? { erreur: false, correction: '' }), texte }
    })
    onChange({ source, passages: suivants })
  }
  return (
    <div className="flex flex-col gap-4">
      <div>
        <label className="mb-1 block text-base font-semibold" htmlFor={`source-${id}`}>Notes de départ (facultatif)</label>
        <p id={`aide-source-${id}`} className="mb-1 text-sm">Ce que l'IA avait reçu. Avec elles, les participants vérifient ; sans elles, ils comptent sur leurs connaissances.</p>
        <ChampExtensible
          id={`source-${id}`}
          rows={2}
          maxLength={L.source + 50}
          aria-describedby={`aide-source-${id}`}
          value={source}
          onChange={(e) => onChange({ source: e.target.value, passages })}
          className={CHAMP}
          placeholder="ex. Réunion du 3 mars, 12 présents, budget reporté à avril."
        />
      </div>
      <fieldset>
        <legend className="mb-1 text-base font-semibold">Le texte à relire, passage par passage</legend>
        <p className="mb-2 text-sm">Une phrase par passage. Coche ceux qui contiennent une erreur et écris la correction. Tu peux coller tout le texte d'un coup : chaque ligne devient un passage.</p>
        <ol className="flex flex-col gap-3">
          {passages.map((p, i) => (
            <li key={i} className={`flex flex-col gap-2 rounded-champ border-2 p-3 ${p.erreur ? 'border-vert bg-selectionDoux' : 'border-trait'}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <ChampExtensible uneLigne value={p.texte} maxLength={L.passage} onPaste={(e) => coller(i, e)} onChange={(e) => maj(i, { texte: e.target.value })} className={`${CHAMP} block`} placeholder={`Passage ${i + 1}`} aria-label={`Texte du passage ${i + 1}`} />
                </div>
                <Retirer libelle={`Retirer le passage ${i + 1}`} disabled={passages.length <= L.passagesMin} onClick={() => onChange({ source, passages: passages.filter((_, j) => j !== i) })} />
              </div>
              <label className="flex min-h-[44px] items-center gap-3 self-start text-base font-semibold">
                <input type="checkbox" checked={p.erreur} disabled={!p.erreur && nb >= L.erreurs} onChange={(e) => maj(i, { erreur: e.target.checked })} className="h-6 w-6 shrink-0 accent-vert" />
                Contient une erreur
              </label>
              {p.erreur && (
                <ChampExtensible uneLigne value={p.correction} maxLength={L.correction} onChange={(e) => maj(i, { correction: e.target.value })} className={`${CHAMP} block`} placeholder="Correction, ex. 12 présents, pas 20" aria-label={`Correction du passage ${i + 1}`} />
              )}
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={PETIT_BOUTON} disabled={passages.length >= L.passagesMax} onClick={() => onChange({ source, passages: [...passages, { texte: '', erreur: false, correction: '' }] })}>
            + Ajouter un passage
          </button>
          <span className="text-sm">
            {nb} erreur{nb > 1 ? 's' : ''} sur {L.erreurs} au maximum
          </span>
        </div>
      </fieldset>
    </div>
  )
}
