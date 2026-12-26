// Two-tier service worker: core precache on install, lazy runtime cache for room art and audio.
const CACHE_NAME = "dreamhouse152-v0.1.0";
const RUNTIME_CACHE = "dreamhouse152-runtime-v0.1.0";

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./version.json",
  "./src/styles.css",
  "./src/main.js",
  "./src/engine.js",
  "./src/storage.js",
  "./src/audio.js",
  "./src/art.js",
  "./src/data/rooms.json",
  "./assets/manifest.json",
  "./assets/audio/manifest.json",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.filter((k) => k !== CACHE_NAME && k !== RUNTIME_CACHE).map((k) => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

function isLazyAsset(url) {
  return url.pathname.includes("/assets/rooms/")
    || url.pathname.includes("/assets/characters/")
    || url.pathname.includes("/assets/props/")
    || url.pathname.includes("/assets/decor/")
    || url.pathname.includes("/assets/audio/");
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (isLazyAsset(url)) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        try {
          const res = await fetch(event.request);
          if (res && res.ok) cache.put(event.request, res.clone());
          return res;
        } catch (err) {
          return cached || Response.error();
        }
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request).then((res) => {
      if (res && res.status === 200 && res.type === "basic") {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
      }
      return res;
    }).catch(() => caches.match("./index.html")))
  );
});
