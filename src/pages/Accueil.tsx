import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import BandeauParticipant from '../composants/BandeauParticipant'
import Bouton from '../composants/Bouton'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'

// Codes acceptés : ceux de la base (code de session : 6 caractères ; code permanent d'un quiz : 4 à 10 lettres
// ou chiffres, ex. VETMOD11). Voir les contraintes `sessions.code` et `quiz_code_format`.
const CODE_MIN = 4
const CODE_MAX = 10

const nettoyer = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MAX)

export default function Accueil() {
  // Retour depuis « Rejoindre » avec un code inconnu : on garde le code et on affiche le message sous le champ.
  const retour = (useLocation().state ?? null) as { code?: string; erreur?: string } | null
  const [code, setCode] = useState(() => nettoyer(retour?.code ?? ''))
  const [erreur, setErreur] = useState<string | null>(retour?.erreur ?? null)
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
          Code de la session
        </label>
        <input
          id="code-quiz"
          value={code}
          onChange={(e) => {
            setCode(nettoyer(e.target.value))
            setErreur(null)
          }}
          autoFocus={Boolean(erreur)}
          aria-invalid={erreur ? true : undefined}
          maxLength={CODE_MAX}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          enterKeyHint="go"
          aria-describedby={erreur ? 'erreur-code aide-code' : 'aide-code'}
          className={`min-h-[72px] w-full rounded-champ border-2 ${erreur ? 'border-vertFonce' : 'border-trait'} bg-selectionDoux px-4 text-center font-titre !font-extrabold uppercase text-vertFonce focus:border-vert ${
            code.length > 7 ? 'text-3xl tracking-[0.12em]' : 'text-4xl tracking-[0.22em]'
          }`}
        />
        {erreur && (
          <p id="erreur-code" role="alert" className="-mt-1 rounded-champ border-2 border-vertFonce bg-fond px-4 py-3 text-lg font-semibold leading-snug">
            {erreur}
          </p>
        )}
        <Bouton type="submit" disabled={!valide}>
          Rejoindre
        </Bouton>
        <p id="aide-code" className="text-center text-base text-gris">
          Entre le code affiché dans la salle.
        </p>
      </form>
      <Link
        to="/formateur"
        className="mt-auto inline-flex min-h-[56px] items-center self-center text-base text-gris underline underline-offset-4 hover:text-vertFonce"
      >
        Espace formateur
      </Link>
    </MiseEnPageParticipant>
  )
}
