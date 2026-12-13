// Aperçu d'une question dans l'éditeur : les vrais écrans (téléphone ou projection) dans une fenêtre isolée,
// réduite pour tenir dans la colonne. Rien n'est envoyé au serveur (voir src/pages/Apercu.tsx et src/lib/apercu.ts).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { mesChartes, type ChartesSession, type CharteChoisissable } from '../../lib/charte'
import { organisateurPourApercu, urlLogoOrganisateur } from '../../lib/organisateur'
import { questionPourApercu, TYPE_MESSAGE_APERCU, TYPE_MESSAGE_PRET, type DonneesApercu, type VueApercu } from '../../lib/apercu'
import type { ModeProjection } from '../../lib/projection'
import type { QuestionEdition, QuizEdition } from './modele'

const TAILLES: Record<VueApercu, { l: number; h: number }> = {
  telephone: { l: 390, h: 760 },
  projection: { l: 1280, h: 720 },
}

// Les chartes du formateur ne changent pas pendant l'édition : une seule lecture pour toute la page.
let chartesEnCache: Promise<CharteChoisissable[]> | null = null
function chartes(): Promise<CharteChoisissable[]> {
  if (!chartesEnCache) chartesEnCache = mesChartes().catch((e) => {
    chartesEnCache = null
    throw e
  })
  return chartesEnCache
}

export function useCharteParId(charteId: string | null): ChartesSession | null {
  const [liste, setListe] = useState<CharteChoisissable[]>([])
  useEffect(() => {
    if (!charteId) return
    let actif = true
    chartes().then((l) => actif && setListe(l), () => undefined)
    return () => {
      actif = false
    }
  }, [charteId])
  return charteId ? liste.find((c) => c.id === charteId) ?? null : null
}

export default function ApercuQuestion({
  vue,
  mode,
  quiz,
  question,
  numero,
  largeurMax,
}: {
  vue: VueApercu
  mode: ModeProjection
  quiz: QuizEdition
  question: QuestionEdition
  numero: number
  /** Largeur maximale de l'aperçu, en pixels (sinon toute la largeur disponible). */
  largeurMax?: number
}) {
  const cadre = useRef<HTMLDivElement>(null)
  const fenetre = useRef<HTMLIFrameElement>(null)
  const [largeur, setLargeur] = useState(0)
  const [pret, setPret] = useState(false)
  const charte = useCharteParId(quiz.charteId)
  const base = TAILLES[vue]

  useLayoutEffect(() => {
    const el = cadre.current
    if (!el) return
    const mesurer = () => setLargeur(el.clientWidth)
    mesurer()
    const obs = new ResizeObserver(mesurer)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // La fenêtre d'aperçu annonce qu'elle est prête (aussi après un rechargement).
  useEffect(() => {
    function recevoir(e: MessageEvent) {
      if (e.origin !== window.location.origin || e.source !== fenetre.current?.contentWindow) return
      if ((e.data as { type?: string })?.type === TYPE_MESSAGE_PRET) setPret(true)
    }
    window.addEventListener('message', recevoir)
    return () => window.removeEventListener('message', recevoir)
  }, [])

  const donnees: DonneesApercu = useMemo(
    () => ({
      vue,
      mode,
      charte,
      organisateur: organisateurPourApercu(
        urlLogoOrganisateur(quiz.logoOrganisateur),
        urlLogoOrganisateur(quiz.logoOrganisateurFonce),
        quiz.tailleLogoOrganisateur,
      ),
      titre: quiz.titre,
      code: quiz.code,
      numero,
      total: quiz.questions.length,
      question: questionPourApercu(question, numero),
    }),
    [vue, mode, charte, quiz.logoOrganisateur, quiz.logoOrganisateurFonce, quiz.tailleLogoOrganisateur, quiz.titre, quiz.code, quiz.questions.length, question, numero],
  )

  useEffect(() => {
    if (!pret) return
    fenetre.current?.contentWindow?.postMessage({ type: TYPE_MESSAGE_APERCU, donnees }, window.location.origin)
  }, [pret, donnees])

  const disponible = largeurMax ? Math.min(largeur, largeurMax) : largeur
  const echelle = disponible > 0 ? Math.min(1, disponible / base.l) : 0
  const telephone = vue === 'telephone'

  return (
    <div ref={cadre} className="w-full">
      <div
        className={`relative mx-auto overflow-hidden ${telephone ? 'rounded-[28px] border-[6px] border-encre bg-blanc' : 'rounded-champ border border-trait'}`}
        style={{ width: base.l * echelle + (telephone ? 12 : 0), height: base.h * echelle + (telephone ? 12 : 0) }}
      >
        {/* Inerte : impossible d'y cliquer ou d'y entrer au clavier (c'est une image de l'écran, pas une session). */}
        <div {...{ inert: '' }} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: base.l, height: base.h, transform: `scale(${echelle})` }}>
          <iframe ref={fenetre} src="/formateur/apercu" title="Aperçu" tabIndex={-1} className="h-full w-full border-0" />
        </div>
      </div>
    </div>
  )
}
