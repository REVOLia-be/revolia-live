import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import LogoMarque from '../composants/LogoMarque'
import { messageErreur } from '../lib/erreurs'
import {
  horaire,
  jourLong,
  LIBELLES_STATUT,
  lireSuivi,
  participantsPrevus,
  regrouper,
  type Groupe,
  type PageSuivi,
  type SeanceClient,
} from '../lib/suivi'

// Page de suivi d'un organisme de formation : ouverte sans compte, par un lien secret.
// Toujours aux couleurs REVOLia. Vouvoiement (page destinée aux clients professionnels).
// Ne montre que des séances confirmées (ou annulées après confirmation) : jamais de montant,
// de facture, de lien de connexion en ligne ni de nom de formateur.

// Adresse de contact affichée dans la mention RGPD (facultative, réglée au déploiement).
const CONTACT = import.meta.env.VITE_SUIVI_CONTACT as string | undefined

function useNePasIndexer() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    const ref = document.createElement('meta')
    ref.name = 'referrer'
    ref.content = 'no-referrer'
    document.head.append(meta, ref)
    return () => {
      meta.remove()
      ref.remove()
    }
  }, [])
}

export default function SuiviClient() {
  const { jeton } = useParams()
  const [page, setPage] = useState<PageSuivi | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  useNePasIndexer()

  useEffect(() => {
    if (!jeton) return
    let actif = true
    lireSuivi(jeton)
      .then((p) => actif && setPage(p))
      .catch((e) => actif && setErreur(messageErreur(e)))
    return () => {
      actif = false
    }
  }, [jeton])

  useEffect(() => {
    document.title = page ? `Suivi des formations – ${page.organisme} – REVOLia` : 'Suivi des formations – REVOLia'
  }, [page])

  if (erreur || !jeton) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Ce lien de suivi n'est plus valide</h1>
        <p role="alert" className="text-lg">
          {erreur ?? 'Le lien est incomplet.'}
        </p>
        <p className="text-lg text-gris">Si vous pensez que c'est une erreur, répondez simplement au dernier email de REVOLia.</p>
      </Cadre>
    )
  }
  if (!page) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-fond text-encre">
        <p className="text-lg">Un instant…</p>
      </div>
    )
  }
  return <Document page={page} />
}

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-fond text-encre">
      <header className="mx-auto w-full max-w-3xl px-5 pt-6">
        <LogoMarque variante="vif" className="h-8" />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-10">{children}</main>
    </div>
  )
}

function Document({ page }: { page: PageSuivi }) {
  const maintenant = Date.parse(page.maintenant)
  const { aVenir, passees } = useMemo(() => {
    const aVenir: SeanceClient[] = []
    const passees: SeanceClient[] = []
    for (const s of page.seances) {
      const finEstimee = s.fin ?? s.debut
      if (s.statut === 'realisee' || (s.statut === 'annulee' && finEstimee && Date.parse(finEstimee) < maintenant)) passees.push(s)
      else aVenir.push(s)
    }
    passees.reverse()
    return { aVenir, passees }
  }, [page, maintenant])

  const prochaine = aVenir.find((s) => s.statut === 'confirmee')
  const nbConfirmees = aVenir.filter((s) => s.statut === 'confirmee').length

  return (
    <div className="min-h-dvh bg-fond text-encre">
      <header className="bg-encre text-blanc">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 pb-10 pt-6 md:pb-14">
          <LogoMarque variante="clair" className="h-8" />
          <p className="mt-8 text-sm font-semibold uppercase tracking-[0.16em] text-lilas">Suivi de vos formations</p>
          <h1 className="text-4xl leading-tight [overflow-wrap:anywhere] md:text-5xl">{page.organisme}</h1>
          <p className="text-base text-grisSombre">
            {nbConfirmees === 0
              ? 'Aucune formation confirmée à venir pour le moment.'
              : nbConfirmees === 1
                ? '1 formation confirmée à venir.'
                : `${nbConfirmees} formations confirmées à venir.`}
            {prochaine && (
              <>
                {' '}
                Prochaine : <b className="font-semibold text-blanc">{jourLong(prochaine.debut)}</b>.
              </>
            )}
          </p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-5 py-8">
        <section aria-labelledby="titre-a-venir" className="flex flex-col gap-4">
          <h2 id="titre-a-venir" className="text-2xl">
            À venir
          </h2>
          {aVenir.length === 0 ? (
            <p className="rounded-carte border border-trait bg-blanc p-6 text-lg">
              Dès qu'une formation sera confirmée, elle apparaîtra ici avec sa date, son horaire et son lieu.
            </p>
          ) : (
            regrouper(aVenir).map((g) => <BlocGroupe key={g.cle} groupe={g} />)
          )}
        </section>

        {passees.length > 0 && (
          <section aria-labelledby="titre-passees" className="flex flex-col gap-4">
            <h2 id="titre-passees" className="text-2xl">
              Déjà réalisées
            </h2>
            <ul className="flex flex-col divide-y divide-trait rounded-carte border border-trait bg-blanc">
              {passees.map((s) => (
                <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4">
                  <span className="font-semibold">{s.sequence ? `${s.sequence} · ${s.titre}` : s.titre}</span>
                  <span className="text-gris">
                    {jourLong(s.debut)} · {LIBELLES_STATUT[s.statut]}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="flex flex-col gap-2 border-t border-trait pt-6 text-sm text-gris">
          {page.mis_a_jour_le && (
            <p>
              Informations mises à jour le{' '}
              {new Date(page.mis_a_jour_le).toLocaleString('fr-BE', {
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Europe/Brussels',
              })}
              .
            </p>
          )}
          <p>
            Cette page est réservée à votre organisme : ne transférez pas ce lien. Elle reprend les informations de
            planification que REVOLia enregistre pour vos formations (dates, horaires, lieux, nombre de participants
            prévus, référence de commande) et les nom et adresse email de votre interlocuteur. Ces données sont conservées
            5 ans après la dernière formation, puis supprimées. Pour y accéder, les corriger ou les faire supprimer,
            {CONTACT ? (
              <>
                {' '}
                écrivez à{' '}
                <a className="font-semibold text-vert underline" href={`mailto:${CONTACT}`}>
                  {CONTACT}
                </a>
                .
              </>
            ) : (
              ' répondez simplement à un email de REVOLia.'
            )}
          </p>
          <p>REVOLia · formations à l'intelligence artificielle</p>
        </footer>
      </main>
    </div>
  )
}

function BlocGroupe({ groupe }: { groupe: Groupe<SeanceClient> }) {
  if (!groupe.titre) return <CarteSeance seance={groupe.seances[0]} titre={groupe.seances[0].titre} />
  return (
    <div className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc p-4 md:p-5">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-gris">
          Parcours · {groupe.seances.length} séance{groupe.seances.length > 1 ? 's' : ''} confirmée{groupe.seances.length > 1 ? 's' : ''}
        </p>
        <h3 className="text-2xl [overflow-wrap:anywhere]">{groupe.titre}</h3>
      </div>
      {groupe.seances.map((s, i) => (
        <CarteSeance key={s.id} seance={s} titre={`Séance ${i + 1} · ${s.titre}`} imbriquee />
      ))}
    </div>
  )
}

function CarteSeance({ seance: s, titre, imbriquee = false }: { seance: SeanceClient; titre: string; imbriquee?: boolean }) {
  const annulee = s.statut === 'annulee'
  return (
    <article
      className={`flex flex-col gap-4 rounded-carte border p-5 ${imbriquee ? 'border-trait bg-fond' : 'border-trait bg-blanc'} ${annulee ? 'opacity-80' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold">{jourLong(s.debut)}</p>
          <h3 className={`text-xl leading-snug [overflow-wrap:anywhere] ${annulee ? 'line-through' : ''}`}>{titre}</h3>
        </div>
        <Pastille statut={s.statut} />
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Info terme="Horaire" valeur={horaire(s)} />
        <Info terme="Lieu" valeur={s.en_ligne ? 'En ligne (lien envoyé par email)' : (s.lieu ?? 'Lieu à confirmer')} />
        <Info terme="Participants" valeur={participantsPrevus(s.participants_prevus)} />
        {s.numero_po && <Info terme="Bon de commande" valeur={s.numero_po} />}
      </dl>
      {!annulee && s.inscriptions_par === 'client' && (
        <p className="rounded-champ bg-neutre px-4 py-3 text-base">
          <b className="font-semibold">Liste des participants :</b> bientôt, vous pourrez l'encoder directement ici.
        </p>
      )}
      {!annulee && s.inscriptions_par === 'revolia' && (
        <p className="rounded-champ bg-neutre px-4 py-3 text-base">Les inscriptions sont gérées par REVOLia.</p>
      )}
    </article>
  )
}

function Info({ terme, valeur }: { terme: string; valeur: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm font-semibold text-gris">{terme}</dt>
      <dd className="text-base [overflow-wrap:anywhere]">{valeur}</dd>
    </div>
  )
}

// Pas de rouge : une annulation est montrée en gris neutre.
function Pastille({ statut }: { statut: SeanceClient['statut'] }) {
  const styles = {
    confirmee: 'bg-reussite text-surReussite',
    realisee: 'bg-encre text-blanc',
    annulee: 'border border-trait bg-blanc text-gris',
  }[statut]
  return <span className={`rounded-pilule px-4 py-1.5 text-sm font-semibold ${styles}`}>{LIBELLES_STATUT[statut]}</span>
}
