/// <reference lib="webworker" />
// Service Worker : application disponible hors ligne (coquille précachée) et
// réception des notifications Web Push. Les tuiles de carte ne sont PAS mises en
// cache par le Service Worker : le cache HTTP du navigateur respecte les en-têtes
// des serveurs de tuiles, comme l'exige la politique d'usage d'OpenStreetMap.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { ExpirationPlugin } from "workbox-expiration";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/functions\//, /^\/rest\//, /^\/auth\//, /^\/storage\//],
  }),
);

// Polices auto-hébergées : mises en cache à la première utilisation seulement
// (seuls les jeux de caractères réellement affichés sont téléchargés).
registerRoute(
  ({ url, request }) => url.origin === self.location.origin && request.destination === "font",
  new CacheFirst({ cacheName: "adp-fonts", plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 365 * 24 * 3600 })] }),
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

self.addEventListener("push", (event) => {
  let data: PushPayload = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "À Deux Pas", {
      body: data.body ?? "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-72.png",
      tag: data.tag || "adp",
      data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data as { url?: string } | null)?.url ?? "/";
  const target = new URL(path, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of clients) {
        if ("focus" in c) {
          await c.navigate(target.href);
          return c.focus();
        }
      }
      return self.clients.openWindow(target.href);
    })(),
  );
});
