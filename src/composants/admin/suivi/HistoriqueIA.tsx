import { useEffect, useState } from 'react'
import { lireHistoriqueIA, phraseActionIA, type ActionIA } from '../../../lib/administrationIA'
import { messageErreur } from '../../../lib/erreurs'
import { jourCourt } from '../../../lib/suivi'
import Fenetre from '../../Fenetre'
import { Avis } from '../../suivi/Elements'
import { dateHeure } from './commun'

// Ce que Claude ou ChatGPT ont lu ou enregistré. Jamais de nom ni d'adresse ici : la base n'en garde pas.
export default function HistoriqueIA({ onFermer }: { onFermer: () => void }) {
  const [actions, setActions] = useState<ActionIA[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    lireHistoriqueIA().then(setActions, (e) => setErreur(messageErreur(e)))
  }, [])

  return (
    <Fenetre variante="volet" titre="Actions de l’IA" surtitre="Connecteur d’administration" onFermer={onFermer}>
      <div className="flex flex-col gap-4">
        <p className="text-base text-gris">Les 100 dernières actions demandées depuis Claude ou ChatGPT. Effacé après 12 mois.</p>
        {erreur && <Avis erreur>{erreur}</Avis>}
        {!actions && !erreur && <p className="text-base">Un instant…</p>}
        {actions?.length === 0 && <p className="text-base">Rien pour l’instant.</p>}
        {actions && actions.length > 0 && (
          <ul className="flex flex-col divide-y divide-trait border-y border-trait">
            {actions.map((a) => (
              <li key={a.id} className="flex flex-col gap-0.5 py-3">
                <span className="text-base font-semibold">{phraseActionIA(a)}</span>
                {(a.titre || a.organisme) && (
                  <span className="text-base">
                    {[a.titre, a.titre && a.debut && jourCourt(a.debut), a.organisme].filter(Boolean).join(', ')}
                  </span>
                )}
                <span className="text-sm text-gris">
                  {dateHeure(a.le)}, depuis {a.application}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Fenetre>
  )
}
