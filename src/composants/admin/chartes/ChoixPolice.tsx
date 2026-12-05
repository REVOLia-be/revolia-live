// Choix d'une police : une de la liste hébergée, ou des fichiers importés (avec confirmation du droit d'usage web).
import { useEffect, useRef, useState } from 'react'
import { declarerPolice } from '../../HabillageCharte'
import { FAMILLES_LISTE, GRAISSES_TITRES, nomFamilleCss, verifierFichierPolice } from '../../../lib/charte'
import type { PoliceBrouillon } from './brouillon'
import { CHAMP, Coche, Deroulant, Radio } from './ui'

const GRAISSES_FICHIERS = [300, 400, 500, 600, 700, 800, 900].map((g) => ({ valeur: String(g), libelle: g === 400 ? 'Normal (400)' : g === 700 ? 'Gras (700)' : String(g) }))

export default function ChoixPolice({
  titre,
  police,
  onChange,
  graisse,
  onGraisse,
  tailleExemple,
  poidsExemple,
  texteExemple,
  sousExemple = 'Aa Bb Cc 0123 — éàçœ',
}: {
  titre: string
  police: PoliceBrouillon
  onChange: (p: PoliceBrouillon) => void
  /** Seulement pour les titres. */
  graisse?: number
  onGraisse?: (g: number) => void
  tailleExemple: number
  poidsExemple: number
  texteExemple: string
  sousExemple?: string
}) {
  const entree = useRef<HTMLInputElement>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const aPolice = police.mode === 'fichiers' && police.fichiers.length > 0
  const familleCss =
    police.mode === 'liste'
      ? `'${police.famille}'`
      : aPolice
        ? `'${nomFamilleCss({ source: 'fichiers', famille: police.nomFichiers || 'Police', fichiers: police.fichiers.map((f) => ({ chemin: f.chemin ?? `brouillon/${f.cle}.woff2`, graisse: f.graisse, style: 'normal' as const, url: f.url })) })}'`
        : "'Poppins'"

  useEffect(() => {
    if (police.mode === 'liste') declarerPolice({ source: 'liste', famille: police.famille })
    else if (aPolice)
      declarerPolice({
        source: 'fichiers',
        famille: police.nomFichiers || 'Police',
        fichiers: police.fichiers.map((f) => ({ chemin: f.chemin ?? `brouillon/${f.cle}.${(f.nom.split('.').pop() ?? 'woff2').toLowerCase()}`, graisse: f.graisse, style: 'normal' as const, url: f.url })),
      })
  }, [police, aPolice])

  function ajouter(f: File | undefined) {
    if (!f) return
    const e = verifierFichierPolice(f)
    setErreur(e)
    if (e) return
    if (police.fichiers.length >= 8) {
      setErreur('Une police ne peut pas avoir plus de 8 fichiers.')
      return
    }
    const cle = crypto.randomUUID()
    const nomDefaut = f.name.replace(/\.[^.]+$/, '').replace(/[-_ ]?(regular|bold|italic|medium|light|black|semibold|\d{3})$/i, '')
    onChange({
      ...police,
      mode: 'fichiers',
      nomFichiers: police.nomFichiers || nomDefaut,
      fichiers: [...police.fichiers, { cle, fichier: f, url: URL.createObjectURL(f), nom: f.name, graisse: police.fichiers.length === 0 ? 400 : 700 }],
    })
  }

  const ext = (n: string) => (n.split('.').pop() ?? '').toUpperCase()

  return (
    <div className="flex flex-col gap-3 rounded-carte border-[1.5px] border-trait p-4">
      <h3 className="text-xl">{titre}</h3>

      <Radio actif={police.mode === 'liste'} onChoisir={() => onChange({ ...police, mode: 'liste' })} nom={`${titre} : une police de la liste`}>
        <div className="flex flex-col gap-2">
          <span>Une police de la liste</span>
          <Deroulant
            etiquette={`${titre} : famille`}
            valeur={police.famille}
            onChange={(v) => onChange({ ...police, mode: 'liste', famille: v })}
            options={FAMILLES_LISTE.map((f) => ({ valeur: f, libelle: f }))}
            style={{ fontFamily: `'${police.famille}', 'Poppins', sans-serif` }}
          />
          <span className="text-sm font-normal">Polices libres de droits, hébergées chez nous : {FAMILLES_LISTE.join(' · ')}.</span>
        </div>
      </Radio>

      {graisse !== undefined && onGraisse && (
        <label className="ml-9 flex flex-col gap-1 text-base font-semibold">
          Graisse des titres
          <Deroulant
            etiquette="Graisse des titres"
            valeur={String(graisse)}
            onChange={(v) => onGraisse(Number(v))}
            options={GRAISSES_TITRES.map((g) => ({ valeur: String(g.valeur), libelle: g.libelle }))}
            style={{ fontWeight: 400 }}
          />
        </label>
      )}

      <div className="rounded-xl bg-doux px-4 py-3" style={{ fontFamily: `${familleCss}, 'Poppins', sans-serif` }}>
        <div style={{ fontSize: tailleExemple, fontWeight: poidsExemple, lineHeight: 1.25 }}>{texteExemple}</div>
        <div className="mt-0.5 text-[15px] font-normal">{sousExemple}</div>
      </div>

      <Radio actif={police.mode === 'fichiers'} onChoisir={() => onChange({ ...police, mode: 'fichiers' })} nom={`${titre} : importer mes fichiers`}>
        <div className="flex flex-col gap-2.5">
          <span>Importer mes fichiers</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              entree.current?.click()
            }}
            className="flex flex-col items-center gap-1.5 rounded-champ border-2 border-dashed border-vert p-3.5 text-center text-[15px] leading-snug"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
            </svg>
            <span className="font-semibold">Choisir un fichier WOFF2 ou TTF</span>
            <span className="text-sm font-normal">Un fichier par graisse (normal, gras…).</span>
          </button>
          <input ref={entree} type="file" accept=".woff2,.ttf,.otf,font/woff2,font/ttf,font/otf" className="hidden" onChange={(e) => { ajouter(e.target.files?.[0]); e.target.value = '' }} />
          {erreur && (
            <p role="alert" className="text-base font-semibold">
              {erreur}
            </p>
          )}

          {police.fichiers.length > 0 && (
            <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
              <label className="flex flex-col gap-1 text-base font-semibold">
                Nom de la police
                <input
                  className={CHAMP}
                  maxLength={60}
                  value={police.nomFichiers}
                  onChange={(e) => onChange({ ...police, nomFichiers: e.target.value })}
                />
              </label>
              {police.fichiers.map((f) => (
                <div key={f.cle} className="flex flex-wrap items-center gap-2 rounded-champ border-[1.5px] border-trait px-3 py-2">
                  <span className="min-w-0 flex-1 break-all text-sm font-normal">
                    <b>{ext(f.nom)}</b> · {f.nom}
                  </span>
                  <div className="w-40">
                    <Deroulant
                      etiquette={`Graisse du fichier ${f.nom}`}
                      valeur={String(f.graisse)}
                      onChange={(v) =>
                        onChange({ ...police, fichiers: police.fichiers.map((x) => (x.cle === f.cle ? { ...x, graisse: Number(v) } : x)) })
                      }
                      options={GRAISSES_FICHIERS}
                    />
                  </div>
                  <button
                    type="button"
                    className="min-h-[44px] px-2 text-base font-semibold underline"
                    onClick={() => onChange({ ...police, fichiers: police.fichiers.filter((x) => x.cle !== f.cle) })}
                  >
                    Retirer
                  </button>
                </div>
              ))}
            </div>
          )}

          <div onClick={(e) => e.stopPropagation()}>
            <Coche actif={police.droitWeb} onChange={(v) => onChange({ ...police, mode: 'fichiers', droitWeb: v })} centre>
              <span className="font-semibold">Le centre a le droit d’utiliser cette police sur le web</span>
            </Coche>
          </div>
          <span className="text-sm font-normal">Sans cette case cochée, le fichier n’est pas importé : une police est protégée par une licence.</span>
        </div>
      </Radio>
    </div>
  )
}
