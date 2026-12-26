// Versioned localStorage house save + IndexedDB blob store for Photo Booth pictures.
//
// Save key: dreamhouse152.save.v1. The engine contract field is `schema: 1`; this module also
// writes the design-contract alias `schemaVersion: 1` (Game Designer contracts/edit-mode.json).
// Optional design fields (characters, wardrobe, wishes, unlocked, settings incl. sandboxUnlockAll)
// are preserved across load/save/reset even though the engine sanitizer does not know them.
import { SAVE_KEY, SCHEMA, createHouse, sanitizeHouse, resetRoom as resetRoomState, reconcileCast } from "./engine.js";

export const PHOTO_DB = "dreamhouse152.photos";
export const PHOTO_STORE = "photos";
export const SCHEMA_VERSION = 1;
export const BACKUP_KEY = SAVE_KEY + ".corrupt-backup";
export const PHOTO_LIMITS = Object.freeze({ maxCount: 60, maxBytes: 8 * 1024 * 1024, maxTotalBytes: 120 * 1024 * 1024 });
export const DRAWING_LIMITS = Object.freeze({ maxCount: 24 });

// v1 Base Scope persistence fields (Game Designer contracts/edit-mode.json persistence.schema).
export const HOUSE_DB = "dreamhouse152";
export const HOUSE_STORE = "house";
export const HOUSE_RECORD_ID = "current";
export const STORY_STAGES = Object.freeze(["friendship", "belly", "stork", "baby"]);
export const BABY_NEEDS = Object.freeze(["none", "hungry", "diaper", "sleepy", "checkup"]);
export const MAX_HEARTS = 5;

const OPTIONAL_KEYS = ["characters", "wardrobe", "wishes", "unlocked", "cash", "owned", "drawings", "story", "winter", "settings"];
const DEFAULT_SETTINGS = Object.freeze({ audio: true, music: true, volume: 0.8, sandboxUnlockAll: false, santaDecemberHighlight: true });

function safeGet(storage, key) {
  try {
    if (!storage || typeof storage.getItem !== "function") return null;
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(storage, key, value) {
  try {
    if (!storage || typeof storage.setItem !== "function") return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false; // QuotaExceededError, SecurityError (private mode), disabled storage
  }
}

function safeRemove(storage, key) {
  try {
    if (!storage || typeof storage.removeItem !== "function") return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function isPlainObject(v) {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function cloneJson(v) {
  try { return JSON.parse(JSON.stringify(v)); } catch { return undefined; }
}

function versionOf(raw) {
  if (!isPlainObject(raw)) return null;
  const v = raw.schemaVersion !== undefined ? raw.schemaVersion : raw.schema;
  if (v === undefined || v === null) return 0; // unversioned legacy payload
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return Number.isInteger(n) ? n : null;
}

function sanitizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isPlainObject(s)) return out;
  if (typeof s.audio === "boolean") out.audio = s.audio;
  if (typeof s.music === "boolean") out.music = s.music;
  if (Number.isFinite(s.volume)) out.volume = Math.min(1, Math.max(0, s.volume));
  if (typeof s.sandboxUnlockAll === "boolean") out.sandboxUnlockAll = s.sandboxUnlockAll;
  if (typeof s.santaDecemberHighlight === "boolean") out.santaDecemberHighlight = s.santaDecemberHighlight;
  for (const [k, v] of Object.entries(s)) {
    if (!(k in out) && (typeof v === "boolean" || typeof v === "number" || typeof v === "string")) out[k] = v;
  }
  return out;
}

function sanitizeWishes(w) {
  const out = { stars: 0, giftsOpened: 0, active: [] };
  if (!isPlainObject(w)) return out;
  if (Number.isFinite(w.stars) && w.stars >= 0) out.stars = Math.floor(w.stars);
  if (Number.isFinite(w.giftsOpened) && w.giftsOpened >= 0) out.giftsOpened = Math.floor(w.giftsOpened);
  if (Array.isArray(w.active)) {
    out.active = w.active.filter((a) => isPlainObject(a) && typeof a.characterId === "string" && typeof a.wishId === "string")
      .map((a) => ({ characterId: a.characterId, wishId: a.wishId }));
  }
  return out;
}


function nonNegInt(v, fallback = 0) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;
}

/** cash: { balance, lifetimeEarned }. Accepts a bare number (alias) too. Cash never goes negative. */
function sanitizeCash(c) {
  if (Number.isFinite(c)) { const n = nonNegInt(c); return { balance: n, lifetimeEarned: n }; }
  if (!isPlainObject(c)) return { balance: 0, lifetimeEarned: 0 };
  const balance = nonNegInt(c.balance);
  return { balance, lifetimeEarned: Math.max(balance, nonNegInt(c.lifetimeEarned)) };
}

function sanitizeIdList(list) {
  return Array.isArray(list) ? [...new Set(list.filter((x) => typeof x === "string" && x))] : [];
}

/** Drawing metadata only; image blobs live in the media store (kind: "drawing"). */
function sanitizeDrawings(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const d of list) {
    if (!isPlainObject(d) || typeof d.id !== "string" || !d.id || seen.has(d.id)) continue;
    seen.add(d.id);
    const pl = isPlainObject(d.placement) ? d.placement : {};
    out.push({
      id: d.id,
      createdAt: Number.isFinite(d.createdAt) ? d.createdAt : 0,
      placement: {
        roomId: typeof pl.roomId === "string" ? pl.roomId : null,
        frameId: typeof pl.frameId === "string" ? pl.frameId : null
      }
    });
  }
  return out;
}

/**
 * story: { hearts 0..5, stage, baby: { present, need } }.
 * Also accepts the flat alias { partner_ken, bellyStage, storkDelivered, babyCare }.
 */
function sanitizeStory(st, alias) {
  const out = { hearts: 0, stage: "friendship", baby: { present: false, need: "none" } };
  const src = isPlainObject(st) ? st : {};
  const alt = isPlainObject(alias) ? alias : {};
  const hearts = src.hearts !== undefined ? src.hearts : (src.partner_ken !== undefined ? src.partner_ken : alt.partner_ken);
  out.hearts = Math.min(MAX_HEARTS, nonNegInt(hearts));
  if (STORY_STAGES.includes(src.stage)) out.stage = src.stage;
  else if (alt.storkDelivered === true) out.stage = "baby";
  else if (alt.bellyStage === true || (Number.isFinite(alt.bellyStage) && alt.bellyStage > 0)) out.stage = "belly";
  const baby = isPlainObject(src.baby) ? src.baby : {};
  if (typeof baby.present === "boolean") out.baby.present = baby.present;
  else if (alt.storkDelivered === true) out.baby.present = true;
  const need = typeof baby.need === "string" ? baby.need : (typeof alt.babyCare === "string" ? alt.babyCare : null);
  if (BABY_NEEDS.includes(need)) out.baby.need = need;
  if (out.stage === "baby") out.baby.present = true;
  return out;
}

/** winter: { decorations: [ids], santaActive }. Accepts boolean alias winterDecor. */
function sanitizeWinter(w, alias) {
  if (typeof w === "boolean") return { decorations: [], santaActive: false, enabled: w };
  if (!isPlainObject(w)) return { decorations: [], santaActive: false, ...(typeof alias === "boolean" ? { enabled: alias } : {}) };
  const out = { decorations: sanitizeIdList(w.decorations), santaActive: w.santaActive === true };
  if (typeof w.enabled === "boolean") out.enabled = w.enabled;
  else if (typeof alias === "boolean") out.enabled = alias;
  return out;
}

/** v1 fields with defaults, for callers that want a fully-populated view of a house. */
export function v1Defaults() {
  return {
    cash: { balance: 0, lifetimeEarned: 0 },
    owned: [],
    drawings: [],
    story: sanitizeStory(null),
    winter: sanitizeWinter(null),
    settings: { ...DEFAULT_SETTINGS }
  };
}

export function getV1State(house) {
  const d = v1Defaults();
  const h = isPlainObject(house) ? house : {};
  return {
    cash: h.cash !== undefined ? sanitizeCash(h.cash) : d.cash,
    owned: h.owned !== undefined ? sanitizeIdList(h.owned) : (h.ownedItems !== undefined ? sanitizeIdList(h.ownedItems) : d.owned),
    drawings: h.drawings !== undefined ? sanitizeDrawings(h.drawings) : d.drawings,
    story: h.story !== undefined || h.storyline !== undefined ? sanitizeStory(h.story, h.storyline) : d.story,
    winter: h.winter !== undefined || h.winterDecor !== undefined ? sanitizeWinter(h.winter, h.winterDecor) : d.winter,
    settings: sanitizeSettings(h.settings)
  };
}

function pickOptional(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  if (Array.isArray(raw.characters)) out.characters = raw.characters.filter(isPlainObject).map(cloneJson).filter(Boolean);
  if (isPlainObject(raw.wardrobe)) { const c = cloneJson(raw.wardrobe); if (c) out.wardrobe = c; }
  if (raw.wishes !== undefined) out.wishes = sanitizeWishes(raw.wishes);
  if (Array.isArray(raw.unlocked)) out.unlocked = [...new Set(raw.unlocked.filter((x) => typeof x === "string"))];
  if (raw.cash !== undefined) out.cash = sanitizeCash(raw.cash);
  if (raw.owned !== undefined) out.owned = sanitizeIdList(raw.owned);
  else if (raw.ownedItems !== undefined) out.owned = sanitizeIdList(raw.ownedItems);
  if (raw.drawings !== undefined) out.drawings = sanitizeDrawings(raw.drawings);
  if (raw.story !== undefined || raw.storyline !== undefined) out.story = sanitizeStory(raw.story, raw.storyline);
  if (raw.winter !== undefined || raw.winterDecor !== undefined) out.winter = sanitizeWinter(raw.winter, raw.winterDecor);
  if (raw.settings !== undefined) out.settings = sanitizeSettings(raw.settings);
  out.dollNames = sanitizeDollNames(raw.dollNames);
  out.activeDollId = sanitizeActiveDollId(raw.activeDollId);
  out.drawer = Array.isArray(raw.drawer) ? [...new Set(raw.drawer.filter((x) => typeof x === "string"))] : [];
  return out;
}

function sanitizeDollNames(input) {
  const defaults = { aria: "Aria", maya: "Maya", leo: "Leo", sofia: "Sofia", partner_ken: "Ken", baby: "Baby", sunny: "Sunny", peaches: "Peaches" };
  const out = { ...defaults };
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  const src = { ...input };
  if (typeof src.partner === "string" && src.partner_ken === undefined) src.partner_ken = src.partner;
  for (const k of Object.keys(defaults)) {
    if (typeof src[k] !== "string") continue;
    let clean = src[k].replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
    const chars = Array.from(clean);
    if (chars.length > 16) clean = chars.slice(0, 16).join("");
    out[k] = clean || defaults[k];
  }
  return out;
}

function sanitizeActiveDollId(value) {
  const ids = ["aria", "maya", "leo", "sofia", "partner_ken", "baby", "sunny", "peaches"];
  return ids.includes(value) ? value : "aria";
}

/**
 * Deterministic migration hook. Accepts a parsed object or a JSON string.
 * Returns { ok, raw, from, to, migrated, reason }:
 *  - ok=false  -> caller should fall back to defaults (corrupt, not an object, or a future version).
 *  - v0 (no version) and v1 are normalized to schema/schemaVersion 1.
 */
export function migrateSave(input) {
  let raw = input;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { return { ok: false, raw: null, from: null, to: SCHEMA_VERSION, migrated: false, reason: "malformed-json" }; }
  }
  if (!isPlainObject(raw)) return { ok: false, raw: null, from: null, to: SCHEMA_VERSION, migrated: false, reason: "not-object" };
  const from = versionOf(raw);
  if (from === null) return { ok: false, raw: null, from: null, to: SCHEMA_VERSION, migrated: false, reason: "invalid-version" };
  if (from > SCHEMA_VERSION) return { ok: false, raw: null, from, to: SCHEMA_VERSION, migrated: false, reason: "future-version" };
  if (from < 0) return { ok: false, raw: null, from, to: SCHEMA_VERSION, migrated: false, reason: "invalid-version" };
  // Future migrations chain here, e.g. if (v === 1) { raw = migrateV1toV2(raw); v = 2; }
  const out = { ...raw, schema: SCHEMA, schemaVersion: SCHEMA_VERSION };
  // Alias folding (steering names -> contract names). Canonical field wins when both exist.
  if (out.owned === undefined && out.ownedItems !== undefined) out.owned = sanitizeIdList(out.ownedItems);
  if (out.story === undefined && out.storyline !== undefined) out.story = sanitizeStory(undefined, out.storyline);
  if (out.winter === undefined && out.winterDecor !== undefined) out.winter = sanitizeWinter(undefined, out.winterDecor);
  if (typeof out.cash === "number") out.cash = sanitizeCash(out.cash);
  delete out.ownedItems;
  delete out.storyline;
  delete out.winterDecor;
  return { ok: true, raw: out, from, to: SCHEMA_VERSION, migrated: from !== SCHEMA_VERSION || raw.schema !== SCHEMA || raw.schemaVersion !== SCHEMA_VERSION, reason: null };
}

function backupCorrupt(storage, rawText) {
  if (typeof rawText === "string" && rawText.length < 512 * 1024) safeSet(storage, BACKUP_KEY, rawText);
}

export function loadHouse(data, storage = globalThis.localStorage) {
  const text = safeGet(storage, SAVE_KEY);
  if (text === null || text === undefined || text === "") return createHouse(data);
  const mig = migrateSave(text);
  if (!mig.ok) {
    backupCorrupt(storage, text);
    return createHouse(data);
  }
  let house;
  try {
    house = sanitizeHouse(mig.raw, data);
  } catch {
    backupCorrupt(storage, text);
    return createHouse(data);
  }
  house.schemaVersion = SCHEMA_VERSION;
  Object.assign(house, pickOptional(mig.raw));
  return reconcileCast(house, data);
}

export function saveHouse(state, storage = globalThis.localStorage) {
  try {
    if (!isPlainObject(state)) return false;
    const payload = { ...state, ...pickOptional(state), schema: SCHEMA, schemaVersion: SCHEMA_VERSION, savedAt: Date.now() };
    delete payload.ownedItems;
    delete payload.storyline;
    delete payload.winterDecor;
    return safeSet(storage, SAVE_KEY, JSON.stringify(payload));
  } catch {
    return false;
  }
}

export function clearHouse(storage = globalThis.localStorage) {
  return safeRemove(storage, SAVE_KEY);
}


// ---------------------------------------------------------------- House save: IndexedDB primary, localStorage fallback
// loadHouse/saveHouse stay synchronous (localStorage) for the v0.1.0-proto engine and tests.
// The async pair mirrors the same sanitized payload into IndexedDB "dreamhouse152" / store "house".

function openHouseDb() {
  return new Promise((resolve, reject) => {
    let idb;
    try { idb = globalThis.indexedDB; } catch { idb = null; }
    if (!idb) { reject(new Error("no-indexeddb")); return; }
    let req;
    try { req = idb.open(HOUSE_DB, 1); } catch (err) { reject(err); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [HOUSE_STORE, "settings"]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb-open-failed"));
    req.onblocked = () => reject(new Error("idb-blocked"));
  });
}

function houseTx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(HOUSE_STORE, mode); } catch (err) { reject(err); return; }
    let result;
    try {
      const req = fn(tx.objectStore(HOUSE_STORE));
      if (req) req.onsuccess = () => { result = req.result; };
    } catch (err) { reject(err); return; }
    tx.oncomplete = () => { try { db.close(); } catch {} resolve(result); };
    tx.onerror = () => { try { db.close(); } catch {} reject(tx.error); };
    tx.onabort = () => { try { db.close(); } catch {} reject(tx.error || new Error("idb-abort")); };
  });
}

function normalizeLoaded(migRaw, data) {
  const house = sanitizeHouse(migRaw, data);
  house.schemaVersion = SCHEMA_VERSION;
  Object.assign(house, pickOptional(migRaw));
  return reconcileCast(house, data);
}

/** Async save: writes localStorage (fallback/compat) and IndexedDB (primary). Returns { ok, indexedDB, localStorage }. */
export async function saveHouseAsync(state, storage = globalThis.localStorage) {
  const ls = saveHouse(state, storage);
  let idbOk = false;
  try {
    if (!isPlainObject(state)) return { ok: ls, indexedDB: false, localStorage: ls };
    const payload = cloneJson({ ...state, schema: SCHEMA, schemaVersion: SCHEMA_VERSION, savedAt: Date.now() });
    if (payload) {
      const db = await openHouseDb();
      await houseTx(db, "readwrite", (st) => st.put({ id: HOUSE_RECORD_ID, savedAt: payload.savedAt, save: payload }));
      idbOk = true;
    }
  } catch { idbOk = false; }
  return { ok: ls || idbOk, indexedDB: idbOk, localStorage: ls };
}

/**
 * Async load: prefers the newest valid copy between IndexedDB and localStorage.
 * Corrupt copies are backed up (localStorage) and ignored; if neither is valid, returns a clean house.
 */
export async function loadHouseAsync(data, storage = globalThis.localStorage) {
  const candidates = [];
  const text = safeGet(storage, SAVE_KEY);
  if (typeof text === "string" && text !== "") {
    const mig = migrateSave(text);
    if (mig.ok) candidates.push({ src: "localStorage", raw: mig.raw, savedAt: Number(mig.raw.savedAt) || 0 });
    else backupCorrupt(storage, text);
  }
  try {
    const db = await openHouseDb();
    const rec = await houseTx(db, "readonly", (st) => st.get(HOUSE_RECORD_ID));
    if (rec && rec.save) {
      const mig = migrateSave(rec.save);
      if (mig.ok) candidates.push({ src: "indexeddb", raw: mig.raw, savedAt: Number(rec.savedAt) || Number(mig.raw.savedAt) || 0 });
    }
  } catch { /* IndexedDB unavailable: localStorage only */ }
  if (!candidates.length) return createHouse(data);
  candidates.sort((a, b) => b.savedAt - a.savedAt || (a.src === "indexeddb" ? -1 : 1));
  try {
    return normalizeLoaded(candidates[0].raw, data);
  } catch {
    return createHouse(data);
  }
}

/** Read parent/design settings with defaults filled in. */
export function getSettings(data, storage = globalThis.localStorage) {
  const house = loadHouse(data, storage);
  return sanitizeSettings(house.settings);
}

/** Merge a settings patch (e.g. { sandboxUnlockAll: true }) into the saved house. */
export function updateSettings(patch, data, storage = globalThis.localStorage) {
  const house = loadHouse(data, storage);
  house.settings = sanitizeSettings({ ...sanitizeSettings(house.settings), ...(isPlainObject(patch) ? patch : {}) });
  return saveHouse(house, storage) ? house.settings : null;
}

export function loadMuted(data, storage = globalThis.localStorage) {
  return !!loadHouse(data, storage).muted;
}

/** Persist only the mute flag, leaving rooms and every other field untouched. */
export function saveMuted(muted, data, storage = globalThis.localStorage) {
  const house = loadHouse(data, storage);
  house.muted = !!muted;
  return saveHouse(house, storage);
}

/**
 * Atomic Quick Room Reset on the persisted save: resets only roomId's paint/layout/props.
 * Other rooms, mute, mode, wardrobe, wishes, rewards, settings and Photo Booth snapshots are preserved.
 * Returns { ok, roomId, house, saved, reason? }.
 */
export function resetRoom(roomId, data, storage = globalThis.localStorage) {
  const house = loadHouse(data, storage);
  const res = resetRoomState(house, data, roomId);
  if (!res || !res.ok) return { ok: false, roomId, house, saved: false, reason: (res && res.reason) || "no-room" };
  const saved = saveHouse(house, storage);
  return { ok: true, roomId, house, saved };
}

// ---------------------------------------------------------------- Photo Booth

const memoryPhotos = new Map();
let idbBroken = false;
let photoSeq = 0;

function idbAvailable() {
  if (idbBroken) return false;
  try { return !!globalThis.indexedDB; } catch { return false; }
}

function openPhotoDb() {
  return new Promise((resolve, reject) => {
    if (!idbAvailable()) { reject(new Error("no-indexeddb")); return; }
    let req;
    try { req = globalThis.indexedDB.open(PHOTO_DB, 1); } catch (err) { reject(err); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb-open-failed"));
    req.onblocked = () => reject(new Error("idb-blocked"));
  });
}

function txDone(db, mode, fn) {
  return new Promise((resolve, reject) => {
    let tx;
    try { tx = db.transaction(PHOTO_STORE, mode); } catch (err) { reject(err); return; }
    const store = tx.objectStore(PHOTO_STORE);
    let result;
    try {
      const req = fn(store);
      if (req) req.onsuccess = () => { result = req.result; };
    } catch (err) { reject(err); return; }
    tx.oncomplete = () => { try { db.close(); } catch {} resolve(result); };
    tx.onerror = () => { try { db.close(); } catch {} reject(tx.error); };
    tx.onabort = () => { try { db.close(); } catch {} reject(tx.error || new Error("idb-abort")); };
  });
}

async function withStore(mode, fn, fallback) {
  if (idbAvailable()) {
    try {
      const db = await openPhotoDb();
      return { backend: "indexeddb", value: await txDone(db, mode, fn) };
    } catch {
      idbBroken = true; // Safari private mode / blocked: stay on memory for this session
    }
  }
  return { backend: "memory", value: fallback() };
}

function blobSize(blob) {
  if (!blob) return 0;
  if (typeof blob.size === "number") return blob.size;
  if (typeof blob.byteLength === "number") return blob.byteLength;
  return 0;
}

function newPhotoId() {
  photoSeq += 1;
  return "photo-" + Date.now().toString(36) + "-" + photoSeq.toString(36);
}


function kindOf(rec) {
  return rec && rec.kind === "drawing" ? "drawing" : "photo";
}

async function allRecords(kind = null) {
  const r = await withStore("readonly", (st) => st.getAll(), () => [...memoryPhotos.values()]);
  const list = (r.value || []).filter((rec) => !kind || kindOf(rec) === kind);
  return list.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

async function writeRecord(record) {
  const r = await withStore("readwrite", (st) => st.put(record), () => { memoryPhotos.set(record.id, record); return true; });
  return r.backend;
}

function sanitizePlacement(pl) {
  const p = isPlainObject(pl) ? pl : {};
  return {
    roomId: typeof p.roomId === "string" ? p.roomId : null,
    frameId: typeof p.frameId === "string" ? p.frameId : null
  };
}

async function saveMedia(kind, blob, meta = {}) {
  try {
    if (!blob) return { ok: false, id: null, reason: "no-blob" };
    const size = blobSize(blob);
    if (size > PHOTO_LIMITS.maxBytes) return { ok: false, id: null, reason: "too-large" };
    const existing = await allRecords(kind);
    const id = isPlainObject(meta) && typeof meta.id === "string" && meta.id ? meta.id : newPhotoId().replace("photo-", kind + "-");
    const all = await allRecords();
    if (all.find((p) => p.id === id && kindOf(p) !== kind)) return { ok: false, id: null, reason: "id-in-use" };
    const replacing = existing.find((p) => p.id === id);
    const maxCount = kind === "drawing" ? DRAWING_LIMITS.maxCount : PHOTO_LIMITS.maxCount;
    // Never silently delete: when full, the UI asks the child which one to replace.
    if (!replacing && existing.length >= maxCount) return { ok: false, id: null, reason: "limit-count", full: true };
    const total = existing.reduce((n, p) => n + (p.size || blobSize(p.blob)), 0) - (replacing ? (replacing.size || blobSize(replacing.blob)) : 0) + size;
    if (total > PHOTO_LIMITS.maxTotalBytes) return { ok: false, id: null, reason: "limit-total" };
    const cleanMeta = isPlainObject(meta) ? (cloneJson({ ...meta }) || {}) : {};
    delete cleanMeta.id;
    const placement = kind === "drawing" ? sanitizePlacement(cleanMeta.placement !== undefined ? cleanMeta.placement : (replacing && replacing.placement)) : undefined;
    delete cleanMeta.placement;
    const record = { id, kind, blob, meta: cleanMeta, size, createdAt: replacing ? replacing.createdAt : Date.now() };
    if (kind === "drawing") record.placement = placement;
    const backend = await writeRecord(record);
    return { ok: true, id, backend, replaced: !!replacing };
  } catch {
    return { ok: false, id: null, reason: "error" };
  }
}

/**
 * Save a Photo Booth snapshot. savePhoto(blob, meta) generates an id.
 * Returns { ok, id, backend, reason? }. Never throws.
 */
export async function savePhoto(blob, meta = {}) {
  return saveMedia("photo", blob, meta);
}

/** v0.1.0-proto API kept intact: resolves true on success (now also succeeds via memory fallback). */
export async function putPhoto(id, blob) {
  const res = await savePhoto(blob, { id: String(id) });
  if (!res.ok) throw new Error(res.reason || "photo-save-failed");
  return true;
}

export async function getPhoto(id) {
  try {
    const r = await withStore("readonly", (st) => st.get(String(id)), () => memoryPhotos.get(String(id)) || undefined);
    const rec = r.value;
    return rec && kindOf(rec) === "photo" ? rec : null;
  } catch {
    return null;
  }
}

export async function listPhotos() {
  try { return await allRecords("photo"); } catch { return []; }
}

async function deleteKind(id, kind) {
  const r0 = await withStore("readonly", (st) => st.get(String(id)), () => memoryPhotos.get(String(id)) || undefined);
  if (!r0.value || kindOf(r0.value) !== kind) return false;
  const r = await withStore("readwrite", (st) => st.delete(String(id)), () => memoryPhotos.delete(String(id)));
  return r.backend === "memory" ? !!r.value : true;
}

async function clearKind(kind) {
  const recs = await allRecords(kind);
  await withStore("readwrite", (st) => { for (const p of recs) st.delete(p.id); return null; }, () => {
    for (const p of recs) memoryPhotos.delete(p.id);
    return true;
  });
  return true;
}

export async function deletePhoto(id) {
  try { return await deleteKind(id, "photo"); } catch { return false; }
}

export async function clearPhotos() {
  try { return await clearKind("photo"); } catch { return false; }
}

// ---- Art Room drawings (same unified media store, kind: "drawing"; max 24) ----

/** Save an easel drawing. meta may include { id, placement: { roomId, frameId } }. Full gallery -> { ok:false, reason:"limit-count", full:true }. */
export async function saveDrawing(blob, meta = {}) {
  return saveMedia("drawing", blob, meta);
}

export async function getDrawing(id) {
  try {
    const r = await withStore("readonly", (st) => st.get(String(id)), () => memoryPhotos.get(String(id)) || undefined);
    const rec = r.value;
    return rec && kindOf(rec) === "drawing" ? rec : null;
  } catch {
    return null;
  }
}

export async function listDrawings() {
  try { return await allRecords("drawing"); } catch { return []; }
}

export async function deleteDrawing(id) {
  try { return await deleteKind(id, "drawing"); } catch { return false; }
}

/** Move/hang a drawing in a gallery frame or room hook: placement { roomId, frameId|null }. */
export async function setDrawingPlacement(id, placement) {
  try {
    const rec = await getDrawing(id);
    if (!rec) return false;
    await writeRecord({ ...rec, placement: sanitizePlacement(placement) });
    return true;
  } catch {
    return false;
  }
}

/** Replace one drawing image in place (gallery full -> child picks which to replace), keeping id and placement. */
export async function replaceDrawing(id, blob, meta = {}) {
  const rec = await getDrawing(id);
  if (!rec) return { ok: false, id: null, reason: "not-found" };
  const m = isPlainObject(meta) ? meta : {};
  return saveMedia("drawing", blob, { ...m, id: String(id), placement: m.placement || rec.placement });
}

export async function clearDrawings() {
  try { return await clearKind("drawing"); } catch { return false; }
}

/** "indexeddb" or "memory" - which backend the media (Photo Booth + drawings) store is using. */
export async function photoBackend() {
  const r = await withStore("readonly", (st) => st.count(), () => memoryPhotos.size);
  return r.backend;
}

export { OPTIONAL_KEYS };
