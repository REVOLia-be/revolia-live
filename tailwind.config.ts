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
        // Palette de la direction artistique du 12/12/2026 (voir theme.css). Les pastels sont décoratifs.
        encre: 'var(--couleur-encre)',
        surfaceSombre: 'var(--couleur-surface-sombre)',
        brume: 'var(--couleur-brume)',
        gris: 'var(--couleur-gris)',
        filet: 'var(--couleur-filet)',
        grisSombre: 'var(--couleur-gris-sombre)',
        lilas: 'var(--couleur-lilas)',
        ciel: 'var(--couleur-ciel)',
        menthe: 'var(--couleur-menthe)',
        soleil: 'var(--couleur-soleil)',
        corail: 'var(--couleur-corail)',
        // Seul rouge de l'application : une formation annulée (suivi clients). Jamais dans le quiz.
        annulation: 'var(--couleur-annulation)',
        // Sémantique : réussite (bonne réponse révélée) et sélection (choix de la personne) ne se confondent jamais.
        reussite: 'var(--couleur-reussite)',
        surReussite: 'var(--couleur-sur-reussite)',
        selectionDoux: 'var(--couleur-selection-doux)',
        contourChoix: 'var(--couleur-contour-choix)',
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
        pBonne: 'var(--projete-bonne)',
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
