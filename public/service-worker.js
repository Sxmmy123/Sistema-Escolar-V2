/* scripts/precarga-pwa.mjs inyecta los nombres y hashes que creó Vite. */
const BUILD = "local";
const ASSETS = ["index.html", "ingreso.html", "manifest.json", "images/icon-192.png", "images/icon-512.png"];
const SCOPE = self.registration?.scope || self.location.origin + "/";
const PREFIX = "escolar-v2:" + SCOPE + ":";
const CURRENT = PREFIX + BUILD;
const url = (name) => new URL(name, SCOPE).href;
const staticUrls = new Set(ASSETS.map(url));
const entries = new Set(["", "index.html", "ingreso.html"].map(name => new URL(url(name)).pathname));
const assetsPath = new URL(url("assets/")).pathname;

// El relevo no recarga pestañas ni toca los datos escolares pendientes de envío.
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CURRENT);
    await cache.addAll([...staticUrls].map((href) => new Request(href, { cache: "reload" })));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Mantener los módulos de la versión previa para clases que siguen abiertas.
    const previous = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CURRENT);
    const last = previous.pop();
    if (last) {
      const cache = await caches.open(last);
      await Promise.all(["index.html", "ingreso.html"].map(name => cache.delete(url(name))));
    }
    await Promise.all(previous.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function portal(request) {
  // Con conexión, consultar la versión publicada incluso si la PWA ya está abierta.
  // La única reserva es la portada pública precargada de esta misma versión.
  let response;
  try {
    const options = {cache: "no-store"};
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) options.signal = AbortSignal.timeout(8000);
    response = await fetch(request, options);
    if (response.ok) return response;
  } catch { /* Sin conexión o red lenta. */ }
  const cache = await caches.open(CURRENT);
  return await cache.match(url("index.html")) || response || Response.error();
}

async function moduloAnterior(request) {
  const previous = (await caches.keys()).filter(name => name.startsWith(PREFIX) && name !== CURRENT).pop();
  const cached = previous && await (await caches.open(previous)).match(request.url);
  return cached || fetch(request);
}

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
  if (entries.has(target.pathname)) {
    if (request.mode === "navigate") event.respondWith(portal(request));
    return;
  }
  if (staticUrls.has(target.href)) event.respondWith(staticAsset(target.href, request));
  else if (!target.search && target.pathname.startsWith(assetsPath) &&
           /-[\w-]{8,}\.(js|css)$/.test(target.pathname)) event.respondWith(moduloAnterior(request));
});
