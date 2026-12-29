/* Simple offline cache for the Study Tracker PWA. Bump CACHE on each release. */
const CACHE = "study-tracker-eink-v2";

// Eigene Assets (same-origin) — werden beim Install vorab gecacht.
// supabase-config.js liegt im geteilten Ordner (../shared), damit Launcher
// und App dieselbe Konfiguration nutzen.
const ASSETS = [
  "index.html",
  "styles.css",
  "app.js",
  "eink.js",
  "../shared/supabase-config.js",
  "manifest.webmanifest",
  "icon.svg",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
];

// Fremd-Skripte (CDN), die für den Sync gebraucht werden. Können beim Install
// nicht garantiert vorab geladen werden (z. B. Offline-Erststart), werden aber
// beim ersten erfolgreichen Online-Laden in den Cache übernommen, damit der
// Sync-Client danach auch offline / bei CDN-Ausfall verfügbar ist.
const RUNTIME_CACHE_HOSTS = ["cdn.jsdelivr.net"];

self.addEventListener("install", (e) => {
  // Neue Version sofort übernehmen (automatische Updates, ohne Hinweis).
  // Fremd-Skripte zusätzlich best-effort mitladen (Fehler ignorieren, falls offline).
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS).then(() => {
        return c.add("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js")
          .catch(() => {}); // kein Netz / CDN weg → später zur Laufzeit cachen
      }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Klick auf eine Erinnerung: bestehendes App-Fenster fokussieren oder öffnen.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) {
        if ("focus" in w) return w.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;

  let url;
  try { url = new URL(e.request.url); } catch (_) { return; }

  const isOwnAsset = url.origin === self.location.origin;
  const isRuntimeCdn = RUNTIME_CACHE_HOSTS.includes(url.hostname);

  // Nur eigene Assets und die bekannten CDN-Skripte behandeln; alles andere
  // (z. B. Supabase-API-Aufrufe) unangetastet ans Netz durchreichen.
  if (!isOwnAsset && !isRuntimeCdn) return;

  if (isRuntimeCdn) {
    // Stale-while-revalidate: sofort aus dem Cache liefern (falls vorhanden),
    // im Hintergrund aktualisieren. Offline → Cache; Cache leer → Netz.
    e.respondWith(
      caches.open(CACHE).then((cache) =>
        cache.match(e.request).then((hit) => {
          const network = fetch(e.request)
            .then((res) => { if (res && res.ok) cache.put(e.request, res.clone()); return res; })
            .catch(() => hit);
          return hit || network;
        })
      )
    );
    return;
  }

  // HTML-Navigationen: network-first, damit neue Versionen zuverlässig
  // durchkommen (E-Ink-Browser erzwingen oft kein echtes Hard-Reload).
  // Offline → aus dem Cache.
  const isNavigation = e.request.mode === "navigate" ||
    (e.request.headers.get("accept") || "").indexOf("text/html") !== -1;
  if (isNavigation) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then((hit) => hit || caches.match("index.html")))
    );
    return;
  }

  // Übrige eigene Assets: cache-first, Netz als Fallback.
  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => hit))
  );
});
