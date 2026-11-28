// Mentions légales — MODÈLE À COMPLÉTER avant la mise en production.
import { useTranslation } from "react-i18next";
import { config } from "../../lib/config.ts";
import { LegalLayout, Todo } from "./LegalLayout.tsx";

export default function LegalNoticePage() {
  const { t } = useTranslation();
  return (
    <LegalLayout title={t("nav.legal")}>
      <h2>Éditeur</h2>
      <p>
        {config.publisherName || <Todo>nom de l'association ou de la personne éditrice</Todo>}, <Todo>forme juridique, adresse du siège, numéro RNA/SIREN</Todo>.
      </p>
      <p>Directeur ou directrice de la publication : <Todo>nom</Todo>.</p>
      <p>Contact : {config.contactEmail || <Todo>adresse e-mail de contact</Todo>}.</p>
      <h2>Hébergement</h2>
      <ul>
        <li>Application : Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, États-Unis (Cloudflare Pages).</li>
        <li>Base de données et fichiers : Supabase, Inc. — région d'hébergement : <Todo>région UE choisie, ex. Francfort (eu-central-1) ou Paris (eu-west-3)</Todo>.</li>
      </ul>
      <h2>Cartographie</h2>
      <p>Fonds de carte © les contributeurs OpenStreetMap (licence ODbL). Recherche de communes : Géoplateforme de l'IGN.</p>
      <h2>Gratuité</h2>
      <p>À Deux Pas est un service entièrement gratuit, sans publicité, sans commission et sans collecte de dons. Aucune donnée n'est vendue.</p>
      <h2>Responsabilité</h2>
      <p>
        Les signalements sont publiés par les utilisateurs. À Deux Pas ne remplace en aucun cas les services de secours : en cas
        d'urgence, appelez le 115, le 15, le 112 ou le 114.
      </p>
    </LegalLayout>
  );
}
