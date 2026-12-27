import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import AccesRefuse from '../composants/AccesRefuse'
import Interrupteur from '../composants/admin/Interrupteur'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import ChampExtensible from '../composants/edition/ChampExtensible'
import EspaceFormateur from '../composants/EspaceFormateur'
import EditeurExercice from '../composants/exercices/EditeurExercice'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { enregistrerApres, lireApres, type ContenuApres } from '../lib/apres'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import { CONSIGNE_EXERCICE, nettoyerExercice, nouvelExercice, validerExercice, type TypeExercice } from '../lib/exercices'
import { useTitreOnglet } from '../lib/titreOnglet'
import { useGardeSortie } from '../lib/useGardeSortie'

// « Après la session » : la fiche et les exercices J+1 et J+3 d'une présentation. J+7 est le même partout.
// Écrit une fois, repris à chaque session. Rien n'est proposé tant que ce n'est pas validé ici ET autorisé par l'administration.

const TYPES: [TypeExercice, string][] = [
  ['classer', 'Classer'],
  ['trous', 'Phrases à trous'],
  ['relier', 'Relier'],
  ['erreur', 'Chasse à l’erreur'],
  ['ordre', 'Remettre dans l’ordre'],
  ['estimer', 'Estimer un nombre'],
]
const VIDE: ContenuApres = {
  actions: ['', '', ''],
  essentiel: ['', '', ''],
  prompt: '',
  jour1: { type: 'classer', enonce: CONSIGNE_EXERCICE.classer, exercice: nouvelExercice('classer'), explication: '' },
  jour3: { titre: '', intro: '', prompt: '' },
}
const CHAMP = 'w-full rounded-champ border-2 border-vert bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-discret'

const nettoyer = (c: ContenuApres): ContenuApres => ({
  actions: c.actions.map((x) => x.trim()).filter(Boolean),
  essentiel: c.essentiel.map((x) => x.trim()).filter(Boolean),
  prompt: c.prompt.trim(),
  jour1: { ...c.jour1, enonce: c.jour1.enonce.trim(), exercice: nettoyerExercice(c.jour1.type, c.jour1.exercice), explication: c.jour1.explication.trim() },
  jour3: { titre: c.jour3.titre.trim(), intro: c.jour3.intro.trim(), prompt: c.jour3.prompt.trim() },
})
const completer = (l: string[], n: number) => [...l, ...Array<string>(Math.max(0, n - l.length)).fill('')]

export default function EditionApres() {
  const formateur = useFormateur()
  const { id = '' } = useParams()
  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') return <AccesRefuse email={formateur.email} />
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="quiz" estAdmin={formateur.est_admin}>
      <Edition key={id} quizId={id} />
    </EspaceFormateur>
  )
}

function Edition({ quizId }: { quizId: string }) {
  const [titre, setTitre] = useState<string>()
  const [contenu, setContenu] = useState<ContenuApres | null>(null)
  const [actif, setActif] = useState(false)
  const [modifie, setModifie] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  useTitreOnglet('Après la session', titre)
  useGardeSortie(modifie)

  useEffect(() => {
    lireApres(quizId).then(
      (r) => {
        const c = r.contenu
        setTitre(r.titre)
        setActif(r.actif)
        setContenu(c ? { ...c, actions: completer(c.actions, 3), essentiel: completer(c.essentiel, 3) } : VIDE)
      },
      (e) => setErreur(messageErreur(e)),
    )
  }, [quizId])

  const retour = (
    <Link to={`/formateur/quiz/${quizId}`} className="inline-flex min-h-[44px] items-center self-start font-semibold underline underline-offset-4">
      ← {titre?.trim() || 'La présentation'}
    </Link>
  )
  if (!contenu) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        {retour}
        <p role={erreur ? 'alert' : 'status'} className="text-lg">{erreur ?? 'Un instant…'}</p>
      </main>
    )
  }
  const c = contenu
  const changer = (partie: Partial<ContenuApres>) => {
    setContenu({ ...c, ...partie })
    setModifie(true)
    setInfo(null)
  }
  const erreurExercice = validerExercice(c.jour1.type, c.jour1.exercice)

  async function enregistrer(valide: boolean) {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      if (valide && erreurExercice) throw { message: `Exercice J+1 : ${erreurExercice}` }
      await enregistrerApres(quizId, nettoyer(c), valide)
      setActif(valide)
      setModifie(false)
      setInfo(valide ? 'Validé. La fiche et les exercices seront proposés aux groupes autorisés par l’administration.' : 'Brouillon enregistré. Rien n’est proposé aux participants.')
    } catch (e) {
      setErreur(messageErreur(e))
    }
    setOccupe(false)
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {retour}
      <div>
        <h1 className="text-3xl sm:text-4xl">Après la session</h1>
        <p className="mt-1 text-lg">Une fiche à garder, puis trois exercices de 3 minutes. Tu les écris une fois, ils resservent à chaque session.</p>
      </div>

      <Etape titre="La fiche" quand="En fin de session">
        <Liste titre="Premières actions à choisir" aide="Le participant en choisit une seule. Il peut aussi écrire la sienne." exemple="Reformuler un email délicat" valeurs={c.actions} max={4} longueur={60} onChange={(actions) => changer({ actions })} />
        <Liste titre="L’essentiel" aide="Les phrases à retenir de la journée." exemple="Relis toujours avant d’envoyer." valeurs={c.essentiel} max={5} longueur={140} onChange={(essentiel) => changer({ essentiel })} />
        <Champ titre="Le prompt du jour" valeur={c.prompt} max={800} onChange={(prompt) => changer({ prompt })} />
      </Etape>

      <Etape titre="Se souvenir" quand="J+1">
        <label className="flex flex-col gap-1.5">
          <span className="text-lg font-semibold">Type d’exercice</span>
          <select
            className="min-h-[56px] rounded-champ border-2 border-vert bg-blanc px-3 text-lg"
            value={c.jour1.type}
            onChange={(e) => {
              const type = e.target.value as TypeExercice
              changer({ jour1: { ...c.jour1, type, enonce: CONSIGNE_EXERCICE[type], exercice: nouvelExercice(type) } })
            }}
          >
            {TYPES.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <Champ titre="Consigne" valeur={c.jour1.enonce} max={200} onChange={(enonce) => changer({ jour1: { ...c.jour1, enonce } })} />
        <EditeurExercice key={c.jour1.type} id="jour1" type={c.jour1.type} exercice={c.jour1.exercice} onChange={(exercice) => changer({ jour1: { ...c.jour1, exercice } })} />
        <Champ titre="Pourquoi ? (facultatif)" valeur={c.jour1.explication} max={800} onChange={(explication) => changer({ jour1: { ...c.jour1, explication } })} />
      </Etape>

      <Etape titre="Essayer sur son vrai travail" quand="J+3">
        <Champ titre="Titre" exemple="Reformule un vrai email" valeur={c.jour3.titre} max={80} onChange={(v) => changer({ jour3: { ...c.jour3, titre: v } })} />
        <Champ titre="Consigne" exemple="Prends un email que tu dois écrire aujourd’hui." valeur={c.jour3.intro} max={200} onChange={(v) => changer({ jour3: { ...c.jour3, intro: v } })} />
        <Champ titre="Prompt à copier" valeur={c.jour3.prompt} max={800} onChange={(v) => changer({ jour3: { ...c.jour3, prompt: v } })} />
      </Etape>

      <Etape titre="Faire le point" quand="J+7">
        <p className="text-lg">Rien à écrire : le participant dit où il en est avec sa première action. C’est le même exercice pour toutes les présentations.</p>
      </Etape>

      <Carte className="flex flex-col gap-3 !p-5">
        <Interrupteur
          actif={actif}
          disabled={occupe}
          libelle="Proposer aux participants"
          aide={actif ? 'Seulement aux groupes que l’administration a autorisés. Tu choisis le groupe au lancement.' : 'Éteint : la session se termine comme aujourd’hui.'}
          onChange={(v) => void enregistrer(v)}
        />
        <Bouton type="button" disabled={occupe || !modifie} onClick={() => void enregistrer(actif)}>
          {occupe ? 'Enregistrement…' : modifie ? 'Enregistrer' : 'Enregistré'}
        </Bouton>
        {info && <p role="status" className="text-lg">{info}</p>}
        {erreur && <p role="alert" className="text-lg font-semibold">{erreur}</p>}
      </Carte>
    </main>
  )
}

function Etape({ titre, quand, children }: { titre: string; quand: string; children: ReactNode }) {
  return (
    <Carte className="flex flex-col gap-5 !p-5">
      <div>
        <p className="font-titre text-lg font-extrabold text-vert">{quand}</p>
        <h2 className="text-2xl">{titre}</h2>
      </div>
      {children}
    </Carte>
  )
}

function Champ({ titre, valeur, max, exemple, onChange }: { titre: string; valeur: string; max: number; exemple?: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-lg font-semibold">{titre}</span>
      <ChampExtensible className={CHAMP} value={valeur} maxLength={max} placeholder={exemple} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Liste({ titre, aide, exemple, valeurs, max, longueur, onChange }: { titre: string; aide: string; exemple: string; valeurs: string[]; max: number; longueur: number; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-lg font-semibold">{titre}</legend>
      <p className="text-base">{aide}</p>
      {valeurs.map((v, i) => (
        <ChampExtensible
          key={i}
          uneLigne
          className={CHAMP}
          value={v}
          maxLength={longueur}
          aria-label={`${titre}, ligne ${i + 1}`}
          placeholder={i === 0 ? exemple : undefined}
          onChange={(e) => onChange(valeurs.map((x, k) => (k === i ? e.target.value : x)))}
        />
      ))}
      {valeurs.length < max && (
        <button type="button" onClick={() => onChange([...valeurs, ''])} className="min-h-[44px] self-start text-base font-semibold text-vert underline underline-offset-4">
          Ajouter une ligne
        </button>
      )}
    </fieldset>
  )
}
