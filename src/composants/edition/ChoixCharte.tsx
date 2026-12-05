// Bloc « Charte graphique » de l'éditeur de quiz : REVOLia + les chartes attribuées au formateur (l'admin les voit toutes).
import { useEffect, useState } from 'react'
import Carte from '../Carte'
import ApercuCharte from '../admin/chartes/ApercuCharte'
import { Pastilles } from '../admin/chartes/ui'
import { mesChartes, type CharteChoisissable } from '../../lib/charte'
import { messageErreur } from '../../lib/erreurs'

const COULEURS_REVOLIA = ['#00824d', '#004d3d', '#80bf9e', '#030159']

function Carte1({ actif, nom, sous, couleurs, onChoisir }: { actif: boolean; nom: string; sous: string; couleurs: string[]; onChoisir: () => void }) {
  return (
    <div
      role="radio"
      aria-checked={actif}
      tabIndex={0}
      onClick={onChoisir}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onChoisir()
        }
      }}
      className={`flex min-h-[72px] cursor-pointer items-center gap-4 rounded-champ border-2 px-4 py-3.5 ${actif ? 'border-vert bg-doux' : 'border-trait'}`}
    >
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-pilule border-2 border-vert">
        {actif && <span className="h-3 w-3 rounded-pilule bg-vert" />}
      </span>
      <div className="flex-1">
        <div className="text-lg font-bold leading-6">{nom}</div>
        <div className="text-sm">{sous}</div>
      </div>
      <Pastilles couleurs={couleurs} />
    </div>
  )
}

export default function ChoixCharte({ charteId, onChange }: { charteId: string | null; onChange: (id: string | null) => void }) {
  const [chartes, setChartes] = useState<CharteChoisissable[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let actif = true
    mesChartes()
      .then((l) => actif && setChartes(l))
      .catch((e) => actif && setErreur(messageErreur(e)))
    return () => {
      actif = false
    }
  }, [])

  const choisie = chartes?.find((c) => c.id === charteId) ?? null
  // Aucune charte attribuée et le quiz est en REVOLia : le bloc n'apporte rien, on ne l'affiche pas.
  if (chartes && chartes.length === 0 && charteId === null) return null

  return (
    <Carte className="flex flex-col gap-4 border-2 border-vert" aria-labelledby="t-charte">
      <div>
        <h2 id="t-charte" className="text-2xl">
          Charte graphique
        </h2>
        <p className="mt-1">Choisis l’apparence de l’écran projeté et des téléphones des participants pour ce quiz. Ton espace formateur ne change pas.</p>
      </div>
      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}
      <div role="radiogroup" aria-labelledby="t-charte" className="flex flex-col gap-3">
        <Carte1 actif={charteId === null} nom="REVOLia" sous="Charte par défaut · tutoiement" couleurs={COULEURS_REVOLIA} onChoisir={() => onChange(null)} />
        {(chartes ?? []).map((c) => (
          <Carte1
            key={c.id}
            actif={charteId === c.id}
            nom={c.nom}
            sous={`Charte attribuée par l’administrateur · ${c.adresse === 'vous' ? 'vouvoiement' : 'tutoiement'}`}
            couleurs={[c.couleurs.principale, c.couleurs.foncee, c.couleurs.accent, c.couleurs.fond]}
            onChoisir={() => onChange(c.id)}
          />
        ))}
        {chartes && charteId !== null && !choisie && (
          <p className="text-base font-semibold">La charte actuelle de ce quiz ne t’est plus attribuée. Tu peux la garder ou choisir une autre charte.</p>
        )}
      </div>
      {(choisie || charteId === null) && chartes && (
        <ApercuCharte charte={choisie} largeurProjete={440} largeurTelephone={156} libelleProjete="Écran projeté" libelleTelephone="Téléphone" />
      )}
      <p className="text-[15px] leading-snug">
        <b>La charte est figée au lancement de la session.</b> Si tu la changes ici après le lancement, la session en cours garde celle qu’elle a déjà ; la nouvelle s’applique à la prochaine session. Elle ne s’applique qu’à l’écran projeté et aux téléphones : l’adresse sous le QR code reste quiz.revolia.be.
      </p>
    </Carte>
  )
}
