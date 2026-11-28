# À Deux Pas — La solidarité près de chez toi

Application web progressive (PWA) gratuite, sans publicité ni inscription, pour trouver en quelques
secondes les besoins matériels des personnes sans domicile autour de soi, et apporter une aide :
repas, eau, vêtements, chaussures, couvertures, produits d'hygiène.

- Carte collaborative (OpenStreetMap) avec **zones approximatives uniquement** : aucune position
  exacte n'est jamais transmise, stockée ni publiée.
- Signalement en moins de 30 secondes (seuls la zone et le type de besoin sont obligatoires).
- Besoins indépendants, statuts (actif, aide prévue, aide apportée, expiré), expirations automatiques.
- Aide spontanée ou intention d'aider avec confirmation, gérées par **jeton anonyme** (pas de compte).
- Espace associations (vérification manuelle, badge), espace d'administration (double authentification).
- Notifications Web Push facultatives par zone et rayon, six langues (dont l'arabe en RTL).

## Démarrage rapide (développement local, sans compte externe)

Prérequis : Node.js ≥ 20, PostgreSQL 16 (binaire local, sans Docker).

```bash
cd a-deux-pas
npm ci
bash scripts/local-db.sh --reset --demo   # base locale + migrations + données de démonstration
node dev/gateway.ts &                     # passerelle locale (RPC + fonction Edge réelle)
cp .env.example .env.local                # puis ajuster :
#   VITE_SUPABASE_URL=http://127.0.0.1:54321
#   VITE_SUPABASE_ANON_KEY=dev-anon-key
#   VITE_TURNSTILE_SITE_KEY=dev-bypass
npm run dev                               # http://localhost:5173
```

La passerelle `dev/gateway.ts` reproduit uniquement ce dont l'application publique a besoin
(RPC publiques et fonction Edge `api`). L'espace associations et l'administration nécessitent
Supabase Auth : utilisez un projet Supabase de développement (`supabase start` avec Docker,
ou un projet distant).

## Tests

| Commande | Contenu | Résultat actuel |
| --- | --- | --- |
| `npm test` | Unitaires : modération, géographie, photos (EXIF), sécurité HTTP, notifications, traductions, CSP, composants | 59 tests |
| `npm run test:db` | Intégration PostgreSQL : logique métier, RLS et droits, confidentialité, administration (MFA, rôles), journal inaltérable, API Edge réelle (Turnstile, CORS, limitation, SSRF, chiffrement Web Push), parité de modération client/serveur | 100 tests |
| `npm run test:e2e` | Chromium (Playwright) : parcours citoyen complet, retrait sans compte, langues et RTL, urgences, clavier, audit axe-core WCAG 2.2 AA | 11 tests |
| `npm run typecheck` | TypeScript strict (application, fonctions Deno, Service Worker, tests) | — |

Les tests base et bout en bout démarrent une base PostgreSQL locale (`scripts/local-db.sh`),
sans aucun appel réseau externe (tuiles et géocodage simulés).

## Architecture

```
a-deux-pas/
├── src/                      Frontend React + TypeScript strict + Vite + Tailwind
│   ├── pages/                Accueil (carte), signalement, détail, mes actions, statistiques,
│   │                         urgences, paramètres, associations, administration, pages légales
│   ├── components/           Carte Leaflet, dialogues accessibles, Turnstile…
│   ├── i18n/locales/         fr, en, ar, es, uk, ro (clés vérifiées par TypeScript et les tests)
│   ├── lib/                  API, géocodage, photos, notifications, stockage local
│   └── sw.ts                 Service Worker (hors ligne + Web Push)
├── supabase/
│   ├── migrations/           Schéma, règles de modération, logique métier, API, stockage, pg_cron
│   ├── functions/api         Fonction Edge des écritures anonymes (Deno)
│   ├── functions/cron        Notifications, effacement des photos, maintenance
│   ├── functions/_shared     Code partagé navigateur / serveur / tests (TypeScript standard)
│   ├── seed/demo.sql         Données de démonstration (refusées en production)
│   └── sql/                  Scripts ponctuels (planification, premier administrateur)
├── dev/gateway.ts            Passerelle locale de développement et de test
├── tests/                    unit / db / e2e
└── docs/                     Déploiement, services, coûts, sécurité, RGPD
```

Principes : toutes les tables sont dans un schéma privé `app` jamais exposé ; le public n'accède
qu'à des fonctions RPC explicitement autorisées ; les écritures anonymes passent par la fonction
Edge (Turnstile, limitation de débit par empreinte d'IP tournante, nettoyage des photos) ; la base
revalide tout. Détails : [docs/SECURITE.md](docs/SECURITE.md).

## Documentation

- [Guide de déploiement pas à pas](docs/DEPLOIEMENT.md)
- [Services gratuits nécessaires et leurs limites](docs/SERVICES.md)
- [Estimation des coûts selon le trafic](docs/COUTS.md)
- [Sécurité et checklist avant lancement](docs/SECURITE.md)
- [Protection des données (RGPD) et points à valider juridiquement](docs/RGPD.md)

## À savoir

- **Logo** : le logo officiel fourni est conservé tel quel dans `brand/logo-officiel-source.png`.
  L'application utilise une version vectorielle plate redessinée d'après lui (`brand/logo-mark.svg`,
  `brand/logo-complet.svg`) : nette à toutes les tailles, sans halo ni effet 3D, conformément à la
  charte. Après modification : `cp brand/logo-mark.svg public/ && node scripts/gen-icons.mjs`.
- **Interface d'administration en français** uniquement (outil interne) ; l'application publique
  est disponible dans les six langues.
- **Licence** : à choisir (`UNLICENSED` pour l'instant). Une licence libre comme l'AGPL-3.0 est adaptée à un service public ouvert.
