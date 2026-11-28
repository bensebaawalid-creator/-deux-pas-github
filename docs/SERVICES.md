# Services nécessaires (offres gratuites) et limites

Vérifié le 28 novembre 2026 à partir des pages officielles ou de sources secondaires récentes (indiquées).
Les offres évoluent : revérifiez avant le lancement. **Aucun service payant n'est requis au démarrage.**

| Service | Rôle | Offre gratuite | Limites et conditions importantes |
| --- | --- | --- | --- |
| **Supabase** (Free) | Base PostgreSQL, authentification, stockage des photos, fonctions Edge, pg_cron | 2 projets actifs ; 500 Mo de base ; 1 Go de fichiers ; 5 Go de trafic sortant ; 50 000 utilisateurs authentifiés actifs/mois | **Mise en pause après 7 jours sans activité** (sans conséquence une fois le service utilisé, mais à surveiller avant le lancement). Quota d'appels aux fonctions Edge : non confirmé, voir la page tarifs. Depuis le 30/10/2026, les nouvelles tables ne sont plus exposées automatiquement à l'API : sans effet ici (aucune table exposée, droits accordés explicitement). |
| **Cloudflare Pages** (Free) | Hébergement de l'application (fichiers statiques, HTTPS, CDN) | 500 constructions/mois ; 20 000 fichiers par site ; bande passante présentée comme illimitée | 1 construction simultanée, 20 min maximum par construction. |
| **Cloudflare Turnstile** (Free) | Anti-robot sans traceur publicitaire | Gratuit, jusqu'à 20 widgets par compte | Le mode *Managed* est annoncé gratuit et sans limite d'usage. |
| **Tuiles OpenStreetMap** (`tile.openstreetmap.org`) | Fond de carte | Gratuit, service bénévole de la Fondation OpenStreetMap | **Pas d'usage intensif sans autorisation** ; attribution obligatoire (présente) ; respect du cache HTTP (le Service Worker de l'application ne met volontairement pas les tuiles en cache) ; *Referer* envoyé (politique `strict-origin-when-cross-origin`). Convient au lancement et aux tests, **pas à un trafic national**. |
| **Géoplateforme IGN – géocodage** (`data.geopf.fr/geocodage`) | Recherche de commune / code postal, commune d'un signalement | Gratuit, service public | 50 requêtes/seconde par adresse IP. Remplace l'ancienne API Adresse (`api-adresse.data.gouv.fr`, désactivée). La saisie est différée (350 ms) et mise en cache. |
| **Nominatim** (alternative, `VITE_GEOCODER=nominatim`) | Géocodage OpenStreetMap | Gratuit | 1 requête/seconde maximum, **autocomplétion interdite** (l'application ne cherche alors qu'à la validation). À éviter en production à fort trafic. |
| **Services Web Push** des navigateurs (Google, Mozilla, Apple, Microsoft) | Acheminement des notifications | Gratuit | Contenu chiffré de bout en bout (VAPID + aes128gcm). Sur iPhone/iPad : iOS 16.4+ et application ajoutée à l'écran d'accueil. |

## Fournisseur de tuiles pour un trafic important

Le fond de carte se configure sans modifier le code (`VITE_TILE_URL`, `VITE_TILE_ATTRIBUTION`,
`VITE_TILE_MAX_ZOOM`, tout serveur de tuiles raster XYZ fondé sur OpenStreetMap). Options à étudier
avant une ouverture large — **toute option payante sera soumise à votre accord** :

1. **Fournisseurs commerciaux de tuiles OSM** avec offre gratuite non commerciale (ex. Stadia Maps,
   MapTiler, Thunderforest) : quotas mensuels variables, clé d'API à restreindre au domaine.
2. **Auto-hébergement** de tuiles OpenStreetMap (ex. fichier PMTiles sur un stockage objet) : coût
   quasi nul, mais travail d'intégration (rendu vectoriel) et de mise à jour.
3. **Serveur de tuiles OSM France** (`tile.openstreetmap.fr`) : service associatif, mêmes précautions
   que le serveur principal.

Dans tous les cas, demandez l'avis de l'équipe OSM concernée si le trafic devient significatif.

## Sources

- Politique d'usage des tuiles OSM : https://operations.osmfoundation.org/policies/tiles/
- Géoplateforme – géocodage : https://www.data.gouv.fr/dataservices/api-geoplateforme-geocodage/ ;
  transfert de l'API Adresse à l'IGN : https://www.data.gouv.fr/posts/lapi-adresse-de-la-base-adresse-nationale-est-transferee-a-lign-10
- Tarifs Supabase : https://supabase.com/pricing ; changement des droits de l'API de données :
  https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
- Limites Cloudflare Pages : https://developers.cloudflare.com/pages/platform/limits
- Offres Turnstile : https://developers.cloudflare.com/turnstile/plans
