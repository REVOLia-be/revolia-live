import type { ButtonHTMLAttributes } from 'react'

// Couleurs : variables --bouton-* de theme.css (vert sur téléphone ; vert foncé ou blanc sur l'écran projeté).

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'principal' | 'secondaire'
}

const styles = {
  principal: 'bg-bouton text-surBouton hover:bg-boutonSurvol disabled:bg-inactif disabled:text-blanc disabled:hover:bg-inactif',
  secondaire:
    'bg-boutonSecondaire text-boutonContour border-2 border-boutonContour hover:border-bouton hover:bg-bouton hover:text-surBouton disabled:border-discret disabled:text-inactif disabled:hover:bg-boutonSecondaire disabled:hover:text-inactif',
}

export default function Bouton({ variante = 'principal', className = '', ...reste }: Props) {
  return (
    <button
      className={`min-h-[56px] w-full rounded-pilule px-8 text-lg font-semibold transition-colors disabled:cursor-not-allowed ${styles[variante]} ${className}`}
      {...reste}
    />
  )
}
