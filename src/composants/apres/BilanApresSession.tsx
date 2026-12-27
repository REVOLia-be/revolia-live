import { useCallback, useEffect, useState } from 'react'
import { lireBilanApres, lireGroupes, RAISONS, rattacherSession, type BilanApres, type GroupesApres } from '../../lib/apres'
import { messageErreur } from '../../lib/erreurs'
import Carte from '../Carte'
import ChoixGroupe from './ChoixGroupe'

// Résultats d'une session : ce que le groupe a fait ensuite. Des totaux, jamais une personne.
export default function BilanApresSession({ sessionId }: { sessionId: string }) {
  const [groupes, setGroupes] = useState<GroupesApres | null>(null)
  const [bilan, setBilan] = useState<BilanApres | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const charger = useCallback(async () => {
    const [g, b] = await Promise.all([lireGroupes(null, sessionId), lireBilanApres(sessionId)])
    setGroupes(g)
    setBilan(b)
  }, [sessionId])
  useEffect(() => {
    charger().catch(() => {}) // le reste des résultats n'en dépend pas
  }, [charger])

  if (!groupes || !bilan || (!groupes.actif && bilan.fiches === 0)) return null

  async function changer(seance: string | null) {
    setOccupe(true)
    setErreur(null)
    try {
      await rattacherSession(sessionId, seance)
      await charger()
    } catch (e) {
      setErreur(messageErreur(e))
    }
    setOccupe(false)
  }
  const chiffres: [string, number][] = [
    ['Fiches ouvertes', bilan.fiches],
    ['Inscrits aux exercices', bilan.inscrits],
    ['Exercice J+1 fait', bilan.faits[0]],
    ['Exercice J+3 fait', bilan.faits[1]],
    ['Exercice J+7 fait', bilan.faits[2]],
    ['Ont essayé leur première action', bilan.essaye],
    ['Ont arrêté les emails', bilan.arrets],
    ['Veulent les nouvelles de REVOLia', bilan.nouvelles],
  ]
  return (
    <Carte className="flex flex-col gap-4 !p-5">
      <div>
        <h2 className="text-xl">Après la session</h2>
        <p className={bilan.refus ? 'font-semibold' : 'text-gris'}>{bilan.refus ? RAISONS[bilan.refus] : 'Fiche et 3 exercices proposés à ce groupe.'}</p>
      </div>
      {bilan.fiches > 0 && (
        <dl className="grid gap-x-8 sm:grid-cols-2">
          {chiffres.map(([nom, n]) => (
            <div key={nom} className="flex items-baseline justify-between gap-4 border-b border-trait py-2">
              <dt>{nom}</dt>
              <dd className="font-titre text-xl font-extrabold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      )}
      {groupes.actif && groupes.seances.length > 0 && <ChoixGroupe titre="Quel groupe était dans la salle ?" groupes={groupes} valeur={groupes.choisie ?? null} onChange={(id) => void changer(id)} disabled={occupe} />}
      {erreur && <p role="alert" className="font-semibold">{erreur}</p>}
    </Carte>
  )
}
