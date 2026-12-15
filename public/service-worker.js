/* scripts/precarga-pwa.mjs inyecta los nombres y hashes que creó Vite. */
const BUILD = "local";
const ASSETS = ["index.html", "manifest.json", "images/icon-192.png", "images/icon-512.png"];
const SCOPE = self.registration?.scope || self.location.origin + "/";
const PREFIX = "escolar-v2:" + SCOPE + ":";
const CURRENT = PREFIX + BUILD;
const url = (name) => new URL(name, SCOPE).href;
const staticUrls = new Set(ASSETS.map(url));

// Nunca se cachean llamadas a la API, archivos subidos ni páginas de recuperación.
// Una actualización se activa al cerrar las pestañas anteriores (sin interrumpir una clase).
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CURRENT).then((cache) =>
    cache.addAll([...staticUrls].map((href) => new Request(href, { cache: "reload" })))
  ));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((name) => name.startsWith(PREFIX) && name !== CURRENT).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function staticAsset(key, request) {
  try {
    const cache = await caches.open(CURRENT);
    const cached = await cache.match(key);
    if (cached) return cached;
  } catch { /* El navegador puede bloquear CacheStorage. */ }
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const target = new URL(request.url);
  if (target.origin !== self.location.origin) return;
  if (target.pathname.endsWith("/restablecer.html") || target.searchParams.has("oobCode")) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }
  if (target.pathname === new URL(SCOPE).pathname || target.pathname === new URL("index.html", SCOPE).pathname) {
    if (request.mode === "navigate") event.respondWith(staticAsset(url("index.html"), request));
    return;
  }
  if (staticUrls.has(target.href)) event.respondWith(staticAsset(target.href, request));
});
