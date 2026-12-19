/* Marivo service worker — issue 325
 * Strategy: precache the app shell on install; cache-first for hashed build
 * assets and static icons; network-first for navigations (offline fallback to
 * the cached shell); everything else passes through to the network.
 */
const CACHE_VERSION = "marivo-v1";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const ASSET_CACHE = `${CACHE_VERSION}-assets`;

const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/marivo-icon-192.png",
  "/marivo-icon-512.png",
  "/marivo-icon-maskable-512.png",
  "/marivo-logo-full-with-background.webp",
  "/loader-mark.png",
  // self-hosted fonts (issue 325) — every entry must exist: cache.addAll
  // rejects the whole install if any URL 404s
  "/fonts/fonts.css",
  "/fonts/montserrat-400.woff2",
  "/fonts/montserrat-400-ext.woff2",
  "/fonts/cutive-mono-400.woff2",
  "/fonts/cutive-mono-400-ext.woff2",
  "/fonts/lobster-two-400.woff2",
  "/fonts/lobster-two-700.woff2",
  "/fonts/lobster-two-400-italic.woff2",
  "/fonts/lobster-two-700-italic.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("marivo-") && key !== SHELL_CACHE && key !== ASSET_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheableRequest(request) {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith("/trpc") || url.pathname.startsWith("/api")) return false;
  return true;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!isCacheableRequest(request)) return;

  const url = new URL(request.url);

  // App navigations: network-first, fall back to the cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(() => caches.match("/index.html").then((cached) => cached || Response.error())),
    );
    return;
  }

  // Hashed build assets (Vite /assets/*) and static icons: cache-first with a
  // background refresh so updates land on the next load.
  if (url.pathname.startsWith("/assets/") || APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Everything else same-origin: network-first, cache the response for offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
