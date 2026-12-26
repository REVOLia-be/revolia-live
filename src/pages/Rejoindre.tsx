import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import BandeauParticipant from '../composants/BandeauParticipant'
import Bouton from '../composants/Bouton'
import Mascotte from '../composants/Mascotte'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { appelerRpc } from '../lib/api'
import { assurerConnexionAnonyme } from '../lib/auth'
import EcranChargement from '../composants/EcranChargement'
import EcranPasCommence, { estPasEncoreCommence, estPeutEtreTermine } from '../composants/EcranPasCommence'
import { codeErreur, messageErreur } from '../lib/erreurs'
import { lireSalle, memoriserSalle, oublierSalle } from '../lib/memoire'
import { useTexte } from '../lib/adresse'

interface InfosSession {
  session_id: string
  titre: string
  mode_tables: boolean
  tables: { id: string; nom: string }[]
}

export default function Rejoindre() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const t = useTexte()
  const [infos, setInfos] = useState<InfosSession | null>(null)
  const [erreurChargement, setErreurChargement] = useState<string | null>(null)
  const [pasCommence, setPasCommence] = useState<false | 'attente' | 'termine'>(false) // le quiz existe mais n'a pas encore été lancé
  const [essai, setEssai] = useState(0)
  const reessayer = useCallback(() => setEssai((n) => n + 1), [])
  const [pseudo, setPseudo] = useState('')
  const [tableId, setTableId] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  useEffect(() => {
    let actif = true
    ;(async () => {
      try {
        await assurerConnexionAnonyme()
        const donnees = await appelerRpc<InfosSession>('infos_session', { p_code: code })
        if (!actif) return
        // Le code vise toujours la session ACTUELLE : si on avait mémorisé une ancienne session, on l'oublie (nouveau pseudo).
        const memorisee = lireSalle(code)
        if (memorisee && memorisee.sessionId !== donnees.session_id) oublierSalle(code)
        setPasCommence(false)
        setErreurChargement(null)
        if (memorisee && memorisee.sessionId === donnees.session_id) setPseudo((p) => p || memorisee.pseudo)
        setInfos(donnees)
      } catch (e) {
        if (!actif) return
        if (estPasEncoreCommence(codeErreur(e))) setPasCommence(estPeutEtreTermine(e) ? 'termine' : 'attente')
        else if (codeErreur(e) === 'P0002') {
          // Code inconnu : retour à l'accueil, message sous le champ et code conservé pour le corriger.
          navigate('/', { replace: true, state: { code, erreur: messageErreur(e) } })
        } else {
          setPasCommence(false)
          setErreurChargement(messageErreur(e))
        }
      }
    })()
    return () => {
      actif = false
    }
  }, [code, essai, navigate])

  async function valider(e: FormEvent) {
    e.preventDefault()
    if (!infos || !pseudo.trim() || envoi) return
    setEnvoi(true)
    setErreur(null)
    try {
      const resultat = await appelerRpc<{ session_id: string; pseudo: string }>('rejoindre_session', {
        p_code: code,
        p_pseudo: pseudo,
        p_table_id: infos.mode_tables ? tableId : null,
      })
      memoriserSalle(code, { sessionId: resultat.session_id, pseudo: resultat.pseudo })
      navigate(`/jouer/${code}`)
    } catch (e2) {
      setErreur(messageErreur(e2))
      setEnvoi(false)
    }
  }

  if (pasCommence) return <EcranPasCommence onReessayer={reessayer} peutEtreTermine={pasCommence === 'termine'} />

  if (erreurChargement) {
    return (
      <MiseEnPageParticipant>
        <Mascotte etat="reflexion" taille={132} anime />
        <h1 className="text-3xl">On ne trouve pas cette session</h1>
        <p className="text-lg">{erreurChargement}</p>
        <Bouton type="button" onClick={() => navigate('/')}>
          Entrer un autre code
        </Bouton>
      </MiseEnPageParticipant>
    )
  }

  if (!infos) {
    return <EcranChargement />
  }

  const peutEntrer = pseudo.trim() !== '' && (!infos.mode_tables || tableId !== null)

  return (
    <MiseEnPageParticipant
      centre={false}
      bandeau={
        <BandeauParticipant
          surtitre={infos.titre?.trim() || undefined}
          titre={infos.mode_tables ? t('Choisis ta table', 'Choisissez votre table') : t('Choisis ton pseudo', 'Choisissez votre pseudo')}
          mascotte="bienvenue"
        />
      }
    >
      <p className="text-lg">
        {infos.mode_tables
          ? t(
              "Touche ta table, puis choisis ton pseudo. Il s'affichera dans la salle, pas besoin de compte.",
              "Touchez votre table, puis choisissez votre pseudo. Il s'affichera dans la salle, pas besoin de compte.",
            )
          : "Il s'affichera dans la salle. Pas besoin de compte."}
      </p>
      <form onSubmit={valider} className="flex flex-col gap-4">
        {infos.mode_tables && (
          <div className="grid grid-cols-2 gap-3">
            {infos.tables.map((table) => (
              <Bouton
                key={table.id}
                type="button"
                variante={tableId === table.id ? 'principal' : 'secondaire'}
                aria-pressed={tableId === table.id}
                className="px-3"
                onClick={() => setTableId(table.id)}
              >
                {table.nom}
              </Bouton>
            ))}
          </div>
        )}

        {/* En mode par table, le pseudo n'apparaît qu'après le choix de la table : le clavier ne cache plus rien. */}
        {(!infos.mode_tables || tableId !== null) && (
          <label className="flex flex-col gap-2 text-base font-semibold">
          {t('Ton pseudo', 'Votre pseudo')}
          <input
            autoFocus
            value={pseudo}
            onChange={(e) => setPseudo(e.target.value)}
            maxLength={20}
            autoComplete="off"
            aria-label={t('Ton pseudo', 'Votre pseudo')}
            placeholder={t('Ton pseudo', 'Votre pseudo')}
            className="min-h-[64px] w-full rounded-champ border-2 border-trait bg-selectionDoux px-4 text-xl font-semibold text-vertFonce placeholder:font-normal placeholder:text-discret focus:border-vert"
          />
          </label>
        )}

        {erreur && (
          <p role="alert" className="rounded-champ border-2 border-vertFonce bg-fond px-4 py-3 text-lg font-semibold">
            {erreur}
          </p>
        )}
        <Bouton type="submit" disabled={!peutEntrer || envoi}>
          {envoi ? 'Un instant…' : 'Entrer dans la salle'}
        </Bouton>
      </form>
    </MiseEnPageParticipant>
  )
}
