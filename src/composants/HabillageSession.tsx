// Branche la charte d'une session sur une route, sans que les pages aient à s'en occuper.
//   <Route path="/jouer/:code" element={<HabillageParCode zone="telephone"><Jouer /></HabillageParCode>} />
//   <Route path="/presenter/:sessionId" element={<HabillageParSession><Projection /></HabillageParSession>} />
// La charte et le logo de l'organisateur sont récupérés ensemble, une fois (cache de 60 s) ; en attendant, la page reste vide (pas de flash REVOLia → charte).
// Si la récupération échoue (réseau…), on affiche la page avec le thème REVOLia : elle gère ses propres erreurs.
import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import HabillageCharte, { type ZoneCharte } from './HabillageCharte'
import { assurerConnexionAnonyme } from '../lib/auth'
import { garderHabillage, secoursHabillage } from '../lib/secours'
import { FournisseurOrganisateur } from './LogosEnTete'
import {
  habillageEnCache,
  chargerHabillageParCode,
  chargerHabillageParSession,
  type HabillageDonnees,
} from '../lib/charte'

type Etat = { cle: string; habillage: HabillageDonnees } | null
type Resultat = { pret: boolean } & HabillageDonnees

const AUCUN: HabillageDonnees = { charte: null, organisateur: null }

function useHabillage(cle: string, charger: () => Promise<HabillageDonnees>): Resultat {
  const [etat, setEtat] = useState<Etat>(() => {
    const connu = cle ? habillageEnCache(cle) : undefined
    return cle && connu !== undefined ? { cle, habillage: connu } : null
  })

  useEffect(() => {
    if (!cle || etat?.cle === cle) return
    let actif = true
    charger()
      .then((habillage) => actif && setEtat({ cle, habillage }))
      .catch(() => actif && setEtat({ cle, habillage: AUCUN }))
    return () => {
      actif = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle])

  if (!cle) return { pret: true, ...AUCUN }
  if (etat && etat.cle === cle) return { pret: true, ...etat.habillage }
  return { pret: false, ...AUCUN }
}

/** Routes participant (/rejoindre/:code, /jouer/:code). */
export function HabillageParCode({ children, zone = 'telephone' }: { children: ReactNode; zone?: ZoneCharte }) {
  const { code = '' } = useParams()
  const { pret, charte, organisateur } = useHabillage(code ? `code:${code}` : '', () => chargerHabillageParCode(code, assurerConnexionAnonyme))
  if (!pret) return <div aria-busy="true" className="min-h-dvh" />
  return (
    <HabillageCharte charte={charte} zone={zone} key={code}>
      <FournisseurOrganisateur organisateur={organisateur}>{children}</FournisseurOrganisateur>
    </HabillageCharte>
  )
}

/** Sans connexion après un rechargement : la charte gardée sur l'ordinateur. */
function chargerAvecSecours(sessionId: string): Promise<HabillageDonnees> {
  const reseau = chargerHabillageParSession(sessionId)
  void reseau.then((h) => garderHabillage(sessionId, h)).catch(() => {})
  const copie = secoursHabillage(sessionId).then((h) => h ?? reseau)
  return Promise.race([reseau.catch(() => copie), copie])
}

/** Routes présentateur (/presenter/:sessionId, y compris /suivi). */
export function HabillageParSession({ children, zone = 'projete' }: { children: ReactNode; zone?: ZoneCharte }) {
  const { sessionId = '' } = useParams()
  const apercu = new URLSearchParams(useLocation().search).has('apercu')
  const { pret, charte, organisateur } = useHabillage(sessionId ? `session:${sessionId}` : '', () => (apercu ? chargerHabillageParSession(sessionId) : chargerAvecSecours(sessionId)))
  if (!pret) return <div aria-busy="true" className="min-h-dvh" />
  return (
    <HabillageCharte charte={charte} zone={zone} key={sessionId}>
      <FournisseurOrganisateur organisateur={organisateur}>{children}</FournisseurOrganisateur>
    </HabillageCharte>
  )
}
