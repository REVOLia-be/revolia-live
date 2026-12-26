import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Bouton from '../Bouton'
import ChoixGroupe from '../apres/ChoixGroupe'
import { appelerRpc } from '../../lib/api'
import { lireGroupes, rattacherSession, type GroupesApres } from '../../lib/apres'
import { messageErreur } from '../../lib/erreurs'
import { lireModeAnimation, memoriserModeAnimation, type ModeAnimation } from '../../lib/modeAnimation'
import { preparerOnglet, type NouvelOnglet } from '../../lib/nouvelOnglet'
import { supabase } from '../../lib/supabase'

const formatLancee = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })

// Lancement d'un quiz en direct : partagé entre « Mes présentations » et l'éditeur.
export default function PanneauLancement({
  quizId,
  libelle = 'Lancer',
  desactive = false,
  raisonDesactive,
  essai = false,
  onNouvelOnglet,
}: {
  quizId: string
  libelle?: string
  desactive?: boolean
  raisonDesactive?: string
  /** Essai depuis « Bien démarrer » : un seul écran coché, pas de tables, et la fin ramène à « Bien démarrer ». */
  essai?: boolean
  /** Si présent : la session s'ouvre dans un nouvel onglet, et cette fonction est appelée ensuite. */
  onNouvelOnglet?: () => void
}) {
  const navigate = useNavigate()
  const [parTable, setParTable] = useState(false)
  const [mode, setMode] = useState<ModeAnimation>(() => (essai ? 'un_ecran' : lireModeAnimation()))
  const [noms, setNoms] = useState('')
  const [lancement, setLancement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null) // date de lancement d'une session non terminée de ce quiz, à confirmer

  // Exercices d'après session : quel groupe est dans la salle ? Une seule séance ce jour-là : elle est déjà choisie.
  const [groupes, setGroupes] = useState<GroupesApres | null>(null)
  const [groupe, setGroupe] = useState<string | null>(null)
  useEffect(() => {
    if (essai) return
    lireGroupes(quizId).then(
      (g) => {
        setGroupes(g)
        if (g.seances.length === 1) setGroupe(g.seances[0].id)
      },
      () => {}, // sans réponse, rien n'est proposé aux participants : le lancement continue
    )
  }, [quizId, essai])

  // Avant de lancer : y a-t-il déjà une session non terminée pour ce quiz ? La relancer la terminerait.
  async function verifierPuisLancer() {
    const onglet = onNouvelOnglet && preparerOnglet()
    setLancement(true)
    setErreur(null)
    try {
      const { data } = await supabase
        .from('sessions')
        .select('id, cree_le')
        .eq('quiz_id', quizId)
        .neq('etat', 'terminee')
        .order('cree_le', { ascending: false })
        .limit(1)
      const existante = data?.[0] as { cree_le: string } | undefined
      if (existante) {
        onglet?.fermer()
        const d = new Date(existante.cree_le)
        setEnCours(Number.isNaN(d.getTime()) ? 'une date inconnue' : formatLancee.format(d))
        setLancement(false)
        return
      }
    } catch {
      // la vérification est une aide : si elle échoue, le lancement continue
    }
    await lancer(onglet)
  }

  async function lancer(onglet: NouvelOnglet | undefined = onNouvelOnglet && preparerOnglet()) {
    setLancement(true)
    setErreur(null)
    setEnCours(null)
    try {
      const tables = noms
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean)
      const resultat = await appelerRpc<{ session_id: string; code: string }>('lancer_session', {
        p_quiz: quizId,
        p_mode_tables: parTable,
        p_noms_tables: parTable ? tables : null,
      })
      // Un échec ici ne bloque pas la formation : sans groupe, rien n'est proposé. Le groupe se choisit aussi dans les résultats.
      if (groupe) await rattacherSession(resultat.session_id, groupe).catch(() => {})
      if (!essai) memoriserModeAnimation(mode) // un essai ne change pas le réglage des vraies animations
      // Un écran : directement la projection (avec sa barre de commandes). Deux écrans : la régie, qui ouvre la projection.
      const adresse = `${mode === 'un_ecran' ? '/presenter' : '/formateur/regie'}/${resultat.session_id}${essai ? '?essai' : ''}`
      if (onglet?.aller(adresse)) {
        setLancement(false)
        onNouvelOnglet?.()
      } else navigate(adresse)
    } catch (e) {
      onglet?.fermer()
      setErreur(messageErreur(e))
      setLancement(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-lg font-semibold">J'anime avec</legend>
        {(
          [
            ['un_ecran', 'Un seul écran', "La projection s'ouvre directement. Bouge la souris pour faire apparaître les commandes, ou utilise ta télécommande."],
            ['deux_ecrans', 'Deux écrans', 'La régie reste sur ton ordinateur, la projection va sur le projecteur.'],
          ] as const
        ).map(([valeur, titre, aide]) => (
          <label key={valeur} className="flex min-h-[44px] items-start gap-3 py-1 text-lg">
            <input
              type="radio"
              name="mode-animation"
              value={valeur}
              checked={mode === valeur}
              onChange={() => setMode(valeur)}
              className="mt-1 h-6 w-6 shrink-0 accent-vert"
            />
            <span>
              <span className="font-semibold">{titre}</span>
              <span className="block text-base">{aide}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {!essai && (
        <>
          <label className="flex min-h-[44px] items-center gap-3 text-lg">
            <input
              type="checkbox"
              checked={parTable}
              onChange={(e) => setParTable(e.target.checked)}
              className="h-6 w-6 accent-vert"
            />
            Mode par table
          </label>
          <p className="-mt-2 text-base">Les participants choisissent leur table en arrivant. La salle garde une seule jauge : pas de comparaison entre tables.</p>
        </>
      )}
      {parTable && (
        <input
          value={noms}
          onChange={(e) => setNoms(e.target.value)}
          aria-label="Noms des tables, séparés par des virgules"
          placeholder="Noms des tables, séparés par des virgules (ex. Table 1, Table 2, Table 3)"
          className="min-h-[56px] w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg text-vertFonce placeholder:text-discret"
        />
      )}
      {groupes?.actif &&
        (groupes.seances.length > 0 ? (
          <ChoixGroupe groupes={groupes} valeur={groupe} onChange={setGroupe} />
        ) : (
          <p className="text-base">Aucune séance prévue aujourd’hui : la fiche et les exercices ne seront pas proposés.</p>
        ))}
      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {desactive && raisonDesactive && <p className="text-base">{raisonDesactive}</p>}
      {enCours ? (
        <div role="alertdialog" aria-label="Confirmer le lancement" className="flex flex-col gap-3 rounded-champ border-2 border-vert p-4">
          <p className="text-lg font-semibold">
            Une session de cette présentation est en cours (lancée le {enCours}). La lancer à nouveau la terminera. Continuer ?
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Bouton type="button" onClick={() => void lancer()} disabled={lancement}>
              {lancement ? 'Lancement…' : 'Oui, terminer et relancer'}
            </Bouton>
            <Bouton type="button" variante="secondaire" onClick={() => setEnCours(null)} disabled={lancement}>
              Non, annuler
            </Bouton>
          </div>
        </div>
      ) : (
        <Bouton type="button" onClick={() => void verifierPuisLancer()} disabled={lancement || desactive}>
          {lancement ? 'Lancement…' : libelle}
        </Bouton>
      )}
      <p className="text-base">
        {mode === 'un_ecran'
          ? "Sur l'écran projeté, la touche F (ou le bouton « Plein écran ») passe en plein écran. La modération des réponses reste dans la régie (« Ouvrir la régie » dans la barre)."
          : "Ouvre la régie pour piloter la session. Utilise ensuite « Ouvrir la projection » pour montrer la présentation aux participants. Sur l'écran projeté, la touche F (ou le bouton « Plein écran ») passe en plein écran."}
      </p>
    </div>
  )
}
