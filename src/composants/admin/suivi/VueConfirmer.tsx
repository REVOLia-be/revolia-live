import { useState } from 'react'
import { lienInvitation } from '../../../lib/accueil'
import { confirmerDemande, refuserDemande, type DemandeIA } from '../../../lib/administrationIA'
import { FicheExistante, type FicheContact } from '../../../lib/suivi'
import { Avis, BOUTON, BOUTON_LEGER } from '../../suivi/Elements'
import { phraseBilan } from '../ContactsSuivi'
import { dateHeure, useAction, type Pilotage } from './commun'

// Ce que Claude ou ChatGPT a préparé et n'a pas le droit de faire : rien ne change avant le clic, ici.
export default function VueConfirmer({ demandes, pilotage }: { demandes: DemandeIA[] | null; pilotage: Pilotage }) {
  const { occupe, erreur, info, agir } = useAction(pilotage.recharger)
  // Un échec s'affiche sur sa demande, pas en haut de la page.
  const [derniere, setDerniere] = useState<string | null>(null)
  const [existante, setExistante] = useState<{ demande: string; fiche: FicheContact } | null>(null)
  const [invite, setInvite] = useState<string | null>(null)
  const [copie, setCopie] = useState<'copie' | 'refuse' | null>(null)

  function lancer(d: DemandeIA, action: () => Promise<string>) {
    setDerniere(d.id)
    setExistante(null)
    setInvite(null)
    setCopie(null)
    void agir(action)
  }

  const confirmer = (d: DemandeIA, fiche?: string) =>
    lancer(d, async () => {
      try {
        const r = await confirmerDemande(d.id, fiche)
        if (r.invite) setInvite(r.invite)
        const texte = [`C’est fait : ${d.resume}.`, r.bilan && phraseBilan(r.bilan, true), r.coupe && `L’accès de ${r.coupe} est coupé.`].filter(Boolean).join(' ')
        return r.notion ? await pilotage.relireNotion(texte) : texte
      } catch (e) {
        if (e instanceof FicheExistante) setExistante({ demande: d.id, fiche: e.fiche })
        throw e
      }
    })

  const refuser = (d: DemandeIA) =>
    lancer(d, async () => {
      await refuserDemande(d.id)
      return 'Demande refusée. Rien n’a changé.'
    })

  async function copier(lien: string) {
    try {
      await navigator.clipboard.writeText(lien)
      setCopie('copie')
    } catch {
      setCopie('refuse')
    }
  }

  return (
    <section aria-label="À confirmer" className="flex max-w-3xl flex-col gap-4">
      <p className="text-base text-gris">Demandes préparées depuis Claude ou ChatGPT. Rien ne change tant que tu ne confirmes pas.</p>
      {info && <Avis>{info}</Avis>}
      {invite && (
        <div className="flex flex-col items-start gap-2 rounded-carte border border-trait bg-blanc p-5">
          <p className="text-base">Aucun email n’est parti. Copie le lien d’invitation et mets-le dans ton message à {invite}.</p>
          <button type="button" className={BOUTON_LEGER} onClick={() => void copier(lienInvitation(invite))}>
            {copie === 'copie' ? 'Lien copié' : 'Copier le lien'}
          </button>
          {copie === 'refuse' && <p className="text-base [overflow-wrap:anywhere]">À copier à la main : {lienInvitation(invite)}</p>}
        </div>
      )}
      {demandes?.length === 0 && (
        <p className="rounded-carte border border-trait bg-blanc p-5 text-base">Rien à confirmer. Les demandes déjà traitées sont dans « Organismes », « Actions de l’IA ».</p>
      )}
      {demandes && demandes.length > 0 && (
        <ul className="flex flex-col gap-4">
          {demandes.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc p-5">
              <div>
                <h2 className="text-xl leading-snug [overflow-wrap:anywhere]">{d.resume.replace(/ :/g, '\u00a0:')}</h2>
                <p className="mt-1 text-sm text-gris">
                  Demandé depuis {d.application || 'une application'}, {dateHeure(d.cree_le)}. S’efface {dateHeure(d.expire_le)}.
                </p>
              </div>
              {/* Longue liste de participants : elle défile, les boutons restent visibles. */}
              <ul className="flex max-h-72 list-disc flex-col gap-1 overflow-y-auto pl-5 text-base" tabIndex={d.effets.length > 8 ? 0 : undefined} aria-label="Ce qui va se passer">
                {d.effets.map((e, i) => (
                  <li key={i} className={`[overflow-wrap:anywhere] ${e.startsWith('Attention') ? 'font-semibold' : ''}`}>
                    {e}
                  </li>
                ))}
              </ul>
              {derniere === d.id && erreur && <Avis erreur>{erreur}</Avis>}
              <div className="flex flex-wrap gap-3">
                {existante?.demande === d.id ? (
                  <button type="button" className={BOUTON} disabled={occupe} onClick={() => confirmer(d, existante.fiche.notion_id)}>
                    Confirmer avec la fiche de {existante.fiche.nom || existante.fiche.email}
                  </button>
                ) : (
                  <button type="button" className={BOUTON} disabled={occupe} aria-label={`Confirmer : ${d.resume}`} onClick={() => confirmer(d)}>
                    {occupe && derniere === d.id ? 'Un instant…' : 'Confirmer'}
                  </button>
                )}
                <button type="button" className={BOUTON_LEGER} disabled={occupe} aria-label={`Refuser : ${d.resume}`} onClick={() => refuser(d)}>
                  Refuser
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
