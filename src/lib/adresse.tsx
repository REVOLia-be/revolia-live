// Adresse aux participants : tutoiement (par défaut, REVOLia) ou vouvoiement (réglé par la charte graphique).
// Usage dans un écran participant ou projeté :
//   const t = useTexte()
//   <p>{t('Choisis ton pseudo', 'Choisissez votre pseudo')}</p>
// Le fournisseur <FournisseurAdresse adresse="vous"> est posé par l'écran qui connaît la charte de la session.
import { createContext, useContext, type ReactNode } from 'react'

export type Adresse = 'tu' | 'vous'

const ContexteAdresse = createContext<Adresse>('tu')

export function FournisseurAdresse({ adresse, children }: { adresse: Adresse | null | undefined; children: ReactNode }) {
  return <ContexteAdresse.Provider value={adresse === 'vous' ? 'vous' : 'tu'}>{children}</ContexteAdresse.Provider>
}

export function useAdresse(): Adresse {
  return useContext(ContexteAdresse)
}

/** Renvoie une fonction t(tu, vous) qui choisit le texte selon l'adresse de la charte. */
export function useTexte(): (tu: string, vous: string) => string {
  const adresse = useContext(ContexteAdresse)
  return (tu, vous) => (adresse === 'vous' ? vous : tu)
}
