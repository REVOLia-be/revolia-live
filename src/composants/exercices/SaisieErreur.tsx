// Chasse à l'erreur : on touche les passages qui posent problème. Le nombre d'erreurs est annoncé,
// donc personne ne marque tout « au cas où ». Le texte reste dans l'ordre (rien à glisser).
import { useState } from 'react'
import { useTexte } from '../../lib/adresse'
import type { ContenuErreur } from '../../lib/exercices'
import type { PropsSaisie } from './SaisieExercice'

export default function SaisieErreur({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuErreur>) {
  const t = useTexte()
  const { source, passages, nb } = contenu
  const [trop, setTrop] = useState(false)
  const marques = valeur.filter((v): v is number => v !== null)
  const reste = nb - marques.length

  function toucher(i: number) {
    const dejaMarque = marques.includes(i)
    if (!dejaMarque && reste === 0) return setTrop(true)
    setTrop(false)
    const suivantes = dejaMarque ? marques.filter((m) => m !== i) : [...marques, i].sort((a, b) => a - b)
    onChange(
      Array.from({ length: nb }, (_, k) => suivantes[k] ?? null),
      `Passage ${i + 1} ${dejaMarque ? 'démarqué' : 'marqué'}. ${suivantes.length} sur ${nb}.`,
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {source && (
        <section className="rounded-champ bg-fond px-4 py-3 text-base leading-snug text-vertFonce [overflow-wrap:anywhere]">
          <h2 className="mb-1 text-sm font-bold text-discret">Les notes de départ</h2>
          <p className="whitespace-pre-line">{source}</p>
        </section>
      )}
      <p role="status" className="text-lg font-bold leading-snug text-vertFonce">
        {trop
          ? t(`Tu as déjà marqué ${nb} passage${nb > 1 ? 's' : ''}. Touche une marque pour la retirer.`, `Vous avez déjà marqué ${nb} passage${nb > 1 ? 's' : ''}. Touchez une marque pour la retirer.`)
          : reste === 0
            ? t('Tout est marqué. Vérifie, puis valide.', 'Tout est marqué. Vérifiez, puis validez.')
            : `${marques.length === 0 ? '' : 'Encore '}${reste} erreur${reste > 1 ? 's' : ''} à trouver`}
      </p>
      <ol className="flex flex-col gap-2">
        {passages.map((p, i) => {
          const marque = marques.includes(i)
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={marque}
                disabled={bloque}
                onClick={() => toucher(i)}
                className={`flex min-h-[60px] w-full items-start gap-3 rounded-champ border-2 px-3 py-3 text-left text-lg leading-snug text-vertFonce transition-colors disabled:opacity-60 ${
                  marque ? 'border-vert bg-selectionDoux font-semibold' : 'border-contourChoix bg-blanc hover:border-vert'
                }`}
              >
                <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] font-titre text-base !font-extrabold ${marque ? 'bg-vert text-surVert' : 'bg-selectionDoux'}`}>
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 pt-0.5 [overflow-wrap:anywhere]">
                  {p}
                  {marque && <span className="block text-sm font-bold text-vert">Marqué comme erreur</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
