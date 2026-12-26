import { useRef, useState } from 'react'
import { envoyerSupport, lireFichier } from '../../lib/diapos/fichiers'
import type { Lecture } from '../../lib/diapos/lireExport'
import { diapoNeuve, placerQuestions, remplacer, reperer, type Element, type Proposition, type Remplacement, type Support } from '../../lib/diapos/modele'
import { messageErreur } from '../../lib/erreurs'
import Bouton from '../Bouton'
import Vignette from '../diapos/Vignette'
import Fenetre from '../Fenetre'
import type { QuestionEdition } from './modele'

type Elements = Element<QuestionEdition>[]
const enonce = (q: QuestionEdition | undefined) => q?.enonce.trim() || (q?.type === 'atelier' ? 'Atelier sans titre' : 'Question sans texte')
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`
const LIEN = 'min-h-[44px] px-1 text-sm font-semibold text-vertFonce underline underline-offset-4 disabled:text-inactif'

// Le support du quiz : déposer l'export HTML de Claude, le remplacer par une version corrigée, ou le retirer.
export default function PanneauSupport({
  support,
  lecture,
  elements,
  questions,
  formateurId,
  onChange,
  onElements,
  signalerEnvoi,
}: {
  support: Support | null
  lecture: Lecture | null
  elements: Elements
  questions: QuestionEdition[]
  formateurId: string
  /** Nouveau support et nouveau déroulé ; support null : retiré. */
  onChange: (support: Omit<Support, 'diapos'> | null, elements: Elements) => void
  /** Même support, déroulé changé. */
  onElements: (elements: Elements) => void
  signalerEnvoi: (delta: 1 | -1) => void
}) {
  const champ = useRef<HTMLInputElement>(null)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [controle, setControle] = useState<{ fiche: Omit<Support, 'diapos'>; lecture: Lecture; resultat: Remplacement<QuestionEdition> } | null>(null)
  const [propositions, setPropositions] = useState<{ liste: Proposition[]; lecture: Lecture; elements: Elements } | null>(null)
  const [retrait, setRetrait] = useState(false)

  async function choisir(fichier: File) {
    setErreur(null)
    setInfo(null)
    setEnCours(true)
    signalerEnvoi(1)
    try {
      const { html, lecture: lue } = await lireFichier(fichier)
      if (support && !lecture) throw new Error('attente')
      const chemin = await envoyerSupport(html, lue, formateurId)
      const fiche = { nom: fichier.name.replace(/\.html?$/i, '').slice(0, 200) || 'Support', fichier: chemin }
      if (lue.integrations.length > 0) {
        setInfo(`Une vidéo ou une page intégrée ne pourra pas s'afficher ici : ${lue.integrations.join(', ')}. Prévois un lien sur la slide.`)
      }
      if (support && lecture) setControle({ fiche, lecture: lue, resultat: remplacer(elements, lecture.diapos, lue.diapos) })
      else {
        const neuves: Elements = [...lue.diapos.map((d) => ({ genre: 'diapo' as const, diapo: diapoNeuve(d) })), ...elements.filter((e) => e.genre === 'question')]
        onChange(fiche, neuves)
        proposer(lue, neuves)
      }
    } catch (e) {
      setErreur(
        e instanceof Error && e.message === 'attente'
          ? 'Ton support actuel est encore en cours de chargement. Réessaie dans un instant.'
          : e instanceof Error && e.name === 'Error' && e.message
            ? e.message
            : messageErreur(e),
      )
    } finally {
      setEnCours(false)
      signalerEnvoi(-1)
      if (champ.current) champ.current.value = ''
    }
  }

  /** Slides qui annonçaient une question REVOLia Live : proposer de mettre la vraie question à leur place. */
  function proposer(lue: Lecture, liste: Elements) {
    const visibles = new Set(liste.flatMap((e) => (e.genre === 'diapo' && !e.diapo.masquee ? [e.diapo.cle] : [])))
    const trouvees = reperer(lue.diapos, questions).filter((p) => visibles.has(p.cle))
    if (trouvees.length > 0) setPropositions({ liste: trouvees, lecture: lue, elements: liste })
    return trouvees.length
  }

  const nb = support?.diapos.length ?? 0
  const masquees = support?.diapos.filter((d) => d.masquee).length ?? 0
  return (
    <div className="flex flex-col gap-2 border-b border-trait pb-3">
      <input ref={champ} type="file" accept=".html,.htm,text/html" className="sr-only" tabIndex={-1} aria-label="Fichier HTML du support" onChange={(e) => e.target.files?.[0] && void choisir(e.target.files[0])} />
      {support ? (
        <>
          <p className="px-1 text-sm">
            <strong className="block font-semibold [overflow-wrap:anywhere]">{support.nom}</strong>
            {pluriel(nb, 'slide')}
            {masquees > 0 && `, dont ${pluriel(masquees, 'masquée')}`}
          </p>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" className={LIEN} disabled={enCours} onClick={() => champ.current?.click()}>
              {enCours ? 'Lecture du support…' : 'Remplacer'}
            </button>
            <button type="button" className={LIEN} disabled={enCours || !lecture} onClick={() => lecture && proposer(lecture, elements) === 0 && setInfo('Aucune slide visible n’annonce une question REVOLia Live.')}>
              Placer les questions
            </button>
            <button type="button" className={LIEN} disabled={enCours} onClick={() => setRetrait(true)}>
              Retirer
            </button>
          </div>
        </>
      ) : (
        <>
          <Bouton type="button" variante="secondaire" className="!min-h-[48px] !px-2 !text-base" disabled={enCours} onClick={() => champ.current?.click()}>
            {enCours ? 'Lecture du support…' : '+ Slides'}
          </Bouton>
          <p className="px-1 text-xs text-gris">Dépose l'export HTML de ton support Claude (Export, More formats, HTML).</p>
        </>
      )}
      {erreur && (
        <p role="alert" className="rounded-champ border-2 border-vert px-3 py-2 text-sm font-semibold">
          {erreur}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-champ bg-brume px-3 py-2 text-sm">
          {info}
        </p>
      )}

      {retrait && (
        <Fenetre
          titre="Retirer les slides de cette présentation ?"
          onFermer={() => setRetrait(false)}
          pied={
            <div className="flex flex-col gap-3 sm:flex-row">
              <Bouton
                type="button"
                onClick={() => {
                  setRetrait(false)
                  onChange(null, elements.filter((e) => e.genre === 'question'))
                }}
              >
                Oui, retirer
              </Bouton>
              <Bouton type="button" variante="secondaire" onClick={() => setRetrait(false)}>
                Non, garder
              </Bouton>
            </div>
          }
        >
          <p className="text-lg">Tes questions et tes ateliers restent. Les slides, leur ordre et tes notes corrigées ici disparaîtront quand tu enregistreras.</p>
        </Fenetre>
      )}

      {controle && (
        <Controle
          {...controle}
          questions={questions}
          onAnnuler={() => setControle(null)}
          onValider={() => {
            onChange(controle.fiche, controle.resultat.elements)
            setControle(null)
          }}
        />
      )}

      {propositions && (
        <PlacerQuestions
          propositions={propositions.liste}
          lecture={propositions.lecture}
          questions={questions}
          onFermer={() => setPropositions(null)}
          onValider={(choix) => {
            onElements(placerQuestions(propositions.elements, choix))
            setPropositions(null)
          }}
        />
      )}
    </div>
  )
}

// Écran de contrôle : rien n'est remplacé avant l'accord du formateur.
function Controle({
  lecture,
  resultat,
  questions,
  onAnnuler,
  onValider,
}: {
  lecture: Lecture
  resultat: Remplacement<QuestionEdition>
  questions: QuestionEdition[]
  onAnnuler: () => void
  onValider: () => void
}) {
  const { nouvelles, disparues, modifiees, places } = resultat
  const aVerifier = places.filter((p) => p.aVerifier).length
  return (
    <Fenetre
      titre="Vérifie avant de remplacer"
      large
      fermerDehors={false}
      onFermer={onAnnuler}
      pied={
        <div className="flex flex-col gap-3 sm:flex-row">
          <Bouton type="button" onClick={onValider}>
            Remplacer le support
          </Bouton>
          <Bouton type="button" variante="secondaire" onClick={onAnnuler}>
            Garder l'ancien
          </Bouton>
        </div>
      }
    >
      <div data-controle className="flex flex-col gap-5 text-base">
        <p className="text-lg">
          <strong>{pluriel(lecture.diapos.length, 'slide')}</strong> dans la nouvelle version :{' '}
          {nouvelles.length + disparues.length + modifiees.length === 0
            ? 'aucune différence avec l’ancienne.'
            : [
                nouvelles.length > 0 && pluriel(nouvelles.length, 'nouvelle'),
                modifiees.length > 0 && pluriel(modifiees.length, 'modifiée'),
                disparues.length > 0 && pluriel(disparues.length, 'disparue'),
              ]
                .filter(Boolean)
                .join(', ') + '.'}
        </p>
        {places.length > 0 && (
          <section>
            <h3 className="mb-2 text-lg">Tes questions gardent leur place{aVerifier > 0 ? `, sauf ${aVerifier} à vérifier` : ''}</h3>
            <ul className="flex flex-col gap-2">
              {places.map((p) => (
                <li key={p.question} className={`rounded-champ border px-4 py-2 ${p.aVerifier ? 'border-2 border-vert' : 'border-trait'}`}>
                  <span className="font-semibold [overflow-wrap:anywhere]">{enonce(questions.find((q) => q.id === p.question))}</span>
                  <span className="block text-gris [overflow-wrap:anywhere]">{p.apres ? `après la slide « ${p.apres} »` : 'au tout début'}</span>
                  {p.aVerifier && <span className="block font-semibold">À vérifier : la slide qui la précédait a disparu.</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {(
          [
            ['Nouvelles slides', nouvelles],
            ['Slides modifiées', modifiees],
          ] as const
        ).map(([titre, liste]) =>
          liste.length === 0 ? null : (
            <section key={titre}>
              <h3 className="mb-2 text-lg">{titre}</h3>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {liste.map((d) => (
                  <li key={d.cle}>
                    <Vignette lecture={lecture} cle={d.cle} titre={d.titre} />
                    <span className="mt-1 line-clamp-2 text-sm">{d.titre}</span>
                  </li>
                ))}
              </ul>
            </section>
          ),
        )}
        {disparues.length > 0 && (
          <section>
            <h3 className="mb-2 text-lg">Slides disparues</h3>
            <ul className="list-disc pl-5">
              {disparues.map((d, i) => (
                <li key={i}>{d.titre}</li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-gris">
          Les slides que tu avais masquées et les notes corrigées ici sont conservées.
          {resultat.ordreRepris && ' Tu avais changé l’ordre des slides dans REVOLia Live : elles reprennent l’ordre du nouveau fichier.'} Une session déjà lancée garde l'ancienne version.
        </p>
      </div>
    </Fenetre>
  )
}

function PlacerQuestions({
  propositions,
  lecture,
  questions,
  onFermer,
  onValider,
}: {
  propositions: Proposition[]
  lecture: Lecture
  questions: QuestionEdition[]
  onFermer: () => void
  onValider: (choix: { cle: string; question: string | null }[]) => void
}) {
  // Valeur : identifiant d'une question, « masquer » ou « garder ».
  const [choix, setChoix] = useState<Record<string, string>>(() => Object.fromEntries(propositions.map((p) => [p.cle, p.question ?? 'garder'])))
  const pris = Object.values(choix)
  const nb = pris.filter((v) => v !== 'garder').length
  return (
    <Fenetre
      titre="Mettre les vraies questions à leur place"
      large
      fermerDehors={false}
      onFermer={onFermer}
      pied={
        <div className="flex flex-col gap-3 sm:flex-row">
          <Bouton type="button" disabled={nb === 0} onClick={() => onValider(propositions.flatMap((p) => (choix[p.cle] === 'garder' ? [] : [{ cle: p.cle, question: choix[p.cle] === 'masquer' ? null : choix[p.cle] }])))}>
            Appliquer
          </Bouton>
          <Bouton type="button" variante="secondaire" onClick={onFermer}>
            Laisser les slides comme elles sont
          </Bouton>
        </div>
      }
    >
      <p className="mb-4 text-base">
        {propositions.length > 1 ? 'Ces slides annoncent' : 'Cette slide annonce'} une question REVOLia Live. La question peut maintenant se jouer à cet endroit : la slide est alors masquée, pas supprimée.
      </p>
      <ul data-propositions className="flex flex-col gap-4">
        {propositions.map((p) => (
          <li key={p.cle} className="grid grid-cols-[8rem_minmax(0,1fr)] items-start gap-4 border-b border-trait pb-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
            <Vignette lecture={lecture} cle={p.cle} titre={p.titre} />
            <label className="flex min-w-0 flex-col gap-1 text-base">
              <span className="font-semibold [overflow-wrap:anywhere]">{p.titre}</span>
              <select value={choix[p.cle]} onChange={(e) => setChoix({ ...choix, [p.cle]: e.target.value })} className="min-h-[48px] w-full rounded-champ border border-trait bg-blanc px-3 text-base text-vertFonce">
                {questions.map((q, i) => (
                  <option key={q.id} value={q.id} disabled={choix[p.cle] !== q.id && pris.includes(q.id)}>
                    Remplacer par la question {i + 1} : {enonce(q).slice(0, 80)}
                  </option>
                ))}
                <option value="masquer">Masquer la slide</option>
                <option value="garder">Garder la slide</option>
              </select>
            </label>
          </li>
        ))}
      </ul>
    </Fenetre>
  )
}
