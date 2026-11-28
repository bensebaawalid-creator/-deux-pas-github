// Politique de confidentialité — reflète le fonctionnement réel de l'application.
// Les mentions marquées « À COMPLÉTER » et la base légale doivent être validées
// juridiquement avant la mise en production (voir docs/RGPD.md).
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { config } from "../../lib/config.ts";
import { LegalLayout, Todo } from "./LegalLayout.tsx";

export default function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <LegalLayout title={t("nav.privacy")}>
      <p>
        À Deux Pas est conçu pour collecter le moins de données possible. L'utilisation de la carte et le signalement d'un
        besoin ne nécessitent aucun compte, aucun nom et aucune adresse e-mail.
      </p>

      <h2>Responsable du traitement</h2>
      <p>{config.publisherName || <Todo>identité et coordonnées du responsable du traitement</Todo>} — contact : {config.contactEmail || <Todo>e-mail</Todo>}.</p>

      <h2>Données traitées</h2>
      <ul>
        <li><strong>Signalements</strong> : zone approximative (arrondie sur l'appareil avant envoi, environ 500 m avec l'accord de la personne, 1,5 km sans accord), types de besoins, nombre estimé de personnes, commentaire public facultatif. La position exacte n'est jamais transmise ni enregistrée.</li>
        <li><strong>Téléphone facultatif</strong> : uniquement avec l'accord de son titulaire ; jamais public ; visible des seules associations vérifiées (consultations journalisées) ; supprimé dès l'expiration des besoins.</li>
        <li><strong>Photo facultative</strong> d'un repère public : métadonnées (dont la position GPS) supprimées sur l'appareil puis à nouveau sur le serveur ; jamais publique ; visible de la modération et, après validation, des associations vérifiées.</li>
        <li><strong>Aides déclarées</strong> : besoin concerné et quantité, sans identité.</li>
        <li><strong>Jetons anonymes</strong> : permettent de gérer ses actions sans compte ; conservés sur votre appareil, seule leur empreinte est stockée sur le serveur.</li>
        <li><strong>Anti-abus</strong> : une empreinte de l'adresse IP, recalculée chaque jour avec une clé secrète (l'adresse IP elle-même n'est pas enregistrée), effacée sous 48 heures ; vérification anti-robot Cloudflare Turnstile.</li>
        <li><strong>Notifications</strong> (facultatives) : adresse technique d'abonnement fournie par votre navigateur, centre de zone arrondi (~1 km), rayon et langue. Votre position n'est jamais suivie.</li>
        <li><strong>Comptes associatifs et équipe</strong> : e-mail, mot de passe (géré par Supabase Auth), informations de l'association.</li>
      </ul>

      <h2>Finalités et base légale</h2>
      <p>
        Mise en relation de citoyens et d'associations avec des besoins matériels, modération, prévention des abus.
        Base légale envisagée : <Todo>intérêt légitime et/ou mission d'intérêt général — à valider juridiquement</Todo>.
        Les données relatives à la santé sont exclues : elles sont interdites dans les commentaires et filtrées.
      </p>

      <h2>Durées de conservation</h2>
      <ul>
        <li>Besoin : 12 h (alimentation, eau), 72 h (hygiène, autres), 7 jours (vêtements, chaussures, couvertures), prolongés à chaque reconfirmation.</li>
        <li>Téléphone : supprimé dès qu'aucun besoin du signalement n'est actif.</li>
        <li>Commentaire et photo : supprimés 7 jours après l'expiration.</li>
        <li>Après 30 jours : localisation généralisée (~10 km) et jetons effacés ; seules des données agrégées subsistent pour les statistiques.</li>
        <li>Empreintes anti-abus : 48 heures. Journal d'administration : 1 an. Abonnements aux notifications : supprimés après 180 jours d'inactivité ou sur simple désactivation.</li>
      </ul>

      <h2>Destinataires et sous-traitants</h2>
      <ul>
        <li>Supabase (base de données, authentification, stockage) — <Todo>région UE et accord de traitement (DPA) signé</Todo>.</li>
        <li>Cloudflare (hébergement de l'application, Turnstile).</li>
        <li>OpenStreetMap / fournisseur de tuiles (affichage de la carte : votre navigateur télécharge les images de la zone consultée).</li>
        <li>IGN Géoplateforme (recherche de communes : le texte recherché est envoyé à ce service).</li>
        <li>Services de notification des navigateurs (Google, Mozilla, Apple, Microsoft) si vous activez les notifications ; le contenu est chiffré de bout en bout.</li>
      </ul>
      <p>Aucune donnée n'est vendue. Aucun traceur publicitaire ni outil de mesure d'audience n'est utilisé.</p>

      <h2>Vos droits</h2>
      <p>
        Accès, rectification, effacement, opposition et limitation : contactez {config.contactEmail || <Todo>e-mail</Todo>}. Retrait d'un signalement
        sans compte : voir <Link to="/retrait" className="font-semibold text-forest underline">la procédure de retrait</Link>. Vous pouvez
        introduire une réclamation auprès de la CNIL (cnil.fr).
      </p>
      <h2>Stockage local</h2>
      <p>
        L'application enregistre sur votre appareil vos préférences (langue, rayon, filtres) et vos jetons anonymes. Ces données ne
        quittent pas votre appareil, sauf les jetons lors d'une action que vous déclenchez. Vous pouvez les effacer dans les paramètres.
      </p>
    </LegalLayout>
  );
}
