const CACHE_NAME = "servicepilot-pwa-v3";
const base = self.registration.scope;
const FILES = [
  base,
  new URL("styles.css", base).href,
  new URL("app.js", base).href,
  new URL("pwa.js", base).href,
  new URL("manifest.webmanifest", base).href,
  new URL("icon-192.svg", base).href,
  new URL("icon-512.svg", base).href
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" ||
      url.origin !== self.location.origin ||
      url.pathname.includes("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }).catch(async () => {
        return await caches.match(request) ||
          await caches.match(base) ||
          new Response("ServicePilot AI is offline.", {
            headers: {"Content-Type":"text/plain"}
          });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => cached || fetch(request))
  );
});
