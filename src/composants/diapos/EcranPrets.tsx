import { useTexte } from '../../lib/adresse'
import type { EtatSession } from '../../lib/session'
import Mascotte from '../Mascotte'
import ZonesEcran from '../presentateur/ZonesEcran'

// Entre une slide (ou l'accueil) et une question : la salle prend son téléphone. Une deuxième pression lance la question.
export default function EcranPrets({ etat, numero, atelier }: { etat: EtatSession; numero: number; atelier: boolean }) {
  const t = useTexte()
  const n = etat.nb_participants
  return (
    <ZonesEcran>
      <div data-ecran-prets className="flex min-h-0 flex-1 flex-col items-center justify-center gap-[3vh] text-center">
        <Mascotte etat="bienvenue" taille="20vh" anime />
        <p className="font-titre text-[0.6em] !font-extrabold uppercase tracking-[0.1em] text-pAccent">
          {atelier ? 'Atelier' : `Question ${numero} sur ${etat.nb_questions}`}
        </p>
        <h1 data-texte-principal className="text-[2.6em] !font-black leading-none">
          Prêts ?
        </h1>
        <p className="text-[0.75em] font-semibold">{atelier ? t("Prends ton téléphone, l'atelier commence.", "Prenez votre téléphone, l'atelier commence.") : t('Prends ton téléphone, la question arrive.', 'Prenez votre téléphone, la question arrive.')}</p>
        {n > 0 && (
          <p className="text-[0.55em] text-pAccent">
            {n} participant{n > 1 ? 's' : ''} dans la salle
          </p>
        )}
      </div>
    </ZonesEcran>
  )
}
