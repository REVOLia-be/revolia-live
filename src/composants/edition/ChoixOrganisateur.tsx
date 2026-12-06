// Bloc « Logo de l'organisateur » de l'éditeur de quiz (docs/SPEC-LOGO-ORGANISATEUR.md).
// Facultatif ; seulement avec la charte REVOLia (grisé sinon). Le logo est envoyé dès son choix dans le bucket
// `organisateurs` ; « Retirer » vide seulement les champs du quiz (le fichier reste en stockage).
import { useState } from 'react'
import Carte from '../Carte'
import ChoixLogo from '../admin/chartes/ChoixLogo'
import type { LogoBrouillon } from '../admin/chartes/brouillon'
import { FournisseurOrganisateur } from '../LogosEnTete'
import LogosEnTete from '../LogosEnTete'
import { organisateurPourApercu, televerserLogoOrganisateur, urlLogoOrganisateur, TAILLE_LOGO_DEFAUT, TAILLE_LOGO_MAX, TAILLE_LOGO_MIN } from '../../lib/organisateur'
import { messageErreur } from '../../lib/erreurs'

export interface ValeurOrganisateur {
  logoOrganisateur: string | null
  logoOrganisateurFonce: string | null
  tailleLogoOrganisateur: number
}

type Emplacement = 'clair' | 'fonce'

function logoDepuis(chemin: string | null, local: LogoBrouillon | null): LogoBrouillon | null {
  if (local) return local
  if (!chemin) return null
  return { chemin, url: urlLogoOrganisateur(chemin) ?? '', nom: chemin.split('/').pop() ?? chemin }
}

export default function ChoixOrganisateur({
  valeur,
  charteId,
  formateurId,
  onChange,
  signalerEnvoi,
}: {
  valeur: ValeurOrganisateur
  /** Charte du quiz : le bloc n'est actif que pour REVOLia (null). */
  charteId: string | null
  /** Dossier de dépôt dans le bucket : l'utilisateur connecté. */
  formateurId: string
  onChange: (partiel: Partial<ValeurOrganisateur>) => void
  signalerEnvoi: (delta: 1 | -1) => void
}) {
  const [locaux, setLocaux] = useState<Record<Emplacement, LogoBrouillon | null>>({ clair: null, fonce: null })
  const [envois, setEnvois] = useState<Record<Emplacement, boolean>>({ clair: false, fonce: false })
  const [erreur, setErreur] = useState<string | null>(null)
  const grise = charteId !== null

  async function choisi(emplacement: Emplacement, logo: LogoBrouillon | null) {
    setErreur(null)
    if (!logo) {
      // Retirer le logo clair retire aussi la version foncée (elle n'existe pas sans l'autre) et remet la taille par défaut.
      if (emplacement === 'clair') onChange({ logoOrganisateur: null, logoOrganisateurFonce: null, tailleLogoOrganisateur: TAILLE_LOGO_DEFAUT })
      else onChange({ logoOrganisateurFonce: null })
      return
    }
    if (!logo.fichier) return
    setLocaux((l) => ({ ...l, [emplacement]: logo }))
    setEnvois((e) => ({ ...e, [emplacement]: true }))
    signalerEnvoi(1)
    try {
      const chemin = await televerserLogoOrganisateur(formateurId, logo.fichier)
      onChange(emplacement === 'clair' ? { logoOrganisateur: chemin } : { logoOrganisateurFonce: chemin })
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      URL.revokeObjectURL(logo.url)
      setLocaux((l) => ({ ...l, [emplacement]: null }))
      setEnvois((e) => ({ ...e, [emplacement]: false }))
      signalerEnvoi(-1)
    }
  }

  const clair = logoDepuis(valeur.logoOrganisateur, locaux.clair)
  const fonce = logoDepuis(valeur.logoOrganisateurFonce, locaux.fonce)
  const apercu = organisateurPourApercu(clair?.url ?? null, fonce?.url ?? null, valeur.tailleLogoOrganisateur)

  return (
    <Carte className="flex flex-col gap-4" aria-labelledby="t-organisateur">
      <div>
        <h2 id="t-organisateur" className="text-2xl">
          Logo de l’organisateur
        </h2>
        <p className="mt-1">
          Facultatif. Si la formation est organisée pour un autre centre, son logo s’affiche à côté de celui de REVOLia, en haut de l’écran projeté et des téléphones.
        </p>
      </div>

      {grise && (
        <p role="status" className="rounded-champ border-2 border-vert bg-doux px-4 py-3 text-base font-semibold">
          Le logo de l’organisateur s’affiche seulement avec la charte REVOLia.
        </p>
      )}

      <fieldset disabled={grise} className={`m-0 flex min-w-0 flex-col gap-4 border-0 p-0 ${grise ? 'pointer-events-none opacity-50' : ''}`} aria-describedby={grise ? undefined : 'aide-organisateur'}>
        <legend className="sr-only">Logo de l’organisateur</legend>
        <div className="grid gap-4 md:grid-cols-2">
          <ChoixLogo
            titre="Logo pour fond clair"
            aide="Obligatoire si tu utilises cette option. Téléphones (fond blanc)."
            fond="#ffffff"
            bordure
            logo={clair}
            onChange={(l) => void choisi('clair', l)}
          />
          {clair ? (
            <ChoixLogo
              titre="Logo pour fond foncé (facultatif)"
              aide="Écran projeté. Sans lui, le logo clair est posé sur une pastille blanche."
              fond="#030159"
              bordure={false}
              logo={fonce}
              onChange={(l) => void choisi('fonce', l)}
            />
          ) : (
            <div className="flex items-center rounded-carte border-[1.5px] border-dashed border-trait p-4 text-base">
              Ajoute d’abord le logo pour fond clair : la version pour fond foncé est facultative.
            </div>
          )}
        </div>
        {(envois.clair || envois.fonce) && (
          <p role="status" className="text-base font-semibold">
            Envoi du logo…
          </p>
        )}
        {erreur && (
          <p role="alert" className="text-base font-semibold">
            {erreur}
          </p>
        )}

        {clair && (
          <>
            <div className="flex flex-col gap-2 rounded-carte border-[1.5px] border-trait p-4">
              <label htmlFor="taille-logo-organisateur" className="flex items-center justify-between gap-3">
                <b>Taille du logo</b>
                <span className="text-lg font-bold" aria-live="polite">
                  {valeur.tailleLogoOrganisateur} %
                </span>
              </label>
              <input
                id="taille-logo-organisateur"
                type="range"
                min={TAILLE_LOGO_MIN}
                max={TAILLE_LOGO_MAX}
                step={5}
                value={valeur.tailleLogoOrganisateur}
                onChange={(e) => onChange({ tailleLogoOrganisateur: Number(e.target.value) })}
                className="h-11 w-full accent-vert"
              />
              <div className="flex justify-between text-sm">
                <span>{TAILLE_LOGO_MIN} %</span>
                <span>{TAILLE_LOGO_MAX} %</span>
              </div>
              <p className="text-sm">100 % = la même hauteur que le logo REVOLia. Ajuste si le logo paraît trop petit ou trop grand.</p>
            </div>

            {/* Pas d'aperçu quand le bloc est grisé : rien ne s'affiche en salle avec une charte. */}
            {!grise && (
            <FournisseurOrganisateur organisateur={apercu}>
              <div className="grid gap-4 md:grid-cols-2" aria-label="Aperçu de l’en-tête">
                <div>
                  <div className="flex min-h-[88px] items-center rounded-champ border border-trait bg-blanc px-4 py-3 text-vertFonce">
                    <LogosEnTete variante="vif" className="h-6" />
                  </div>
                  <p className="mt-1 text-sm font-semibold">Aperçu sur téléphone</p>
                </div>
                <div>
                  <div className="flex min-h-[88px] items-center rounded-champ px-4 py-3 text-blanc" style={{ background: '#030159' }}>
                    <LogosEnTete variante="clair" className="h-7 opacity-90" />
                  </div>
                  <p className="mt-1 text-sm font-semibold">Aperçu sur l’écran projeté</p>
                </div>
              </div>
            </FournisseurOrganisateur>
            )}
          </>
        )}
        <p id="aide-organisateur" className="text-[15px] leading-snug">
          <b>Le logo est figé au lancement de la session.</b> « Retirer » vide seulement les champs de ce quiz (le fichier reste en stockage). Retirer le logo pour fond clair retire aussi la version pour fond foncé. Formats acceptés : SVG ou PNG, 2 Mo au maximum.
        </p>
      </fieldset>
    </Carte>
  )
}
