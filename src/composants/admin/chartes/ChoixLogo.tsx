// Un logo (fond clair ou fond foncé) : aperçu sur son fond, nom du fichier, Remplacer / Retirer.
import { useRef, useState } from 'react'
import { verifierLogo } from '../../../lib/charte'
import type { LogoBrouillon } from './brouillon'
import { BOUTON_TEXTE, Etiquette } from './ui'

function taille(o?: number): string {
  if (!o) return ''
  return o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`
}

export default function ChoixLogo({
  titre,
  aide,
  fond,
  bordure,
  logo,
  onChange,
}: {
  titre: string
  aide: string
  fond: string
  bordure: boolean
  logo: LogoBrouillon | null
  onChange: (l: LogoBrouillon | null) => void
}) {
  const entree = useRef<HTMLInputElement>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  function choisi(f: File | undefined) {
    if (!f) return
    const e = verifierLogo(f)
    setErreur(e)
    if (e) return
    onChange({ fichier: f, url: URL.createObjectURL(f), nom: f.name, taille: f.size })
  }

  const ext = (logo?.nom.split('.').pop() ?? '').toUpperCase()
  return (
    <div className="flex flex-col gap-3 rounded-carte border-[1.5px] border-trait p-4">
      <div>
        <b>{titre}</b>
        <div className="text-sm">{aide}</div>
      </div>
      <div
        className={`flex h-[120px] items-center justify-center rounded-xl ${bordure ? 'border border-trait' : ''}`}
        style={{ background: fond }}
      >
        {logo ? (
          <img src={logo.url} alt={`Logo : ${titre.toLowerCase()}`} className="max-h-16 max-w-[70%]" />
        ) : (
          <span className="text-sm" style={{ color: bordure ? 'var(--couleur-discret)' : '#fff' }}>
            Pas de logo
          </span>
        )}
      </div>
      {logo && (
        <div className="flex items-center gap-2.5 text-sm">
          <Etiquette>{ext}</Etiquette>
          <span className="min-w-0 break-all">
            {logo.nom}
            {logo.taille ? ` · ${taille(logo.taille)}` : ''}
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => entree.current?.click()}
          className="min-h-[44px] rounded-pilule border-2 border-vert bg-blanc px-4 text-base font-semibold text-vert hover:bg-vert hover:text-blanc"
        >
          {logo ? 'Remplacer' : 'Choisir un logo'}
        </button>
        {logo && (
          <button type="button" className={BOUTON_TEXTE} onClick={() => onChange(null)}>
            Retirer
          </button>
        )}
        <input ref={entree} type="file" accept=".svg,.png,image/svg+xml,image/png" className="hidden" onChange={(e) => { choisi(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}
    </div>
  )
}
