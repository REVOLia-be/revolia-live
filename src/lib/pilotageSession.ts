import { useCallback, useEffect, useRef, useState } from 'react'
import { indiceParDefaut, NOMS_SECTIONS, sectionsDuBilan } from '../composants/presentateur/EcranBilan'
import { estErreurReseau, messageErreur } from './erreurs'
import { estCommandeDepassee, etapeDe, piloter, type CommandePilotage } from './pilotage'
import type { EtatSession } from './session'

// Pilotage d'une session : partagé par la RÉGIE et la PROJECTION (depuis le 16/12/2026).
//
// JF anime souvent avec un seul écran : la projection doit donc pouvoir piloter elle aussi
// (barre de commandes discrète + télécommande). Les deux fenêtres utilisent exactement les mêmes commandes :
// chacune passe par piloter_session avec l'étape vue à l'écran, donc un double clic, une télécommande trop rapide
// ou les deux fenêtres ouvertes en même temps ne font jamais sauter une question (voir src/lib/pilotage.ts).

export interface Action {
  libelle: string
  faire: () => void
  variante?: 'principal' | 'secondaire'
  /** Touche « suivant » de la télécommande : demande une deuxième pression avant d'agir. */
  confirmerTouche?: string
}

interface Options {
  sessionId: string
  etat: EtatSession | null
  secondes: number | null
  recharger: () => void
  connexionPerdue: boolean
  /** Section du bilan choisie (null = section par défaut). */
  indiceBilan: number | null
  choisirSectionBilan: (i: number) => void
  /** Écran noir (affichage seulement). */
  noir: boolean
  changerNoir: (actif: boolean) => void
  /** Mur de réponses (questions ouvertes) : nombre de pages et page affichée. */
  mur: { pages: number; page: number }
  pageMur: (sens: 1 | -1) => void
  /** Fermeture de la question à la fin du temps (désactivée dans l'aperçu miniature de la régie). */
  fermetureAuto?: boolean
  /** Mise en scène avant l'ouverture d'une question (décompte 3, 2, 1) : la commande part ensuite, le temps de réponse est entier. */
  avantOuverture?: () => Promise<void>
  /** Termine l'animation en cours, s'il y en a une (vrai) : l'action principale n'est alors pas exécutée. */
  terminerAnimation?: () => boolean
}

export function usePilotageSession(o: Options) {
  const { sessionId, etat, secondes, recharger, connexionPerdue } = o
  const question = etat?.etat === 'question' ? etat.question : undefined

  const [enCours, setEnCours] = useState(false)
  const [erreurAction, setErreurAction] = useState<string | null>(null)
  const [erreurReseau, setErreurReseau] = useState(false)
  const [info, setInfo] = useState<string | null>(null)
  const [conseil, setConseil] = useState<string | null>(null)
  const enCoursRef = useRef(false) // garde immédiate contre le double clic (avant même le prochain rendu)

  // Nouvelle étape : les messages de l'étape précédente n'ont plus lieu d'être.
  const etape = etat ? etapeDe(etat) : ''
  useEffect(() => {
    setInfo(null)
  }, [etape])

  const avantOuverture = useRef(o.avantOuverture)
  avantOuverture.current = o.avantOuverture
  const commande = useCallback(
    async (nom: CommandePilotage) => {
      if (!etat || enCoursRef.current) return
      enCoursRef.current = true
      setEnCours(true)
      setErreurAction(null)
      setErreurReseau(false)
      setInfo(null)
      try {
        if (nom === 'ouvrir_question') await avantOuverture.current?.()
        await piloter(sessionId, nom, etapeDe(etat))
      } catch (e) {
        if (estCommandeDepassee(e)) setInfo("La session avait déjà avancé (double clic ou autre écran) : rien n'a été changé, l'affichage est à jour.")
        else if (estErreurReseau(e)) {
          setErreurReseau(true)
          setErreurAction("La commande n'est pas partie (connexion perdue) : rien n'a changé. Réessaie quand la connexion revient.")
        } else setErreurAction(messageErreur(e))
      } finally {
        enCoursRef.current = false
        setEnCours(false)
        recharger()
      }
    },
    [etat, sessionId, recharger],
  )

  // Retour du réseau : le message d'une commande partie hors ligne n'a plus lieu d'être (l'état affiché vient d'être rechargé).
  useEffect(() => {
    if (!connexionPerdue && erreurReseau) {
      setErreurReseau(false)
      setErreurAction(null)
    }
  }, [connexionPerdue, erreurReseau])

  // Fin du compte à rebours : la question se ferme seule, 1,5 s après zéro (le serveur accepte encore 2 s de retard
  // pour les réponses parties juste avant la fin). Régie et projection font la même demande : la première passe,
  // l'autre est refusée sans effet. La fin du temps ne dépend donc pas d'une fenêtre restée en arrière-plan.
  const fermetureTentee = useRef<string | null>(null)
  useEffect(() => {
    if (o.fermetureAuto === false || !etat || !question || question.type === 'atelier' || secondes !== 0) return
    const e = etapeDe(etat)
    if (fermetureTentee.current === e) return
    const minuteur = window.setTimeout(() => {
      fermetureTentee.current = e
      piloter(sessionId, 'fermer_question', e)
        .then(recharger)
        .catch((err) => {
          if (estCommandeDepassee(err)) recharger()
          else {
            fermetureTentee.current = null
            setErreurAction(`${messageErreur(err)} La question n'a pas pu se fermer : utilise le bouton principal.`)
          }
        })
    }, 1500)
    return () => window.clearTimeout(minuteur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, secondes])

  async function revenir(confirmer: boolean) {
    if (!etat?.a_question_precedente) return
    // Au deuxième vote, le compteur repart de zéro mais les premiers votes seraient effacés aussi.
    const n = etat.etat === 'question' ? ((etat.question?.phase === 'vote2' ? etat.question.nb_reponses_total : etat.question?.nb_reponses) ?? 0) : 0
    if (confirmer && n > 0) {
      const texte = `${n} personne${n > 1 ? 's ont' : ' a'} déjà répondu à cette question. Revenir en arrière efface ces réponses ; tu pourras la reposer ensuite. Continuer ?`
      if (!window.confirm(texte)) return
    }
    await commande('revenir_question_precedente')
  }

  // --- Bilan : sections (affichage seulement) --------------------------------------------------
  const sections = etat?.bilan ? sectionsDuBilan(etat.bilan) : []
  const derniereSection = Math.max(0, sections.length - 1)
  const indiceEffectif =
    etat && (etat.etat === 'bilan' || etat.etat === 'terminee') ? Math.min(o.indiceBilan ?? indiceParDefaut(etat), derniereSection) : 0
  const allerSection = (i: number) => o.choisirSectionBilan(Math.max(0, Math.min(i, derniereSection)))

  // --- Action principale et actions secondaires de l'étape courante -------------------------------
  // Pendant une animation (la révélation), « Suivant » la termine d'abord : la réponse n'est jamais sautée.
  const brutes = etat ? actionsDuMoment(etat) : { principale: null, secondaires: [] as Action[] }
  const faire = brutes.principale?.faire
  const actions = {
    principale: brutes.principale && {
      ...brutes.principale,
      faire: () => {
        if (!enCoursRef.current && o.terminerAnimation?.()) return
        faire?.()
      },
    },
    secondaires: brutes.secondaires,
  }
  function actionsDuMoment(e: EtatSession): { principale: Action | null; secondaires: Action[] } {
    const q = e.question
    const dernier = !q || q.ordre >= e.nb_questions
    const suite: Action = dernier
      ? { libelle: 'Voir le bilan', faire: () => void commande('passer_au_bilan') }
      : { libelle: 'Question suivante', faire: () => void commande('ouvrir_question') }
    const retour: Action[] =
      e.a_question_precedente && (e.etat === 'question' || e.etat === 'resultats')
        ? [{ libelle: '← Question précédente', faire: () => void revenir(true), variante: 'secondaire' }]
        : []
    switch (e.etat) {
      case 'attente':
        return { principale: { libelle: 'Lancer la première question', faire: () => void commande('ouvrir_question') }, secondaires: [] }
      case 'question':
        if (q?.type === 'atelier') {
          return {
            principale: { libelle: "Terminer l'atelier", faire: () => void commande('fermer_question'), confirmerTouche: "Appuie encore pour terminer l'atelier" },
            secondaires: retour,
          }
        }
        if (q?.phase === 'vote1') {
          return {
            principale: {
              libelle: 'Clore le premier vote',
              faire: () => void commande('fermer_question'),
              confirmerTouche: secondes !== null && secondes > 0 ? 'Appuie encore pour clore le premier vote' : undefined,
            },
            secondaires: retour,
          }
        }
        if (q?.phase === 'discussion') {
          return {
            principale: { libelle: 'Relancer le vote', faire: () => void commande('relancer_vote') },
            secondaires: [{ libelle: 'Montrer les résultats sans revoter', faire: () => void commande('fermer_question'), variante: 'secondaire' }, ...retour],
          }
        }
        return {
          principale: {
            libelle: 'Voir les résultats maintenant',
            faire: () => void commande('fermer_question'),
            confirmerTouche: secondes !== null && secondes > 0 ? 'Appuie encore pour arrêter la question' : undefined,
          },
          secondaires: retour,
        }
      case 'resultats':
        if (e.competition?.affichage === 'classement') {
          return {
            principale: suite,
            secondaires: [{ libelle: 'Revenir aux résultats', faire: () => void commande('masquer_classement'), variante: 'secondaire' }, ...retour],
          }
        }
        if (e.competition) {
          return {
            principale: { libelle: 'Projeter le classement', faire: () => void commande('afficher_classement') },
            secondaires: [{ ...suite, variante: 'secondaire' }, ...retour],
          }
        }
        return { principale: suite, secondaires: retour }
      case 'bilan':
      case 'terminee': {
        const precedent: Action[] =
          indiceEffectif > 0 ? [{ libelle: '← Section précédente', faire: () => allerSection(indiceEffectif - 1), variante: 'secondaire' }] : []
        if (indiceEffectif < derniereSection) {
          const nom = NOMS_SECTIONS[sections[indiceEffectif + 1]]
          return { principale: { libelle: `Suite : ${nom}`, faire: () => allerSection(indiceEffectif + 1) }, secondaires: precedent }
        }
        if (e.etat === 'bilan') {
          return {
            principale: { libelle: 'Terminer le quiz', faire: () => void commande('terminer_session'), confirmerTouche: 'Appuie encore pour terminer le quiz' },
            secondaires: precedent,
          }
        }
        return { principale: null, secondaires: precedent }
      }
    }
  }

  // --- Télécommande de présentation (elle envoie des touches) : active dans la fenêtre qui a le focus ---------
  // → / Page suivante = action principale ; ← = retour ; B ou « . » = écran noir ; N = page suivante du mur.
  const courant = useRef({ etat, enCours, noir: o.noir, actions, mur: o.mur, revenir, changerNoir: o.changerNoir, pageMur: o.pageMur, terminerAnimation: o.terminerAnimation })
  courant.current = { etat, enCours, noir: o.noir, actions, mur: o.mur, revenir, changerNoir: o.changerNoir, pageMur: o.pageMur, terminerAnimation: o.terminerAnimation }
  const armee = useRef<{ message: string; jusqua: number } | null>(null)
  const dernierGeste = useRef(0)

  const toucheTelecommande = useCallback((e: KeyboardEvent): boolean => {
    const suivant = SUIVANT.includes(e.key)
    const precedent = PRECEDENT.includes(e.key)
    const ecranNoir = ECRAN_NOIR.includes(e.key)
    const murSuivant = e.key === 'n' || e.key === 'N'
    if (!suivant && !precedent && !ecranNoir && !murSuivant) return false
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false
    const cible = e.target instanceof HTMLElement ? e.target : null
    if (cible?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return false
    // Espace / Entrée sur un bouton qui a le focus : le navigateur clique déjà (pas de double déclenchement).
    if ((e.key === ' ' || e.key === 'Enter') && cible?.closest('button, a')) return false
    const c = courant.current
    if (!c.etat) return false
    e.preventDefault()
    if (ecranNoir) {
      c.changerNoir(!c.noir)
      return true
    }
    if (c.noir) {
      c.changerNoir(false) // retire le voile, sans autre action
      dernierGeste.current = Date.now()
      return true
    }
    const murPagine = c.mur.pages > 1 && c.etat.etat === 'resultats'
    if (murPagine && (precedent || murSuivant)) {
      c.pageMur(precedent ? -1 : 1)
      return true
    }
    if (murSuivant) return true
    const maintenant = Date.now()
    if (maintenant - dernierGeste.current < 700 || c.enCours) return true
    dernierGeste.current = maintenant

    if (precedent) {
      if (c.etat.etat === 'bilan' || c.etat.etat === 'terminee') {
        c.actions.secondaires.find((a) => a.libelle.startsWith('← Section'))?.faire()
        return true
      }
      if (c.etat.a_question_precedente && (c.etat.etat === 'question' || c.etat.etat === 'resultats')) {
        if (c.etat.etat === 'question' && !demander('Appuie encore pour revenir à la question précédente (les réponses à celle-ci seront effacées)')) return true
        void c.revenir(false)
      }
      return true
    }
    const a = c.actions.principale
    if (!a) return true
    // L'image finale se termine d'abord : sans cela, la première pression demanderait déjà de terminer le quiz.
    if (a.confirmerTouche && c.terminerAnimation?.()) return true
    if (a.confirmerTouche && !demander(a.confirmerTouche)) return true
    a.faire()
    return true

    function demander(message: string): boolean {
      const t = Date.now()
      if (armee.current?.message === message && t < armee.current.jusqua) {
        armee.current = null
        setConseil(null)
        return true
      }
      armee.current = { message, jusqua: t + 3000 }
      setConseil(message)
      window.setTimeout(() => {
        if (armee.current && Date.now() >= armee.current.jusqua) {
          armee.current = null
          setConseil(null)
        }
      }, 3050)
      return false
    }
  }, [])

  return { actions, enCours, erreurAction, setErreurAction, info, conseil, sections, indiceEffectif, toucheTelecommande }
}

const SUIVANT = ['PageDown', 'ArrowRight', 'ArrowDown', ' ', 'Enter']
const PRECEDENT = ['PageUp', 'ArrowLeft', 'ArrowUp']
const ECRAN_NOIR = ['b', 'B', '.']
