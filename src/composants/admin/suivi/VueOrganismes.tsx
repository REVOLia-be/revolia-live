import { useState } from 'react'
import { correspond, jourCourt } from '../../../lib/suivi'
import { BOUTON_LEGER, Recherche } from '../../suivi/Elements'
import { dateHeure, modeCourt, nomOrganisme, type LigneSeance, type Pilotage } from './commun'
import type { OrganismeAdmin } from '../../../lib/suivi'
import HistoriqueIA from './HistoriqueIA'

// Un organisme par ligne : tout le réglage se fait dans sa fiche.
export default function VueOrganismes({ organismes, seances, pilotage }: { organismes: OrganismeAdmin[]; seances: LigneSeance[]; pilotage: Pilotage }) {
  const [recherche, setRecherche] = useState('')
  const [historique, setHistorique] = useState(false)
  const lignes = organismes
    .filter((o) => !recherche.trim() || correspond([o.nom, ...o.contacts.flatMap((c) => [c.nom, c.email ?? ''])].join(' '), recherche))
    .map((o) => {
      const siennes = seances.filter((s) => s.organisme?.id === o.id && !s.annulee)
      const visite = o.contacts.map((c) => c.derniere_visite_le ?? '').sort().at(-1)
      return {
        o,
        prochaine: siennes.find((s) => s.debut)?.debut ?? null,
        nombre: siennes.length,
        confirmees: siennes.filter((s) => s.statut_client === 'confirmee').length,
        aCompleter: siennes.filter((s) => s.aCompleter).length,
        visite: visite || null,
      }
    })

  return (
    <section aria-label="Organismes" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Recherche valeur={recherche} onChange={setRecherche} exemple="Organisme ou contact…" />
        <button type="button" className={BOUTON_LEGER} onClick={() => setHistorique(true)}>
          Actions de l’IA
        </button>
        {historique && <HistoriqueIA onFermer={() => setHistorique(false)} />}
      </div>
      {lignes.length === 0 ? (
        <p className="rounded-carte border border-trait bg-blanc p-5 text-base">Aucun organisme ne correspond.</p>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-carte border border-trait bg-blanc lg:block">
            <table className="w-full text-left text-base">
              <thead className="bg-brume text-sm text-gris">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Organisme</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Prochaine séance</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Séances à venir</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Page client</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Emails</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Dernière visite</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map(({ o, prochaine, nombre, confirmees, aCompleter, visite }) => (
                  <tr key={o.id} onClick={() => pilotage.ouvrir({ organisme: o.id })} className="cursor-pointer border-t border-trait transition-colors hover:bg-selectionDoux">
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          pilotage.ouvrir({ organisme: o.id })
                        }}
                        className="text-left font-semibold leading-snug [overflow-wrap:anywhere] hover:underline"
                      >
                        {nomOrganisme(o)}
                      </button>
                      <span className="block text-sm text-gris">{o.contacts.length > 0 ? o.contacts.map((c) => c.nom).join(', ') : o.suivi_client ? 'Aucun contact' : ''}</span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{jourCourt(prochaine)}</td>
                    <td className="px-3 py-3">
                      <span className="tabular-nums">{nombre}</span> <span className="text-sm text-gris">dont {confirmees} confirmée{confirmees > 1 ? 's' : ''}</span>
                      {aCompleter > 0 && <span className="block text-sm font-semibold">{aCompleter} à compléter</span>}
                    </td>
                    <td className="px-3 py-3">{o.suivi_client ? 'Oui' : <span className="text-gris">Non</span>}</td>
                    <td className="px-3 py-3">{modeCourt(o)}</td>
                    <td className="px-5 py-3 text-sm text-gris">{dateHeure(visite)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc lg:hidden">
            {lignes.map(({ o, prochaine, nombre, aCompleter }) => (
              <li key={o.id}>
                <button type="button" onClick={() => pilotage.ouvrir({ organisme: o.id })} className="flex w-full flex-col gap-0.5 px-4 py-3 text-left">
                  <span className="font-semibold leading-snug [overflow-wrap:anywhere]">{nomOrganisme(o)}</span>
                  <span className="text-sm text-gris">
                    {nombre} séance{nombre > 1 ? 's' : ''} à venir{prochaine && ` · prochaine ${jourCourt(prochaine)}`}
                  </span>
                  <span className="text-sm text-gris">{o.suivi_client ? `Page client · emails : ${modeCourt(o).toLowerCase()}` : 'Pas de page client'}</span>
                  {aCompleter > 0 && (
                    <span className="text-sm font-semibold">
                      {aCompleter} séance{aCompleter > 1 ? 's' : ''} à compléter
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
