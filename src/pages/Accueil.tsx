import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import BandeauParticipant from '../composants/BandeauParticipant'
import Bouton from '../composants/Bouton'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'

// Codes acceptés : ceux de la base (code de session : 6 caractères ; code permanent d'un quiz : 4 à 10 lettres
// ou chiffres, ex. VETMOD11). Voir les contraintes `sessions.code` et `quiz_code_format`.
const CODE_MIN = 4
const CODE_MAX = 10

export default function Accueil() {
  const [code, setCode] = useState('')
  const navigate = useNavigate()
  const valide = code.length >= CODE_MIN && code.length <= CODE_MAX

  function valider(e: FormEvent) {
    e.preventDefault()
    if (valide) navigate(`/rejoindre/${code}`)
  }

  return (
    <MiseEnPageParticipant centre={false} bandeau={<BandeauParticipant titre={<>À toi<br />de jouer.</>} mascotte="bienvenue" />}>
      <form onSubmit={valider} className="flex flex-col gap-4">
        <p className="text-xl font-semibold leading-snug">Bienvenue dans REVOLia Live !</p>
        <label htmlFor="code-quiz" className="-mb-2 text-base font-semibold">
          Code du quiz
        </label>
        <input
          id="code-quiz"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MAX))}
          maxLength={CODE_MAX}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          enterKeyHint="go"
          aria-describedby="aide-code"
          className={`min-h-[72px] w-full rounded-champ border-2 border-trait bg-selectionDoux px-4 text-center font-titre !font-extrabold uppercase text-vertFonce focus:border-vert ${
            code.length > 7 ? 'text-3xl tracking-[0.12em]' : 'text-4xl tracking-[0.22em]'
          }`}
        />
        <Bouton type="submit" disabled={!valide}>
          Rejoindre
        </Bouton>
        <p id="aide-code" className="text-center text-base text-gris">
          Entre le code affiché dans la salle.
        </p>
      </form>
    </MiseEnPageParticipant>
  )
}
