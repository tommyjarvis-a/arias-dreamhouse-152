// Two-tier service worker for Aria's Dreamhouse 152.
// Tier 1: versioned shell cache, precached on install (app shell + manifests + icons).
// Tier 2: versioned pack cache, filled lazily on first request for room art and audio,
//         plus an optional PREFETCH_PACK message for idle background warming.
// Same-origin GET requests only. Older dreamhouse152-* / dreamhouse-* caches are pruned on activate.
//
// Messages (reply goes to event.ports[0] when present, otherwise back to event.source):
//   { type: "GET_CACHE_INFO" }            -> { type: "CACHE_INFO", shell, packs, version, caches, shellEntries, packEntries, controlled }
//   { type: "PREFETCH_PACK", urls: [...] } -> { type: "PREFETCH_PACK_RESULT", requested, cached, skipped, failed }
//   { type: "SKIP_WAITING" }

const VERSION = "1.1.0";
const CACHE_PREFIX = "dreamhouse152-";
const SHELL_CACHE = "dreamhouse152-shell-v" + VERSION;
const PACK_CACHE = "dreamhouse152-packs-v" + VERSION;
// Legacy alias kept so older references to the proto cache name still resolve.
const CACHE_NAME = SHELL_CACHE;
const RUNTIME_CACHE = PACK_CACHE;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./version.json",
  "./src/styles.css",
  "./src/main.js",
  "./src/engine.js",
  "./src/features.js",
  "./src/locomotion.js",
  "./src/animations.js",
  "./src/storage.js",
  "./src/audio.js",
  "./src/art.js",
  "./src/data/rooms.json",
  "./assets/manifest.json",
  "./assets/audio/manifest.json",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/shell/cutaway-indoor-floor.webp",
  "./assets/shell/cutaway-ground-soil.webp",
  "./assets/shell/cutaway-indoor-wall.webp",
  "./assets/shell/cutaway-roof-trim.webp",
  "./assets/shell/cutaway-elevator-shaft.webp",
  "./assets/shell/cutaway-basement-wall.webp"
];

// Optional starter/Hub room art. Only precached when the asset manifest says status "ready";
// while art is "placeholder" the engine never requests these files, so they are skipped.
const STARTER_ROOM_ASSETS = [];

const PACK_DIRS = ["/assets/shell/", "/assets/rooms/", "/assets/characters/", "/assets/props/", "/assets/decor/", "/assets/audio/"];
const PACK_EXT = /\.(webp|png|svg|jpe?g|m4a|mp3|ogg|wav)$/i;

function isDreamhouseCache(key) {
  return typeof key === "string" && (key.startsWith("dreamhouse152-") || key.startsWith("dreamhouse-"));
}

function sameOrigin(url) {
  return url.origin === self.location.origin;
}

function isLazyAsset(url) {
  if (url.pathname.endsWith("/manifest.json")) return false; // manifests live in the shell cache
  if (PACK_DIRS.some((d) => url.pathname.includes(d))) return true;
  return url.pathname.includes("/assets/") && PACK_EXT.test(url.pathname);
}

async function precacheStarterRooms(cache) {
  try {
    const res = await fetch("./assets/manifest.json", { cache: "no-cache" });
    if (!res.ok) return;
    const manifest = await res.json();
    if (!manifest || manifest.status !== "ready") return;
    const urls = new Set(STARTER_ROOM_ASSETS);
    if (Array.isArray(manifest.precache)) {
      for (const u of manifest.precache) if (typeof u === "string") urls.add(u);
    }
    for (const u of urls) {
      try {
        const url = new URL(u, self.registration.scope);
        if (!sameOrigin(url)) continue;
        const r = await fetch(url.href, { cache: "no-cache" });
        if (r && r.ok) await cache.put(url.href, r);
      } catch {
        // a missing optional starter asset must never fail install
      }
    }
  } catch {
    // manifest unreadable: shell is still cached
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // addAll is atomic: if any shell file is missing the install fails and the old SW stays.
    await cache.addAll(CORE_ASSETS.map((u) => new Request(u, { cache: "reload" })));
    await precacheStarterRooms(cache);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => isDreamhouseCache(k) && k !== SHELL_CACHE && k !== PACK_CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function cacheable(res) {
  // Never store errors, opaque responses, or partial (206) range responses.
  return !!res && res.status === 200 && (res.type === "basic" || res.type === "default");
}

async function packFirst(request) {
  const cache = await caches.open(PACK_CACHE);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached && !request.headers.has("range")) return cached;
  try {
    const res = await fetch(request);
    if (cacheable(res)) {
      try { await cache.put(request, res.clone()); } catch { /* quota: serve network copy */ }
    }
    return res;
  } catch (err) {
    if (cached) return cached;
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function shellFirst(request) {
  const shell = await caches.open(SHELL_CACHE);
  const cached = await shell.match(request, { ignoreSearch: request.mode === "navigate" });
  if (cached) {
    // Stale-while-revalidate keeps the shell fresh without blocking offline loads.
    return cached;
  }
  try {
    const res = await fetch(request);
    if (cacheable(res) && !request.headers.has("range")) {
      try { await shell.put(request, res.clone()); } catch { /* quota */ }
    }
    return res;
  } catch (err) {
    if (request.mode === "navigate") {
      const fallback = await shell.match("./index.html");
      if (fallback) return fallback;
    }
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  let url;
  try { url = new URL(request.url); } catch { return; }
  if (!sameOrigin(url)) return; // cross-origin: passthrough, never cached
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  event.respondWith(isLazyAsset(url) ? packFirst(request) : shellFirst(request));
});

async function cacheInfo() {
  const keys = await caches.keys();
  const shell = keys.includes(SHELL_CACHE) ? await caches.open(SHELL_CACHE) : null;
  const packs = keys.includes(PACK_CACHE) ? await caches.open(PACK_CACHE) : null;
  return {
    type: "CACHE_INFO",
    version: VERSION,
    shell: SHELL_CACHE,
    packs: PACK_CACHE,
    caches: keys.filter(isDreamhouseCache),
    shellEntries: shell ? (await shell.keys()).length : 0,
    packEntries: packs ? (await packs.keys()).length : 0,
    active: keys.includes(SHELL_CACHE)
  };
}

async function prefetchPack(urls) {
  const list = Array.isArray(urls) ? urls : [];
  const result = { type: "PREFETCH_PACK_RESULT", requested: list.length, cached: 0, skipped: 0, failed: 0 };
  const cache = await caches.open(PACK_CACHE);
  for (const u of list) {
    let url;
    try { url = new URL(String(u), self.registration.scope); } catch { result.skipped++; continue; }
    if (!sameOrigin(url) || !isLazyAsset(url)) { result.skipped++; continue; }
    try {
      if (await cache.match(url.href)) { result.cached++; continue; }
      const res = await fetch(url.href, { cache: "no-cache" });
      if (cacheable(res)) { await cache.put(url.href, res); result.cached++; }
      else result.failed++;
    } catch {
      result.failed++;
    }
  }
  return result;
}

function reply(event, payload) {
  const port = event.ports && event.ports[0];
  if (port) { try { port.postMessage(payload); return; } catch { /* fall through */ } }
  if (event.source && typeof event.source.postMessage === "function") {
    try { event.source.postMessage(payload); } catch { /* ignore */ }
  }
}

self.addEventListener("message", (event) => {
  const data = event.data;
  const type = typeof data === "string" ? data : data && data.type;
  if (type === "GET_CACHE_INFO") {
    event.waitUntil(cacheInfo().then((info) => reply(event, info)).catch(() => reply(event, {
      type: "CACHE_INFO", version: VERSION, shell: SHELL_CACHE, packs: PACK_CACHE, active: false
    })));
  } else if (type === "PREFETCH_PACK") {
    event.waitUntil(prefetchPack(data && data.urls).then((r) => reply(event, r)).catch(() => reply(event, {
      type: "PREFETCH_PACK_RESULT", requested: 0, cached: 0, skipped: 0, failed: 0
    })));
  } else if (type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
