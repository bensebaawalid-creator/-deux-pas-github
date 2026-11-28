# Estimation des coûts selon le trafic

**Ce sont des ordres de grandeur**, établis le 28/11/2026, à revérifier sur les pages tarifaires des
prestataires. Aucun de ces coûts n'est engagé : chaque passage à une offre payante doit être validé
par vous. L'application ne contient aucun service payant obligatoire.

## Hypothèses de consommation

| Élément | Valeur |
| --- | --- |
| Premier chargement de l'application (JS + CSS + polices latines, compressé) | ≈ 250–300 Ko (mesuré sur le build), puis servi par le Service Worker |
| Liste des besoins d'une zone (300 besoins maximum) | ≈ 0,6 Ko par besoin non compressé, soit quelques dizaines de Ko compressés au maximum (estimation) |
| Tuiles de carte par consultation | ≈ 20 à 40 images de 10–30 Ko |
| Signalement (base) | ≈ 2 Ko par signalement et par besoin |
| Photo de repère | ≤ 2 Mo (en pratique 150–400 Ko après réencodage), effacée 7 jours après expiration |

## Niveaux de trafic

| Niveau | Utilisation mensuelle indicative | Supabase | Cloudflare (Pages, Turnstile) | Tuiles | Total estimé |
| --- | --- | --- | --- | --- | --- |
| **1. Lancement / pilote** | ≤ 2 000 visiteurs, ≤ 1 000 signalements | Gratuit | Gratuit | OSM public (usage modéré) | **0 €** |
| **2. Plusieurs villes** | ≤ 20 000 visiteurs, ≤ 10 000 signalements | Gratuit (base < 100 Mo, sortie < 5 Go) | Gratuit | **Changer de fournisseur** : offre gratuite non commerciale d'un fournisseur OSM ou auto-hébergement | **0 €** (selon le fournisseur de tuiles) |
| **3. National** | ≈ 100 000 visiteurs, ≈ 50 000 signalements | Probablement **offre Pro** (sortie > 5 Go, pas de mise en pause, sauvegardes) : de l'ordre de 25 $/mois | Gratuit | Offre payante d'entrée de gamme ou auto-hébergement : 0 à ~50 €/mois | **≈ 25 à 80 €/mois** |
| **4. Très forte audience** | ≥ 1 000 000 visiteurs | Pro + instance de calcul plus puissante + trafic sortant supplémentaire : ≈ 50 à 250 $/mois | Gratuit (au-delà, Workers payants non nécessaires) | Auto-hébergement fortement recommandé (≈ 0–20 €/mois de stockage) ou offre professionnelle | **≈ 60 à 300 €/mois** |

## Leviers d'économie déjà en place

- Positions arrondies côté client : les recherches de zones voisines réutilisent les mêmes paramètres.
- Pages secondaires, langues, espace associations et administration chargés à la demande.
- Polices auto-hébergées mises en cache à la première utilisation uniquement.
- Photos réencodées et réduites (1280 px) sur l'appareil avant envoi, puis effacées automatiquement.
- Données minimisées et purgées (commentaires, photos, téléphones, empreintes) : la base reste petite.

## Suivi

L'onglet **Administration → Quotas et coûts** compare l'usage mesuré (taille de la base, stockage,
appels à la fonction API, notifications) aux plafonds gratuits configurés et renvoie vers les
tableaux de bord de facturation Supabase et Cloudflare, seuls à connaître les coûts réels.
