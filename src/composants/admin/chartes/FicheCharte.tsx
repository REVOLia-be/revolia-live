// Fiche d'une charte (création ou modification) : fidèle à la maquette admin-chartes.html.
import { useRef, useState } from 'react'
import ApercuCharte from './ApercuCharte'
import ChoixLogo from './ChoixLogo'
import ChoixPolice from './ChoixPolice'
import ControleLisibilite from './ControleLisibilite'
import { brouillonVersSession, type Brouillon } from './brouillon'
import { BOUTON_TEXTE, CHAMP, Coche, Etiquette, Radio, Section } from './ui'
import Bouton from '../../Bouton'
import { estHex, TAILLE_LOGO_MAX, TAILLE_LOGO_MIN, type CleCouleur, type CouleursCharte } from '../../../lib/charte'

export interface FormateurAttribuable {
  id: string
  email: string
  nom?: string | null
}

const COULEURS: { cle: CleCouleur; nom: string; role: string; aria: string }[] = [
  { cle: 'principale', nom: 'Couleur principale', role: 'Boutons. Le texte posé dessus est toujours blanc.', aria: 'Couleur principale' },
  { cle: 'foncee', nom: 'Couleur foncée', role: 'Textes sur fond clair (téléphones).', aria: 'Couleur foncée' },
  { cle: 'accent', nom: 'Couleur d’accent', role: 'Textes et petits éléments sur fond foncé (écran projeté).', aria: 'Couleur d’accent' },
  { cle: 'fond', nom: 'Fond de l’écran projeté', role: 'Fond de la salle, derrière les questions et les résultats.', aria: 'Fond de l’écran projeté' },
]

export default function FicheCharte({
  brouillon,
  modifie,
  formateurs,
  occupe,
  erreur,
  onChange,
  onEnregistrer,
  onAnnuler,
  onSupprimer,
}: {
  brouillon: Brouillon
  modifie: boolean
  formateurs: FormateurAttribuable[]
  occupe: boolean
  erreur: string | null
  onChange: (b: Brouillon) => void
  onEnregistrer: () => void
  onAnnuler: () => void
  onSupprimer: () => void
}) {
  const dernieres = useRef<CouleursCharte>(brouillon.couleurs)
  if ([brouillon.couleurs.principale, brouillon.couleurs.foncee, brouillon.couleurs.accent, brouillon.couleurs.fond].every(estHex)) {
    dernieres.current = brouillon.couleurs
  }
  const [confirmerSuppr, setConfirmerSuppr] = useState(false)
  const b = brouillon
  const maj = (p: Partial<Brouillon>) => onChange({ ...b, ...p })
  const changerCouleur = (cle: CleCouleur, v: string) => maj({ couleurs: { ...b.couleurs, [cle]: v } })
  const nouvelle = b.id === null

  return (
    <section className="flex flex-col gap-4 rounded-carte border-2 border-vert bg-blanc p-6 shadow-sm" aria-labelledby="fiche-titre">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="fiche-titre" className="text-2xl">
            {nouvelle ? 'Nouvelle charte' : `Modifier la charte : ${b.nom || '…'}`}
          </h2>
          <p className="mt-0.5 text-[15px] text-discret">
            {modifie || nouvelle ? 'Modifications non enregistrées · ' : ''}rien n’est appliqué tant que tu n’as pas cliqué sur « Enregistrer ».
          </p>
        </div>
        <Etiquette>Brouillon</Etiquette>
      </div>

      <Section num={1} titre="Nom et adresse aux participants">
        <label className="flex flex-col gap-1 text-base font-semibold">
          Nom de la charte
          <input className={CHAMP} value={b.nom} maxLength={60} onChange={(e) => maj({ nom: e.target.value })} />
        </label>
        <div role="radiogroup" aria-label="Adresse aux participants" className="flex flex-col gap-2.5">
          <span className="text-base font-semibold">Adresse aux participants</span>
          <div className="flex flex-wrap gap-7">
            <Radio actif={b.adresse === 'tu'} onChoisir={() => maj({ adresse: 'tu' })}>
              Tutoiement
            </Radio>
            <Radio actif={b.adresse === 'vous'} onChoisir={() => maj({ adresse: 'vous' })}>
              Vouvoiement
            </Radio>
          </div>
          <span className="text-sm">S’applique aux textes des téléphones et de l’écran projeté. Le tutoiement reste utilisé dans ton espace formateur.</span>
        </div>
      </Section>

      <Section num={2} titre="Couleurs et lisibilité">
        <p>Choisis 4 couleurs. Le contrôle de lisibilité se met à jour tout seul : si un texte serait illisible, on te le dit et on te propose une correction.</p>
        <div className="flex flex-col gap-3.5">
          {COULEURS.map((c) => {
            const v = b.couleurs[c.cle]
            return (
              <div key={c.cle} className="grid grid-cols-[64px_1fr] items-center gap-4 sm:grid-cols-[64px_1fr_190px]">
                <label
                  className="relative block h-16 w-16 cursor-pointer rounded-2xl border-2 border-vertFonce"
                  style={{ background: estHex(v) ? v : 'var(--couleur-blanc)' }}
                >
                  <input
                    type="color"
                    aria-label={c.aria}
                    value={estHex(v) ? v.toLowerCase() : '#000000'}
                    onChange={(e) => changerCouleur(c.cle, e.target.value.toUpperCase())}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
                <div>
                  <div className="text-lg font-bold leading-6">{c.nom}</div>
                  <div className="text-sm">{c.role}</div>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <input
                    className={`${CHAMP} !py-2.5 uppercase tabular-nums tracking-wider`}
                    aria-label={`Code de ${c.aria.toLowerCase()}`}
                    value={v}
                    maxLength={7}
                    onChange={(e) => changerCouleur(c.cle, e.target.value.startsWith('#') || e.target.value === '' ? e.target.value : `#${e.target.value}`)}
                  />
                </div>
              </div>
            )
          })}
        </div>
        <h3 className="mt-2 text-xl">Contrôle de lisibilité</h3>
        <ControleLisibilite couleurs={b.couleurs} onAppliquer={changerCouleur} />
      </Section>

      <Section num={3} titre="Logos">
        <p>Un seul logo suffit. S’il en manque un, il est posé sur une pastille de couleur lisible. Aucune mention REVOLia n’apparaît sur l’écran projeté ni sur les téléphones.</p>
        <div className="grid gap-4 md:grid-cols-2">
          <ChoixLogo
            titre="Logo pour fond clair"
            aide="Téléphones des participants (fond blanc)."
            fond="#ffffff"
            bordure
            logo={b.logoClair}
            onChange={(l) => maj({ logoClair: l })}
          />
          <ChoixLogo
            titre="Logo pour fond foncé"
            aide="Écran projeté (fond de la couleur choisie)."
            fond={estHex(b.couleurs.fond) ? b.couleurs.fond : dernieres.current.fond}
            bordure={false}
            logo={b.logoFonce}
            onChange={(l) => maj({ logoFonce: l })}
          />
        </div>
        <div className="flex flex-col gap-2 rounded-carte border-[1.5px] border-trait p-4">
          <label htmlFor="taille-logo" className="flex items-center justify-between gap-3">
            <b>Taille du logo</b>
            <span className="text-lg font-bold" aria-live="polite">{b.tailleLogo} %</span>
          </label>
          <input
            id="taille-logo"
            type="range"
            min={TAILLE_LOGO_MIN}
            max={TAILLE_LOGO_MAX}
            step={5}
            value={b.tailleLogo}
            onChange={(e) => maj({ tailleLogo: Number(e.target.value) })}
            className="h-11 w-full accent-vert"
          />
          <div className="flex justify-between text-sm"><span>{TAILLE_LOGO_MIN} %</span><span>{TAILLE_LOGO_MAX} %</span></div>
          <p className="text-sm">Ajuste la taille si le logo paraît trop petit ou trop grand sur l’écran projeté et les téléphones.</p>
        </div>
        <p className="text-sm">Formats acceptés : SVG ou PNG (PNG de préférence en grand format, 600 px de large minimum), 2 Mo au maximum.</p>
      </Section>

      <Section num={4} titre="Polices">
        <div className="grid gap-4 md:grid-cols-2">
          <ChoixPolice
            titre="Police des titres"
            police={b.titres}
            onChange={(p) => maj({ titres: p })}
            graisse={b.graisse}
            onGraisse={(g) => maj({ graisse: g })}
            tailleExemple={28}
            poidsExemple={b.graisse}
            texteExemple="Question 3 sur 8"
          />
          <ChoixPolice
            titre="Police du texte"
            police={b.texte}
            onChange={(p) => maj({ texte: p })}
            tailleExemple={18}
            poidsExemple={400}
            texteExemple={b.adresse === 'vous' ? 'Répondez sur votre téléphone' : 'Réponds sur ton téléphone'}
          />
        </div>
      </Section>

      <Section num={5} titre="Aperçu en direct">
        <p>L’aperçu suit tes choix (couleurs, logos, polices, adresse) au fur et à mesure.</p>
        <ApercuCharte charte={brouillonVersSession(b, dernieres.current)} />
      </Section>

      <Section num={6} titre="Attribution aux formateurs">
        <p>
          Coche les formateurs qui pourront choisir cette charte pour leurs présentations. <b>REVOLia reste la charte par défaut de tous les formateurs.</b>
        </p>
        <div className="flex flex-col gap-1.5">
          {formateurs.length === 0 && <p className="text-base">Aucun formateur à afficher pour le moment.</p>}
          {formateurs.map((f) => (
            <div key={f.id} className="flex min-h-[56px] items-center gap-4 rounded-champ border-[1.5px] border-trait px-4 py-2">
              <Coche
                centre
                actif={b.formateurs.includes(f.id)}
                onChange={(v) => maj({ formateurs: v ? [...b.formateurs, f.id] : b.formateurs.filter((x) => x !== f.id) })}
              >
                <span className="block">{f.nom || f.email}</span>
                {f.nom && <span className="block text-sm font-normal text-discret">{f.email}</span>}
              </Coche>
            </div>
          ))}
        </div>
      </Section>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-trait pt-5">
        <Bouton type="button" className="sm:w-auto" onClick={onEnregistrer} disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </Bouton>
        <Bouton type="button" variante="secondaire" className="sm:w-auto" onClick={onAnnuler} disabled={occupe}>
          Annuler
        </Bouton>
        {!nouvelle && (
          <button type="button" className={`${BOUTON_TEXTE} ml-auto`} onClick={() => setConfirmerSuppr(true)} disabled={occupe}>
            Supprimer cette charte
          </button>
        )}
      </div>

      {confirmerSuppr && (
        <div role="alertdialog" aria-label="Confirmer la suppression" className="flex flex-col gap-3 rounded-champ border-2 border-vert p-4">
          <p className="text-base font-semibold">
            Supprimer la charte « {b.nom} » ? Les présentations qui l’utilisent repasseront en REVOLia. Les sessions déjà lancées gardent leur apparence. Cette action est définitive.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Bouton type="button" className="min-h-[44px] text-base sm:w-auto" onClick={onSupprimer} disabled={occupe}>
              Oui, supprimer
            </Bouton>
            <Bouton type="button" variante="secondaire" className="min-h-[44px] text-base sm:w-auto" onClick={() => setConfirmerSuppr(false)} autoFocus>
              Non, garder
            </Bouton>
          </div>
        </div>
      )}
      <p className="text-[13px] leading-[18px] text-discret">
        Une charte déjà utilisée par une session en cours n’est pas modifiée pour celle-ci : la charte est figée au lancement de la session.
      </p>
    </section>
  )
}
