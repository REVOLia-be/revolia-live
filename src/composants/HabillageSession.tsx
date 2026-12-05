// Branche la charte d'une session sur une route, sans que les pages aient à s'en occuper.
//   <Route path="/jouer/:code" element={<HabillageParCode zone="telephone"><Jouer /></HabillageParCode>} />
//   <Route path="/presenter/:sessionId" element={<HabillageParSession><Presenter /></HabillageParSession>} />
// La charte est récupérée une fois (cache de 60 s) ; en attendant, la page reste vide (pas de flash REVOLia → charte).
// Si la récupération échoue (réseau…), on affiche la page avec le thème REVOLia : elle gère ses propres erreurs.
import { useEffect, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import HabillageCharte, { type ZoneCharte } from './HabillageCharte'
import { assurerConnexionAnonyme } from '../lib/auth'
import {
  charteEnCache,
  chargerCharteParCode,
  chargerCharteParSession,
  type ChartesSession,
} from '../lib/charte'

type Etat = { cle: string; charte: ChartesSession | null } | null

function useCharte(cle: string, charger: () => Promise<ChartesSession | null>): { pret: boolean; charte: ChartesSession | null } {
  const [etat, setEtat] = useState<Etat>(() => {
    const connue = cle ? charteEnCache(cle) : undefined
    return cle && connue !== undefined ? { cle, charte: connue } : null
  })

  useEffect(() => {
    if (!cle || etat?.cle === cle) return
    let actif = true
    charger()
      .then((charte) => actif && setEtat({ cle, charte }))
      .catch(() => actif && setEtat({ cle, charte: null }))
    return () => {
      actif = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])

  if (!cle) return { pret: true, charte: null }
  if (etat && etat.cle === cle) return { pret: true, charte: etat.charte }
  return { pret: false, charte: null }
}

/** Routes participant (/rejoindre/:code, /jouer/:code). */
export function HabillageParCode({ children, zone = 'telephone' }: { children: ReactNode; zone?: ZoneCharte }) {
  const { code = '' } = useParams()
  const { pret, charte } = useCharte(code ? `code:${code}` : '', () => chargerCharteParCode(code, assurerConnexionAnonyme))
  if (!pret) return <div aria-busy="true" className="min-h-dvh" />
  return (
    <HabillageCharte charte={charte} zone={zone} key={code}>
      {children}
    </HabillageCharte>
  )
}

/** Routes présentateur (/presenter/:sessionId, y compris /suivi). */
export function HabillageParSession({ children, zone = 'projete' }: { children: ReactNode; zone?: ZoneCharte }) {
  const { sessionId = '' } = useParams()
  const { pret, charte } = useCharte(sessionId ? `session:${sessionId}` : '', () => chargerCharteParSession(sessionId))
  if (!pret) return <div aria-busy="true" className="min-h-dvh" />
  return (
    <HabillageCharte charte={charte} zone={zone} key={sessionId}>
      {children}
    </HabillageCharte>
  )
}
