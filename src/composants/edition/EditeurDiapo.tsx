import { useState } from 'react'
import type { Lecture } from '../../lib/diapos/lireExport'
import { idDiapo, idElement, type Diapo, type Element } from '../../lib/diapos/modele'
import Bouton from '../Bouton'
import Carte from '../Carte'
import CadreDiapos from '../diapos/CadreDiapos'
import type { QuestionEdition } from './modele'

const PETIT = 'min-h-[44px] rounded-pilule border-2 border-vert bg-blanc px-4 text-base font-semibold text-vert transition-colors hover:bg-vert hover:text-blanc disabled:opacity-40 disabled:hover:bg-blanc disabled:hover:text-vert'

const nomElement = (e: Element<QuestionEdition>) =>
  e.genre === 'diapo' ? `Slide : ${e.diapo.titre}` : `${e.question.type === 'atelier' ? 'Atelier' : 'Question'} : ${e.question.enonce.trim() || 'sans texte'}`

/** Choisir la place d'une slide ou d'une question sans la glisser (téléphone, clavier, long support). */
export function PlaceDansDeroule({ id, elements, onDeplacer }: { id: string; elements: Element<QuestionEdition>[]; onDeplacer: (id: string, avant: string | null) => void }) {
  const autres = elements.filter((e) => idElement(e) !== id)
  const i = elements.findIndex((e) => idElement(e) === id)
  const valeur = i > 0 ? idElement(elements[i - 1]) : ''
  return (
    <label className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-base">
      <span className="font-semibold">Placée après</span>
      <select
        value={valeur}
        onChange={(e) => {
          const k = autres.findIndex((x) => idElement(x) === e.target.value)
          onDeplacer(id, autres[k + 1] ? idElement(autres[k + 1]) : null)
        }}
        className="min-h-[44px] min-w-0 max-w-full flex-1 rounded-champ border border-trait bg-blanc px-3 text-base text-vertFonce"
      >
        <option value="">Tout au début</option>
        {autres.map((e) => (
          <option key={idElement(e)} value={idElement(e)}>
            {nomElement(e).slice(0, 90)}
          </option>
        ))}
      </select>
    </label>
  )
}

// Une slide dans l'éditeur : on la voit, on lit et corrige ses notes, on la masque ou on la déplace.
// Son contenu se modifie dans Claude, jamais ici.
export default function EditeurDiapo({
  diapo,
  numero,
  total,
  lecture,
  erreurLecture,
  elements,
  onChange,
  onDeplacer,
  onAjouterQuestion,
  onAjouterAtelier,
}: {
  diapo: Diapo
  numero: number
  total: number
  lecture: Lecture | null
  erreurLecture: string | null
  elements: Element<QuestionEdition>[]
  onChange: (d: Diapo) => void
  onDeplacer: (id: string, avant: string | null) => void
  onAjouterQuestion: () => void
  onAjouterAtelier: () => void
}) {
  const [pas, setPas] = useState(0)
  const id = idDiapo(diapo.cle)
  const i = elements.findIndex((e) => idElement(e) === id)
  const avantDe = (k: number) => (elements[k] ? idElement(elements[k]) : null)
  return (
    <Carte className="flex flex-col gap-4 !p-4 sm:!p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="min-w-0 flex-1 text-lg leading-snug sm:text-xl">
          Slide {numero} <span className="font-normal">sur {total}</span>
          <span className="block font-texte text-base font-normal text-gris [overflow-wrap:anywhere]">{diapo.titre}</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={PETIT} onClick={() => onDeplacer(id, avantDe(i - 1))} disabled={i <= 0} aria-label="Monter la slide" title="Monter">
            <span aria-hidden>↑</span>
          </button>
          <button type="button" className={PETIT} onClick={() => onDeplacer(id, avantDe(i + 2))} disabled={i >= elements.length - 1} aria-label="Descendre la slide" title="Descendre">
            <span aria-hidden>↓</span>
          </button>
          <button type="button" className={PETIT} aria-pressed={Boolean(diapo.masquee)} onClick={() => onChange({ ...diapo, masquee: !diapo.masquee })}>
            {diapo.masquee ? 'Montrer cette slide' : 'Masquer'}
          </button>
        </div>
      </div>

      {diapo.masquee && <p className="rounded-champ bg-brume px-4 py-3 text-base font-semibold">Slide masquée : elle ne sera pas projetée. Elle reste dans ton support.</p>}

      {lecture ? (
        <CadreDiapos
          lecture={lecture}
          cle={diapo.cle}
          pas={pas}
          onAvancer={diapo.pas > 0 ? () => setPas((p) => (p >= diapo.pas ? 0 : p + 1)) : undefined}
          className={`aspect-video w-full rounded-champ border border-trait ${diapo.masquee ? 'opacity-50' : ''}`}
        />
      ) : (
        <p className="flex aspect-video w-full items-center justify-center rounded-champ border border-trait bg-brume px-6 text-center text-base">{erreurLecture ?? 'Un instant…'}</p>
      )}
      {diapo.pas > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={PETIT} onClick={() => setPas((p) => (p >= diapo.pas ? 0 : p + 1))}>
            {pas >= diapo.pas ? 'Revoir depuis le début' : 'Faire apparaître la suite'}
          </button>
          <p className="text-base text-gris">
            {pas} apparition{pas > 1 ? 's' : ''} sur {diapo.pas}
          </p>
        </div>
      )}

      <div>
        <label className="mb-1 block text-base font-semibold" htmlFor={`notes-${diapo.cle}`}>
          Tes notes (visibles dans la régie seulement)
        </label>
        <textarea
          id={`notes-${diapo.cle}`}
          rows={5}
          maxLength={8000}
          value={diapo.notes}
          onChange={(e) => onChange({ ...diapo, notes: e.target.value, notes_modifiees: true })}
          className="w-full rounded-champ border border-trait bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-gris"
          placeholder="Ce que tu veux dire sur cette slide"
        />
        <p className="mt-1 text-sm text-gris">Le contenu de la slide se modifie dans Claude. Dépose ensuite la nouvelle version avec « Remplacer ».</p>
      </div>

      <PlaceDansDeroule id={id} elements={elements} onDeplacer={onDeplacer} />
      <div className="flex flex-col gap-2 border-t border-trait pt-4 sm:flex-row">
        <Bouton type="button" variante="secondaire" className="!min-h-[48px] !text-base" onClick={onAjouterQuestion}>
          + Question après cette slide
        </Bouton>
        <Bouton type="button" variante="secondaire" className="!min-h-[48px] !text-base" onClick={onAjouterAtelier}>
          + Atelier après cette slide
        </Bouton>
      </div>
    </Carte>
  )
}
