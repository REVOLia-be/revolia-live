import type { Config } from 'tailwindcss'

// Toutes les couleurs et polices viennent de src/theme.css (variables CSS).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        vert: 'var(--couleur-vert)',
        // Principale d'origine de la charte (reste lisible sur fond blanc même quand --couleur-vert devient l'accent à l'écran projeté).
        principale: 'var(--couleur-principale, var(--couleur-vert))',
        vertFonce: 'var(--couleur-vert-fonce)',
        vertClair: 'var(--couleur-vert-clair)',
        bleuViolet: 'var(--couleur-bleu-violet)',
        blanc: 'var(--couleur-blanc)',
        surVert: 'var(--couleur-sur-vert)',
        survol: 'var(--couleur-vert-survol)',
        discret: 'var(--couleur-discret)',
        inactif: 'var(--couleur-inactif)',
        doux: 'var(--couleur-doux)',
        fond: 'var(--couleur-fond)',
        trait: 'var(--couleur-trait)',
        juste: 'var(--couleur-juste)',
        sourdine: 'var(--couleur-sourdine)',
        neutre: 'var(--couleur-neutre)',
        blancDoux: 'var(--couleur-blanc-doux)',
        voile: 'var(--couleur-voile)',
        voileTrait: 'var(--couleur-voile-trait)',
        // Boutons (voir theme.css : redéfinis sur l'écran projeté).
        bouton: 'var(--bouton-fond)',
        surBouton: 'var(--bouton-texte)',
        boutonSurvol: 'var(--bouton-survol)',
        boutonSecondaire: 'var(--bouton-secondaire-fond)',
        boutonContour: 'var(--bouton-contour)',
        // Écran projeté (mode clair ou foncé, voir theme.css). À utiliser seulement sous .ecran-projete.
        pFond: 'var(--projete-fond)',
        pTexte: 'var(--projete-texte)',
        pAccent: 'var(--projete-accent)',
        pTrait: 'var(--projete-trait)',
        pMarque: 'var(--projete-marque)',
        pJauge: 'var(--projete-jauge)',
        pPastille: 'var(--projete-pastille)',
        pSurPastille: 'var(--projete-sur-pastille)',
        pCarte: 'var(--projete-carte)',
        pSurCarte: 'var(--projete-sur-carte)',
        pBordCarte: 'var(--projete-bord-carte)',
        pBarre: 'var(--projete-barre)',
        pPiste: 'var(--projete-piste)',
        pVoile: 'var(--projete-voile)',
        pVoileTrait: 'var(--projete-voile-trait)',
      },
      fontFamily: {
        titre: 'var(--police-titre)',
        texte: 'var(--police-texte)',
      },
      borderRadius: {
        pilule: 'var(--rayon-pilule)',
        carte: 'var(--rayon-carte)',
        champ: 'var(--rayon-champ)',
      },
    },
  },
  plugins: [],
} satisfies Config
