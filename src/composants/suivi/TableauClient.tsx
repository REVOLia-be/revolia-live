import { useMemo, useState, type ReactNode } from 'react'
import {
  ADRESSE_SUIVI,
  agendasClient,
  cleJour,
  cleMois,
  construireCsvSuivi,
  construireIcs,
  correspond,
  delai,
  elementsManquants,
  estAdresseReunion,
  horaire,
  jourCourt,
  jourLong,
  libelleMois,
  lieuInconnu,
  PARTICIPANTS_ADMIN,
  participantsClient,
  participantsPrevus,
  statutTexte,
  telecharger,
  type AccesParticipants,
  type PageSuivi,
  type SeanceClient,
} from '../../lib/suivi'
import Fenetre from '../Fenetre'
import LogoMarque from '../LogoMarque'
import { MenuActions } from '../MenuActions'
import CalendrierMois from './CalendrierMois'
import FenetreAgenda from './FenetreAgenda'
import { BlocDate, BOUTON, BOUTON_LEGER, Choix, Compteur, Ligne, Lignes, LIEN, Recherche } from './Elements'
import Participants, { quitterSaisie } from './Participants'
import { useParametres } from './useParametres'

// Tableau de bord d'un organisme : prochaine formation, compteurs, planning (liste ou calendrier),
// et le détail d'une séance dans une fenêtre. Vouvoiement, vert REVOLia.
// Ne montre jamais de montant, de facture, de lien de connexion en ligne ni de nom de formateur.

// Adresse montrée aux organismes (choix de JF, 24/12/2026) ; VITE_SUIVI_CONTACT la remplace au déploiement.
const CONTACT = (import.meta.env.VITE_SUIVI_CONTACT as string | undefined) || 'suggest@revolia.be'

type Filtre = 'a_venir' | 'a_confirmer' | 'realisees'
interface Seance extends SeanceClient {
  organisme: string
  /** Terminée ou annulée, et derrière nous. */
  passee: boolean
  /** Horaire ou lieu pas encore fixé par REVOLia. */
  aConfirmer: boolean
}

const lieu = (s: SeanceClient) => (s.en_ligne ? 'En ligne' : lieuInconnu(s) ? 'Lieu à confirmer' : (s.lieu as string))
const lieuCourt = (s: SeanceClient) => lieu(s).split(',')[0]
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`

export default function TableauClient({
  page,
  connexion,
  onDeconnexion,
  onMesFormations,
  apercu,
}: {
  page: PageSuivi
  /** Absente dans l'aperçu administrateur : pas d'abonnement agenda à la place de la personne. */
  connexion?: string
  onDeconnexion?: () => void
  /** La même adresse est aussi inscrite comme participante. */
  onMesFormations?: () => void
  apercu?: { peutSeConnecter: boolean }
}) {
  const maintenant = Date.parse(page.maintenant)
  const { lire, changer, fermerFiche } = useParametres()
  const [recherche, setRecherche] = useState('')
  const [donnees, setDonnees] = useState(false)
  const [synchro, setSynchro] = useState(false)
  const participants = useMemo(() => (connexion ? participantsClient(connexion) : null), [connexion])
  const agendas = useMemo(() => (connexion ? agendasClient(connexion) : null), [connexion])

  const toutes = useMemo<Seance[]>(
    () =>
      page.organismes
        .flatMap((o) =>
          o.seances.map((s) => {
            const fin = s.fin ?? s.debut
            return {
              ...s,
              // Une adresse de réunion en ligne encodée à la place du lieu ne s'affiche ni ne s'exporte jamais.
              ...(estAdresseReunion(s.lieu) ? { en_ligne: true, lieu: null } : {}),
              organisme: o.nom,
              passee: s.statut === 'realisee' || (s.statut === 'annulee' && Boolean(fin) && Date.parse(fin as string) < maintenant),
              aConfirmer: elementsManquants(s).length > 0,
            }
          }),
        )
        .sort((a, b) => (a.debut ?? '9').localeCompare(b.debut ?? '9')),
    [page, maintenant],
  )

  const plusieurs = page.organismes.length > 1
  const organisme = page.organismes.some((o) => o.nom === lire('organisme')) ? lire('organisme') : ''
  const seances = toutes.filter((s) => !organisme || s.organisme === organisme)
  const confirmees = seances.filter((s) => s.statut === 'confirmee')
  const prochaine = confirmees.find((s) => s.debut)
  const nombres = {
    // Une séance annulée reste visible dans la liste, mais ne compte pas comme une séance à venir.
    a_venir: confirmees.length,
    a_confirmer: seances.filter((s) => s.aConfirmer).length,
    realisees: seances.filter((s) => s.passee).length,
  }

  const filtreDemande = lire('filtre') as Filtre
  const filtre: Filtre = filtreDemande in nombres ? filtreDemande : 'a_venir'
  const calendrier = lire('vue') === 'calendrier'
  const mois = /^\d{4}-(0[1-9]|1[0-2])$/.test(lire('mois')) ? lire('mois') : cleMois(prochaine?.debut ?? maintenant)

  const trouvees = seances.filter(
    (s) => !recherche.trim() || correspond([s.titre, s.sequence, s.organisme, lieu(s), s.numero_po, jourLong(s.debut)].filter(Boolean).join(' '), recherche),
  )
  // Une recherche porte sur toutes les séances, passées comprises.
  const cherche = recherche.trim() !== ''
  const visibles = trouvees.filter((s) => cherche || (filtre === 'a_venir' ? !s.passee : filtre === 'a_confirmer' ? s.aConfirmer : s.passee))
  // Le passé se lit du plus récent au plus ancien.
  if (filtre === 'realisees' && !cherche) visibles.reverse()

  const ouverte = toutes.find((s) => s.id === lire('seance')) ?? null
  const ouvrir = (id: string) => changer({ seance: id }, true)
  const montrer = (f: Filtre) => {
    setRecherche('')
    changer({ filtre: f === 'a_venir' ? null : f, vue: null })
  }
  const choisi = (f: Filtre) => !calendrier && !cherche && filtre === f

  const aExporter = calendrier ? trouvees : visibles
  const exporterAgenda = (liste: SeanceClient[], nom: string) =>
    telecharger(construireIcs(liste, Date.now(), ADRESSE_SUIVI), 'text/calendar', `${nom}.ics`)
  const jourFichier = cleJour(maintenant)

  return (
    <div className="habillage-suivi flex min-h-dvh flex-col bg-fond text-encre print:bg-blanc">
      {apercu && (
        <p role="note" className="bg-soleil px-5 py-3 text-center text-base font-semibold text-encre print:hidden">
          Aperçu administrateur : voici ce que voit {page.personne || page.email}.
          {!apercu.peutSeConnecter && ' Cette personne ne peut pas se connecter pour l’instant (pas de séance avec page client).'}
        </p>
      )}
      <header className="bg-vert text-blanc print:bg-blanc print:text-encre">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-3 sm:px-6 sm:pb-5">
          <div className="flex min-h-[44px] items-center justify-between gap-3 print:hidden">
            <LogoMarque variante="clair" className="h-7" />
            {onDeconnexion && (
              <div className="flex min-w-0 items-center gap-4">
                <span className="hidden truncate text-base sm:block">{page.email}</span>
                {onMesFormations && (
                  <button type="button" className="min-h-[44px] shrink-0 text-base font-semibold underline underline-offset-4 focus-visible:outline-blanc" onClick={onMesFormations}>
                    Mes formations
                  </button>
                )}
                <button type="button" className="min-h-[44px] shrink-0 text-base font-semibold underline underline-offset-4 focus-visible:outline-blanc" onClick={onDeconnexion}>
                  Se déconnecter
                </button>
              </div>
            )}
          </div>
          <div className="hidden print:block">
            <LogoMarque variante="vif" className="h-7" />
          </div>
          <div>
            <p className="text-base font-semibold">Suivi de vos formations</p>
            <h1 className="text-3xl leading-tight [overflow-wrap:anywhere]">
              {organisme || (plusieurs ? 'Vos formations avec REVOLia' : page.organismes[0]?.nom) || 'Vos formations avec REVOLia'}
            </h1>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {plusieurs && (
          <label className="flex flex-col gap-1 text-base font-semibold sm:max-w-md print:hidden">
            Organisme
            <select
              value={organisme}
              onChange={(e) => changer({ organisme: e.target.value || null, mois: null })}
              className="min-h-[48px] rounded-champ border border-trait bg-blanc px-3 text-base font-normal"
            >
              <option value="">Tous vos organismes</option>
              {page.organismes.map((o) => (
                <option key={o.nom} value={o.nom}>
                  {o.nom}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="flex flex-col gap-3 print:hidden">
          <Prochaine
            seance={prochaine ?? null}
            maintenant={maintenant}
            avecOrganisme={plusieurs && !organisme}
            onOuvrir={ouvrir}
            onAgenda={(s) => exporterAgenda([s], `formation-${cleJour(s.debut as string)}`)}
          />
          <section aria-label="En bref" className="grid grid-cols-3 gap-2 sm:gap-3">
            <Compteur enLigne valeur={nombres.a_venir} libelle="À venir" actif={choisi('a_venir')} onClick={() => montrer('a_venir')} detail="séances confirmées" />
            <Compteur
              enLigne
              valeur={nombres.a_confirmer}
              libelle="À confirmer"
              attention
              actif={choisi('a_confirmer')}
              onClick={() => montrer('a_confirmer')}
              detail="horaire ou lieu"
            />
            <Compteur enLigne valeur={nombres.realisees} libelle="Passées" actif={choisi('realisees')} onClick={() => montrer('realisees')} detail="réalisées ou annulées" />
          </section>
        </div>

        <section aria-labelledby="t-planning" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="t-planning" className="text-2xl">
              Planning
            </h2>
            <div className="flex flex-wrap items-center gap-2 print:hidden md:flex-1 md:justify-end">
              {toutes.length > 5 && (
                <div className="flex w-full md:w-80">
                  <Recherche valeur={recherche} onChange={setRecherche} exemple="Titre, lieu, bon de commande…" />
                </div>
              )}
              <Choix
                libelle="Affichage"
                valeur={calendrier ? 'calendrier' : 'liste'}
                onChange={(v) => changer({ vue: v === 'calendrier' ? v : null })}
                options={[
                  { cle: 'liste', libelle: 'Liste' },
                  { cle: 'calendrier', libelle: 'Calendrier' },
                ]}
              />
              {agendas && (
                <button type="button" className={BOUTON_LEGER} onClick={() => setSynchro(true)}>
                  Synchroniser mon agenda
                </button>
              )}
              <MenuActions
                libelleBouton="Exporter le planning"
                texte="Exporter"
                disabled={aExporter.length === 0}
                focusApresChoix
                actions={[
                  { libelle: 'Copie pour mon agenda (.ics)', desactive: !aExporter.some((s) => s.debut), onChoisir: () => exporterAgenda(aExporter, `formations-revolia-${jourFichier}`) },
                  {
                    libelle: 'Vers Excel (.csv)',
                    onChoisir: () =>
                      telecharger(
                        construireCsvSuivi(aExporter.map((s) => ({ organisme: s.organisme, seance: s }))),
                        'text/csv',
                        `formations-revolia-${jourFichier}.csv`,
                      ),
                  },
                  { libelle: 'Imprimer', onChoisir: () => window.setTimeout(() => window.print(), 50) },
                ]}
              />
            </div>
          </div>

          {calendrier ? (
            <CalendrierMois
              mois={mois}
              onMois={(m) => changer({ mois: m })}
              maintenant={maintenant}
              onOuvrir={ouvrir}
              evenements={trouvees.map((s) => ({ ...s, ton: s.statut === 'annulee' ? 'barre' : s.statut === 'realisee' ? 'passe' : 'plein' }))}
            />
          ) : visibles.length === 0 ? (
            <Vide recherche={recherche.trim()} filtre={filtre} onEffacer={() => setRecherche('')} />
          ) : (
            <Planning seances={visibles} avecOrganisme={plusieurs && !organisme} onOuvrir={ouvrir} maintenant={maintenant} />
          )}
        </section>
      </main>

      <footer className="border-t border-trait bg-blanc">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-4 text-sm text-gris sm:px-6">
          <p>
            {page.mis_a_jour_le && (
              <>
                Informations mises à jour le{' '}
                {new Date(page.mis_a_jour_le).toLocaleString('fr-BE', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })}.
              </>
            )}{' '}
            Une question ou un changement ? {CONTACT ? 'Écrivez à ' : 'Répondez simplement à un email de REVOLia.'}
            {CONTACT && (
              <a className="font-semibold text-vert underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>
            )}
          </p>
          <button type="button" className="min-h-[44px] font-semibold text-vert underline underline-offset-4 print:hidden" onClick={() => setDonnees(true)}>
            Vos données personnelles
          </button>
        </div>
      </footer>

      {ouverte && (
        <FicheSeance
          key={ouverte.id}
          seance={ouverte}
          maintenant={maintenant}
          parcours={ouverte.sequence_id ? toutes.filter((s) => s.sequence_id === ouverte.sequence_id && s.organisme === ouverte.organisme) : []}
          avecOrganisme={plusieurs}
          onOuvrir={(id) => changer({ seance: id })}
          onFermer={() => fermerFiche(['seance'])}
          participants={connexion ? participants : apercu ? PARTICIPANTS_ADMIN : null}
          lectureSeule={!connexion}
          onAgenda={() => exporterAgenda([ouverte], `formation-${cleJour(ouverte.debut as string)}`)}
        />
      )}
      {synchro && agendas && <FenetreAgenda acces={agendas} onFermer={() => setSynchro(false)} />}
      {donnees && <VosDonnees email={page.email} onFermer={() => setDonnees(false)} />}
    </div>
  )
}

function Prochaine({
  seance: s,
  maintenant,
  avecOrganisme,
  onOuvrir,
  onAgenda,
}: {
  seance: Seance | null
  maintenant: number
  avecOrganisme: boolean
  onOuvrir: (id: string) => void
  onAgenda: (s: Seance) => void
}) {
  if (!s) {
    return (
      <section aria-labelledby="t-prochaine" className="flex flex-col justify-center gap-1 rounded-carte border border-trait bg-blanc p-5">
        <h2 id="t-prochaine" className="text-xl">
          Pas de formation à venir
        </h2>
        <p className="text-base text-gris">Dès qu’une formation sera confirmée, elle apparaîtra ici avec sa date, son horaire et son lieu.</p>
      </section>
    )
  }
  return (
    <section aria-labelledby="t-prochaine" className="grid gap-4 rounded-carte border border-trait bg-blanc p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex flex-col gap-1">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-base">
          <span className="font-semibold text-vert">Prochaine formation</span>
          {delai(s.debut, maintenant) && <span className="rounded-pilule bg-selectionDoux px-3 py-0.5 text-sm font-semibold">{delai(s.debut, maintenant)}</span>}
        </p>
        <h2 id="t-prochaine" className="text-2xl leading-tight [overflow-wrap:anywhere]">
          {s.titre}
        </h2>
        {(s.sequence || avecOrganisme) && <p className="text-base text-gris">{[avecOrganisme && s.organisme, s.sequence].filter(Boolean).join(' · ')}</p>}
      </div>
      <dl className="grid gap-x-6 gap-y-3 text-base sm:grid-cols-3 lg:col-span-2 lg:row-start-2">
        <Info terme="Quand">
          {jourLong(s.debut)}
          <br />
          {horaire(s)}
        </Info>
        <Info terme="Où">{lieu(s)}</Info>
        <Info terme="Qui">{participantsPrevus(s.participants_prevus)}</Info>
      </dl>
      <div className="flex flex-wrap gap-2 lg:col-start-2 lg:row-start-1 lg:self-start">
        <button type="button" className={`${BOUTON} max-sm:flex-1`} onClick={() => onOuvrir(s.id)}>
          Voir le détail
        </button>
        <button type="button" className={`${BOUTON_LEGER} max-sm:flex-1 max-sm:!px-2`} onClick={() => onAgenda(s)}>
          Ajouter à l’agenda
        </button>
      </div>
    </section>
  )
}

function Info({ terme, children }: { terme: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-gris">{terme}</dt>
      <dd className="font-semibold leading-snug [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

function Vide({ recherche, filtre, onEffacer }: { recherche: string; filtre: Filtre; onEffacer: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 rounded-carte border border-trait bg-blanc p-5 text-base">
      <p>
        {recherche
          ? `Aucune séance ne correspond à « ${recherche} ».`
          : filtre === 'realisees'
            ? 'Aucune séance passée pour le moment.'
            : filtre === 'a_confirmer'
              ? 'Toutes les informations sont confirmées.'
              : 'Dès qu’une formation sera confirmée, elle apparaîtra ici.'}
      </p>
      {recherche && (
        <button type="button" className={LIEN} onClick={onEffacer}>
          Effacer la recherche
        </button>
      )}
    </div>
  )
}

// Rouge réservé à une annulation (demande de JF, 22/12/2026) ; une information manquante est en jaune.
function Pastille({ seance: s, complet = false }: { seance: Seance; complet?: boolean }) {
  const style =
    s.statut === 'annulee' ? 'bg-annulation text-blanc' : s.statut === 'realisee' ? 'bg-neutre text-encre' : s.aConfirmer ? 'bg-soleil text-encre' : 'bg-reussite text-surReussite'
  return (
    <span className={`inline-block whitespace-nowrap rounded-pilule px-3 py-1 text-sm font-semibold print:px-0 print:text-xs print:text-encre ${style}`}>
      {s.aConfirmer && !complet ? 'À confirmer' : statutTexte(s)}
    </span>
  )
}

function Planning({
  seances,
  avecOrganisme,
  onOuvrir,
  maintenant,
}: {
  seances: Seance[]
  avecOrganisme: boolean
  onOuvrir: (id: string) => void
  maintenant: number
}) {
  // Un titre par mois : on repère une période d'un coup d'œil.
  const groupes: { mois: string; seances: Seance[] }[] = []
  for (const s of seances) {
    const mois = s.debut ? cleMois(s.debut) : ''
    const dernier = groupes.at(-1)
    if (dernier?.mois === mois) dernier.seances.push(s)
    else groupes.push({ mois, seances: [s] })
  }
  const nomMois = (m: string) => (m ? libelleMois(m) : 'Date à confirmer')
  const sousTitre = (s: Seance) => [avecOrganisme && s.organisme, s.sequence].filter(Boolean).join(' · ')

  return (
    <>
      <div className="hidden overflow-hidden rounded-carte border border-trait bg-blanc md:block print:block print:border-0">
        <table className="w-full text-left text-base print:table-fixed print:text-xs">
          <thead className="text-sm text-gris print:text-xs">
            <tr>
              <th scope="col" className="px-5 py-3 print:px-1.5 print:w-[17%] print:py-1.5 font-semibold">Date</th>
              <th scope="col" className="px-3 py-3 print:px-1.5 print:w-[27%] print:py-1.5 font-semibold">Formation</th>
              <th scope="col" className="px-3 py-3 print:px-1.5 print:w-[20%] print:py-1.5 font-semibold">Lieu</th>
              <th scope="col" className="hidden px-3 py-3 print:px-1.5 print:py-1.5 font-semibold lg:table-cell print:table-cell">Participants</th>
              <th scope="col" className="hidden whitespace-nowrap px-3 print:whitespace-normal py-3 print:px-1.5 print:py-1.5 font-semibold lg:table-cell print:table-cell">Bon de commande</th>
              <th scope="col" className="px-5 py-3 print:px-1.5 print:w-[13%] print:py-1.5 font-semibold">Statut</th>
            </tr>
          </thead>
          {groupes.map((g) => (
            <tbody key={g.mois}>
              <tr className="border-t border-trait bg-fond print:break-after-avoid">
                <th scope="colgroup" colSpan={6} className="px-5 py-2 text-sm font-semibold">
                  {nomMois(g.mois)}
                </th>
              </tr>
              {g.seances.map((s) => (
                <tr key={s.id} onClick={() => onOuvrir(s.id)} className="cursor-pointer border-t border-trait align-middle transition-colors hover:bg-selectionDoux print:break-inside-avoid">
                  <td className="whitespace-nowrap print:whitespace-normal px-5 py-3 print:px-1.5 print:py-1.5">
                    <span className="flex items-center gap-3">
                      <span className="print:hidden">
                        <BlocDate iso={s.debut} attenue={s.statut !== 'confirmee'} />
                      </span>
                      <span>
                        <span className="block font-semibold print:hidden">{s.debut ? jourLong(s.debut).split(' ')[0] : 'Date à confirmer'}</span>
                        <span className="hidden font-semibold print:block">{jourCourt(s.debut)}</span>
                        <span className="block text-sm text-gris print:text-xs">{horaire(s)}</span>
                      </span>
                    </span>
                  </td>
                  <td className="min-w-[12rem] print:min-w-0 px-3 py-3 print:px-1.5 print:py-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOuvrir(s.id)
                      }}
                      className={`text-left font-semibold leading-snug [overflow-wrap:anywhere] hover:underline ${s.statut === 'annulee' ? 'text-gris line-through' : ''}`}
                    >
                      {s.titre}
                    </button>
                    {sousTitre(s) && <span className="block text-sm text-gris print:text-xs">{sousTitre(s)}</span>}
                  </td>
                  <td className="min-w-[8.5rem] print:min-w-0 px-3 py-3 print:px-1.5 print:py-1.5" title={lieu(s)}>
                    <span className="print:hidden">{lieuCourt(s)}</span>
                    <span className="hidden print:inline">{lieu(s)}</span>
                  </td>
                  <td className="hidden px-3 py-3 print:px-1.5 print:py-1.5 lg:table-cell print:table-cell">{s.participants_prevus ?? 'Jusqu’à 15'}</td>
                  <td className="hidden px-3 py-3 print:px-1.5 print:py-1.5 lg:table-cell print:table-cell">{s.numero_po ?? '—'}</td>
                  <td className="px-5 py-3 print:px-1.5 print:py-1.5">
                    <Pastille seance={s} />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>

      <div className="flex flex-col gap-4 md:hidden print:hidden">
        {groupes.map((g) => (
          <section key={g.mois} aria-label={nomMois(g.mois)} className="flex flex-col gap-2">
            <h3 className="text-lg">{nomMois(g.mois)}</h3>
            <ul className="flex flex-col divide-y divide-trait overflow-hidden rounded-carte border border-trait bg-blanc">
              {g.seances.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOuvrir(s.id)} className="flex w-full items-start gap-3 px-4 py-3 text-left">
                    <BlocDate iso={s.debut} attenue={s.statut !== 'confirmee'} />
                    <span className="min-w-0 flex-1">
                      <span className="sr-only">{jourLong(s.debut)}, </span>
                      <span className={`block font-semibold leading-snug [overflow-wrap:anywhere] ${s.statut === 'annulee' ? 'text-gris line-through' : ''}`}>{s.titre}</span>
                      <span className="mt-0.5 block text-sm text-gris">
                        {s.horaire_a_confirmer ? '' : `${horaire(s)} · `}
                        {lieuCourt(s)}
                      </span>
                      {avecOrganisme && <span className="block text-sm text-gris">{s.organisme}</span>}
                      {(s.statut !== 'confirmee' || s.aConfirmer) && (
                        <span className="mt-1.5 block">
                          <Pastille seance={s} />
                        </span>
                      )}
                      {s.statut === 'confirmee' && !s.aConfirmer && <span className="block text-sm font-semibold text-vert">{['Confirmée', delai(s.debut, maintenant).toLowerCase()].filter(Boolean).join(' · ')}</span>}
                    </span>
                    <span aria-hidden className="self-center text-xl text-gris">
                      ›
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

function FicheSeance({
  seance: s,
  parcours,
  maintenant,
  avecOrganisme,
  onOuvrir: ouvrir,
  onFermer: fermer,
  onAgenda,
  participants,
  lectureSeule,
}: {
  seance: Seance
  parcours: Seance[]
  maintenant: number
  avecOrganisme: boolean
  onOuvrir: (id: string) => void
  onFermer: () => void
  onAgenda: () => void
  participants: AccesParticipants | null
  lectureSeule: boolean
}) {
  const [saisie, setSaisie] = useState(false)
  const onFermer = () => quitterSaisie(saisie) && fermer()
  const onOuvrir = (id: string) => quitterSaisie(saisie) && ouvrir(id)
  const quand = s.statut === 'confirmee' ? delai(s.debut, maintenant) : ''
  return (
    <Fenetre
      titre={s.titre}
      surtitre={
        <span className="mb-1.5 flex flex-wrap items-center gap-2">
          <Pastille seance={s} complet />
          {quand && <span>{quand}</span>}
        </span>
      }
      fermerDehors={!saisie}
      onFermer={onFermer}
      pied={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {CONTACT && (
            <a
              className={`${BOUTON_LEGER} max-sm:flex-1`}
              href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Formation du ${jourLong(s.debut).toLowerCase()} : ${s.titre}`)}`}
            >
              Signaler une erreur
            </a>
          )}
          {s.debut && s.statut === 'confirmee' && (
            <button type="button" className={`${BOUTON} max-sm:flex-1`} onClick={onAgenda}>
              Ajouter à l’agenda
            </button>
          )}
          {!CONTACT && s.statut !== 'confirmee' && (
            <button type="button" className={BOUTON_LEGER} onClick={onFermer}>
              Fermer
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <Lignes>
          {avecOrganisme && <Ligne terme="Organisme">{s.organisme}</Ligne>}
          <Ligne terme="Date">{jourLong(s.debut)}</Ligne>
          <Ligne terme="Horaire">{horaire(s)}</Ligne>
          <Ligne terme="Lieu">{s.en_ligne ? 'En ligne (lien envoyé par email)' : lieu(s)}</Ligne>
          <Ligne terme="Participants">{participantsPrevus(s.participants_prevus)}</Ligne>
          {s.numero_po && <Ligne terme="Bon de commande">{s.numero_po}</Ligne>}
          {s.inscriptions_par && s.statut !== 'annulee' && <Ligne terme="Inscriptions">{s.inscriptions_par === 'client' ? 'Gérées par vous' : 'Gérées par REVOLia'}</Ligne>}
        </Lignes>

        {s.aConfirmer && <p className="text-base">REVOLia complétera ces informations. Elles apparaîtront ici dès qu’elles seront fixées.</p>}
        <p className="text-base">
          Une erreur ou un changement ?{' '}
          {CONTACT ? (
            <>
              Écrivez à <span className="font-semibold [overflow-wrap:anywhere]">{CONTACT}</span>.
            </>
          ) : (
            'Répondez simplement à un email de REVOLia.'
          )}
        </p>
        {s.statut === 'confirmee' && s.debut && (
          <p className="text-sm text-gris">« Ajouter à l’agenda » copie les informations d’aujourd’hui. Si la séance change, c’est cette page qui fait foi.</p>
        )}

        {participants && s.statut !== 'annulee' && <Participants seance={s.id} acces={participants} lectureSeule={lectureSeule} onSaisie={setSaisie} />}

        {parcours.length > 1 && (
          <section aria-label="Séances du parcours" className="flex flex-col gap-2">
            <h3 className="text-lg leading-snug">{s.sequence}</h3>
            <p className="text-sm text-gris">{pluriel(parcours.length, 'séance')} dans ce parcours</p>
            <ol className="flex flex-col divide-y divide-trait overflow-hidden rounded-champ border border-trait">
              {parcours.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={p.id === s.id ? 'true' : undefined}
                    disabled={p.id === s.id}
                    onClick={() => onOuvrir(p.id)}
                    className={`flex min-h-[48px] w-full flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5 text-left ${p.id === s.id ? 'bg-selectionDoux font-semibold' : 'hover:bg-fond'}`}
                  >
                    <span className="[overflow-wrap:anywhere]">{p.titre}</span>
                    <span className="text-sm text-gris">
                      {jourLong(p.debut)} · {statutTexte(p)}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </Fenetre>
  )
}

function VosDonnees({ email, onFermer }: { email: string; onFermer: () => void }) {
  return (
    <Fenetre titre="Vos données personnelles" onFermer={onFermer}>
      <div className="flex flex-col gap-3 text-base">
        <p>
          Vous êtes connecté avec l’adresse <b className="font-semibold">{email}</b>.
        </p>
        <p>
          Cette page reprend les informations de planification que REVOLia enregistre pour vos formations (dates, horaires, lieux, nombre de
          participants prévus, référence de commande) ainsi que le nom et l’adresse email de votre interlocuteur.
        </p>
        <p>
          Si vous synchronisez votre agenda, son fournisseur (Google, Microsoft, Apple…) reçoit une copie du planning : titres, dates, horaires et
          lieux.
        </p>
        <p>Ces données sont conservées 5 ans après la dernière formation, puis supprimées.</p>
        <p>
          Pour y accéder, les corriger ou les faire supprimer,{' '}
          {CONTACT ? (
            <>
              écrivez à{' '}
              <a className="font-semibold text-vert underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>
              .
            </>
          ) : (
            'répondez simplement à un email de REVOLia.'
          )}
        </p>
      </div>
    </Fenetre>
  )
}
