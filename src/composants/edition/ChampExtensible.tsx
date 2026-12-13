import { useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react'

// Zone de texte qui grandit avec son contenu : une proposition ou un énoncé long reste lisible en entier.
// `uneLigne` : la touche Entrée n'ajoute pas de retour à la ligne (une proposition tient en une phrase).
export default function ChampExtensible({
  uneLigne = false,
  onKeyDown,
  ...reste
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { uneLigne?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [reste.value])
  return (
    <textarea
      ref={ref}
      rows={1}
      {...reste}
      onKeyDown={(e) => {
        if (uneLigne && e.key === 'Enter') e.preventDefault()
        onKeyDown?.(e)
      }}
      style={{ resize: 'none', overflow: 'hidden', ...reste.style }}
    />
  )
}
