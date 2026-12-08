// Applique une charte graphique à son sous-arbre : couleurs (variables CSS), polices, graisse des titres,
// adresse tu/vous et logos. `charte = null` (ou absent) = REVOLia : rien à faire, le thème de src/theme.css s'applique.
//
//   <HabillageCharte charte={charte} zone="projete"> … écran présentateur … </HabillageCharte>
//   <HabillageCharte charte={charte} zone="telephone"> … écrans participants … </HabillageCharte>
//
// Les variables dérivées (color-mix : discret, doux, trait, voile…) sont redéclarées sur l'élément par la classe
// `.habillage-charte` (voir theme.css), sinon elles garderaient leurs valeurs REVOLia calculées sur :root.
// Adaptation automatique (zone « projete » seulement) : si la couleur principale ne se distingue pas du fond (< 3:1),
// les éléments de mise en valeur (--couleur-vert) passent en couleur d'accent, avec le fond comme couleur de texte posé dessus
// (mode foncé). Le mode clair reçoit ses propres couleurs, contrôlées à 7:1 (--charte-projete-*, src/lib/projection.ts).
import { createContext, useContext, useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { FournisseurAdresse } from '../lib/adresse'
import { cssPolice, doitAdapterProjete, estHex, pileCss, type ChartesSession, type PoliceCharte } from '../lib/charte'
import { variablesProjeteesCharte } from '../lib/projection'

export type ZoneCharte = 'projete' | 'telephone' | 'neutre'

interface ContexteCharte {
  charte: ChartesSession | null
  zone: ZoneCharte
}

const Contexte = createContext<ContexteCharte>({ charte: null, zone: 'neutre' })

/** Charte courante (null = REVOLia) : utilisée par LogoMarque. */
export function useCharteCourante(): ContexteCharte {
  return useContext(Contexte)
}

// --- Injection des @font-face (une seule fois par déclaration) --------------------------------

const declarees = new Set<string>()

/** Déclare les @font-face d'une police (aperçus, échantillons de la console). Sans effet si déjà faite. */
export function declarerPolice(police: PoliceCharte) {
  const css = cssPolice(police)
  if (!css || declarees.has(css)) return
  declarees.add(css)
  const style = document.createElement('style')
  style.setAttribute('data-charte-polices', '')
  style.textContent = css
  document.head.appendChild(style)
}

function useInjecterPolices(charte: ChartesSession | null) {
  useEffect(() => {
    if (!charte) return
    declarerPolice(charte.police_titres)
    declarerPolice(charte.police_texte)
    // On laisse les balises en place : une même police sert à tous les écrans de la page.
  }, [charte])
}

/** Variables CSS d'une charte (exporté pour les rares cas où il faut les poser à la main). */
export function variablesCharte(charte: ChartesSession, zone: ZoneCharte): CSSProperties {
  const c = charte.couleurs
  const ok = estHex(c.principale) && estHex(c.foncee) && estHex(c.accent) && estHex(c.fond)
  if (!ok) return {}
  const adapter = zone === 'projete' && doitAdapterProjete(c)
  const v: Record<string, string> = {
    '--couleur-vert': adapter ? c.accent : c.principale,
    '--couleur-vert-fonce': c.foncee,
    '--couleur-vert-clair': c.accent,
    '--couleur-bleu-violet': c.fond,
    '--couleur-sur-vert': adapter ? c.fond : 'var(--couleur-blanc)',
    // Survol des boutons principaux : une nuance de la couleur du bouton, jamais la couleur du texte posé dessus
    // (sinon, quand la couleur foncée = fond = texte, le texte disparaît au survol).
    '--couleur-vert-survol': adapter
      ? `color-mix(in srgb, ${c.accent} 75%, #ffffff)`
      : `color-mix(in srgb, ${c.principale} 80%, #000000)`,
    // Principale d'origine, au cas où un composant en aurait besoin même quand elle est remplacée par l'accent.
    '--couleur-principale': c.principale,
    '--graisse-titre': String(charte.graisse_titres || 400),
    '--police-titre': pileCss(charte.police_titres),
    '--police-texte': pileCss(charte.police_texte),
    // Écran projeté en mode clair (défaut) : couleurs calculées pour garantir 7:1 (voir src/lib/projection.ts).
    ...(zone === 'projete' ? variablesProjeteesCharte(c) : {}),
  }
  return v as CSSProperties
}

export default function HabillageCharte({
  charte,
  zone = 'neutre',
  children,
  className,
  style,
}: {
  charte: ChartesSession | null | undefined
  zone?: ZoneCharte
  children: ReactNode
  /** Sans className ni style, l'enveloppe est transparente (display: contents) et ne change pas la mise en page. */
  className?: string
  style?: CSSProperties
}) {
  const active = charte ?? null
  useInjecterPolices(active)
  const valeur = useMemo(() => ({ charte: active, zone }), [active, zone])

  if (!active) {
    // REVOLia : thème par défaut. L'adresse reste « tu » (valeur par défaut du contexte).
    const contenu = <Contexte.Provider value={valeur}>{children}</Contexte.Provider>
    return className || style ? (
      <div className={className} style={style}>
        {contenu}
      </div>
    ) : (
      contenu
    )
  }

  const transparent = !className && !style
  return (
    <FournisseurAdresse adresse={active.adresse}>
      <Contexte.Provider value={valeur}>
        <div
          className={`habillage-charte${className ? ` ${className}` : ''}`}
          style={{
            ...(transparent ? { display: 'contents' } : {}),
            ...variablesCharte(active, zone),
            // Le <body> a déjà résolu police et couleur du texte avec le thème REVOLia : on les réaffirme ici.
            fontFamily: 'var(--police-texte)',
            color: 'var(--couleur-vert-fonce)',
            ...style,
          }}
        >
          {children}
        </div>
      </Contexte.Provider>
    </FournisseurAdresse>
  )
}
