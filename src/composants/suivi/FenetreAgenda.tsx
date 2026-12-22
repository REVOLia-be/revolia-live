import { useEffect, useRef, useState } from 'react'
import { messageErreur } from '../../lib/erreurs'
import { arreterAgenda, creerAgenda, LIBELLES_AGENDA, lireAgendas, type AgendaAbonne, type TypeAgenda } from '../../lib/suivi'
import Fenetre from '../Fenetre'
import { Avis, BOUTON, BOUTON_LEGER, Choix, LIEN } from './Elements'

// « Synchroniser mon agenda » : une adresse secrète que l'agenda de la personne relit tout seul.
// L'adresse n'est montrée qu'une fois (la base n'en garde que l'empreinte). Voir docs/SPEC-SUIVI-CLIENT.md.

const ETAPES: Record<TypeAgenda, string[]> = {
  google: [
    'Sur un ordinateur, ouvrez Google Agenda (l’application du téléphone ne permet pas cet ajout).',
    'À gauche, à côté de « Autres agendas », cliquez sur +, puis sur « À partir de l’URL ».',
    'Collez l’adresse, puis cliquez sur « Ajouter l’agenda ».',
  ],
  outlook: [
    'Ouvrez Outlook sur le web, puis le calendrier.',
    'Cliquez sur « Ajouter un calendrier », puis sur « S’abonner à partir du web ».',
    'Collez l’adresse, puis cliquez sur « Importer ».',
  ],
  apple: [
    'Sur cet iPhone, cet iPad ou ce Mac, touchez « Ouvrir dans Calendrier », puis confirmez.',
    'Si rien ne s’ouvre sur Mac : dans Calendrier, choisissez « Fichier », « Nouvel abonnement à un calendrier », puis collez l’adresse.',
    'Choisissez iCloud comme compte pour voir les formations sur tous vos appareils Apple.',
  ],
  autre: ['Dans votre agenda, cherchez « S’abonner à un calendrier » ou « Ajouter par URL ».', 'Collez l’adresse. N’utilisez pas « Importer un fichier » : ce serait une copie, sans mise à jour.'],
}
const TYPES = Object.keys(LIBELLES_AGENDA) as TypeAgenda[]
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' })

export default function FenetreAgenda({ connexion, onFermer }: { connexion: string; onFermer: () => void }) {
  const [type, setType] = useState<TypeAgenda>('google')
  const [agendas, setAgendas] = useState<AgendaAbonne[]>([])
  const [adresse, setAdresse] = useState<string | null>(null)
  const [copiee, setCopiee] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const champ = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let actif = true
    lireAgendas(connexion)
      .then((a) => actif && setAgendas(a))
      .catch((e) => actif && setErreur(messageErreur(e)))
    return () => {
      actif = false
    }
  }, [connexion])

  async function agir(action: () => Promise<void>) {
    setOccupe(true)
    setErreur(null)
    try {
      await action()
      setAgendas(await lireAgendas(connexion))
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
            <p>Vos formations REVOLia s’ajoutent à votre agenda, et les changements de date, d’horaire ou de lieu s’y reportent ensuite tout seuls.</p>
            <div className="flex flex-col gap-2">
              <p className="font-semibold">Quel agenda utilisez-vous ?</p>
              <Choix libelle="Votre agenda" valeur={type} onChange={setType} options={TYPES.map((t) => ({ cle: t, libelle: LIBELLES_AGENDA[t] }))} />
            </div>
            <button type="button" disabled={occupe} className={`${BOUTON} sm:self-start`} onClick={() => void agir(async () => setAdresse(await creerAgenda(connexion, type)))}>
              {occupe ? 'Un instant…' : 'Obtenir mon adresse'}
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <label htmlFor="adresse-agenda" className="font-semibold">
                Votre adresse pour {type === 'autre' ? 'votre agenda' : LIBELLES_AGENDA[type]}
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
                Copiez-la maintenant : elle ne sera plus affichée. Ne la transmettez pas, car elle montre votre planning à toute personne qui la possède.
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
              : 'Votre agenda se met à jour à son rythme : comptez de quelques heures à un jour.'}{' '}
          En cas de doute, cette page fait foi.
        </p>

        {agendas.length > 0 && (
          <section aria-labelledby="t-agendas" className="flex flex-col gap-2">
            <h3 id="t-agendas" className="text-lg">
              Vos agendas synchronisés
            </h3>
            <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
              {agendas.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2">
                  <span>
                    <span className="block font-semibold">{a.type === 'autre' ? 'Autre agenda' : LIBELLES_AGENDA[a.type]}</span>
                    <span className="block text-sm text-gris">
                      Créé le {date(a.cree_le)} · {a.derniere_lecture_le ? `dernière lecture le ${date(a.derniere_lecture_le)}` : 'pas encore lu par votre agenda'}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={LIEN}
                    disabled={occupe}
                    aria-label={`Arrêter la synchronisation ${LIBELLES_AGENDA[a.type]} créée le ${date(a.cree_le)}`}
                    onClick={() => {
                      setAdresse(null)
                      void agir(() => arreterAgenda(connexion, a.id))
                    }}
                  >
                    Arrêter
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-sm text-gris">Après un arrêt, les formations disparaissent de l’agenda à sa prochaine mise à jour. Vous pouvez aussi supprimer l’agenda chez vous.</p>
          </section>
        )}
      </div>
    </Fenetre>
  )
}
