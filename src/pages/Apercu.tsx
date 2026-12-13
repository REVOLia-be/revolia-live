import { useEffect, useState } from 'react'
import HabillageCharte from '../composants/HabillageCharte'
import JaugeCollective from '../composants/JaugeCollective'
import { FournisseurOrganisateur } from '../composants/LogosEnTete'
import MiseEnPagePresentateur from '../composants/MiseEnPagePresentateur'
import EcranAtelier from '../composants/presentateur/EcranAtelier'
import EcranQuestion from '../composants/presentateur/EcranQuestion'
import { bloquerAppelsServeur } from '../lib/api'
import { etatPourApercu, TYPE_MESSAGE_APERCU, TYPE_MESSAGE_PRET, type DonneesApercu } from '../lib/apercu'
import { figerHorloge } from '../lib/horloge'
import { imposerModeProjectionLocal } from '../lib/projection'
import { VueParticipant } from './Jouer'

// APERÇU DE L'ÉDITEUR (/formateur/apercu), affiché dans une fenêtre isolée (iframe) de l'éditeur de quiz.
// Il reçoit la question en cours de modification par message (même origine seulement) et l'affiche avec les
// vrais écrans du téléphone ou de la projection. Garanties :
//   - aucune fonction du serveur n'est appelée (bloquerAppelsServeur) : pas de session, pas de participant, pas de réponse ;
//   - l'horloge est figée : le compte à rebours ne tourne pas (temps plein affiché) ;
//   - la bonne réponse n'est jamais transmise (voir src/lib/apercu.ts) ;
//   - le mode clair/foncé choisi ici ne change pas le choix mémorisé sur l'ordinateur.
// L'iframe est inerte côté éditeur : on ne peut ni cliquer ni tabuler dedans.

const INSTANT = Date.now()
let isolee = false
/** À l'ouverture de cette page seulement (jamais à l'import : le module fait partie de l'application). */
function isolerFenetre() {
  if (isolee) return
  isolee = true
  bloquerAppelsServeur()
  figerHorloge(INSTANT)
}

export default function Apercu() {
  isolerFenetre()
  const [donnees, setDonnees] = useState<DonneesApercu | null>(null)

  useEffect(() => {
    function recevoir(e: MessageEvent) {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const m = e.data as { type?: string; donnees?: DonneesApercu }
      if (m?.type === TYPE_MESSAGE_APERCU && m.donnees) setDonnees(m.donnees)
    }
    window.addEventListener('message', recevoir)
    window.parent.postMessage({ type: TYPE_MESSAGE_PRET }, window.location.origin)
    return () => window.removeEventListener('message', recevoir)
  }, [])

  useEffect(() => {
    if (donnees?.vue === 'projection') imposerModeProjectionLocal(donnees.mode)
  }, [donnees?.vue, donnees?.mode])

  // L'horloge figée ne redessine jamais l'écran : on redemande l'ajustement du texte projeté une fois la mise en page posée
  // (polices, photos), comme le ferait un redimensionnement de la fenêtre.
  useEffect(() => {
    if (!donnees) return
    const relancer = () => window.dispatchEvent(new Event('resize'))
    const t1 = window.setTimeout(relancer, 60)
    const t2 = window.setTimeout(relancer, 400)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
    }
  }, [donnees])

  if (!donnees) return <div aria-busy="true" className="min-h-dvh bg-blanc" />

  const etat = etatPourApercu(donnees, INSTANT)
  const zone = donnees.vue === 'projection' ? 'projete' : 'telephone'
  const secondes = donnees.question.type === 'atelier' ? null : donnees.question.duree_secondes

  return (
    <HabillageCharte charte={donnees.charte} zone={zone} key={`${zone}-${donnees.charte?.nom ?? 'revolia'}`}>
      <FournisseurOrganisateur organisateur={donnees.charte ? null : donnees.organisateur}>
        {donnees.vue === 'projection' ? (
          <MiseEnPagePresentateur haut={<JaugeCollective jauge={etat.jauge} variante="grande" />} plein>
            {etat.question?.type === 'atelier' ? (
              <EcranAtelier etat={etat} />
            ) : (
              <EcranQuestion key={etat.question?.id} etat={etat} secondes={secondes} totalReponses={0} />
            )}
          </MiseEnPagePresentateur>
        ) : (
          <VueParticipant
            key={etat.question?.id}
            etat={etat}
            decalage={0}
            secondes={secondes}
            recharger={() => undefined}
            connexionPerdue={false}
          />
        )}
      </FournisseurOrganisateur>
    </HabillageCharte>
  )
}
