import { useState, type FormEvent } from 'react'
import { reglerEmails, type ReglagesEmails as Reglages } from '../../../lib/suivi'
import Fenetre from '../../Fenetre'
import { Avis, BOUTON } from '../../suivi/Elements'
import { useAction } from './commun'

const CHAMP = 'min-h-[48px] rounded-champ border border-trait bg-blanc px-4 text-base text-encre'

export default function ReglagesEmails({ reglages, recharger, onFermer }: { reglages: Reglages; recharger: () => Promise<void>; onFermer: () => void }) {
  const [repondreA, setRepondreA] = useState(reglages.repondre_a ?? '')
  const [copie, setCopie] = useState(reglages.copie_cachee ?? '')
  const [signature, setSignature] = useState(reglages.signature)
  const { occupe, erreur, info, agir } = useAction(recharger)

  function enregistrer(ev: FormEvent) {
    ev.preventDefault()
    void agir(async () => {
      await reglerEmails(repondreA, copie, signature)
      return 'Réglages enregistrés.'
    })
  }

  return (
    <Fenetre
      titre="Réglages des emails"
      fermerDehors={false}
      onFermer={onFermer}
      pied={
        <div className="flex justify-end">
          <button type="submit" form="reglages-emails" className={`${BOUTON} max-sm:w-full`} disabled={occupe}>
            {occupe ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      }
    >
      <form id="reglages-emails" className="flex flex-col gap-4" onSubmit={enregistrer}>
        <label className="flex flex-col gap-1">
          <span className="text-base font-semibold">Les réponses des clients arrivent à</span>
          <input type="email" className={CHAMP} value={repondreA} onChange={(ev) => setRepondreA(ev.target.value)} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-base font-semibold">Copie cachée de chaque email à</span>
          <input type="email" className={CHAMP} value={copie} onChange={(ev) => setCopie(ev.target.value)} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-base font-semibold">Signature</span>
          <input type="text" className={CHAMP} value={signature} maxLength={200} onChange={(ev) => setSignature(ev.target.value)} />
        </label>
        {info && <Avis>{info}</Avis>}
        {erreur && <Avis erreur>{erreur}</Avis>}
      </form>
    </Fenetre>
  )
}
