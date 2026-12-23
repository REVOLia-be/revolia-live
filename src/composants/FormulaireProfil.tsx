import { useState, type FormEvent } from 'react'
import { confirmerProfil, type Accueil } from '../lib/accueil'
import { messageErreur } from '../lib/erreurs'
import { Avis, BOUTON } from './suivi/Elements'

// Nom du formateur : fenêtre de « Bien démarrer » et page « Préférences ».
export default function FormulaireProfil({ accueil, bouton, onFait }: { accueil: Accueil; bouton: string; onFait: () => void }) {
  const [nom, setNom] = useState(accueil.nom ?? '')
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  async function valider(e: FormEvent) {
    e.preventDefault()
    if (envoi || !nom.trim()) return
    setEnvoi(true)
    setErreur(null)
    try {
      await confirmerProfil(nom)
      onFait()
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form onSubmit={(e) => void valider(e)} className="flex flex-col gap-4 text-base">
      <label className="flex flex-col gap-1 font-semibold">
        Prénom et nom
        <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} autoComplete="name" className="min-h-[48px] rounded-champ border border-trait bg-blanc px-4 font-normal" />
        <span className="text-sm font-normal text-gris">Affiché dans le rapport des participants : « Animé par … ».</span>
      </label>
      <p>
        Ton adresse : <b className="font-semibold [overflow-wrap:anywhere]">{accueil.email}</b>. Elle sert à te connecter et à relier ton planning. Pour la changer, demande à JF.
      </p>
      {erreur && <Avis erreur>{erreur}</Avis>}
      <button type="submit" className={`${BOUTON} sm:self-start`} disabled={envoi || !nom.trim()}>
        {envoi ? 'Un instant…' : bouton}
      </button>
    </form>
  )
}
