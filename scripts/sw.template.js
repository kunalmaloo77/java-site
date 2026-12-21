// Offline service worker. scripts/build-sw.mjs writes public/sw.js from this file after each build.
const CACHE = "cinebook-__VERSION__";
const PAGES = __PAGES__;
const ASSETS = __ASSETS__;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([...PAGES, ...ASSETS]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cinebook-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Cached copy, ignoring the query string (?mock=1, deployment ids) and Vary headers. */
const cached = async (request) => (await caches.open(CACHE)).match(request, { ignoreSearch: true, ignoreVary: true });

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // API responses are never cached: progress and mock-interview picks must be live.
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    // Network first, so content is fresh whenever there is a connection.
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && PAGES.includes(url.pathname)) {
            const cache = await caches.open(CACHE);
            await cache.put(url.pathname, response.clone());
          }
          return response;
        })
        .catch(async () => (await cached(request)) ?? Response.error()),
    );
  } else if (ASSETS.includes(url.pathname)) {
    // Build assets and icons never change within one version: cache first.
    event.respondWith(cached(request).then((hit) => hit ?? fetch(request)));
  }
});
