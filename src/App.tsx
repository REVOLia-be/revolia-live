import { Route, Routes } from 'react-router-dom'
import Accueil from './pages/Accueil'
import Rejoindre from './pages/Rejoindre'
import Jouer from './pages/Jouer'
import ConnexionFormateur from './pages/ConnexionFormateur'
import EntrerFormateur from './pages/EntrerFormateur'
import BienDemarrer from './pages/BienDemarrer'
import MesQuiz from './pages/MesQuiz'
import MesSessions from './pages/MesSessions'
import MonPlanning from './pages/MonPlanning'
import Utilisation from './pages/Utilisation'
import Connexions from './pages/Connexions'
import Preferences from './pages/Preferences'
import ConsentementOAuth from './pages/ConsentementOAuth'
import EditionQuiz from './pages/EditionQuiz'
import Apercu from './pages/Apercu'
import Admin from './pages/Admin'
import SuiviAdmin from './pages/SuiviAdmin'
import Projection from './pages/Projection'
import Regie from './pages/Regie'
import Resultats from './pages/Resultats'
import SuiviAtelier from './pages/SuiviAtelier'
import Rapport from './pages/Rapport'
import PageFiche from './pages/Fiche'
import EditionApres from './pages/EditionApres'
import Newsletter from './pages/Newsletter'
import PageIntrouvable from './pages/PageIntrouvable'
import SuiviClient, { ApercuSuiviAdmin, ConnexionSuivi } from './pages/SuiviClient'
import Inscription, { ConfirmationInscription } from './pages/Inscription'
import { estSiteSuivi } from './lib/suivi'
import { TitreSelonAdresse } from './lib/titreOnglet'
import { HabillageParCode, HabillageParSession } from './composants/HabillageSession'

export default function App() {
  // suivi.revolia.be : seules les pages de suivi des organismes (même site, autre adresse).
  if (estSiteSuivi()) {
    return (
      <Routes>
        <Route path="/connexion" element={<ConnexionSuivi />} />
        <Route path="/inscription/confirmer" element={<ConfirmationInscription />} />
        <Route path="/inscription/:jeton" element={<Inscription />} />
        <Route path="*" element={<SuiviClient />} />
      </Routes>
    )
  }
  return (
    <>
    <TitreSelonAdresse />
    <Routes>
      <Route path="/" element={<Accueil />} />
      <Route path="/rejoindre/:code" element={<HabillageParCode><Rejoindre /></HabillageParCode>} />
      <Route path="/jouer/:code" element={<HabillageParCode><Jouer /></HabillageParCode>} />
      <Route path="/formateur/connexion" element={<ConnexionFormateur />} />
      <Route path="/formateur/entrer" element={<EntrerFormateur />} />
      <Route path="/formateur" element={<MesQuiz />} />
      <Route path="/formateur/bien-demarrer" element={<BienDemarrer />} />
      <Route path="/formateur/sessions" element={<MesSessions />} />
      <Route path="/formateur/planning" element={<MonPlanning />} />
      <Route path="/formateur/utilisation" element={<Utilisation />} />
      <Route path="/formateur/connexions" element={<Connexions />} />
      <Route path="/formateur/preferences" element={<Preferences />} />
      <Route path="/oauth/consent" element={<ConsentementOAuth />} />
      <Route path="/admin" element={<Admin />} />
      <Route path="/admin/suivi" element={<SuiviAdmin />} />
      <Route path="/admin/suivi/apercu/:contactId" element={<ApercuSuiviAdmin />} />
      <Route path="/formateur/quiz/:id" element={<EditionQuiz />} />
      <Route path="/formateur/quiz/:id/apres" element={<EditionApres />} />
      {/* Aperçu de l'éditeur, affiché dans une iframe : écrans réels, état de démonstration, aucun appel au serveur. */}
      <Route path="/formateur/apercu" element={<Apercu />} />
      <Route path="/formateur/regie/:sessionId" element={<Regie />} />
      <Route path="/formateur/resultats/:sessionId" element={<Resultats />} />
      {/* Projection (adresse historique, gardée pour les liens et favoris existants) : aucune commande, voir Projection.tsx */}
      <Route path="/presenter/:sessionId" element={<HabillageParSession><Projection /></HabillageParSession>} />
      <Route path="/presenter/:sessionId/suivi" element={<SuiviAtelier />} />
      <Route path="/rapport/:jeton" element={<Rapport />} />
      {/* Après la session : la fiche, ses trois exercices, et l'arrêt des emails */}
      <Route path="/fiche/:jeton/:numero?" element={<PageFiche />} />
      <Route path="/newsletter/:jeton" element={<Newsletter />} />
      <Route path="/suivi" element={<SuiviClient />} />
      <Route path="/suivi/connexion" element={<ConnexionSuivi />} />
      <Route path="/suivi/inscription/confirmer" element={<ConfirmationInscription />} />
      <Route path="/suivi/inscription/:jeton" element={<Inscription />} />
      <Route path="*" element={<PageIntrouvable />} />
    </Routes>
    </>
  )
}
