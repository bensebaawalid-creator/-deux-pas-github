# Sécurité

## Principes de conception

| Menace | Mesure | Vérifiée par |
| --- | --- | --- |
| Localiser une personne vulnérable | Position arrondie **sur l'appareil** puis à nouveau en base (maille ≈ 500 m avec accord, ≈ 1,5 km sans) ; aucune colonne de position exacte ; photos jamais publiques ; généralisation à ~10 km après 30 jours | `tests/db/core.test.ts`, `security.test.ts`, e2e « la position exacte ne quitte pas l'appareil » |
| Lecture directe des données | Tables dans le schéma privé `app`, non exposé ; RLS activée sans politique ; aucune table dans `public` | `security.test.ts` (« aucune table n'est lisible ») |
| Abus des fonctions | `EXECUTE` révoqué par défaut ; seules 5 RPC de lecture publiques accordées à `anon` ; `SECURITY DEFINER` avec `search_path` figé | `security.test.ts` (liste exacte des RPC, `search_path`) |
| Robots, spam | Cloudflare Turnstile (vérifié côté serveur), pot de miel, limitation de débit horaire et quotidienne par empreinte d'IP | `api-handler.test.ts` |
| Doublons | Fusion automatique d'un besoin identique dans la même zone (reconfirmation) | `core.test.ts` |
| Données personnelles dans les textes | Règles communes client/serveur : coordonnées refusées ; noms, adresses, santé, propos inappropriés → **validation humaine** avant publication | `moderation-parity.test.ts` |
| Photos identifiantes / métadonnées | Réencodage sur l'appareil (EXIF/GPS supprimés), détection de visage locale si le navigateur la propose, contrôle de signature et nettoyage EXIF/XMP/IPTC côté serveur, 2 Mo max, bucket privé, validation humaine, URL signées 5 min | `shared.test.ts`, `api-handler.test.ts`, `security.test.ts` |
| Injection SQL | Requêtes paramétrées uniquement ; liste blanche des fonctions appelées par la fonction Edge ; identifiants validés (UUID, jetons) | `api-handler.test.ts` |
| XSS | Rendu React (échappement), aucun `dangerouslySetInnerHTML` ; marqueurs de carte construits à partir d'icônes internes échappées ; CSP stricte sans script en ligne | `headers.test.ts` |
| CSRF / usage tiers de l'API | Écritures acceptées uniquement depuis les origines autorisées (`ALLOWED_ORIGINS`) + Turnstile | `api-handler.test.ts` |
| SSRF via les notifications | Envois uniquement vers les services push connus en HTTPS, sans port ni identifiants | `shared.test.ts`, `api-handler.test.ts` |
| Usurpation de l'administration | Supabase Auth + **TOTP obligatoire (aal2)** vérifié en base à chaque appel ; rôles séparés modérateur/administrateur ; on ne peut pas modifier son propre rôle | `security.test.ts` |
| Effacement des traces | Journal des actions administratives **inaltérable** (déclencheur), conservé 1 an ; accès aux téléphones journalisés | `security.test.ts` |
| Secrets | Aucun secret dans le frontend (seules la clé publique Supabase, la clé de site Turnstile et la clé publique VAPID) ; secrets serveur dans Supabase uniquement | revue de code |
| Traçage des utilisateurs | Aucun traceur, aucune mesure d'audience ; géolocalisation ponctuelle à la demande (jamais `watchPosition`) ; empreinte d'IP tournante quotidienne effacée sous 48 h | revue de code |

## Checklist avant lancement

**Configuration**

- [ ] Projet Supabase en **région UE** ; accord de traitement (DPA) Supabase accepté.
- [ ] Seul le schéma `public` est exposé par l'API de données.
- [ ] *Security Advisor* Supabase sans alerte critique.
- [ ] Confirmation d'e-mail activée, mot de passe ≥ 12 caractères, TOTP activé, SMTP configuré.
- [ ] Tous les secrets serveur définis (`TURNSTILE_SECRET_KEY`, `IP_HASH_SECRET`, `CRON_SECRET` ≥ 32 caractères aléatoires, VAPID).
- [ ] `ALLOWED_ORIGINS` limité au(x) domaine(s) de production.
- [ ] `VITE_TURNSTILE_SITE_KEY` = vraie clé (jamais `dev-bypass` ni la clé de test) et `VITE_APP_ENV=production`.
- [ ] `app.settings.environment` = `production` ; aucune donnée de démonstration en base (`select count(*) from app.reports where is_demo`).
- [ ] Tâches planifiées actives (`select * from cron.job`) et exécutions réussies.
- [ ] Premier administrateur créé, TOTP enrôlé ; idéalement Cloudflare Access devant le chemin d'administration.
- [ ] Fournisseur de tuiles adapté au trafic attendu (voir SERVICES.md).

**Vérifications**

- [ ] `npm run typecheck && npm test && npm run test:db && npm run test:e2e` : tout est vert.
- [ ] `npm audit --omit=dev` : aucune vulnérabilité de production (au 28/11/2026, il reste 3 alertes « modérées » dans l'outillage de construction de la PWA uniquement, non livrées aux utilisateurs).
- [ ] En-têtes HTTP en production (CSP, HSTS, X-Frame-Options) vérifiés.
- [ ] Test manuel sur iPhone (Safari), Android (Chrome), ordinateur (Firefox, Chrome) et lecteur d'écran (VoiceOver ou NVDA).
- [ ] Procédure de retrait testée de bout en bout ; délai de traitement des signalements en attente défini.

**Organisation**

- [ ] Au moins deux modérateurs avec astreinte définie (les contenus à risque restent masqués tant qu'ils ne sont pas validés).
- [ ] Charte de modération écrite (que publier, que refuser, comment traiter une demande de retrait).
- [ ] Mentions légales et politique de confidentialité complétées (balises « À COMPLÉTER »).
- [ ] AIPD réalisée (voir RGPD.md).

## Risques résiduels

1. **Détection automatique imparfaite** : les règles de modération ne détectent pas tout (fautes
   d'orthographe volontaires, langues moins couvertes comme l'ukrainien ou l'arabe). Atténuation :
   champ de commentaire facultatif et court (280 caractères), bouton de signalement d'abus avec
   masquage immédiat, modération humaine.
2. **Repérage par recoupement** : dans une zone peu peuplée, même une maille de 1,5 km peut suffire
   à reconnaître une personne connue localement. Atténuation : maille réglable par l'administrateur,
   badge « Alerte à vérifier », demande de retrait en un geste.
3. **Mauvaise foi** : de faux signalements restent possibles (Turnstile et limitation de débit
   les freinent). Atténuation : expiration courte, signalement « obsolète », vérification associative.
4. **Détection de visage** : l'API `FaceDetector` n'existe que sur certains navigateurs ; elle ne sert
   qu'à prévenir l'utilisateur. La validation humaine de chaque photo reste le contrôle de référence.
5. **Disponibilité des services gratuits** (tuiles OSM, mise en pause Supabase, quotas) : surveiller
   l'onglet *Quotas et coûts* et prévoir un fournisseur de tuiles avant une forte audience.
6. **Comptes associatifs compromis** : un compte vérifié peut consulter des téléphones consentis
   (accès journalisés et limités en débit). Atténuation : vérification manuelle, suspension immédiate,
   revue périodique du journal.
