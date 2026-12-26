import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import CarteQuiz, { GrilleQuiz, resumerQuestions, type DonneesCarteQuiz } from '../composants/CarteQuiz'
import EspaceFormateur from '../composants/EspaceFormateur'
import GardeAdmin from '../composants/admin/GardeAdmin'
import InviterFormateur from '../composants/admin/InviterFormateur'
import Interrupteur from '../composants/admin/Interrupteur'
import OngletChartes from '../composants/admin/chartes/OngletChartes'
import OngletRapport from '../composants/admin/OngletRapport'
import PanneauRapportQuiz from '../composants/admin/PanneauRapportQuiz'
import SelecteurVue, { usePreferenceVue } from '../composants/SelecteurVue'
import { lireAccueilAdmin, NOMBRE_ETAPES, nombreFaites, type AccueilAdmin, type EtapeAccueil, type EtapesAccueil } from '../lib/accueil'
import { appelerRpc } from '../lib/api'
import { messageErreur } from '../lib/erreurs'
import { autoriserRapportFormateur } from '../lib/rapport'
import { useNomsChartes } from '../lib/useNomsChartes'
import { dupliquerQuiz } from '../lib/quiz'
import { supabase } from '../lib/supabase'
import { VueUtilisation, type LigneJournal } from './Utilisation'

interface FicheFormateur {
  id: string
  email: string
  est_admin: boolean
  actif: boolean
  nb_quiz: number
  derniere_session: string | null
  /** Absent tant que la migration du rapport n'est pas appliquée. */
  rapport_autorise?: boolean
  /** Nom affiché dans les rapports (« Animé par … ») ; absent tant que la migration n'est pas appliquée. */
  nom?: string | null
}

interface LigneQuizAdmin extends DonneesCarteQuiz {
  formateur_id: string
  cree_le: string
}

type Onglet = 'quiz' | 'formateurs' | 'rapport' | 'utilisation' | 'chartes'

const ONGLETS: { cle: Onglet; libelle: string }[] = [
  { cle: 'quiz', libelle: 'Toutes les présentations' },
  { cle: 'formateurs', libelle: 'Formateurs' },
  { cle: 'rapport', libelle: 'Rapport & suivi' },
  { cle: 'utilisation', libelle: 'Statistiques globales' },
  { cle: 'chartes', libelle: 'Chartes' },
]

function dateCourte(iso: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`
}

const CHAMP = 'w-full rounded-champ border-2 border-vert bg-blanc px-4 py-3 text-lg text-vertFonce placeholder:text-discret'
const BOUTON_TEXTE = 'min-h-[56px] px-4 text-base font-semibold text-vertFonce underline disabled:opacity-60'

export default function Admin() {
  return (
    <GardeAdmin>
      {(moi) => (
        <EspaceFormateur rubrique="admin" estAdmin>
          <Administration moi={moi} />
        </EspaceFormateur>
      )}
    </GardeAdmin>
  )
}

function Administration({ moi }: { moi: string }) {
  // L'onglet vit dans l'adresse : recharger la page ou revenir en arrière garde sa place.
  const [params, setParams] = useSearchParams()
  const onglet = ONGLETS.find((o) => o.cle === params.get('onglet'))?.cle ?? 'quiz'
  const [formateurs, setFormateurs] = useState<FicheFormateur[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const chargerFormateurs = useCallback(async () => {
    try {
      const lignes = await appelerRpc<FicheFormateur[]>('admin_liste_formateurs')
      setFormateurs((lignes ?? []).map((f) => ({ ...f, nb_quiz: Number(f.nb_quiz) })))
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])

  useEffect(() => {
    void chargerFormateurs()
  }, [chargerFormateurs])

  const auteurs = useMemo(() => new Map((formateurs ?? []).map((f) => [f.id, f.email])), [formateurs])

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <h1 className="text-4xl">Administration</h1>

      <div role="tablist" className="flex flex-wrap gap-2">
        {ONGLETS.map((o) => (
          <button
            key={o.cle}
            type="button"
            role="tab"
            aria-selected={onglet === o.cle}
            onClick={() => setParams(o.cle === 'quiz' ? {} : { onglet: o.cle })}
            className={`min-h-[44px] rounded-pilule border px-4 text-base font-semibold transition-colors ${
              onglet === o.cle ? 'border-vert bg-vert text-blanc' : 'border-trait bg-blanc text-vertFonce hover:border-vert hover:text-vert'
            }`}
          >
            {o.libelle}
          </button>
        ))}
      </div>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}

      {onglet === 'quiz' && <OngletQuiz moi={moi} auteurs={auteurs} onChangeQuiz={chargerFormateurs} />}
      {onglet === 'formateurs' && (
        <OngletFormateurs moi={moi} formateurs={formateurs} recharger={chargerFormateurs} />
      )}
      {onglet === 'rapport' && <OngletRapport />}
      {onglet === 'utilisation' && <OngletUtilisation auteurs={auteurs} />}
      {onglet === 'chartes' && <OngletChartes />}
    </main>
  )
}

// --- Toutes les présentations ------------------------------------------------------------------------

function OngletQuiz({
  moi,
  auteurs,
  onChangeQuiz,
}: {
  moi: string
  auteurs: Map<string, string>
  onChangeQuiz: () => Promise<void>
}) {
  const navigate = useNavigate()
  const nomsChartes = useNomsChartes()
  const nomCharte = (q: LigneQuizAdmin) => (q.charte_id ? (nomsChartes.get(q.charte_id) ?? null) : null)
  const [quiz, setQuiz] = useState<LigneQuizAdmin[] | null>(null)
  const [recherche, setRecherche] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [occupe, setOccupe] = useState<string | null>(null)
  const [aSupprimer, setASupprimer] = useState<string | null>(null)
  const [panneauRapport, setPanneauRapport] = useState<string | null>(null)
  const [vue, setVue] = usePreferenceVue('revolia-live:vue-quiz:admin', 'liste')

  const charger = useCallback(async () => {
    const { data, error } = await supabase
      .from('quiz')
      .select('id, titre, description, code, mode_competition, charte_id, formateur_id, modifie_le, cree_le, questions(type, image_question, ordre)')
      .order('modifie_le', { ascending: false, nullsFirst: false })
    if (error) {
      setErreur(messageErreur(error))
      return
    }
    setQuiz(
      (data ?? []).map(
        (q: {
          id: string
          titre: string
          description: string | null
          code?: string | null
          mode_competition?: boolean | null
          charte_id?: string | null
          formateur_id: string
          modifie_le: string | null
          cree_le: string
          questions: { type: string; image_question: string | null; ordre: number }[]
        }) => ({
          id: q.id,
          titre: q.titre,
          description: q.description,
          code: q.code ?? null,
          mode_competition: Boolean(q.mode_competition),
          charte_id: q.charte_id ?? null,
          formateur_id: q.formateur_id,
          modifie_le: q.modifie_le,
          cree_le: q.cree_le,
          ...resumerQuestions(q.questions),
        }),
      ),
    )
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  const nomAuteur = (q: LigneQuizAdmin) => auteurs.get(q.formateur_id) ?? 'Formateur inconnu'

  const visibles = useMemo(() => {
    const t = recherche.trim().toLowerCase()
    if (!quiz) return []
    if (!t) return quiz
    return quiz.filter((q) => q.titre.toLowerCase().includes(t) || (auteurs.get(q.formateur_id) ?? '').toLowerCase().includes(t))
  }, [quiz, recherche, auteurs])

  async function dupliquer(q: LigneQuizAdmin) {
    setOccupe(q.id)
    setErreur(null)
    setInfo(null)
    try {
      await dupliquerQuiz(q.id, moi)
      setInfo(`« ${q.titre} » a été copiée dans tes présentations.`)
      await charger()
      await onChangeQuiz()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(null)
    }
  }

  async function supprimer(q: LigneQuizAdmin) {
    setOccupe(q.id)
    setErreur(null)
    setInfo(null)
    const { error } = await supabase.from('quiz').delete().eq('id', q.id)
    if (error) setErreur(messageErreur(error))
    else {
      setInfo(`« ${q.titre} » a été supprimée.`)
      await charger()
      await onChangeQuiz()
    }
    setOccupe(null)
    setASupprimer(null)
  }

  return (
    <section className="flex flex-col gap-4">
      <SelecteurVue vue={vue} onChange={setVue} />
      <label className="flex flex-col gap-1 text-base font-semibold">
        Rechercher par titre ou par auteur
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Titre ou email"
          className={CHAMP}
        />
      </label>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {info && (
        <p role="status" className="text-lg font-semibold">
          {info}
        </p>
      )}
      {quiz === null && !erreur && <p className="text-lg">Un instant…</p>}
      {quiz && visibles.length === 0 && (
        <Carte>
          <p className="text-lg">{quiz.length === 0 ? "Il n'y a aucune présentation pour l'instant." : 'Aucune présentation ne correspond à ta recherche.'}</p>
        </Carte>
      )}

      {vue === 'cartes' && panneauRapport && (
        <PanneauRapportQuiz
          quizId={panneauRapport}
          titre={quiz?.find((x) => x.id === panneauRapport)?.titre ?? ''}
          onFermer={() => setPanneauRapport(null)}
        />
      )}
      {vue === 'cartes' && visibles.length > 0 && (
        <GrilleQuiz>
          {visibles.map((q) => (
            <CarteQuiz
              key={q.id}
              quiz={{ ...q, modifie_le: q.modifie_le ?? q.cree_le, charte_nom: nomCharte(q) }}
              auteur={`${nomAuteur(q)}${q.formateur_id === moi ? ' (toi)' : ''}`}
              action={{ libelle: 'Modifier', onChoisir: () => navigate(`/formateur/quiz/${q.id}`) }}
              menu={[
                { libelle: 'Rapport & liens', onChoisir: () => setPanneauRapport(q.id) },
                { libelle: 'Dupliquer dans mes présentations', onChoisir: () => void dupliquer(q) },
              ]}
              occupe={occupe === q.id}
              onSupprimer={() => supprimer(q)}
            />
          ))}
        </GrilleQuiz>
      )}

      {vue === 'liste' && visibles.map((q) => (
        <Carte key={q.id} className="flex flex-col gap-4">
          <div>
            <h2 className="text-2xl">{q.titre}</h2>
            <p className="text-base">
              Auteur : {nomAuteur(q)}
              {q.formateur_id === moi ? ' (toi)' : ''}
            </p>
            <p className="text-base">
              {q.nb_questions} question{q.nb_questions > 1 ? 's' : ''} · modifié le {dateCourte(q.modifie_le ?? q.cree_le)}
              {q.code && (
                <>
                  {' · '}Code <span data-testid="code-liste" className="font-bold tracking-widest">{q.code}</span>
                </>
              )}
              {nomCharte(q) && <> · Charte {nomCharte(q)}</>}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Bouton
              type="button"
              variante="secondaire"
              className="sm:w-auto"
              onClick={() => navigate(`/formateur/quiz/${q.id}`)}
              disabled={occupe === q.id}
            >
              Modifier
            </Bouton>
            <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={() => dupliquer(q)} disabled={occupe === q.id}>
              Dupliquer dans mes présentations
            </Bouton>
            <Bouton
              type="button"
              variante="secondaire"
              className="sm:w-auto"
              onClick={() => setPanneauRapport(panneauRapport === q.id ? null : q.id)}
              aria-expanded={panneauRapport === q.id}
            >
              Rapport & liens
            </Bouton>
            <button
              type="button"
              onClick={() => setASupprimer(q.id)}
              disabled={occupe === q.id}
              className={`${BOUTON_TEXTE} sm:ml-auto`}
            >
              Supprimer
            </button>
          </div>
          {panneauRapport === q.id && <PanneauRapportQuiz quizId={q.id} titre={q.titre} onFermer={() => setPanneauRapport(null)} />}
          {aSupprimer === q.id && (
            <div className="flex flex-col gap-3 rounded-champ border-2 border-vert p-4">
              <p className="text-lg font-semibold">
                Supprimer « {q.titre} », la présentation de {nomAuteur(q)}, et toutes ses questions ? Cette action est définitive.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Bouton type="button" className="sm:w-auto" onClick={() => supprimer(q)} disabled={occupe === q.id}>
                  Oui, supprimer
                </Bouton>
                <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={() => setASupprimer(null)} disabled={occupe === q.id}>
                  Non, garder
                </Bouton>
              </div>
            </div>
          )}
        </Carte>
      ))}
    </section>
  )
}

// --- Formateurs -----------------------------------------------------------------------------

type Action = { id: string; type: 'actif' | 'admin' }

function OngletFormateurs({
  moi,
  formateurs,
  recharger,
}: {
  moi: string
  formateurs: FicheFormateur[] | null
  recharger: () => Promise<void>
}) {
  const [accueil, setAccueil] = useState<AccueilAdmin | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [action, setAction] = useState<Action | null>(null)
  const [occupe, setOccupe] = useState(false)

  const chargerAccueil = useCallback(async () => {
    try {
      setAccueil(await lireAccueilAdmin())
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])
  useEffect(() => {
    void chargerAccueil()
  }, [chargerAccueil])
  const toutRecharger = async () => {
    await Promise.all([chargerAccueil(), recharger()])
  }

  async function confirmer(f: FicheFormateur, a: Action) {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      await appelerRpc('admin_modifier_formateur', {
        p_formateur: f.id,
        p_actif: a.type === 'actif' ? !f.actif : f.actif,
        p_est_admin: a.type === 'admin' ? !f.est_admin : f.est_admin,
      })
      await recharger()
      setAction(null)
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setOccupe(false)
    }
  }

  async function changerRapport(f: FicheFormateur, autorise: boolean) {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      await autoriserRapportFormateur(f.id, autorise)
      await recharger()
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setOccupe(false)
    }
  }

  async function enregistrerNom(f: FicheFormateur, nom: string) {
    if (nom.trim() === (f.nom ?? '')) return
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      await appelerRpc('admin_nommer_formateur', { p_formateur: f.id, p_nom: nom })
      await recharger()
      setInfo(nom.trim() ? `Nom enregistré pour ${f.email}.` : `Nom retiré pour ${f.email}.`)
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setOccupe(false)
    }
  }

  function phrase(f: FicheFormateur, a: Action): string {
    if (a.type === 'actif') {
      return f.actif
        ? `Désactiver ${f.email} ? Cette personne ne pourra plus créer ni lancer de présentation. Ses présentations sont conservées.`
        : `Réactiver ${f.email} ? Cette personne retrouvera l'accès à ses présentations.`
    }
    return f.est_admin
      ? `Retirer les droits d'administrateur à ${f.email} ?`
      : `Nommer ${f.email} administrateur ? Cette personne pourra voir, modifier et supprimer toutes les présentations, et gérer les formateurs.`
  }

  return (
    <section className="flex flex-col gap-4">
      {accueil && <InviterFormateur accueil={accueil} recharger={toutRecharger} />}

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {info && (
        <p role="status" className="text-lg font-semibold">
          {info}
        </p>
      )}
      {formateurs === null && !erreur && <p className="text-lg">Un instant…</p>}

      {formateurs?.map((f) => {
        const soi = f.id === moi
        return (
          <Carte key={f.id} className="flex flex-col gap-3">
            <div>
              <h2 className="break-all text-xl">
                {f.email}
                {soi ? ' (toi)' : ''}
              </h2>
              <p className="text-base">
                Administrateur : {f.est_admin ? 'oui' : 'non'} · {f.actif ? 'Actif' : 'Désactivé'} · {f.nb_quiz} présentation{f.nb_quiz > 1 ? 's' : ''} · dernière
                session : {dateCourte(f.derniere_session)}
              </p>
              {accueil?.parcours[f.id] && <Parcours etapes={accueil.parcours[f.id]} />}
              {accueil?.sans_fiche?.includes(f.id) && (
                <p className="text-base">Agenda et jours pas encore ouverts : crée sa fiche « Formateurs » dans Notion avec cette adresse.</p>
              )}
            </div>
            {f.nom !== undefined && (
              <label className="flex flex-col gap-1 text-base font-semibold">
                Nom affiché dans les rapports
                <input
                  type="text"
                  key={`${f.id}-${f.nom ?? ''}`}
                  defaultValue={f.nom ?? ''}
                  maxLength={80}
                  placeholder="Prénom Nom"
                  disabled={occupe}
                  onBlur={(e) => void enregistrerNom(f, e.target.value)}
                  className={CHAMP}
                />
                <span className="text-sm font-normal">Affiché sous la forme « Animé par … ». Enregistré quand tu quittes le champ.</span>
              </label>
            )}
            {f.rapport_autorise !== undefined && (
              <Interrupteur
                actif={f.rapport_autorise}
                disabled={occupe}
                libelle="Rapport autorisé"
                aide="Désactivé, le rapport par email n'est proposé dans aucune présentation de cette personne."
                onChange={(v) => void changerRapport(f, v)}
              />
            )}
            <div className="flex flex-col gap-3 sm:flex-row">
              <Bouton
                type="button"
                variante="secondaire"
                className="sm:w-auto"
                disabled={soi || occupe}
                title={soi ? 'Tu ne peux pas modifier tes propres droits.' : undefined}
                onClick={() => setAction({ id: f.id, type: 'actif' })}
              >
                {f.actif ? 'Désactiver' : 'Réactiver'}
              </Bouton>
              <Bouton
                type="button"
                variante="secondaire"
                className="sm:w-auto"
                disabled={soi || occupe}
                title={soi ? 'Tu ne peux pas modifier tes propres droits.' : undefined}
                onClick={() => setAction({ id: f.id, type: 'admin' })}
              >
                {f.est_admin ? "Retirer admin" : 'Nommer admin'}
              </Bouton>
            </div>
            {action?.id === f.id && (
              <div className="flex flex-col gap-3 rounded-champ border-2 border-vert p-4">
                <p className="text-lg font-semibold">{phrase(f, action)}</p>
                <div className="flex flex-col gap-3 sm:flex-row">
                  <Bouton type="button" className="sm:w-auto" onClick={() => confirmer(f, action)} disabled={occupe}>
                    Oui, confirmer
                  </Bouton>
                  <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={() => setAction(null)} disabled={occupe}>
                    Annuler
                  </Bouton>
                </div>
              </div>
            )}
          </Carte>
        )
      })}
    </section>
  )
}

// Où en est une personne invitée : ce qui est fait, et le nom de ce qui reste.
const NOMS_ETAPES: Record<EtapeAccueil, string> = {
  essai: 'essai',
  quiz: 'première présentation',
  repetition: 'répétition',
  profil: 'nom',
  agenda: 'agenda',
  jours: 'jours',
}
function Parcours({ etapes }: { etapes: EtapesAccueil }) {
  const reste = (Object.keys(NOMS_ETAPES) as EtapeAccueil[]).filter((e) => !etapes[e]).map((e) => NOMS_ETAPES[e])
  const faites = nombreFaites(etapes)
  return (
    <p className="text-base">
      Bien démarrer : {reste.length === 0 ? 'terminé' : `${faites} étape${faites > 1 ? 's' : ''} sur ${NOMBRE_ETAPES} · reste : ${reste.join(', ')}`}
    </p>
  )
}

// --- Utilisation globale --------------------------------------------------------------------

function OngletUtilisation({ auteurs }: { auteurs: Map<string, string> }) {
  const [lignes, setLignes] = useState<LigneJournal[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  useEffect(() => {
    let actif = true
    void (async () => {
      const { data, error } = await supabase.from('journal_usage').select('*').order('cree_le', { ascending: false })
      if (!actif) return
      if (error) setErreur(messageErreur(error))
      else setLignes((data ?? []) as LigneJournal[])
    })()
    return () => {
      actif = false
    }
  }, [])

  return (
    <section className="flex flex-col gap-6">
      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {lignes === null && !erreur && <p className="text-lg">Un instant…</p>}
      {lignes && <VueUtilisation lignes={lignes} auteurs={auteurs} />}
    </section>
  )
}
