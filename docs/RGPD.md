# Protection des données (RGPD)

Ce document décrit ce que fait réellement l'application. **Il ne remplace pas un avis juridique** :
les points marqués ⚖️ doivent être validés par un juriste ou un DPO avant la mise en production.

## Inventaire des données

| Donnée | Personnes concernées | Collecte | Accès | Durée |
| --- | --- | --- | --- | --- |
| Zone approximative (centre de maille 500 m / 1,5 km), commune | Bénéficiaire (indirectement) | Signalement | Public | Durée du besoin, puis généralisée à ~10 km après 30 jours |
| Types de besoins, nombre estimé de personnes | Bénéficiaire | Signalement | Public | Idem (agrégats conservés pour les statistiques) |
| Commentaire public (≤ 280 caractères, filtré) | Bénéficiaire, auteur | Signalement (facultatif) | Public après filtrage / validation | Effacé 7 jours après expiration |
| Photo d'un repère public | — (aucune personne autorisée) | Signalement (facultatif) | Modération ; associations vérifiées après validation | Effacée 7 jours après expiration ou au refus |
| Téléphone | Titulaire consentant | Signalement (facultatif, case d'accord obligatoire) | Associations vérifiées (accès journalisé), administrateurs | Effacé dès qu'aucun besoin du signalement n'est actif |
| Empreinte d'IP (HMAC quotidien) | Utilisateur | Toute écriture | Système (anti-abus) | 48 h |
| Empreinte de jeton anonyme | Utilisateur | Signalement, aide | Système | 30 jours (le jeton reste sur l'appareil) |
| Abonnement push (adresse technique, zone ~1 km, rayon, langue) | Utilisateur | Activation volontaire | Système | Jusqu'à désactivation ou 180 jours d'inactivité |
| Compte association (e-mail, mot de passe haché, nom, RNA/SIREN, site) | Représentant | Inscription | Administrateurs | Durée du compte ⚖️ (à définir : suppression à la demande, purge des comptes inactifs) |
| Journal d'administration | Équipe, associations | Actions | Administrateurs | 1 an |

Aucune donnée n'est vendue ni utilisée à des fins publicitaires. Aucun cookie ni traceur de mesure
d'audience. Le stockage local du navigateur ne contient que des préférences et les jetons de
l'utilisateur (strictement nécessaires au service : pas de bandeau de consentement requis ⚖️).

## Points nécessitant une validation juridique ⚖️

1. **Responsable du traitement** : identité de l'éditeur (association ?), coordonnées, DPO éventuel.
2. **Base légale** : intérêt légitime (art. 6.1.f) ou mission d'intérêt public (6.1.e) pour les
   signalements ; consentement pour le téléphone et les notifications. À arbitrer, avec mise en balance
   des intérêts documentée pour les signalements effectués **sans l'accord** de la personne.
3. **Information des personnes signalées (art. 14)** : impossible individuellement par construction
   (anonymat) ; l'exception de l'art. 14.5.b est à confirmer, avec information générale publique
   (politique de confidentialité, affichage éventuel auprès des partenaires associatifs).
4. **Données sensibles (art. 9)** : interdites dans les textes et filtrées ; l'état de « sans-abri »
   n'est pas une catégorie de l'art. 9, mais la vulnérabilité des personnes impose un haut niveau de
   protection — à confirmer.
5. **Analyse d'impact (AIPD, art. 35)** : **très probablement obligatoire**. Plusieurs critères des
   lignes directrices européennes sont réunis : personnes vulnérables, données de localisation,
   collecte sans la connaissance des personnes concernées (alertes sans accord), usage innovant.
   Une AIPD doit être menée avant l'ouverture (l'outil PIA de la CNIL est gratuit).
6. **Sous-traitants et transferts** : Supabase (entreprise américaine, hébergement en UE : DPA et
   garanties de transfert à vérifier) ; Cloudflare (CDN mondial, Turnstile) ; fournisseur de tuiles ;
   IGN ; services push des navigateurs. Mettre à jour le registre des traitements.
7. **Mineurs** : un bénéficiaire mineur peut être signalé. Prévoir une consigne de modération
   (orientation vers le 119 / 115) et l'indiquer dans la charte.
8. **Durées de conservation** : celles ci-dessus sont proposées et paramétrables ; à valider.
9. **Droits des personnes** : procédure de retrait sans compte en place ; définir le délai de réponse
   aux demandes par e-mail et la personne responsable.

## Protection dès la conception (déjà en place)

- Minimisation : seuls la zone et le type de besoin sont obligatoires ; aucun nom.
- Pseudonymisation : jetons et IP stockés sous forme d'empreintes ; IP jamais stockée en clair.
- Limitation de la conservation : purges automatiques toutes les 10 minutes (`app.run_maintenance`).
- Confidentialité : schéma privé, droits explicites, MFA, journalisation, photos privées.
- Exactitude : expiration automatique, reconfirmation, signalement « obsolète ».
- Exercice des droits : retrait immédiat par l'auteur (jeton) ou par la personne concernée (masquage immédiat).
