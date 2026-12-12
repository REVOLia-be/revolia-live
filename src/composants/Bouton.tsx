import type { ButtonHTMLAttributes } from 'react'

// Couleurs : variables --bouton-* de theme.css (couleur d'action sur téléphone ; accent ou lilas sur l'écran projeté).
// Désactivé : gris explicite (jamais une couleur d'action pâlie qu'on pourrait croire active).

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: 'principal' | 'secondaire'
}

const styles = {
  principal: 'bg-bouton text-surBouton hover:bg-boutonSurvol disabled:bg-filet disabled:text-gris disabled:hover:bg-filet',
  secondaire:
    'bg-boutonSecondaire text-boutonContour border-2 border-boutonContour hover:border-bouton hover:bg-bouton hover:text-surBouton disabled:border-filet disabled:text-gris disabled:hover:bg-boutonSecondaire disabled:hover:text-gris',
}

export default function Bouton({ variante = 'principal', className = '', ...reste }: Props) {
  return (
    <button
      className={`min-h-[56px] w-full rounded-champ px-8 font-titre text-lg !font-extrabold transition-colors disabled:cursor-not-allowed ${styles[variante]} ${className}`}
      {...reste}
    />
  )
}
