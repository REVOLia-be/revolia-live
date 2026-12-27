import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTexte } from '../../lib/adresse'
import { creerFiche } from '../../lib/apres'
import { messageErreur } from '../../lib/erreurs'
import Bouton from '../Bouton'
import { Coche } from '../Pictos'

// Fin de session, sur le téléphone : une première action, puis la fiche. Aucun email demandé ici.
export default function EncartApres({ sessionId, jeton, actions }: { sessionId: string; jeton: string | null; actions: string[] }) {
  const t = useTexte()
  const navigate = useNavigate()
  const [choix, setChoix] = useState<number | 'autre' | null>(null)
  const [autre, setAutre] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  if (jeton) {
    return (
      <Bouton type="button" onClick={() => navigate(`/fiche/${jeton}`)}>
        Revoir ma fiche
      </Bouton>
    )
  }

  const action = choix === 'autre' ? autre.trim() : choix === null ? '' : actions[choix]
  async function valider() {
    setEnvoi(true)
    setErreur(null)
    try {
      navigate(`/fiche/${await creerFiche(sessionId, action)}`)
    } catch (e) {
      setErreur(messageErreur(e))
      setEnvoi(false)
    }
  }
  const style = (actif: boolean) =>
    `flex min-h-[60px] w-full items-center justify-between gap-3 rounded-champ border-2 px-4 py-3 text-left text-lg font-semibold ${actif ? 'border-vert bg-selectionDoux' : 'border-contourChoix bg-blanc'}`

  return (
    <section aria-labelledby="titre-apres" className="flex flex-col gap-3">
      <div>
        <h2 id="titre-apres" className="text-2xl leading-tight">{t('Que vas-tu essayer en premier ?', 'Qu’allez-vous essayer en premier ?')}</h2>
        <p className="mt-1 text-lg text-discret">{t('Choisis une seule chose, à faire cette semaine.', 'Choisissez une seule chose, à faire cette semaine.')}</p>
      </div>
      <div role="radiogroup" aria-labelledby="titre-apres" className="flex flex-col gap-2.5">
        {actions.map((a, i) => (
          <button key={i} type="button" role="radio" aria-checked={choix === i} onClick={() => setChoix(i)} className={style(choix === i)}>
            <span className="min-w-0 [overflow-wrap:anywhere]">{a}</span>
            {choix === i && <Coche taille={22} className="shrink-0 text-vert" />}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={choix === 'autre'} onClick={() => setChoix('autre')} className={style(choix === 'autre')}>
          Autre chose, je l’écris
          {choix === 'autre' && <Coche taille={22} className="shrink-0 text-vert" />}
        </button>
      </div>
      {choix === 'autre' && (
        <input
          autoFocus
          value={autre}
          maxLength={80}
          onChange={(e) => setAutre(e.target.value)}
          aria-label={t('Ta première action', 'Votre première action')}
          placeholder="Par exemple : préparer une réunion"
          className="h-14 w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg placeholder:text-discret"
        />
      )}
      {erreur && <p role="alert" className="text-base font-semibold">{erreur}</p>}
      <Bouton type="button" disabled={!action || envoi} onClick={() => void valider()}>
        {envoi ? 'Un instant…' : 'Voir ma fiche'}
      </Bouton>
    </section>
  )
}
