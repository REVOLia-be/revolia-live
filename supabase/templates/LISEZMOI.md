# Emails de connexion des formateurs

Ces deux emails sont envoyés par Supabase Auth, pas par nos fonctions. Les fichiers d'ici sont la référence ; ils se collent à la main dans le tableau de bord. (Les emails de suivi.revolia.be sont à part : fonctions `suivi-acces` et `suivi-emails`.)

| Fichier | Modèle Supabase | Sujet |
|---|---|---|
| `confirmation-inscription.html` | Confirm sign up (première connexion) | Bienvenue sur REVOLia Live |
| `lien-magique.html` | Magic link or OTP (connexions suivantes) | Ton lien de connexion à REVOLia Live |

Ordre de mise en ligne :

1. **Publier le site d'abord** : le bouton mène à `/formateur/entrer`, qui doit exister.
2. **SMTP** (Authentication → Emails → SMTP Settings) : hôte `smtp.resend.com`, port `465`, utilisateur `resend`, mot de passe = une clé API Resend réservée à cet usage, expéditeur `quiz@revolia.be`, nom `REVOLia`. Sans SMTP, Supabase n'écrit qu'à l'équipe du projet et le plan gratuit ne laisse pas modifier les modèles.
3. **Modèles** (Authentication → Emails → Templates) : coller chaque fichier en entier, avec son sujet.
4. Dans Resend, laisser le suivi des clics désactivé pour `revolia.be` : il réécrit les liens et les casse.

Pourquoi un lien vers notre site plutôt que `{{ .ConfirmationURL }}` : l'adresse affichée est celle de REVOLia, et le lien n'est consommé qu'au clic sur « Entrer dans mon espace ». Les antivirus de messagerie qui visitent les liens ne le grillent donc pas.

Test : `node --experimental-strip-types scripts/test-emails-connexion.mjs`.
