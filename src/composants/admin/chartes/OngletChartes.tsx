// Onglet « Chartes » de la console admin : liste des chartes + fiche d'édition.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Bouton from '../../Bouton'
import Carte from '../../Carte'
import FicheCharte, { type FormateurAttribuable } from './FicheCharte'
import { brouillonDepuis, brouillonVide, preparerDonnees, validerBrouillon, type Brouillon } from './brouillon'
import { Etiquette, Pastilles } from './ui'
import { appelerRpc } from '../../../lib/api'
import {
  attribuerCharte,
  enregistrerCharte,
  listerChartesAdmin,
  supprimerCharte,
  urlPubliqueFichier,
  type CharteAdmin,
} from '../../../lib/charte'
import { messageErreur } from '../../../lib/erreurs'
import { useGardeSortie } from '../../../lib/useGardeSortie'

interface FicheFormateurBrute {
  id: string
  email: string
  nom?: string | null
  actif?: boolean
}

const COULEURS_REVOLIA = ['#5b3fd1', '#111114', '#c8b6ff', '#008c46']

function descriptionPolice(c: CharteAdmin): string {
  const nom = (p: CharteAdmin['police_titres']) => p.famille
  return nom(c.police_titres) === nom(c.police_texte) ? nom(c.police_titres) : `${nom(c.police_titres)} + ${nom(c.police_texte)}`
}

export default function OngletChartes() {
  const [chartes, setChartes] = useState<CharteAdmin[] | null>(null)
  const [formateurs, setFormateurs] = useState<FormateurAttribuable[]>([])
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null)
  const [modifie, setModifie] = useState(false)
  const [occupe, setOccupe] = useState(false)
  const [erreurFiche, setErreurFiche] = useState<string | null>(null)

  const confirmerSortie = useGardeSortie(brouillon !== null && modifie)

  const charger = useCallback(async () => {
    try {
      const [liste, fiches] = await Promise.all([
        listerChartesAdmin(),
        appelerRpc<FicheFormateurBrute[]>('admin_liste_formateurs'),
      ])
      setChartes(liste)
      setFormateurs(
        (fiches ?? [])
          .filter((f) => f.actif !== false)
          .map((f) => ({ id: f.id, email: f.email, nom: f.nom ?? null })),
      )
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  const enEdition = brouillon?.id ?? null
  const ordre = useMemo(() => [...(chartes ?? [])].sort((a, b) => a.nom.localeCompare(b.nom, 'fr')), [chartes])

  function ouvrir(b: Brouillon) {
    if (!confirmerSortie()) return
    setBrouillon(b)
    setModifie(false)
    setErreurFiche(null)
    setInfo(null)
    requestAnimationFrame(() => document.getElementById('fiche-titre')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  async function enregistrer() {
    if (!brouillon) return
    const probleme = validerBrouillon(brouillon)
    if (probleme) {
      setErreurFiche(probleme)
      return
    }
    setOccupe(true)
    setErreurFiche(null)
    try {
      // Les fichiers choisis partent dans le bucket sous <id>/… AVANT l'enregistrement ; aucun ancien fichier n'est supprimé.
      const { id, donnees } = await preparerDonnees(brouillon)
      await enregistrerCharte(brouillon.id, donnees)
      await attribuerCharte(id, brouillon.formateurs)
      setBrouillon(null)
      setInfo(`La charte « ${donnees.nom} » est enregistrée.`)
      await charger()
    } catch (e) {
      setErreurFiche(`${messageErreur(e)} Tes modifications sont toujours à l'écran : réessaie d'enregistrer.`)
    } finally {
      setOccupe(false)
    }
  }

  async function supprimer() {
    if (!brouillon?.id) return
    setOccupe(true)
    try {
      await supprimerCharte(brouillon.id)
      setBrouillon(null)
      setInfo('La charte est supprimée. Les présentations qui l’utilisaient repassent en REVOLia.')
      await charger()
    } catch (e) {
      setErreurFiche(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Carte className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl">Chartes graphiques</h2>
            <p className="mt-1">
              Une charte change l’apparence de l’écran projeté et des téléphones des participants. Ton espace formateur reste toujours aux couleurs REVOLia.
            </p>
          </div>
          <Bouton type="button" className="sm:w-auto" onClick={() => ouvrir(brouillonVide())} disabled={occupe}>
            Nouvelle charte
          </Bouton>
        </div>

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

        <div className="grid grid-cols-[auto_1fr] items-center gap-4 border-t border-trait pt-4 md:grid-cols-[auto_1fr_auto]">
          <Pastilles couleurs={COULEURS_REVOLIA} />
          <div>
            <h3 className="text-xl">
              REVOLia <Etiquette plein>Par défaut</Etiquette>
            </h3>
            <p className="text-[15px] leading-snug text-discret">
              Poppins + iBrand · Tutoiement · Disponible pour tous les formateurs. Elle ne peut être ni modifiée ni supprimée.
            </p>
          </div>
          <div className="col-span-2 flex h-14 w-40 items-center justify-center rounded-xl border border-trait p-2 md:col-span-1">
            <img src="/marque/logo-vert-vif.svg" alt="" className="max-h-full max-w-full" />
          </div>
        </div>

        {chartes === null && !erreur && <p className="text-lg">Un instant…</p>}
        {ordre.map((c) => {
          const logo = urlPubliqueFichier(c.logo_clair)
          const logoFonce = urlPubliqueFichier(c.logo_fonce)
          return (
            <div key={c.id} className="grid grid-cols-[auto_1fr] items-center gap-4 border-t border-trait pt-4 md:grid-cols-[auto_1fr_auto_auto]">
              <Pastilles couleurs={[c.couleurs.principale, c.couleurs.foncee, c.couleurs.accent, c.couleurs.fond]} />
              <div>
                <h3 className="text-xl">
                  {c.nom} {enEdition === c.id && <Etiquette>En cours de modification</Etiquette>}
                </h3>
                <p className="text-[15px] leading-snug text-discret">
                  {descriptionPolice(c)} · {c.adresse === 'vous' ? 'Vouvoiement' : 'Tutoiement'} ·{' '}
                  {c.formateurs.length === 0 ? 'Attribuée à personne' : `Attribuée à ${c.formateurs.length} formateur${c.formateurs.length > 1 ? 's' : ''}`} ·{' '}
                  {c.nb_quiz === 0 ? 'Utilisée dans aucune présentation' : `Utilisée dans ${c.nb_quiz} présentation${c.nb_quiz > 1 ? 's' : ''}`}
                </p>
              </div>
              <div
                className="col-span-2 flex h-14 w-40 items-center justify-center rounded-xl border border-trait p-2 md:col-span-1"
                style={{ background: logo ? '#fff' : c.couleurs.fond }}
              >
                {(logo || logoFonce) && <img src={(logo ?? logoFonce) as string} alt="" className="max-h-full max-w-full" />}
              </div>
              <Bouton type="button" variante="secondaire" className="min-h-[44px] px-4 text-base md:w-auto" onClick={() => ouvrir(brouillonDepuis(c))} disabled={occupe}>
                Modifier
              </Bouton>
            </div>
          )
        })}
      </Carte>

      {brouillon && (
        <FicheCharte
          brouillon={brouillon}
          modifie={modifie}
          formateurs={formateurs}
          occupe={occupe}
          erreur={erreurFiche}
          onChange={(b) => {
            setBrouillon(b)
            setModifie(true)
          }}
          onEnregistrer={() => void enregistrer()}
          onAnnuler={() => confirmerSortie() && setBrouillon(null)}
          onSupprimer={() => void supprimer()}
        />
      )}
    </div>
  )
}
