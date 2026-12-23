import { useEffect, useState } from 'react'
import { changerFormateur, LIBELLES_JOUR, lireFormateursDuJour, reglerFormateur, type FormateurAdmin, type FormateursDuJour } from '../../../lib/suivi'
import { Avis, LIEN } from '../../suivi/Elements'
import { useAction, type LigneSeance, type Pilotage } from './commun'

// Qui donne la séance : le choix est écrit dans Notion. Le client ne voit jamais ce nom.
export default function ChoixFormateur({ seance: s, formateurs, pilotage }: { seance: LigneSeance; formateurs: FormateurAdmin[]; pilotage: Pilotage }) {
  const { occupe, erreur, info, agir } = useAction(pilotage.recharger)
  const noms = s.formateurs.map((f) => f.nom).join(' et ')
  const actuel = s.formateurs.length === 1 ? formateurs.find((f) => f.id === s.formateurs[0].id) : undefined

  // Ce que chacun a indiqué pour ce jour : une aide. Si la lecture échoue, le choix reste possible sans elle.
  const [duJour, setDuJour] = useState<FormateursDuJour | null>(null)
  useEffect(() => {
    let actif = true
    if (s.debut) lireFormateursDuJour(s.id).then((d) => actif && setDuJour(d)).catch(() => undefined)
    return () => {
      actif = false
    }
  }, [s.id, s.debut])
  const indication = (id: string) => {
    const d = duJour?.[id]
    return d ? [d.occupe && 'donne déjà une séance ce jour-là', d.etat && LIBELLES_JOUR[d.etat].replace(/^./, (c) => c.toLowerCase())].filter(Boolean).join(', ') : ''
  }
  const signales = formateurs.filter((f) => indication(f.id))

  function choisir(id: string) {
    const nom = formateurs.find((f) => f.id === id)?.nom
    void agir(async () => {
      await changerFormateur(s.id, id || null)
      return pilotage.relireNotion(nom ? `${nom} donne cette séance. C’est enregistré dans Notion.` : 'Plus de formateur sur cette séance. C’est enregistré dans Notion.')
    })
  }

  return (
    <section aria-label="Formateur" className="flex flex-col gap-2">
      <h3 className="text-lg">Formateur</h3>
      {formateurs.length === 0 ? (
        <p className="text-base">Pour choisir un formateur ici : dans Notion, ouvre la base « Formateurs », ajoute la connexion « REVOLia Live suivi », puis synchronise.</p>
      ) : s.formateurs.length > 1 ? (
        <p className="text-base">
          <b className="font-semibold">{noms}</b>. Pour changer une équipe, passe par Notion.
        </p>
      ) : (
        <select
          aria-label="Formateur de cette séance"
          value={s.formateurs[0]?.id ?? ''}
          disabled={occupe}
          onChange={(e) => choisir(e.target.value)}
          className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base"
        >
          <option value="">Aucun formateur</option>
          {/* Fiche retirée de Notion mais encore sur la séance : on la montre telle quelle. */}
          {s.formateurs[0] && !actuel && <option value={s.formateurs[0].id}>{s.formateurs[0].nom}</option>}
          {formateurs.map((f) => (
            <option key={f.id} value={f.id}>
              {[f.nom, indication(f.id)].filter(Boolean).join(' : ')}
            </option>
          ))}
        </select>
      )}
      {duJour && formateurs.length > 0 && s.formateurs.length < 2 && !s.annulee && (
        <div className="text-base">
          <p className="text-gris">{signales.length > 0 ? 'Ce jour-là :' : 'Aucun formateur n’a indiqué ce jour.'}</p>
          <ul>
            {signales.map((f) => (
              <li key={f.id}>
                <b className="font-semibold">{f.nom}</b> : {indication(f.id)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {actuel && !s.annulee && (
        <div className="text-base">
          {!actuel.email ? (
            <p>Pas d’email dans sa fiche Notion : aucun rappel ne peut partir.</p>
          ) : actuel.rappels ? (
            <p className="text-gris">Rappels par email 7 jours et 2 jours avant, quand la séance est confirmée. Prévenu aussi si elle change ou est annulée après un rappel.</p>
          ) : (
            <>
              <p className="text-gris">Ne reçoit pas de rappels par email.</p>
              <button
                type="button"
                className={LIEN}
                disabled={occupe}
                onClick={() =>
                  void agir(async () => {
                    await reglerFormateur(actuel.id, true)
                    return `Rappels activés pour toutes les séances de ${actuel.nom}.`
                  })
                }
              >
                Activer ses rappels
              </button>
            </>
          )}
        </div>
      )}
      {occupe && <p className="text-base">Enregistrement…</p>}
      {info && <Avis>{info}</Avis>}
      {erreur && <Avis erreur>{erreur}</Avis>}
    </section>
  )
}
