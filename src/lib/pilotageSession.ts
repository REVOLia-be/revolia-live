import { useCallback, useEffect, useRef, useState } from 'react'
import { indiceParDefaut, NOMS_SECTIONS, sectionsDuBilan } from '../composants/presentateur/EcranBilan'
import { estErreurReseau, messageErreur } from './erreurs'
import { allerQuestion, estCommandeDepassee, etapeDe, piloter, type CommandePilotage } from './pilotage'
import type { Mouvement } from './diapos/deroule'
import type { Diaporama } from './diapos/useDiaporama'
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
  /** Changement de slide : aussi rapide que l'on veut (pas de garde contre le double appui). */
  immediat?: boolean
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
  /** Slides de la session, s'il y en a (src/lib/diapos/useDiaporama.ts). */
  diapos?: Diaporama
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
    async (nom: CommandePilotage | { question: number; ouvre: boolean }) => {
      if (!etat || enCoursRef.current) return
      enCoursRef.current = true
      setEnCours(true)
      setErreurAction(null)
      setErreurReseau(false)
      setInfo(null)
      try {
        if (typeof nom === 'object') {
          if (nom.ouvre) await avantOuverture.current?.()
          await allerQuestion(sessionId, nom.question, etapeDe(etat))
        } else {
          if (nom === 'ouvrir_question') await avantOuverture.current?.()
          await piloter(sessionId, nom, etapeDe(etat))
        }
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
    if (o.fermetureAuto === false || !etat || !question || question.type === 'atelier') return
    if (secondes !== 0) {
      if (secondes) fermetureTentee.current = null // du temps a été ajouté : la fin reviendra
      return
    }
    const e = etapeDe(etat)
    if (fermetureTentee.current === e) return
    const minuteur = window.setTimeout(() => {
      fermetureTentee.current = e
      piloter(sessionId, 'fermer_temps_ecoule', e)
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

  // --- Slides : avancer et reculer dans le déroulé, sans jamais effacer de réponse ----------------------
  const diapos = o.diapos?.actif ? o.diapos : null
  function jouer(m: Mouvement) {
    if (m.type === 'montrer') diapos?.montrer(m.position)
    else if (m.type === 'etape') diapos?.montrer(null)
    else if (m.type === 'question') void commande({ question: m.numero, ouvre: m.ouvre })
    else void commande(etat?.nb_questions ? 'passer_au_bilan' : 'terminer_session')
  }
  function actionDe(m: Mouvement, e: EtatSession): Action {
    const position = diapos?.position ?? null
    const laQuestion = (n: number) => (diapos?.ateliers.has(n) ? "l'atelier" : `la question ${n}`)
    const resultats = (n: number) => (diapos?.ateliers.has(n) ? "Bilan de l'atelier" : `Résultats de la question ${n}`)
    const faire = () => jouer(m)
    switch (m.type) {
      case 'montrer': {
        const p = m.position
        if (p.genre === 'prets') return { libelle: `Annoncer ${laQuestion(p.avant)}`, faire, immediat: true }
        const suite = position?.genre === 'diapo' && position.cle === p.cle
        return { libelle: suite ? 'Faire apparaître la suite' : position ? 'Slide suivante' : 'Montrer les slides', faire, immediat: true }
      }
      case 'etape':
        return { libelle: resultats(e.question?.ordre ?? 0), faire, immediat: true }
      case 'question':
        return { libelle: m.ouvre ? `Lancer ${laQuestion(m.numero)}` : resultats(m.numero), faire }
      case 'bilan':
        return e.nb_questions
          ? { libelle: 'Voir le bilan', faire, confirmerTouche: position ? 'Appuie encore pour passer au bilan' : undefined }
          : { libelle: 'Terminer la session', faire, confirmerTouche: 'Appuie encore pour terminer la session' }
    }
  }
  function reculerDiapos() {
    if (diapos?.precedent) jouer(diapos.precedent)
  }

  // --- Action principale et actions secondaires de l'étape courante -------------------------------
  // Pendant une animation (la révélation), « Suivant » la termine d'abord : la réponse n'est jamais sautée.
  const brutes = etat ? actionsDuMoment(etat) : { principale: null, secondaires: [] as Action[] }
  const faire = brutes.principale?.faire
  const actions = {
    principale: brutes.principale && {
      ...brutes.principale,
      faire: () => {
        if (!enCoursRef.current && !diapos?.position && o.terminerAnimation?.()) return
        faire?.()
      },
    },
    secondaires: brutes.secondaires,
  }
  function actionsDuMoment(e: EtatSession): { principale: Action | null; secondaires: Action[] } {
    const q = e.question
    const dernier = !q || q.ordre >= e.nb_questions
    const suite: Action = diapos?.suivant
      ? actionDe(diapos.suivant, e)
      : dernier
      ? { libelle: 'Voir le bilan', faire: () => void commande('passer_au_bilan') }
      : { libelle: 'Question suivante', faire: () => void commande('ouvrir_question') }
    const retour: Action[] =
      diapos
        ? diapos.precedent ? [{ libelle: '← Retour', faire: reculerDiapos, variante: 'secondaire' }] : []
        : e.a_question_precedente && (e.etat === 'question' || e.etat === 'resultats')
        ? [{ libelle: '← Question précédente', faire: () => void revenir(true), variante: 'secondaire' }]
        : []
    if (diapos?.position) return { principale: suite, secondaires: retour }
    switch (e.etat) {
      case 'attente':
        if (diapos) return { principale: suite, secondaires: [] }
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
            principale: { libelle: 'Terminer la session', faire: () => void commande('terminer_session'), confirmerTouche: 'Appuie encore pour terminer la session' },
            secondaires: precedent,
          }
        }
        return { principale: null, secondaires: precedent }
      }
    }
  }

  /** Clic sur l'horloge ou touche « + » : 30 secondes de plus. Null sans compte à rebours (atelier, discussion entre deux votes). */
  const ajouterDuTemps =
    question && question.type !== 'atelier' && question.phase !== 'discussion' && question.fin_reponses_le ? () => void commande('ajouter_30_secondes') : null

  // --- Télécommande de présentation (elle envoie des touches) : active dans la fenêtre qui a le focus ---------
  // → / Page suivante = action principale ; ← = retour ; B ou « . » = écran noir ; N = page suivante du mur.
  const vues = { etat, enCours, noir: o.noir, actions, mur: o.mur, revenir, changerNoir: o.changerNoir, pageMur: o.pageMur, terminerAnimation: o.terminerAnimation, diapos, reculerDiapos, commande, ajouterDuTemps }
  const courant = useRef(vues)
  courant.current = vues
  const armee = useRef<{ message: string; jusqua: number } | null>(null)
  const dernierGeste = useRef(0)

  // Message d'abord, action à la deuxième pression dans les 3 secondes.
  const demander = useCallback((message: string): boolean => {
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
  }, [])

  const tropTot = (immediat = false) => {
    const maintenant = Date.now()
    if (courant.current.enCours || (!immediat && maintenant - dernierGeste.current < 700)) return true
    dernierGeste.current = maintenant
    return false
  }

  /** Suivant : télécommande, clavier ou clic sur une slide. */
  const avancer = useCallback(() => {
    const c = courant.current
    const a = c.actions.principale
    if (tropTot(a?.immediat) || !a) return
    // L'image finale se termine d'abord : sans cela, la première pression demanderait déjà de terminer la session.
    if (a.confirmerTouche && !c.diapos?.position && c.terminerAnimation?.()) return
    if (a.confirmerTouche && !demander(a.confirmerTouche)) return
    a.faire()
  }, [demander])

  const reculer = useCallback(() => {
    const c = courant.current
    const e = c.etat
    if (!e) return
    if (tropTot(c.diapos?.precedent?.type === 'montrer' || c.diapos?.precedent?.type === 'etape')) return
    if (e.etat === 'bilan' || e.etat === 'terminee') return c.actions.secondaires.find((a) => a.libelle.startsWith('← Section'))?.faire()
    if (c.diapos) {
      // Question ouverte : revenir en arrière la ferme et montre ses résultats, sans effacer une seule réponse.
      if (e.etat !== 'question') return c.reculerDiapos()
      if (e.question?.phase && e.question.phase !== 'vote2') return void setConseil('Termine d’abord le vote : utilise le bouton principal.')
      if (demander(e.question?.type === 'atelier' ? "Appuie encore pour terminer l'atelier (rien n'est effacé)" : "Appuie encore pour arrêter la question (rien n'est effacé)")) void c.commande('fermer_question')
      return
    }
    if (e.a_question_precedente && (e.etat === 'question' || e.etat === 'resultats')) {
      if (e.etat === 'question' && !demander('Appuie encore pour revenir à la question précédente (les réponses à celle-ci seront effacées)')) return
      void c.revenir(false)
    }
  }, [demander])

  const toucheTelecommande = useCallback((e: KeyboardEvent): boolean => {
    const suivant = SUIVANT.includes(e.key)
    const precedent = PRECEDENT.includes(e.key)
    const ecranNoir = ECRAN_NOIR.includes(e.key)
    const plus = e.key === '+' && courant.current.ajouterDuTemps !== null
    const murSuivant = e.key === 'n' || e.key === 'N'
    if (!suivant && !precedent && !ecranNoir && !murSuivant && !plus) return false
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false
    const cible = e.target instanceof HTMLElement ? e.target : null
    if (cible?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return false
    // Espace / Entrée sur un bouton qui a le focus : le navigateur clique déjà (pas de double déclenchement).
    if ((e.key === ' ' || e.key === 'Enter') && cible?.closest('button, a')) return false
    const c = courant.current
    if (!c.etat) return false
    e.preventDefault()
    if (plus) {
      c.ajouterDuTemps?.()
      return true
    }
    if (ecranNoir) {
      c.changerNoir(!c.noir)
      return true
    }
    if (c.noir) {
      c.changerNoir(false) // retire le voile, sans autre action
      dernierGeste.current = Date.now()
      return true
    }
    const murPagine = c.mur.pages > 1 && c.etat.etat === 'resultats' && !c.diapos?.position
    if (murPagine && (precedent || murSuivant)) {
      c.pageMur(precedent ? -1 : 1)
      return true
    }
    if (murSuivant) return true
    if (precedent) reculer()
    else avancer()
    return true
  }, [avancer, reculer])

  return { actions, enCours, erreurAction, setErreurAction, info, conseil, sections, indiceEffectif, toucheTelecommande, avancer, commande, ajouterDuTemps, surDiapos: Boolean(diapos?.position) }
}

const SUIVANT = ['PageDown', 'ArrowRight', 'ArrowDown', ' ', 'Enter']
const PRECEDENT = ['PageUp', 'ArrowLeft', 'ArrowUp']
const ECRAN_NOIR = ['b', 'B', '.']
