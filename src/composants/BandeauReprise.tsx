import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Bouton from './Bouton'
import LiensReprise from './LiensReprise'
import { appelerRpc } from '../lib/api'
import { messageErreur } from '../lib/erreurs'
import { supabase } from '../lib/supabase'

const JOURS = 7 // au-delà, une session oubliée ne s'impose plus à l'accueil (elle reste dans « Mes sessions »)
const formatLancee = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

const CLASSE_LIEN = 'inline-flex min-h-[44px] items-center text-base font-semibold underline underline-offset-4'

interface SessionEnCours {
  id: string
  titre: string
  code: string
  cree_le: string
}

// Accueil formateur : retrouver d'un clic la dernière session lancée et pas encore terminée.
// Simple raccourci vers la page « Mes sessions » : si la lecture échoue, le bandeau ne s'affiche pas.
export default function BandeauReprise() {
  const [sessions, setSessions] = useState<SessionEnCours[]>([])
  const [confirmer, setConfirmer] = useState(false)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let actif = true
    void supabase
      .from('sessions')
      .select('id, titre, code, cree_le')
      .neq('etat', 'terminee')
      .gte('cree_le', new Date(Date.now() - JOURS * 86_400_000).toISOString())
      .order('cree_le', { ascending: false })
      .then(({ data }) => actif && setSessions((data ?? []) as SessionEnCours[]))
    return () => {
      actif = false
    }
  }, [])

  const derniere = sessions[0]
  if (!derniere) return null

  async function terminer() {
    setEnvoi(true)
    setErreur(null)
    try {
      await appelerRpc('archiver_session', { p_session: derniere.id })
      setSessions((liste) => liste.filter((s) => s.id !== derniere.id))
      setConfirmer(false)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <section aria-labelledby="t-reprise" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-carte border-2 border-vert bg-selectionDoux px-5 py-4">
      <div className="min-w-0 flex-1 basis-60">
        <h2 id="t-reprise" className="flex items-center gap-2 text-sm font-semibold text-gris">
          <span aria-hidden className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-vert" />
          Session en cours
        </h2>
        <p className="break-words font-titre text-xl font-extrabold leading-snug">{derniere.titre}</p>
        <p className="text-sm text-gris">
          Lancée le {formatLancee.format(new Date(derniere.cree_le))} · Code{' '}
          <span className="font-bold tracking-widest text-vertFonce">{derniere.code}</span>
        </p>
      </div>
      <LiensReprise
        sessionId={derniere.id}
        classePrincipale="inline-flex min-h-[44px] items-center justify-center rounded-champ bg-bouton px-5 font-titre text-base font-extrabold text-surBouton transition-colors hover:bg-boutonSurvol"
        classeSecondaire="inline-flex min-h-[44px] items-center justify-center rounded-champ border-2 border-boutonContour bg-boutonSecondaire px-5 font-titre text-base font-extrabold text-boutonContour transition-colors hover:border-bouton hover:bg-bouton hover:text-surBouton"
      />
      <div className="flex basis-full flex-wrap items-center gap-x-6">
        {!confirmer && (
          <button type="button" onClick={() => setConfirmer(true)} className={CLASSE_LIEN}>
            Terminer la session…
          </button>
        )}
        <Link to="/formateur/sessions" className={CLASSE_LIEN}>
          {sessions.length > 1 ? `Voir les ${sessions.length} sessions en cours` : 'Voir dans Mes sessions'}
        </Link>
      </div>
      {confirmer && (
        <div role="alertdialog" aria-label="Confirmer la fin de la session" className="flex basis-full flex-wrap items-center gap-x-4 gap-y-3 border-t border-trait pt-3">
          <p className="min-w-0 flex-1 basis-60 text-base font-semibold">
            Terminer cette session ? Les participants ne pourront plus y répondre. Ses résultats restent disponibles dans « Mes sessions ».
          </p>
          <Bouton type="button" className="!min-h-[44px] !w-auto px-5 !text-base" onClick={() => void terminer()} disabled={envoi}>
            {envoi ? 'Un instant…' : 'Oui, terminer'}
          </Bouton>
          <button type="button" autoFocus onClick={() => setConfirmer(false)} disabled={envoi} className={CLASSE_LIEN}>
            Non, garder
          </button>
          {erreur && (
            <p role="alert" className="basis-full text-base font-semibold">
              {erreur}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
