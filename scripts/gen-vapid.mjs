// Génère une paire de clés VAPID pour les notifications Web Push.
// La clé PUBLIQUE va dans VITE_VAPID_PUBLIC_KEY (frontend) ET VAPID_PUBLIC_KEY (Supabase).
// La clé PRIVÉE va UNIQUEMENT dans les secrets Supabase (VAPID_PRIVATE_KEY).
import webpush from "web-push";
const k = webpush.generateVAPIDKeys();
console.log("VAPID_PUBLIC_KEY=" + k.publicKey);
console.log("VAPID_PRIVATE_KEY=" + k.privateKey);
