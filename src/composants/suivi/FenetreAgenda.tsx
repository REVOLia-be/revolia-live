import { useEffect, useRef, useState } from 'react'
import { messageErreur } from '../../lib/erreurs'
import { LIBELLES_AGENDA, type AccesAgendas, type AgendaAbonne, type TypeAgenda } from '../../lib/suivi'
import Fenetre from '../Fenetre'
import { Avis, BOUTON, BOUTON_LEGER, Choix, LIEN } from './Elements'

// « Synchroniser mon agenda » : une adresse secrète que l'agenda de la personne relit tout seul.
// Page de suivi : vouvoiement. « Mon planning » du formateur : tutoiement (prop tu).
// L'adresse n'est montrée qu'une fois (la base n'en garde que l'empreinte). Voir docs/SPEC-SUIVI-CLIENT.md.

// Nom envoyé par le flux (supabase/functions/suivi-agenda/flux.ts). Chaque agenda décide quand il l'affiche.
const NOM_AGENDA = 'Formations REVOLia'

const ETAPES: Record<TypeAgenda, string[]> = {
  google: [
    'Sur un ordinateur, ouvrir Google Agenda (l’application du téléphone ne permet pas cet ajout).',
    'À gauche, à côté de « Autres agendas », cliquer sur +, puis sur « À partir de l’URL ».',
    'Coller l’adresse, puis cliquer sur « Ajouter l’agenda ».',
    `Google affiche d’abord l’adresse à la place du nom. Recharger la page après quelques minutes : l’agenda s’appelle alors « ${NOM_AGENDA} ».`,
    'Si l’adresse reste affichée : passer la souris sur l’agenda, cliquer sur ⋮, puis sur « Paramètres », et changer le nom.',
  ],
  outlook: [
    'Ouvrir Outlook sur le web, puis le calendrier.',
    'Cliquer sur « Ajouter un calendrier », puis sur « S’abonner à partir du web ».',
    `Coller l’adresse, écrire « ${NOM_AGENDA} » si Outlook demande un nom, puis cliquer sur « Importer ».`,
  ],
  apple: [
    'Sur cet iPhone, cet iPad ou ce Mac, toucher « Ouvrir dans Calendrier », puis confirmer.',
    'Si rien ne s’ouvre sur Mac : dans Calendrier, choisir « Fichier », « Nouvel abonnement à un calendrier », puis coller l’adresse.',
    'Choisir iCloud comme compte pour voir les formations sur tous les appareils Apple.',
    `Si Apple propose l’adresse comme nom, la remplacer par « ${NOM_AGENDA} ».`,
  ],
  autre: ['Dans l’agenda, chercher « S’abonner à un calendrier » ou « Ajouter par URL ».', 'Coller l’adresse. Ne pas utiliser « Importer un fichier » : ce serait une copie, sans mise à jour.'],
}
const TYPES = Object.keys(LIBELLES_AGENDA) as TypeAgenda[]
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' })

export default function FenetreAgenda({ acces, tu = false, onFermer }: { acces: AccesAgendas; tu?: boolean; onFermer: () => void }) {
  const dire = (vous: string, toi: string) => (tu ? toi : vous)
  const [type, setType] = useState<TypeAgenda>('google')
  const [agendas, setAgendas] = useState<AgendaAbonne[]>([])
  const [adresse, setAdresse] = useState<string | null>(null)
  const [copiee, setCopiee] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const champ = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let actif = true
    acces
      .lire()
      .then((a) => actif && setAgendas(a))
      .catch((e) => actif && setErreur(messageErreur(e)))
    return () => {
      actif = false
    }
  }, [acces])

  async function agir(action: () => Promise<void>) {
    setOccupe(true)
    setErreur(null)
    try {
      await action()
      setAgendas(await acces.lire())
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  async function copier() {
    try {
      await navigator.clipboard.writeText(adresse ?? '')
      setCopiee(true)
    } catch {
      // Copie refusée par le navigateur : l'adresse est sélectionnée, prête à copier à la main.
      champ.current?.select()
    }
  }

  return (
    <Fenetre titre="Synchroniser mon agenda" onFermer={onFermer} fermerDehors={!adresse}>
      <div className="flex flex-col gap-5 text-base">
        {erreur && <Avis erreur>{erreur}</Avis>}

        {!adresse ? (
          <>
            <p>{dire('Vos formations REVOLia s’ajoutent à votre agenda', 'Tes formations REVOLia s’ajoutent à ton agenda')}, et les changements de date, d’horaire ou de lieu s’y reportent ensuite tout seuls.</p>
            <div className="flex flex-col gap-2">
              <p className="font-semibold">{dire('Quel agenda utilisez-vous ?', 'Quel agenda utilises-tu ?')}</p>
              <Choix libelle={dire('Votre agenda', 'Ton agenda')} valeur={type} onChange={setType} options={TYPES.map((t) => ({ cle: t, libelle: LIBELLES_AGENDA[t] }))} />
            </div>
            {type === 'google' && (
              <p className="rounded-champ border-2 border-soleil px-4 py-3">
                <b className="font-semibold">Google Agenda : à faire depuis un ordinateur.</b>{' '}
                {dire(
                  'Sur un téléphone, attendez d’être devant votre ordinateur pour obtenir l’adresse : elle ne s’affiche qu’une fois.',
                  'Sur un téléphone, attends d’être devant ton ordinateur pour obtenir l’adresse : elle ne s’affiche qu’une fois.',
                )}
              </p>
            )}
            <button type="button" disabled={occupe} className={`${BOUTON} sm:self-start`} onClick={() => void agir(async () => setAdresse(await acces.creer(type)))}>
              {occupe ? 'Un instant…' : 'Obtenir mon adresse'}
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <label htmlFor="adresse-agenda" className="font-semibold">
                {dire('Votre', 'Ton')} adresse pour {type === 'autre' ? dire('votre agenda', 'ton agenda') : LIBELLES_AGENDA[type]}
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  id="adresse-agenda"
                  ref={champ}
                  readOnly
                  value={adresse}
                  onFocus={(e) => e.target.select()}
                  className="min-h-[44px] min-w-0 flex-1 basis-56 rounded-champ border border-trait bg-fond px-3 text-sm"
                />
                <button type="button" className={type === 'apple' ? BOUTON_LEGER : BOUTON} onClick={() => void copier()}>
                  {copiee ? 'Adresse copiée' : 'Copier l’adresse'}
                </button>
              </div>
              <p className="text-sm text-gris">
                {dire(
                  'Copiez-la maintenant : elle ne sera plus affichée. Ne la transmettez pas, car elle montre votre planning à toute personne qui la possède.',
                  'Copie-la maintenant : elle ne sera plus affichée. Ne la transmets pas, car elle montre ton planning à toute personne qui la possède.',
                )}
              </p>
            </div>
            {type === 'apple' && (
              <a className={`${BOUTON} sm:self-start`} href={adresse.replace(/^https?:/, 'webcal:')}>
                Ouvrir dans Calendrier
              </a>
            )}
            <ol className="flex list-decimal flex-col gap-2 pl-5">
              {ETAPES[type].map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ol>
          </>
        )}

        <p className="rounded-champ bg-neutre px-4 py-3">
          {type === 'google'
            ? 'Google Agenda se met à jour à son rythme, souvent une fois par jour.'
            : type === 'outlook'
              ? 'Outlook se met à jour environ toutes les 3 heures, parfois après plus d’un jour.'
              : dire('Votre agenda se met à jour à son rythme : comptez de quelques heures à un jour.', 'Ton agenda se met à jour à son rythme : compte de quelques heures à un jour.')}{' '}
          En cas de doute, cette page fait foi.
        </p>

        {agendas.length > 0 && (
          <section aria-labelledby="t-agendas" className="flex flex-col gap-2">
            <h3 id="t-agendas" className="text-lg">
              {dire('Vos', 'Tes')} agendas synchronisés
            </h3>
            <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
              {agendas.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span>
                    <span className="block font-semibold">{a.type === 'autre' ? 'Autre agenda' : LIBELLES_AGENDA[a.type]}</span>
                    <span className="block text-sm text-gris">
                      Créé le {date(a.cree_le)} · {a.derniere_lecture_le ? `dernière lecture le ${date(a.derniere_lecture_le)}` : 'pas encore lu'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={LIEN}
                    disabled={occupe}
                    aria-label={`Arrêter la synchronisation ${LIBELLES_AGENDA[a.type]} créée le ${date(a.cree_le)}`}
                    onClick={() => {
                      setAdresse(null)
                      void agir(() => acces.arreter(a.id))
                    }}
                  >
                    Arrêter
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-sm text-gris">Après un arrêt, les formations disparaissent de l’agenda à sa prochaine mise à jour. {dire('Vous pouvez aussi supprimer l’agenda chez vous.', 'Tu peux aussi supprimer l’agenda chez toi.')}</p>
          </section>
        )}
      </div>
    </Fenetre>
  )
}
