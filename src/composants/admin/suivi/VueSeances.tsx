import { useState } from 'react'
import { cleMois, correspond, horaire, jourCourt, participantsPrevus, type FormateurAdmin, type InscriptionsAdmin, type OrganismeAdmin } from '../../../lib/suivi'
import CalendrierMois from '../../suivi/CalendrierMois'
import { BlocDate, Choix, LIEN, Recherche } from '../../suivi/Elements'
import { dansLesJours, nomOrganisme, type LigneSeance, type Pilotage } from './commun'
import { EtatListe, Manques, PastilleStatut } from './Pastilles'

// Toutes les séances à venir : filtres, recherche, liste ou calendrier.

export type FiltreSeances = 'toutes' | 'a_completer' | 'semaine' | 'confirmees' | 'reservees' | 'annulees'

const FILTRES: { cle: FiltreSeances; libelle: string; garde: (s: LigneSeance, maintenant: number) => boolean }[] = [
  { cle: 'toutes', libelle: 'Toutes', garde: (s) => !s.annulee },
  { cle: 'a_completer', libelle: 'À compléter', garde: (s) => s.aCompleter },
  { cle: 'semaine', libelle: '7 jours', garde: (s, m) => dansLesJours(s, 7, m) },
  { cle: 'confirmees', libelle: 'Confirmées', garde: (s) => s.statut_client === 'confirmee' },
  { cle: 'reservees', libelle: 'Pas confirmées', garde: (s) => !s.annulee && !s.statut_client },
  { cle: 'annulees', libelle: 'Annulées', garde: (s) => s.annulee },
]

const lieu = (s: LigneSeance) => (s.en_ligne ? 'En ligne' : (s.lieu ?? 'Lieu à confirmer'))

export default function VueSeances({
  seances,
  organismes,
  formateurs,
  listes,
  maintenant,
  lire,
  changer,
  pilotage,
}: {
  seances: LigneSeance[]
  organismes: OrganismeAdmin[]
  formateurs: FormateurAdmin[]
  listes: InscriptionsAdmin['seances']
  maintenant: number
  lire: (cle: string) => string
  changer: (valeurs: Record<string, string | null>) => void
  pilotage: Pilotage
}) {
  const [recherche, setRecherche] = useState('')
  const filtre = FILTRES.find((f) => f.cle === lire('filtre')) ?? FILTRES[0]
  const chez = lire('chez')
  const donnePar = lire('formateur')
  const calendrier = lire('affichage') === 'calendrier'

  const base = seances.filter(
    (s) =>
      (!chez || s.organisme?.id === chez) &&
      (!donnePar || (donnePar === 'aucun' ? s.formateurs.length === 0 : s.formateurs.some((f) => f.id === donnePar))) &&
      (!recherche.trim() ||
        correspond([s.titre, s.sequence, nomOrganisme(s.organisme), lieu(s), s.numero_po, s.statut_notion, ...s.contacts.map((c) => c.nom), ...s.formateurs.map((f) => f.nom)].filter(Boolean).join(' '), recherche)),
  )
  const visibles = base.filter((s) => filtre.garde(s, maintenant))
  const mois = /^\d{4}-(0[1-9]|1[0-2])$/.test(lire('mois')) ? lire('mois') : cleMois(visibles.find((s) => s.debut)?.debut ?? maintenant)
  const filtree = Boolean(recherche.trim() || chez || donnePar || filtre.cle !== 'toutes')

  return (
    <section aria-label="Séances" className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Recherche valeur={recherche} onChange={setRecherche} exemple="Titre, organisme, lieu, contact…" />
        <select
          aria-label="Organisme"
          value={chez}
          onChange={(e) => changer({ chez: e.target.value || null })}
          className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base sm:max-w-[16rem]"
        >
          <option value="">Tous les organismes</option>
          {organismes.map((o) => (
            <option key={o.id} value={o.id}>
              {nomOrganisme(o)}
            </option>
          ))}
        </select>
        {formateurs.length > 0 && (
          <select
            aria-label="Formateur"
            value={donnePar}
            onChange={(e) => changer({ formateur: e.target.value || null })}
            className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base sm:max-w-[16rem]"
          >
            <option value="">Tous les formateurs</option>
            {formateurs.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nom}
              </option>
            ))}
            <option value="aucun">Sans formateur</option>
          </select>
        )}
        <Choix
          libelle="Affichage"
          valeur={calendrier ? 'calendrier' : 'liste'}
          onChange={(v) => changer({ affichage: v === 'calendrier' ? v : null })}
          options={[
            { cle: 'liste', libelle: 'Liste' },
            { cle: 'calendrier', libelle: 'Calendrier' },
          ]}
        />
      </div>
      <Choix
        libelle="Séances affichées"
        valeur={filtre.cle}
        onChange={(v) => changer({ filtre: v === 'toutes' ? null : v })}
        options={FILTRES.map((f) => ({ cle: f.cle, libelle: f.libelle, nombre: base.filter((s) => f.garde(s, maintenant)).length }))}
      />

      {calendrier ? (
        <CalendrierMois
          mois={mois}
          onMois={(m) => changer({ mois: m })}
          maintenant={maintenant}
          onOuvrir={(id) => pilotage.ouvrir({ seance: id })}
          evenements={visibles.map((s) => ({ ...s, sousTitre: nomOrganisme(s.organisme), ton: s.annulee ? 'barre' : s.statut_client ? 'plein' : 'contour' }))}
        />
      ) : visibles.length === 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 rounded-carte border border-trait bg-blanc p-5 text-base">
          <p>{filtree ? 'Aucune séance ne correspond.' : 'Aucune séance à venir. Lance une synchronisation si tu viens d’en encoder une dans Notion.'}</p>
          {filtree && (
            <button
              type="button"
              className={LIEN}
              onClick={() => {
                setRecherche('')
                changer({ filtre: null, chez: null, formateur: null })
              }}
            >
              Tout afficher
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-carte border border-trait bg-blanc lg:block">
            <table className="w-full text-left text-base">
              <thead className="bg-brume text-sm text-gris">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Date</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Séance</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Lieu</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Formateur</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Contact</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Statut Notion</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((s) => (
                  <tr key={s.id} onClick={() => pilotage.ouvrir({ seance: s.id })} className="cursor-pointer border-t border-trait transition-colors hover:bg-selectionDoux">
                    <td className="whitespace-nowrap px-5 py-2.5">
                      <span className="block font-semibold">{jourCourt(s.debut)}</span>
                      <span className="block text-sm text-gris">{s.horaire_a_confirmer ? 'Horaire ?' : horaire(s)}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          pilotage.ouvrir({ seance: s.id })
                        }}
                        className={`text-left font-semibold leading-snug [overflow-wrap:anywhere] hover:underline ${s.annulee ? 'text-gris line-through' : ''}`}
                      >
                        {s.titre}
                      </button>
                      <span className="block text-sm text-gris">{nomOrganisme(s.organisme)}</span>
                      {!s.annulee && listes[s.id] && (
                        <span className="mt-1 block">
                          <EtatListe liste={listes[s.id]} />
                        </span>
                      )}
                      {s.aCompleter && (
                        <span className="mt-1 block">
                          <Manques alertes={s.manques} />
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5" title={lieu(s)}>
                      {lieu(s).split(',')[0]}
                    </td>
                    <td className="px-3 py-2.5">{s.formateurs.length > 0 ? s.formateurs.map((f) => f.nom).join(', ') : <span className="text-gris">—</span>}</td>
                    <td className="px-3 py-2.5">{s.contacts.length > 0 ? s.contacts.map((c) => c.nom).join(', ') : <span className="text-gris">—</span>}</td>
                    <td className="px-5 py-2.5">
                      <PastilleStatut seance={s} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc lg:hidden">
            {visibles.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => pilotage.ouvrir({ seance: s.id })} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                  <BlocDate iso={s.debut} attenue={s.annulee} />
                  <span className="min-w-0 flex-1">
                    <span className={`block font-semibold leading-snug [overflow-wrap:anywhere] ${s.annulee ? 'text-gris line-through' : ''}`}>{s.titre}</span>
                    <span className="block text-sm text-gris [overflow-wrap:anywhere]">{nomOrganisme(s.organisme)}</span>
                    <span className="block text-sm text-gris">
                      {horaire(s)} · {participantsPrevus(s.participants_prevus)}
                    </span>
                    {s.formateurs.length > 0 && <span className="block text-sm text-gris">Formateur : {s.formateurs.map((f) => f.nom).join(', ')}</span>}
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      <PastilleStatut seance={s} />
                      {!s.annulee && <EtatListe liste={listes[s.id]} />}
                      {s.aCompleter && <Manques alertes={s.manques} />}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
