import { useState, type DragEvent } from 'react'
import type { Lecture } from '../../lib/diapos/lireExport'
import { idElement, type Element } from '../../lib/diapos/modele'
import Vignette from '../diapos/Vignette'
import { LIBELLE_ATELIER, libelleQuestion, type QuestionEdition } from './modele'

// Colonne de gauche de l'éditeur : les questions, les ateliers et, s'il y a un support, les slides en vignettes.
// À la souris, chaque élément se glisse à sa place ; au clavier et au téléphone, le panneau du milieu a les mêmes déplacements.
export default function ListeDeroule({
  elements,
  lecture,
  avecSlides,
  selection,
  enErreur,
  onChoisir,
  onDeplacer,
}: {
  elements: Element<QuestionEdition>[]
  lecture: Lecture | null
  avecSlides: boolean
  selection: string | null
  enErreur: (questionId: string) => boolean
  onChoisir: (id: string) => void
  /** Place l'élément juste avant un autre (null = à la fin). */
  onDeplacer: (id: string, avant: string | null) => void
}) {
  const [tenu, setTenu] = useState<string | null>(null)
  const [cible, setCible] = useState<string | null>(null) // élément au-dessus duquel on va poser ; « fin » : après le dernier
  let numero = 0
  let slide = 0

  const survoler = (e: DragEvent<HTMLLIElement>, i: number) => {
    if (!tenu) return
    e.preventDefault()
    const r = e.currentTarget.getBoundingClientRect()
    const avant = e.clientY < r.top + r.height / 2 ? elements[i] : elements[i + 1]
    setCible(avant ? idElement(avant) : 'fin')
  }
  const lacher = () => {
    if (tenu && cible && cible !== tenu) onDeplacer(tenu, cible === 'fin' ? null : cible)
    setTenu(null)
    setCible(null)
  }

  return (
    <ol className={`flex flex-col gap-1.5 ${avecSlides ? 'lg:max-h-[calc(100dvh-26rem)] lg:min-h-[18rem] lg:overflow-y-auto lg:pr-1' : ''}`}>
      {elements.map((e, i) => {
        const id = idElement(e)
        const actif = selection === id
        const repere = cible === id ? 'before:absolute before:-top-1 before:inset-x-0 before:h-1 before:rounded-pilule before:bg-vert' : cible === 'fin' && i === elements.length - 1 ? 'after:absolute after:-bottom-1 after:inset-x-0 after:h-1 after:rounded-pilule after:bg-vert' : ''
        return (
          <li
            key={id}
            className={`relative ${repere} ${tenu === id ? 'opacity-50' : ''}`}
            draggable={avecSlides}
            onDragStart={(ev) => {
              ev.dataTransfer.effectAllowed = 'move'
              ev.dataTransfer.setData('text/plain', id)
              setTenu(id)
            }}
            onDragEnd={() => {
              setTenu(null)
              setCible(null)
            }}
            onDragOver={(ev) => survoler(ev, i)}
            onDrop={(ev) => {
              ev.preventDefault()
              lacher()
            }}
          >
            <button
              type="button"
              aria-current={actif ? 'true' : undefined}
              onClick={() => onChoisir(id)}
              className={`flex min-h-[52px] w-full items-start gap-2.5 rounded-champ border-2 px-2.5 py-2 text-left transition-colors ${
                actif ? 'border-vert bg-selectionDoux' : 'border-transparent hover:border-trait hover:bg-brume'
              }`}
            >
              {e.genre === 'question' ? <LigneQuestion q={e.question} numero={++numero} actif={actif} erreur={enErreur(e.question.id)} /> : (
                <>
                  <span className={`w-[7.5rem] shrink-0 ${e.diapo.masquee ? 'opacity-40' : ''}`}>
                    <Vignette lecture={lecture} cle={e.diapo.cle} titre={e.diapo.titre} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`line-clamp-2 break-words text-sm leading-snug ${e.diapo.masquee ? 'text-gris' : ''}`}>{e.diapo.titre}</span>
                    <span className="mt-0.5 block text-xs text-gris">
                      Slide {++slide}
                      {e.diapo.masquee && <strong className="font-semibold"> · masquée</strong>}
                    </span>
                  </span>
                </>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function LigneQuestion({ q, numero, actif, erreur }: { q: QuestionEdition; numero: number; actif: boolean; erreur: boolean }) {
  const estAtelier = q.type === 'atelier'
  const libelleType = estAtelier ? LIBELLE_ATELIER : libelleQuestion(q)
  const texte = q.enonce.trim() || (estAtelier ? 'Atelier sans titre' : q.image ? 'Question en photo' : 'Question sans texte')
  return (
    <>
      <span className={`mt-0.5 flex h-6 min-w-6 shrink-0 items-center justify-center rounded-pilule px-1 text-xs font-bold ${actif ? 'bg-vert text-surVert' : 'bg-brume text-vertFonce'}`}>
        {numero}
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 break-words text-sm font-semibold leading-snug">{texte}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-gris">
          {estAtelier ? `${libelleType} · ${q.etapes.length} étape${q.etapes.length > 1 ? 's' : ''}` : libelleType}
          {erreur && <span className="rounded-pilule bg-selectionDoux px-1.5 font-semibold text-vertFonce">à corriger</span>}
        </span>
      </span>
    </>
  )
}
