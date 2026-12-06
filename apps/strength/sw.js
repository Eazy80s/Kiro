/* Simple offline cache for the Krafttraining PWA. Bump CACHE on each release. */
const CACHE = "strength-v19";

// Eigene Assets (same-origin) — werden beim Install vorab gecacht.
// supabase-config.js liegt im geteilten Ordner (../shared).
const ASSETS = [
  "index.html",
  "styles.css",
  "bodymap.js",
  "app.js",
  "../shared/supabase-config.js",
  "manifest.webmanifest",
  "icon.svg",
  "icon-180.png",
  "icon-192.png",
  "icon-512.png",
];

// Fremd-Skripte (CDN) für den Sync: best effort cachen (stale-while-revalidate).
const RUNTIME_CACHE_HOSTS = ["cdn.jsdelivr.net"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS).then(() => {
        return c.add("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js").catch(() => {});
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

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  let url;
  try { url = new URL(e.request.url); } catch (_) { return; }

  const isOwnAsset = url.origin === self.location.origin;
  const isRuntimeCdn = RUNTIME_CACHE_HOSTS.includes(url.hostname);
  if (!isOwnAsset && !isRuntimeCdn) return; // Supabase-API-Aufrufe unangetastet durchreichen

  if (isRuntimeCdn) {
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

  e.respondWith(
    caches.match(e.request).then((hit) => hit || fetch(e.request).catch(() => hit))
  );
});
