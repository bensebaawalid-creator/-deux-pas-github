# Guide de déploiement pas à pas

Durée estimée : 1 h 30. Coût : 0 € (offres gratuites). Aucune étape ne nécessite de carte bancaire,
sauf mention contraire de la part du prestataire au moment de l'inscription.

Vous aurez besoin de :

- un compte **Supabase** (base de données, authentification, stockage, fonctions) ;
- un compte **Cloudflare** (hébergement Pages + Turnstile anti-robot) ;
- ce dépôt GitHub ;
- sur votre ordinateur : Node.js 20 ou plus récent et `openssl` (pour générer des secrets).

> Recommandation : placez À Deux Pas dans **son propre dépôt GitHub**. Il cohabite aujourd'hui avec
> le site LTPACK dans `a-deux-pas/` ; le site LTPACK refuse de servir ce dossier (`_redirects`).

---

## 1. Créer le projet Supabase

1. Sur supabase.com → *New project*.
2. **Région : Union européenne** (Frankfurt `eu-central-1` ou Paris `eu-west-3`) — important pour le RGPD.
3. Choisissez un mot de passe de base de données long et conservez-le dans un gestionnaire de mots de passe.
4. Notez la **référence du projet** (`https://<REF>.supabase.co`).

## 2. Appliquer le schéma de base de données

```bash
cd a-deux-pas
npm ci
npx supabase login
npx supabase link --project-ref <REF>
npx supabase db push        # applique supabase/migrations/*
```

Vérifiez ensuite dans le tableau de bord :

- *Database → Extensions* : `pg_cron` et `pgcrypto` sont activées (la migration les active ; sinon activez-les puis relancez `db push`).
- *Project Settings → Data API* : seul le schéma **`public`** est exposé (ne jamais ajouter `app`).
- *Advisors → Security Advisor* : aucune alerte critique.

⚠️ Ne chargez **jamais** `supabase/seed/demo.sql` en production : le script le refuse de toute façon
tant que `app.settings.environment` vaut `production`.

## 3. Configurer l'authentification (associations et équipe)

*Authentication* :

- *Sign In / Providers → Email* : activé, **Confirm email** activé.
- *Policies / Password* : longueur minimale **12**, exiger minuscules, majuscules et chiffres.
- *Multi-Factor* : **TOTP activé** (obligatoire pour l'administration).
- *URL Configuration* : *Site URL* = `https://votre-domaine.fr` ; *Redirect URLs* : `https://votre-domaine.fr/association`.
- *Emails / SMTP* : le service d'e-mail intégré de Supabase est très limité. Avant l'ouverture aux
  associations, configurez un SMTP (plusieurs fournisseurs proposent une offre gratuite limitée).

## 4. Créer le widget Cloudflare Turnstile

Cloudflare → *Turnstile* → *Add widget* :

- *Hostnames* : `votre-domaine.fr` (et `<projet>.pages.dev` pour les préversions) ;
- *Widget mode* : **Managed** ;
- notez la **Site Key** (publique) et la **Secret Key** (secrète).

## 5. Générer les secrets et les clés

```bash
npm run vapid                 # paire de clés Web Push
openssl rand -hex 32          # IP_HASH_SECRET
openssl rand -hex 32          # CRON_SECRET
```

Enregistrez-les dans Supabase (jamais dans le dépôt, jamais dans Cloudflare Pages) :

```bash
npx supabase secrets set \
  TURNSTILE_SECRET_KEY='<secret Turnstile>' \
  IP_HASH_SECRET='<32 octets hex>' \
  CRON_SECRET='<32 octets hex>' \
  ALLOWED_ORIGINS='https://votre-domaine.fr' \
  VAPID_PUBLIC_KEY='<clé publique>' \
  VAPID_PRIVATE_KEY='<clé privée>' \
  VAPID_SUBJECT='mailto:contact@votre-domaine.fr'
```

`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` et `SUPABASE_DB_URL` sont fournis automatiquement aux fonctions.

## 6. Déployer les fonctions Edge et planifier les tâches

```bash
npx supabase functions deploy api --no-verify-jwt
npx supabase functions deploy cron --no-verify-jwt
```

(`--no-verify-jwt` est voulu : `api` vérifie Turnstile et l'origine, `cron` exige `CRON_SECRET`.)

Puis, dans *SQL Editor*, exécutez `supabase/sql/schedule-edge-cron.sql` après avoir remplacé
`<VOTRE-PROJET>` et la valeur de `CRON_SECRET`. La maintenance en base (`adp-maintenance`, toutes les
10 minutes) est déjà planifiée par la migration.

Vérification : `select * from cron.job_run_details order by start_time desc limit 5;`

## 7. Déployer le site sur Cloudflare Pages

Cloudflare → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* :

| Réglage | Valeur |
| --- | --- |
| Production branch | votre branche principale |
| Framework preset | None |
| Root directory | `a-deux-pas` |
| Build command | `npm ci && npm run build` |
| Build output directory | `dist` |

Variables d'environnement (toutes publiques, *Production* et *Preview*) :

| Variable | Valeur |
| --- | --- |
| `NODE_VERSION` | `22` |
| `VITE_APP_ENV` | `production` |
| `VITE_SUPABASE_URL` | `https://<REF>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | clé **publishable** (ou *anon*) du projet |
| `VITE_TURNSTILE_SITE_KEY` | Site Key Turnstile |
| `VITE_VAPID_PUBLIC_KEY` | clé publique VAPID |
| `VITE_TILE_URL` / `VITE_TILE_ATTRIBUTION` | fournisseur de tuiles retenu (voir [SERVICES.md](SERVICES.md)) |
| `VITE_ADMIN_PATH` | chemin de l'administration, ex. `/equipe` |
| `VITE_PUBLISHER_NAME` / `VITE_CONTACT_EMAIL` | éditeur et contact (mentions légales) |

La construction génère `dist/_headers` (CSP stricte calculée à partir de ces variables, HSTS, etc.)
et `dist/_redirects` (routage de l'application).

## 8. Domaine personnalisé

1. Pages → *Custom domains* → ajoutez `votre-domaine.fr`.
2. Mettez à jour `ALLOWED_ORIGINS` (étape 5), le *Site URL* Supabase (étape 3) et les *Hostnames* Turnstile (étape 4).

## 9. Premier administrateur

1. Ouvrez `https://votre-domaine.fr/association` → *Créer un compte*, confirmez l'e-mail.
2. Exécutez `supabase/sql/bootstrap-admin.sql` (avec l'adresse e-mail) dans *SQL Editor*.
3. Ouvrez `https://votre-domaine.fr/equipe` : connexion, puis enrôlement **obligatoire** d'une application TOTP.
4. Ajoutez les modérateurs depuis l'onglet *Équipe* (chacun active sa double authentification).

Protection supplémentaire recommandée (gratuite jusqu'à 50 utilisateurs) : **Cloudflare Zero Trust
Access** sur `votre-domaine.fr/equipe*`, pour qu'aucune personne extérieure ne puisse même afficher
la page de connexion.

## 10. Vérifications après mise en ligne

- [ ] Signaler un besoin de test → visible sur la carte, zone approximative uniquement.
- [ ] Déclarer une aide, la confirmer dans *Mes actions*, puis retirer le signalement.
- [ ] Un commentaire avec un numéro de téléphone est refusé ; un nom part en modération.
- [ ] Notifications : activer sur Android/Chrome, recevoir une alerte, désactiver.
- [ ] Administration : refusée sans TOTP ; journal des actions alimenté.
- [ ] `https://securityheaders.com` et l'onglet *Réseau* : en-têtes présents, aucune requête vers un traceur.
- [ ] Remettre la base au propre : supprimer les signalements de test depuis l'administration.

## Environnement de démonstration (séparé)

Créez un **second projet Supabase** (et un second projet Pages) :

```sql
update app.settings set value = '"demo"' where key = 'environment';
-- puis exécuter supabase/seed/demo.sql
```

Les données de démonstration affichent un badge « Démonstration » et sont exclues des statistiques.

## Mises à jour

- Schéma : ajoutez une migration dans `supabase/migrations/` puis `npx supabase db push`.
- Règles de modération : modifiez `supabase/functions/_shared/moderation-rules.ts`, lancez
  `node scripts/gen-moderation-sql.mjs`, puis créez une **nouvelle** migration contenant le fichier généré.
- Fonctions : `npx supabase functions deploy api` (et `cron`).
- Frontend : chaque push sur la branche de production redéploie Cloudflare Pages.
- Avant chaque mise en production : `npm run typecheck && npm test && npm run test:db && npm run test:e2e`.
