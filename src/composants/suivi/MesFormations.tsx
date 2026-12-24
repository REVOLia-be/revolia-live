import { useEffect } from 'react'
import { estAdresseReunion, horaire, jourLong, lieuInconnu, type PageParticipant, type SeanceParticipant } from '../../lib/suivi'
import { Cadre } from './Cadre'
import { BlocDate, BOUTON } from './Elements'

// « Mes formations » : ce que voit un participant connecté. Ses séances seulement, en lecture seule :
// jamais les autres inscrits, ni montant, ni nom de formateur. Voir docs/SPEC-PARTICIPANTS.md.

const LIEN_ENTETE = 'min-h-[44px] text-base font-semibold underline underline-offset-4 focus-visible:outline-blanc'

export default function MesFormations({
  page,
  onDeconnexion,
  onOrganisme,
}: {
  page: PageParticipant
  onDeconnexion: () => void
  /** La même adresse suit aussi les formations d'un organisme. */
  onOrganisme?: () => void
}) {
  useEffect(() => {
    document.title = 'Mes formations – REVOLia'
  }, [])
  const maintenant = Date.now()
  const passee = (s: SeanceParticipant) => s.statut === 'realisee' || Boolean(s.debut && Date.parse(s.fin ?? s.debut) < maintenant)
  const aVenir = page.seances.filter((s) => !passee(s))
  const passees = page.seances.filter(passee).reverse()

  return (
    <Cadre
      actions={
        <div className="flex flex-wrap items-center gap-x-5">
          {onOrganisme && (
            <button type="button" className={LIEN_ENTETE} onClick={onOrganisme}>
              Suivi de l’organisme
            </button>
          )}
          <button type="button" className={LIEN_ENTETE} onClick={onDeconnexion}>
            Se déconnecter
          </button>
        </div>
      }
    >
      <div>
        <h1 className="text-3xl md:text-4xl">Mes formations</h1>
        <p className="text-base text-gris [overflow-wrap:anywhere]">Connecté avec {page.email}</p>
      </div>
      <section aria-labelledby="t-a-venir" className="flex flex-col gap-3">
        <h2 id="t-a-venir" className="text-2xl">
          À venir
        </h2>
        {aVenir.length === 0 ? (
          <p className="rounded-carte border border-trait bg-blanc p-5 text-base">Aucune formation à venir pour le moment.</p>
        ) : (
          <Liste seances={aVenir} />
        )}
      </section>
      {passees.length > 0 && (
        <details className="rounded-carte border border-trait bg-blanc px-4">
          <summary className="flex min-h-[48px] cursor-pointer items-center text-base font-semibold">Formations passées ({passees.length})</summary>
          <div className="pb-4">
            <Liste seances={passees} attenue />
          </div>
        </details>
      )}
      <p className="text-base text-gris">
        Une question, une erreur ou un empêchement ? Contactez votre organisme de formation. Vos données (nom, prénom, adresse email) servent
        uniquement à l’organisation de vos formations et sont effacées 12 mois après la dernière séance.
      </p>
    </Cadre>
  )
}

function Liste({ seances, attenue = false }: { seances: SeanceParticipant[]; attenue?: boolean }) {
  return (
    <ul className="flex flex-col gap-3">
      {seances.map((s) => {
        const enLigne = s.en_ligne || estAdresseReunion(s.lieu)
        const annulee = s.statut === 'annulee'
        const lien = s.lien && /^https:\/\//.test(s.lien) ? s.lien : null
        return (
          <li key={s.id} className="flex items-start gap-4 rounded-carte border border-trait bg-blanc p-4">
            <BlocDate iso={s.debut} attenue={attenue || annulee} />
            <div className="min-w-0 flex-1 text-base [overflow-wrap:anywhere]">
              {annulee && <p className="font-semibold text-annulation">Annulée</p>}
              <h3 className="text-lg leading-snug">{s.titre}</h3>
              <p className="text-gris">{[s.sequence, s.organisme].filter(Boolean).join(' · ')}</p>
              <p className="mt-2 font-semibold">
                {jourLong(s.debut)}, {horaire(s)}
              </p>
              {!annulee && (
                <p>
                  {enLigne ? 'En ligne' : lieuInconnu(s) ? 'Lieu à confirmer' : s.lieu}
                  {enLigne && !attenue && !lien && <span className="block text-gris">Le lien de connexion s’affichera ici dès qu’il sera prêt.</span>}
                </p>
              )}
              {lien && !attenue && !annulee && (
                <a className={`${BOUTON} mt-3 max-sm:w-full`} href={lien} target="_blank" rel="noopener noreferrer">
                  Rejoindre la réunion
                </a>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
