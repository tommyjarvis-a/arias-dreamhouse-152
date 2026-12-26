import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { SAVE_KEY, createHouse, paintSurface } from "../src/engine.js";
import * as storage from "../src/storage.js";
import { AudioManager, selectAudioSrc, supportsM4a, audioCandidates } from "../src/audio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(fs.readFileSync(path.join(root, "src/data/rooms.json"), "utf8"));

let passed = 0;
let failed = 0;
const queue = [];
function test(name, fn) { queue.push([name, fn]); }

function memStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// ---------------------------------------------------------------- storage
test("storage: corrupted JSON recovers to defaults and keeps a backup", () => {
  const store = memStorage();
  store.setItem(SAVE_KEY, "{not json");
  const h = storage.loadHouse(data, store);
  assert.equal(h.currentRoom, "kitchen-bakery");
  assert.equal(h.schema, 1);
  assert.equal(store.getItem(storage.BACKUP_KEY), "{not json");
});

test("storage: throwing/disabled storage never throws", () => {
  const bad = {
    getItem() { throw new Error("SecurityError"); },
    setItem() { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; },
    removeItem() { throw new Error("nope"); }
  };
  assert.equal(storage.loadHouse(data, bad).schema, 1);
  assert.equal(storage.saveHouse(createHouse(data), bad), false);
  assert.equal(storage.clearHouse(bad), false);
  assert.equal(storage.loadHouse(data, undefined).schema, 1);
  assert.equal(storage.loadHouse(data, null).schema, 1);
});

test("storage: migrateSave handles v0, v1, alias fields, future and invalid versions", () => {
  const v0 = storage.migrateSave({ rooms: {} });
  assert.equal(v0.ok, true);
  assert.equal(v0.raw.schema, 1);
  assert.equal(v0.raw.schemaVersion, 1);
  const alias = storage.migrateSave({ schemaVersion: 1, rooms: {}, ownedItems: ["shop_toy_teddy", "shop_toy_teddy", 4], storyline: { partner_ken: 7, bellyStage: true }, winterDecor: true, cash: 12 });
  assert.equal(alias.ok, true);
  assert.deepEqual(alias.raw.owned, ["shop_toy_teddy"]);
  assert.equal(alias.raw.ownedItems, undefined);
  assert.equal(alias.raw.story.hearts, 5);
  assert.equal(alias.raw.story.stage, "belly");
  assert.equal(alias.raw.winter.enabled, true);
  assert.deepEqual(alias.raw.cash, { balance: 12, lifetimeEarned: 12 });
  assert.equal(storage.migrateSave({ schema: 2, rooms: {} }).reason, "future-version");
  assert.equal(storage.migrateSave("[1,2]").ok, false);
  assert.equal(storage.migrateSave("null").ok, false);
  assert.equal(storage.migrateSave({ schemaVersion: "abc" }).ok, false);
  assert.deepEqual(storage.migrateSave({ schema: 1, rooms: {} }), storage.migrateSave({ schema: 1, rooms: {} }));
});

test("storage: future schema falls back to defaults", () => {
  const store = memStorage();
  store.setItem(SAVE_KEY, JSON.stringify({ schema: 99, rooms: {} }));
  assert.equal(storage.loadHouse(data, store).schema, 1);
  store.setItem(SAVE_KEY, JSON.stringify({ schemaVersion: 3, rooms: {} }));
  assert.equal(storage.loadHouse(data, store).currentRoom, "kitchen-bakery");
});

test("storage: proto save round-trip still works and writes schemaVersion", () => {
  const store = memStorage();
  const h = createHouse(data);
  paintSurface(h, data, "kitchen-bakery", "wall", "wall-lavender");
  h.muted = true;
  assert.equal(storage.saveHouse(h, store), true);
  const raw = JSON.parse(store.getItem(SAVE_KEY));
  assert.equal(raw.schema, 1);
  assert.equal(raw.schemaVersion, 1);
  const loaded = storage.loadHouse(data, store);
  assert.equal(loaded.rooms["kitchen-bakery"].wall, "wall-lavender");
  assert.equal(loaded.muted, true);
});

test("storage: v1 fields persist with safe defaults and sanitizing", () => {
  const store = memStorage();
  const fresh = storage.getV1State(storage.loadHouse(data, store));
  assert.deepEqual(fresh.cash, { balance: 0, lifetimeEarned: 0 });
  assert.deepEqual(fresh.owned, []);
  assert.deepEqual(fresh.story, { hearts: 0, stage: "friendship", baby: { present: false, need: "none" } });
  assert.equal(fresh.settings.sandboxUnlockAll, false);
  assert.equal(fresh.settings.santaDecemberHighlight, true);

  const h = storage.loadHouse(data, store);
  h.cash = { balance: 9, lifetimeEarned: 14 };
  h.owned = ["shop_outfit_rainbow_dress"];
  h.story = { hearts: 5, stage: "baby", baby: { present: true, need: "checkup" } };
  h.winter = { decorations: ["shop_winter_ornament_set"], santaActive: true };
  h.drawings = [{ id: "d1", createdAt: 5, placement: { roomId: "living-lounge", frameId: "f2" } }];
  h.settings = { sandboxUnlockAll: true, santaDecemberHighlight: false, volume: 3 };
  storage.saveHouse(h, store);
  const v1 = storage.getV1State(storage.loadHouse(data, store));
  assert.deepEqual(v1.cash, { balance: 9, lifetimeEarned: 14 });
  assert.deepEqual(v1.owned, ["shop_outfit_rainbow_dress"]);
  assert.equal(v1.story.stage, "baby");
  assert.equal(v1.story.baby.need, "checkup");
  assert.equal(v1.winter.santaActive, true);
  assert.deepEqual(v1.drawings[0].placement, { roomId: "living-lounge", frameId: "f2" });
  assert.equal(v1.settings.sandboxUnlockAll, true);
  assert.equal(v1.settings.santaDecemberHighlight, false);
  assert.equal(v1.settings.volume, 1);

  store.setItem(SAVE_KEY, JSON.stringify({ schema: 1, rooms: {}, cash: { balance: -4 }, story: { hearts: "x", stage: "nope", baby: { need: "angry" } }, owned: "bad" }));
  const bad = storage.getV1State(storage.loadHouse(data, store));
  assert.equal(bad.cash.balance, 0);
  assert.equal(bad.story.stage, "friendship");
  assert.equal(bad.story.baby.need, "none");
  assert.deepEqual(bad.owned, []);
});

test("storage: atomic single-room reset preserves other rooms, mute, wardrobe and v1 fields", () => {
  const store = memStorage();
  const h = storage.loadHouse(data, store);
  paintSurface(h, data, "kitchen-bakery", "wall", "wall-gold-stars");
  paintSurface(h, data, "pool-garden", "floor", "floor-mint");
  h.muted = true;
  h.wardrobe = { aria: { outfit: "shop_outfit_rainbow_dress" } };
  h.cash = { balance: 5, lifetimeEarned: 5 };
  h.owned = ["shop_toy_teddy"];
  h.story = { hearts: 3, stage: "friendship", baby: { present: false, need: "none" } };
  storage.saveHouse(h, store);
  const res = storage.resetRoom("kitchen-bakery", data, store);
  assert.equal(res.ok, true);
  assert.equal(res.saved, true);
  const after = storage.loadHouse(data, store);
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.equal(after.rooms["kitchen-bakery"].wall, kitchen.defaults.wall);
  assert.equal(after.rooms["pool-garden"].floor, "floor-mint");
  assert.equal(after.muted, true);
  assert.deepEqual(after.wardrobe, { aria: { outfit: "shop_outfit_rainbow_dress" } });
  assert.equal(after.cash.balance, 5);
  assert.deepEqual(after.owned, ["shop_toy_teddy"]);
  assert.equal(after.story.hearts, 3);
  assert.equal(storage.resetRoom("nope", data, store).ok, false);
});

test("storage: mute helpers persist only mute", () => {
  const store = memStorage();
  const h = storage.loadHouse(data, store);
  paintSurface(h, data, "bedroom-dressup", "wall", "wall-mint");
  storage.saveHouse(h, store);
  assert.equal(storage.saveMuted(true, data, store), true);
  assert.equal(storage.loadMuted(data, store), true);
  assert.equal(storage.loadHouse(data, store).rooms["bedroom-dressup"].wall, "wall-mint");
});

test("storage: settings update merges parent settings", () => {
  const store = memStorage();
  const s = storage.updateSettings({ sandboxUnlockAll: true }, data, store);
  assert.equal(s.sandboxUnlockAll, true);
  assert.equal(s.santaDecemberHighlight, true);
  assert.equal(storage.getSettings(data, store).sandboxUnlockAll, true);
});

test("storage: Photo Booth + drawings fall back to memory without IndexedDB", async () => {
  assert.equal(typeof globalThis.indexedDB, "undefined");
  assert.equal(await storage.photoBackend(), "memory");
  const blob = new Blob(["png-bytes"], { type: "image/png" });
  const p = await storage.savePhoto(blob, { roomId: "living-lounge" });
  assert.equal(p.ok, true);
  assert.equal(await storage.putPhoto("legacy-1", blob), true);
  assert.equal((await storage.listPhotos()).length, 2);
  assert.ok(await storage.getPhoto("legacy-1"));
  assert.equal((await storage.getPhoto(p.id)).meta.roomId, "living-lounge");

  for (let i = 0; i < 24; i++) {
    const d = await storage.saveDrawing(blob, { id: "draw-" + i, placement: { roomId: "art_room", frameId: null } });
    assert.equal(d.ok, true);
  }
  const full = await storage.saveDrawing(blob, { id: "draw-overflow" });
  assert.equal(full.ok, false);
  assert.equal(full.reason, "limit-count");
  assert.equal((await storage.listDrawings()).length, 24);
  assert.equal((await storage.replaceDrawing("draw-3", new Blob(["new"]))).ok, true);
  assert.equal(await storage.setDrawingPlacement("draw-3", { roomId: "bedroom-dressup", frameId: "hook-1" }), true);
  assert.deepEqual((await storage.getDrawing("draw-3")).placement, { roomId: "bedroom-dressup", frameId: "hook-1" });
  assert.equal(await storage.getPhoto("draw-3"), null);
  assert.equal((await storage.listPhotos()).length, 2);
  assert.equal(await storage.deletePhoto("legacy-1"), true);
  assert.equal(await storage.deletePhoto("draw-3"), false);
  await storage.clearPhotos();
  assert.equal((await storage.listPhotos()).length, 0);
  assert.equal((await storage.listDrawings()).length, 24);
  await storage.clearDrawings();
  assert.equal((await storage.listDrawings()).length, 0);
  assert.equal((await storage.savePhoto(null)).ok, false);
});

test("storage: async IndexedDB house save falls back to localStorage in Node", async () => {
  const store = memStorage();
  const h = storage.loadHouse(data, store);
  h.cash = { balance: 3, lifetimeEarned: 3 };
  const res = await storage.saveHouseAsync(h, store);
  assert.equal(res.localStorage, true);
  assert.equal(res.indexedDB, false);
  const loaded = await storage.loadHouseAsync(data, store);
  assert.equal(loaded.cash.balance, 3);
  store.setItem(SAVE_KEY, "garbage{");
  assert.equal((await storage.loadHouseAsync(data, store)).currentRoom, "kitchen-bakery");
});

// ---------------------------------------------------------------- audio
const probe = (answers) => () => ({ canPlayType: (t) => answers[t] || "" });

test("audio: format selection prefers m4a when AAC supported, else mp3", () => {
  const entry = { m4a: "a.m4a", mp3: "a.mp3", status: "ready" };
  assert.equal(supportsM4a(probe({ 'audio/mp4; codecs="mp4a.40.2"': "probably" })), true);
  assert.equal(supportsM4a(probe({ 'audio/mp4; codecs="mp4a.40.2"': "maybe" })), true);
  assert.equal(supportsM4a(probe({})), false);
  assert.equal(supportsM4a(() => { throw new Error("x"); }), false);
  assert.equal(selectAudioSrc(entry, true), "a.m4a");
  assert.equal(selectAudioSrc(entry, false), "a.mp3");
  assert.equal(selectAudioSrc({ m4a: "a.m4a", status: "ready" }, false), "a.m4a");
  assert.equal(selectAudioSrc({ ...entry, status: "pending" }, true), null);
  assert.equal(selectAudioSrc({ ...entry, status: "placeholder" }, true), null);
  assert.deepEqual(audioCandidates(entry, true), ["a.m4a", "a.mp3"]);
  assert.deepEqual(audioCandidates(entry, false), ["a.mp3", "a.m4a"]);
});

test("audio: mute toggle, unlock state, getAudioState without Web Audio", async () => {
  const a = new AudioManager({ probeFactory: probe({}) });
  const st = a.getAudioState();
  assert.equal(st.unlocked, false);
  assert.equal(st.muted, false);
  assert.equal(st.activeBgm, null);
  assert.equal(st.manifestLoaded, false);
  assert.equal(a.toggleMute(), true);
  assert.equal(a.getAudioState().muted, true);
  a.setMuted(false);
  assert.equal(await a.unlock(), false); // no AudioContext in Node: stays locked, no throw
  a.playSfx("ui.tap");
  await a.setRoomBgm("kitchen-bakery", 500);
  a.bindUnlock({ addEventListener() {} });
});

test("audio: mute persistence callback and pending manifest never fetches media", async () => {
  let persisted = null;
  const a = new AudioManager({ persistMute: (m) => { persisted = m; }, probeFactory: probe({}) });
  a.setMuted(true);
  assert.equal(persisted, true);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "assets/audio/manifest.json"), "utf8"));
  const fetched = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { fetched.push(String(url)); return { ok: true, json: async () => manifest }; };
  try {
    assert.ok(await a.loadManifest());
    assert.equal(a.getAudioState().manifestLoaded, true);
    a.setMuted(false);
    a.play("bake.ding");
    await a.crossfadeTo("bgm.pool-garden");
    assert.equal(await a.startStem("mixer.drums"), false);
    await new Promise((r) => setTimeout(r, 10));
    assert.deepEqual(fetched, ["assets/audio/manifest.json"]);
    assert.equal(a.getAudioState().activeBgm, null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("audio: missing manifest and missing ready files are graceful", async () => {
  const a = new AudioManager({ probeFactory: probe({}) });
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    assert.equal(await a.loadManifest(), null);
    assert.equal(a.getAudioState().manifestLoaded, false);
  } finally {
    globalThis.fetch = origFetch;
  }
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  try {
    a.manifest = { events: { "ui.tap": { m4a: "x.m4a", mp3: "x.mp3", status: "ready" } } };
    assert.equal(await a.bufferFor("ui.tap"), null);
    a.playSfx("ui.tap");
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------- service worker
function loadSw() {
  const listeners = {};
  const stores = new Map();
  const caches = {
    open: async (n) => {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      return {
        addAll: async (reqs) => { for (const r of reqs) m.set(typeof r === "string" ? r : r.url, { ok: true }); },
        put: async (k, v) => { m.set(typeof k === "string" ? k : k.url, v); },
        match: async (k) => m.get(typeof k === "string" ? k : k.url),
        keys: async () => [...m.keys()]
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n)
  };
  const self = {
    location: { origin: "http://localhost" },
    registration: { scope: "http://localhost/" },
    addEventListener: (t, fn) => { listeners[t] = fn; },
    skipWaiting: async () => {},
    clients: { claim: async () => {} }
  };
  const ctx = vm.createContext({ self, caches, fetch: async () => ({ ok: true, json: async () => ({ status: "placeholder" }) }), URL, Request: class { constructor(u) { this.url = u; } }, Response, console });
  vm.runInContext(fs.readFileSync(path.join(root, "sw.js"), "utf8"), ctx);
  return { listeners, stores, ctx };
}

test("sw: versioned two-tier caches, precache list resolves to real files", async () => {
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const shell = sw.match(/SHELL_CACHE = "([^"]+)"/);
  const packs = sw.match(/PACK_CACHE = "([^"]+)"/);
  assert.ok(shell && packs);
  assert.equal(shell[1], "dreamhouse152-shell-v");
  assert.match(sw, /const VERSION = "\d+\.\d+\.\d+[^"]*";/);
  assert.match(sw, /SHELL_CACHE = "dreamhouse152-shell-v" \+ VERSION/);
  assert.equal(packs[1], "dreamhouse152-packs-v");
  assert.notEqual(shell[1], packs[1]);
  const { listeners, stores } = loadSw();
  let p;
  listeners.install({ waitUntil: (x) => { p = x; } });
  await p;
  const cached = [...stores.get(shell[1] + "0.1.0-proto").keys()];
  assert.ok(cached.includes("./index.html"));
  for (const u of cached) {
    const rel = u === "./" ? "index.html" : u.replace(/^\.\//, "");
    assert.ok(fs.existsSync(path.join(root, rel)), "precache missing " + u);
  }
});

test("sw: activate prunes old dreamhouse caches and keeps current ones", async () => {
  const { listeners, stores } = loadSw();
  for (const n of ["dreamhouse152-v0.1.0", "dreamhouse152-runtime-v0.1.0", "dreamhouse-shell-v0", "dreamhouse152-shell-v0.1.0-proto", "dreamhouse152-packs-v0.1.0-proto", "other-cache"]) stores.set(n, new Map());
  let p;
  listeners.activate({ waitUntil: (x) => { p = x; } });
  await p;
  assert.deepEqual([...stores.keys()].sort(), ["dreamhouse152-packs-v0.1.0-proto", "dreamhouse152-shell-v0.1.0-proto", "other-cache"]);
});

test("sw: GET_CACHE_INFO replies, cross-origin and non-GET are ignored", async () => {
  const { listeners } = loadSw();
  let p;
  let reply = null;
  listeners.message({ data: { type: "GET_CACHE_INFO" }, ports: [{ postMessage: (m) => { reply = m; } }], waitUntil: (x) => { p = x; } });
  await p;
  assert.equal(reply.type, "CACHE_INFO");
  assert.equal(reply.shell, "dreamhouse152-shell-v0.1.0-proto");
  assert.equal(reply.packs, "dreamhouse152-packs-v0.1.0-proto");
  let responded = false;
  listeners.fetch({ request: { method: "GET", url: "https://cdn.example.com/x.js", headers: new Headers() }, respondWith: () => { responded = true; } });
  assert.equal(responded, false);
  listeners.fetch({ request: { method: "POST", url: "http://localhost/index.html", headers: new Headers() }, respondWith: () => { responded = true; } });
  assert.equal(responded, false);
  listeners.fetch({ request: { method: "GET", url: "http://localhost/index.html", headers: new Headers() }, respondWith: () => { responded = true; } });
  assert.equal(responded, true);
});

for (const [name, fn] of queue) {
  try {
    await fn();
    passed++;
    console.log("PASS", name);
  } catch (err) {
    failed++;
    console.error("FAIL", name);
    console.error(err);
    process.exitCode = 1;
  }
}
console.log("\n" + passed + " passed, " + failed + " failed");
