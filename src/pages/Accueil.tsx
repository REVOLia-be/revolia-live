import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import Mascotte from '../composants/Mascotte'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'

export default function Accueil() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()

  function valider(e: FormEvent) {
    e.preventDefault()
    if (code.length === 6) navigate(`/rejoindre/${code}`)
  }

  return (
    <MiseEnPageParticipant>
      <Mascotte etat="bienvenue" taille={150} anime />
      <h1 className="text-4xl">Rejoins le quiz</h1>
      <p className="text-lg">Entre le code affiché sur l'écran de la salle.</p>
      <form onSubmit={valider} className="flex flex-col gap-4">
        <label htmlFor="code-quiz" className="-mb-2 text-sm font-semibold">Code du quiz (6 caractères)</label>
        <input
          id="code-quiz"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          maxLength={6}
          autoCapitalize="characters"
          autoComplete="off"
          inputMode="text"
          placeholder="Ex. K7M2QX"
          className="min-h-[72px] w-full rounded-champ border-2 border-trait bg-blanc px-4 text-center font-titre text-4xl !font-extrabold uppercase focus:border-vert tracking-[0.3em] placeholder:text-2xl placeholder:font-normal placeholder:normal-case placeholder:tracking-normal text-vertFonce placeholder:text-discret"
        />
        <Bouton type="submit" disabled={code.length !== 6}>
          Rejoindre
        </Bouton>
      </form>
    </MiseEnPageParticipant>
  )
}
