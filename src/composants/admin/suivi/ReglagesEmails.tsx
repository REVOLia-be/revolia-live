import { useState, type FormEvent } from 'react'
import { reglerEmails, reglerFormateur, type FormateurAdmin, type ReglagesEmails as Reglages } from '../../../lib/suivi'
import Fenetre from '../../Fenetre'
import { Avis, BOUTON } from '../../suivi/Elements'
import { useAction } from './commun'

const CHAMP = 'min-h-[48px] rounded-champ border border-trait bg-blanc px-4 text-base text-encre'

export default function ReglagesEmails({ reglages, formateurs, recharger, onFermer }: { reglages: Reglages; formateurs: FormateurAdmin[]; recharger: () => Promise<void>; onFermer: () => void }) {
  const [repondreA, setRepondreA] = useState(reglages.repondre_a ?? '')
  const [copie, setCopie] = useState(reglages.copie_cachee ?? '')
  const [signature, setSignature] = useState(reglages.signature)
  const { occupe, erreur, info, agir } = useAction(recharger)

  // Chaque case s'enregistre tout de suite, sans attendre le bouton « Enregistrer » des adresses.
  function regler(f: FormateurAdmin, rappels: boolean) {
    void agir(async () => {
      await reglerFormateur(f.id, rappels)
      return rappels ? `Rappels activés pour ${f.nom}.` : `Rappels coupés pour ${f.nom}.`
    })
  }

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
        {formateurs.length > 0 && (
          <fieldset className="flex flex-col gap-1 border-t border-trait pt-4">
            <legend className="sr-only">Rappels aux formateurs</legend>
            <p className="text-base font-semibold" aria-hidden>
              Rappels aux formateurs
            </p>
            <p className="text-sm text-gris">Un email 7 jours et 2 jours avant chaque séance confirmée. Ils partent seuls. La case s’enregistre tout de suite.</p>
            {formateurs.map((f) => (
              <label key={f.id} className="flex min-h-[48px] items-center gap-3 text-base">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-vert" checked={f.rappels} disabled={occupe || (!f.rappels && !f.email)} onChange={(ev) => regler(f, ev.target.checked)} />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {f.nom} <span className="text-sm text-gris">{f.email ?? 'pas d’email dans Notion'}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {info && <Avis>{info}</Avis>}
        {erreur && <Avis erreur>{erreur}</Avis>}
      </form>
    </Fenetre>
  )
}
