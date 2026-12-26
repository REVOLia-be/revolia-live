import { useCallback, useEffect, useMemo, useState } from 'react'
import { phraseBilan } from '../composants/admin/ContactsSuivi'
import GardeAdmin from '../composants/admin/GardeAdmin'
import { emailsADecider, dansLesJours, dateHeure, lignesSeances, type Pilotage } from '../composants/admin/suivi/commun'
import FicheEmail from '../composants/admin/suivi/FicheEmail'
import FicheOrganisme from '../composants/admin/suivi/FicheOrganisme'
import FicheSeance from '../composants/admin/suivi/FicheSeance'
import ReglagesEmails from '../composants/admin/suivi/ReglagesEmails'
import VueConfirmer from '../composants/admin/suivi/VueConfirmer'
import VueEmails from '../composants/admin/suivi/VueEmails'
import VueEnsemble from '../composants/admin/suivi/VueEnsemble'
import VueOrganismes from '../composants/admin/suivi/VueOrganismes'
import VueSeances from '../composants/admin/suivi/VueSeances'
import EspaceFormateur from '../composants/EspaceFormateur'
import { Avis, BOUTON_LEGER, Choix, Compteur } from '../composants/suivi/Elements'
import { useParametres } from '../composants/suivi/useParametres'
import { lireEtatIA, type EtatAdministrationIA } from '../lib/administrationIA'
import { lireReglagesApres, type ReglagesApres } from '../lib/apres'
import { messageErreur } from '../lib/erreurs'
import { lireEmails, lireInscriptions, lireTableau, preparerEmails, synchroniserMaintenant, type BilanContact, type EmailsSuivi, type InscriptionsAdmin, type TableauSuivi } from '../lib/suivi'

// Console du suivi clients : copie de Notion « Commandes », séances, organismes et emails.
// Une vue d'ensemble, trois listes, et le détail dans une fiche. Voir docs/SPEC-SUIVI-CLIENT.md.

const VUES = [
  { cle: 'ensemble', libelle: 'Accueil' },
  { cle: 'seances', libelle: 'Séances' },
  { cle: 'organismes', libelle: 'Organismes' },
  { cle: 'emails', libelle: 'Emails' },
  // Seulement quand Claude ou ChatGPT a déposé une demande.
  { cle: 'confirmer', libelle: 'À confirmer' },
] as const
type Vue = (typeof VUES)[number]['cle']

export default function SuiviAdmin() {
  return (
    <GardeAdmin>
      {() => (
        <EspaceFormateur rubrique="suivi" estAdmin>
          <Console />
        </EspaceFormateur>
      )}
    </GardeAdmin>
  )
}

function Console() {
  const { lire, changer, fermerFiche } = useParametres()
  const [tableau, setTableau] = useState<TableauSuivi | null>(null)
  const [emails, setEmails] = useState<EmailsSuivi | null>(null)
  const [inscriptions, setInscriptions] = useState<InscriptionsAdmin | null>(null)
  const [apres, setApres] = useState<ReglagesApres | null>(null)
  const [ia, setIa] = useState<EtatAdministrationIA | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [synchro, setSynchro] = useState(false)
  const [reglages, setReglages] = useState(false)
  const [maintenant, setMaintenant] = useState(() => Date.now())

  // Les lectures sont indépendantes : un problème d'emails ne cache pas les séances, et inversement.
  const recharger = useCallback(async () => {
    const [t, e, i, a, x] = await Promise.allSettled([lireTableau(), lireEmails(), lireInscriptions(), lireEtatIA(), lireReglagesApres()])
    if (t.status === 'fulfilled') setTableau(t.value)
    if (e.status === 'fulfilled') setEmails(e.value)
    if (i.status === 'fulfilled') setInscriptions(i.value)
    if (a.status === 'fulfilled') setIa(a.value)
    if (x.status === 'fulfilled') setApres(x.value)
    const echec = [t, e, i, a, x].find((r): r is PromiseRejectedResult => r.status === 'rejected')
    setErreur(echec ? messageErreur(echec.reason) : null)
    setMaintenant(Date.now())
  }, [])

  useEffect(() => {
    document.title = 'Suivi clients – REVOLia Live'
    void recharger()
    return () => {
      document.title = 'REVOLia Live'
    }
  }, [recharger])

  async function synchroniser() {
    setSynchro(true)
    setInfo(null)
    let echec: string | null = null
    try {
      const r = await synchroniserMaintenant()
      let texte = `Notion relu : ${r.seances} séance${r.seances > 1 ? 's' : ''}${r.nouvelles > 0 ? `, dont ${r.nouvelles} nouvelle${r.nouvelles > 1 ? 's' : ''}` : ''}.`
      try {
        const e = await preparerEmails()
        if (e.prepares > 0) texte += ` ${e.prepares} email${e.prepares > 1 ? 's préparés' : ' préparé'}.`
      } catch {
        /* les emails seront préparés au prochain passage planifié */
      }
      setInfo(texte)
    } catch (e) {
      echec = messageErreur(e)
    }
    await recharger()
    if (echec) setErreur(echec)
    setSynchro(false)
  }

  const pilotage: Pilotage = {
    recharger,
    // Après un ajout ou un retrait dans Notion : on relit tout de suite, sans attendre 15 minutes.
    apresContact: (b: BilanContact, ajout: boolean) => pilotage.relireNotion(phraseBilan(b, ajout)),
    async relireNotion(debut: string) {
      let texte = debut
      try {
        await synchroniserMaintenant()
        try {
          const e = await preparerEmails()
          if (e.prepares > 0) texte += ` ${e.prepares} email${e.prepares > 1 ? 's préparés' : ' préparé'}, dans la liste « Emails ».`
        } catch {
          /* les emails seront préparés au prochain passage planifié */
        }
      } catch {
        texte += ' L’application relira Notion dans 15 minutes au plus.'
      }
      return texte
    },
    ouvrir(fiche) {
      const dejaOuverte = Boolean(lire('seance') || lire('organisme') || lire('email'))
      setInfo(null)
      changer(
        {
          seance: 'seance' in fiche ? fiche.seance : null,
          organisme: 'organisme' in fiche ? fiche.organisme : null,
          email: 'email' in fiche ? fiche.email : null,
          ajout: 'ajout' in fiche && fiche.ajout ? fiche.ajout : null,
        },
        !dejaOuverte,
      )
    },
    fermer: () => fermerFiche(['seance', 'organisme', 'email', 'ajout']),
  }

  const seances = useMemo(() => (tableau ? lignesSeances(tableau) : []), [tableau])
  const tousEmails = useMemo(() => (emails ? [...emails.a_envoyer, ...emails.envoyes] : []), [emails])
  const pile = emailsADecider(tousEmails)

  if (!tableau) {
    return erreur ? (
      <div className="flex flex-col items-start gap-4">
        <h1 className="text-3xl">Suivi clients</h1>
        <Avis erreur>{erreur}</Avis>
        <button type="button" className={BOUTON_LEGER} onClick={() => void recharger()}>
          Réessayer
        </button>
      </div>
    ) : (
      <p className="text-lg">Un instant…</p>
    )
  }

  const vue: Vue = VUES.find((v) => v.cle === lire('vue'))?.cle ?? 'ensemble'
  // Changer de vue repart d'une liste sans filtre : jamais un filtre oublié d'une autre vue.
  const allerA = (v: string, f?: string) => {
    setInfo(null)
    changer({ vue: v === 'ensemble' ? null : v, filtre: f ?? null, chez: null, formateur: null, liste: null, affichage: null, mois: null }, v !== vue)
  }

  const seance = seances.find((s) => s.id === lire('seance'))
  const organisme = tableau.organismes.find((o) => o.id === lire('organisme'))
  const email = tousEmails.find((e) => e.id === lire('email'))
  const demandes = ia?.demandes ?? []
  const nombres: Partial<Record<Vue, number>> = { emails: pile.length, confirmer: demandes.length }
  const derniere = tableau.derniere_synchro
  const confirmees = seances.filter((s) => s.statut_client === 'confirmee').length

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h1 className="text-4xl">Suivi clients</h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-gris">Notion relu : {dateHeure(tableau.derniere_reussie)}</p>
          <button type="button" className={BOUTON_LEGER} disabled={synchro} onClick={() => void synchroniser()}>
            {synchro ? 'Synchronisation…' : 'Synchroniser'}
          </button>
        </div>
      </div>

      {derniere?.reussie === false && (
        <Avis erreur>
          La dernière lecture de Notion a échoué ({dateHeure(derniere.termine_le ?? derniere.commence_le)}) : {derniere.message}
        </Avis>
      )}
      {erreur && <Avis erreur>{erreur}</Avis>}
      {info && <Avis>{info}</Avis>}

      <Choix libelle="Vue" valeur={vue} onChange={(v) => allerA(v)} options={VUES.filter((v) => v.cle !== 'confirmer' || vue === 'confirmer' || demandes.length > 0).map((v) => ({ cle: v.cle, libelle: v.libelle, nombre: nombres[v.cle] || undefined }))} />

      {vue === 'ensemble' && (
        <section aria-label="En bref" className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
          <Compteur valeur={emails ? pile.length : null} libelle="Emails à valider" detail="confirmations, rappels, changements" attention onClick={() => allerA('emails')} />
          <Compteur
            valeur={seances.filter((s) => s.aCompleter).length}
            libelle="Séances à compléter"
            detail="horaire, lieu ou contact manquant"
            attention
            onClick={() => allerA('seances', 'a_completer')}
          />
          <Compteur
            valeur={seances.filter((s) => dansLesJours(s, 7, maintenant)).length}
            libelle="Dans les 7 jours"
            detail="séances à donner"
            onClick={() => allerA('seances', 'semaine')}
          />
          <Compteur
            valeur={seances.filter((s) => !s.annulee).length}
            libelle="Séances à venir"
            detail={`dont ${confirmees} confirmée${confirmees > 1 ? 's' : ''}`}
            onClick={() => allerA('seances')}
          />
        </section>
      )}
      {vue === 'ensemble' && (
        <VueEnsemble emails={emails ? pile : null} seances={seances} organismes={tableau.organismes} listes={inscriptions?.seances ?? {}} maintenant={maintenant} pilotage={pilotage} onVue={allerA} />
      )}
      {vue === 'seances' && <VueSeances seances={seances} organismes={tableau.organismes} formateurs={tableau.formateurs} listes={inscriptions?.seances ?? {}} maintenant={maintenant} lire={lire} changer={changer} pilotage={pilotage} />}
      {vue === 'organismes' && <VueOrganismes organismes={tableau.organismes} seances={seances} pilotage={pilotage} />}
      {vue === 'emails' && emails && <VueEmails emails={tousEmails} lire={lire} changer={changer} pilotage={pilotage} onReglages={() => setReglages(true)} />}

      {vue === 'confirmer' && <VueConfirmer demandes={ia ? demandes : null} pilotage={pilotage} />}

      {seance && <FicheSeance key={seance.id} seance={seance} formateurs={tableau.formateurs} inscriptions={Boolean(seance.organisme && inscriptions?.organismes.includes(seance.organisme.id))} reunion={inscriptions?.seances[seance.id] ?? null} apres={apres && { organisme: Boolean(seance.organisme && apres.organismes.includes(seance.organisme.id)), seance: apres.seances.includes(seance.id) }} pilotage={pilotage} />}
      {!seance && organisme && (
        <FicheOrganisme
          key={organisme.id}
          organisme={organisme}
          organismes={tableau.organismes}
          seances={seances.filter((s) => s.organisme?.id === organisme.id)}
          emails={tousEmails.filter((e) => e.organisme === organisme.nom)}
          seanceDepart={lire('ajout') || undefined}
          inscriptions={inscriptions && inscriptions.organismes.includes(organisme.id)}
          emailsParticipants={inscriptions?.emails?.[organisme.id] ?? 'jamais'}
          exercices={apres && apres.organismes.includes(organisme.id)}
          participantsIA={ia && ia.organismes.includes(organisme.id)}
          pilotage={pilotage}
        />
      )}
      {!seance && !organisme && email && (
        <FicheEmail
          email={email}
          pile={pile}
          seances={seances.filter((s) => email.seances?.some((x) => x.id === s.id))}
          onSeance={(id) => pilotage.ouvrir({ seance: id })}
          recharger={recharger}
          onAller={(id) => changer({ email: id })}
          onFini={(message) => {
            pilotage.fermer()
            setInfo(message)
          }}
          onFermer={pilotage.fermer}
        />
      )}
      {reglages && emails && <ReglagesEmails reglages={emails.reglages} formateurs={tableau.formateurs} recharger={recharger} onFermer={() => setReglages(false)} />}
    </main>
  )
}
