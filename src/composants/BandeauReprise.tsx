import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { lienReprise } from '../lib/modeAnimation'
import { supabase } from '../lib/supabase'

const JOURS = 7 // au-delà, une session oubliée ne s'impose plus à l'accueil (elle reste dans « Quiz lancés »)
const formatLancee = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

interface SessionEnCours {
  id: string
  titre: string
  code: string
  cree_le: string
}

// Accueil formateur : retrouver d'un clic la dernière session lancée et pas encore terminée.
// Simple raccourci vers la page « Quiz lancés » : si la lecture échoue, le bandeau ne s'affiche pas.
export default function BandeauReprise() {
  const [sessions, setSessions] = useState<SessionEnCours[]>([])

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
  const { adresse, libelle } = lienReprise(derniere.id)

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
      <Link
        to={adresse}
        className="inline-flex min-h-[44px] items-center justify-center rounded-champ bg-bouton px-5 font-titre text-base font-extrabold text-surBouton transition-colors hover:bg-boutonSurvol"
      >
        {libelle}
      </Link>
      <Link to="/formateur/sessions" className="inline-flex min-h-[44px] items-center text-base font-semibold underline underline-offset-4">
        {sessions.length > 1 ? `Voir les ${sessions.length} sessions en cours` : 'Voir dans Quiz lancés'}
      </Link>
    </section>
  )
}
