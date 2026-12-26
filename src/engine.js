// Pure dollhouse state + drag/snap/edit math. No DOM access, so Node tests can import it.
export const SCHEMA = 1;
export const SAVE_KEY = "dreamhouse152.save.v1";

export function roomById(data, id) {
  return data.rooms.find((r) => r.id === id) || null;
}

export function allCatalogItems(data) {
  const cat = data.catalog || {};
  return [
    ...(cat.characters || []),
    ...(cat.props || []),
    ...(cat.decor || []),
    ...(cat.stickers || [])
  ];
}

export function catalogItemById(data, id) {
  return allCatalogItems(data).find((it) => it.id === id) || null;
}

export function defaultRoomState(room) {
  return {
    wall: room.defaults.wall,
    floor: room.defaults.floor,
    wallpaper: room.defaults.wallpaper || null,
    items: room.items.map((it, i) => ({
      uid: room.id + ":" + it.id + ":" + i,
      id: it.id,
      kind: it.kind,
      x: it.x,
      y: it.y,
      decor: false
    }))
  };
}

export function defaultV1Fields() {
  return {
    cash: { balance: 0, lifetimeEarned: 0 },
    owned: [],
    drawings: [],
    story: { hearts: 0, stage: "friendship", baby: { present: false, need: "none" } },
    winter: { decorations: ["christmas_tree"], santaActive: false },
    settings: { audio: true, music: true, volume: 0.8, sandboxUnlockAll: false, santaDecemberHighlight: true },
    activeDollId: "aria",
    drawer: [],
    dollNames: { aria: "Aria", maya: "Maya", leo: "Leo", sofia: "Sofia", partner_ken: "Ken", baby: "Baby", sunny: "Sunny", peaches: "Peaches" }
  };
}

export function createHouse(data) {
  const rooms = {};
  for (const room of data.rooms) rooms[room.id] = defaultRoomState(room);
  const firstRoom = data.rooms.find((r) => r.id === "living_room") || data.rooms[0];
  return {
    schema: SCHEMA,
    schemaVersion: SCHEMA,
    currentRoom: firstRoom ? firstRoom.id : "living_room",
    mode: "play",
    muted: false,
    rooms,
    ...defaultV1Fields()
  };
}

function validSwatch(data, kind, id) {
  if (kind === "wallpaper") {
    if (id === null) return true;
    const list = (data.swatches && data.swatches.wallpapers) || [];
    return list.some((s) => s.id === id);
  }
  const list = kind === "wall"
    ? [...((data.swatches && data.swatches.walls) || []), ...((data.swatches && data.swatches.wallpapers) || [])]
    : ((data.swatches && data.swatches.floors) || []);
  return list.some((s) => s.id === id);
}

export function sanitizeHouse(raw, data) {
  const clean = createHouse(data);
  if (!raw || typeof raw !== "object" || raw.schema !== SCHEMA) return clean;
  if (roomById(data, raw.currentRoom)) clean.currentRoom = raw.currentRoom;
  if (raw.mode === "play" || raw.mode === "edit") clean.mode = raw.mode;
  if (typeof raw.muted === "boolean") clean.muted = raw.muted;

  const known = new Set(allCatalogItems(data).map((c) => c.id));
  if (raw.rooms && typeof raw.rooms === "object") {
    for (const room of data.rooms) {
      const saved = raw.rooms[room.id];
      if (!saved || typeof saved !== "object") continue;
      const dst = clean.rooms[room.id];
      if (validSwatch(data, "wall", saved.wall)) dst.wall = saved.wall;
      if (validSwatch(data, "floor", saved.floor)) dst.floor = saved.floor;
      if ("wallpaper" in saved && validSwatch(data, "wallpaper", saved.wallpaper)) {
        dst.wallpaper = saved.wallpaper;
      }
      if (Array.isArray(saved.items)) {
        const items = [];
        for (const it of saved.items) {
          if (!it || typeof it !== "object" || typeof it.uid !== "string" || !known.has(it.id)) continue;
          const x = Number.isFinite(it.x) ? clamp(it.x, 30, room.rect.w - 30) : room.rect.w / 2;
          const y = Number.isFinite(it.y) ? clamp(it.y, 40, room.rect.h - 10) : room.rect.h - 40;
          items.push({
            uid: it.uid,
            id: it.id,
            kind: typeof it.kind === "string" ? it.kind : "prop",
            x,
            y,
            decor: Boolean(it.decor)
          });
        }
        // Keep an explicitly saved empty room empty (e.g. every doll stowed in the drawer).
        dst.items = items;
      }
    }
  }
  return clean;
}

export function loadHouse(data, storage) {
  if (!storage) return createHouse(data);
  try {
    const text = storage.getItem(SAVE_KEY);
    if (!text) return createHouse(data);
    const raw = JSON.parse(text);
    const house = sanitizeHouse(raw, data);
    if (raw && Array.isArray(raw.drawer)) house.drawer = [...new Set(raw.drawer.filter((x) => typeof x === "string"))];
    if (raw && typeof raw.activeDollId === "string") house.activeDollId = raw.activeDollId;
    return reconcileCast(house, data);
  } catch {
    return createHouse(data);
  }
}

export function saveHouse(house, storage) {
  if (!storage) return false;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(house));
    return true;
  } catch {
    return false;
  }
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function roomAtWorldPoint(data, wx, wy) {
  for (const room of data.rooms) {
    const r = room.rect;
    if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) return room;
  }
  return null;
}

export function surfaceAt(room, localX, localY) {
  if (!room) return null;
  if (localX < 0 || localX > room.rect.w || localY < 0 || localY > room.rect.h) return null;
  if (localY < room.surfaces.floor.y) return "wall";
  return "floor";
}

export function findItem(house, uid) {
  for (const [roomId, room] of Object.entries(house.rooms)) {
    const idx = room.items.findIndex((it) => it.uid === uid);
    if (idx !== -1) return { roomId, index: idx, item: room.items[idx] };
  }
  return null;
}

export function moveItem(house, data, uid, targetRoomId, localX, localY) {
  const found = findItem(house, uid);
  const targetDef = roomById(data, targetRoomId);
  if (!found || !targetDef) return false;

  const isSticker = found.item.kind === "sticker" || found.item.id === "fairy-lights";
  const isDoll = found.item.kind === "character" || ["aria", "partner_ken", "maya", "leo", "sofia", "baby", "sunny", "peaches"].includes(found.item.id);
  // 2.5D: dolls & pets drop anywhere inside the walkable floor band (X and Y depth).
  const bandMin = targetDef.surfaces.floor.y + 24;
  const minY = isSticker ? 44 : isDoll ? bandMin : Math.max(60, targetDef.surfaces.floor.y + 18);
  const x = clamp(localX, 44, targetDef.rect.w - 44);
  const y = clamp(localY, minY, targetDef.rect.h - 14);

  if (found.roomId !== targetRoomId) {
    house.rooms[found.roomId].items.splice(found.index, 1);
    house.rooms[targetRoomId].items.push(found.item);
  }
  found.item.x = Math.round(x);
  found.item.y = Math.round(y);
  return true;
}

export function paintSurface(house, data, roomId, surface, swatchId) {
  const room = house.rooms[roomId];
  if (!room) return false;
  if (surface === "wallpaper") {
    if (!validSwatch(data, "wallpaper", swatchId)) return false;
    room.wallpaper = swatchId;
    return true;
  }
  if (surface !== "wall" && surface !== "floor") return false;
  if (!validSwatch(data, surface, swatchId)) return false;
  room[surface] = swatchId;
  if (surface === "wall") room.wallpaper = null;
  return true;
}

export function placeDecor(house, data, roomId, decorId, localX, localY) {
  const roomDef = roomById(data, roomId);
  const room = house.rooms[roomId];
  const decorDef = (data.catalog.decor || []).find((d) => d.id === decorId)
    || (data.catalog.stickers || []).find((s) => s.id === decorId);
  if (!roomDef || !room || !decorDef) return null;
  const isSticker = decorDef.kind === "sticker" || decorDef.id === "fairy-lights";
  const minY = isSticker ? 44 : roomDef.surfaces.floor.y + 20;
  const item = {
    uid: "decor:" + decorId + ":" + Date.now().toString(36) + ":" + Math.random().toString(36).slice(2, 6),
    id: decorId,
    kind: decorDef.kind || "decor",
    x: Math.round(clamp(localX, 50, roomDef.rect.w - 50)),
    y: Math.round(clamp(localY, minY, roomDef.rect.h - 14)),
    decor: true
  };
  room.items.push(item);
  return item;
}

export function removeItem(house, uid) {
  const found = findItem(house, uid);
  if (!found || !found.item.decor) return false;
  house.rooms[found.roomId].items.splice(found.index, 1);
  return true;
}

export function snapshotRoom(house, roomId) {
  const room = house.rooms[roomId];
  if (!room) return null;
  return JSON.parse(JSON.stringify(room));
}

export function restoreRoomSnapshot(house, roomId, snap) {
  if (!house.rooms[roomId] || !snap) return false;
  house.rooms[roomId] = JSON.parse(JSON.stringify(snap));
  return true;
}

export function resetRoom(house, data, roomId) {
  const def = roomById(data, roomId);
  if (!def || !house.rooms[roomId]) return { ok: false, reason: "no-room" };
  house.rooms[roomId] = defaultRoomState(def);
  return { ok: true };
}

export function cameraForRoom(data, roomId, viewW, viewH, margin = 12) {
  const def = roomById(data, roomId) || data.rooms[0];
  const r = def.rect;
  const availW = Math.max(120, viewW - margin * 2);
  const availH = Math.max(120, viewH - margin * 2);
  const scale = Math.min(availW / r.w, availH / r.h);
  const x = (viewW - r.w * scale) / 2 - r.x * scale;
  const y = (viewH - r.h * scale) / 2 - r.y * scale;
  return { x, y, scale };
}

// ---------------------------------------------------------------- Cast age groups + Doll Drawer
// ageGroup: "adult" | "child" | "baby" | "pet". Aria & Ken are the grown-up couple of the
// Ken romance + stork storyline; Maya, Leo and Sofia are the kid dolls (playground "kid dolls").
export const CAST = Object.freeze({
  aria: { ageGroup: "adult", scale: 1, home: "living_room" },
  partner_ken: { ageGroup: "adult", scale: 1, home: "living_room" },
  maya: { ageGroup: "child", scale: 0.72, home: "bedroom" },
  leo: { ageGroup: "child", scale: 0.72, home: "coffee_shop" },
  sofia: { ageGroup: "child", scale: 0.72, home: "flower_shop" },
  baby: { ageGroup: "baby", scale: 0.42, home: "bedroom" },
  sunny: { ageGroup: "pet", scale: 0.45, home: "living_room" },
  peaches: { ageGroup: "pet", scale: 0.45, home: "living_room" }
});
export const CAST_IDS = Object.freeze(Object.keys(CAST));
export const AGE_GROUPS = Object.freeze(["adult", "child", "baby", "pet"]);

export function ageGroupOf(dollId) {
  return CAST[dollId] ? CAST[dollId].ageGroup : null;
}
export function castScale(dollId) {
  return CAST[dollId] ? CAST[dollId].scale : 1;
}
export function isAdultDoll(dollId) {
  return ageGroupOf(dollId) === "adult";
}
/** Hard rule: only adult dolls may trigger romance hearts, the baby bump, or stork delivery. */
/** Design audit 4.1 name for the adults-only guardrail. */
export function canDollRomance(charDef) {
  if (typeof charDef === "string") return isAdultDoll(charDef);
  return Boolean(charDef && charDef.ageGroup === "adult");
}

export function canTriggerRomance(dollId) {
  return isAdultDoll(dollId);
}

export function babyIsBorn(house) {
  return Boolean(house && house.story && house.story.baby && house.story.baby.present);
}

function drawerList(house) {
  if (!Array.isArray(house.drawer)) house.drawer = [];
  house.drawer = [...new Set(house.drawer.filter((id) => CAST_IDS.includes(id)))];
  return house.drawer;
}

export function findDollLocation(house, dollId) {
  if (!house || !house.rooms) return null;
  for (const [roomId, room] of Object.entries(house.rooms)) {
    const item = (room.items || []).find((it) => it.id === dollId);
    if (item) return { roomId, item };
  }
  return null;
}

export function isStowed(house, dollId) {
  return drawerList(house).includes(dollId) && !findDollLocation(house, dollId);
}

/** Dolls/pets the drawer may show. Baby stays hidden until the stork delivered it. */
export function drawerCast(house) {
  return CAST_IDS.filter((id) => id !== "baby" || babyIsBorn(house));
}

export function dollStatus(house, dollId) {
  if (dollId === "baby" && !babyIsBorn(house)) return { state: "locked", roomId: null };
  const loc = findDollLocation(house, dollId);
  if (loc) return { state: "room", roomId: loc.roomId };
  if (drawerList(house).includes(dollId)) return { state: "drawer", roomId: null };
  return { state: "missing", roomId: null };
}

function removeDollEverywhere(house, dollId) {
  let kept = null;
  for (const room of Object.values(house.rooms || {})) {
    const idx = room.items.findIndex((it) => it.id === dollId);
    if (idx !== -1) {
      const [it] = room.items.splice(idx, 1);
      if (!kept) kept = it;
    }
    // drop accidental duplicates
    room.items = room.items.filter((it) => it.id !== dollId);
  }
  return kept;
}

function floorSpot(data, roomId, x, y) {
  const def = roomById(data, roomId);
  const bandMin = def.surfaces.floor.y + 24;
  return {
    x: Math.round(clamp(Number.isFinite(x) ? x : def.rect.w / 2, 44, def.rect.w - 44)),
    y: Math.round(clamp(Number.isFinite(y) ? y : def.rect.h - 70, bandMin, def.rect.h - 14))
  };
}

/** Bring a doll/pet (from the drawer or another room) into roomId at a floor spot. */
export function bringDollToRoom(house, data, dollId, roomId, x, y) {
  if (!CAST_IDS.includes(dollId)) return { ok: false, reason: "not-cast" };
  if (!roomById(data, roomId) || !house.rooms[roomId]) return { ok: false, reason: "no-room" };
  if (dollId === "baby" && !babyIsBorn(house)) return { ok: false, reason: "baby-not-born" };
  const list = drawerList(house);
  const existing = findDollLocation(house, dollId);
  const item = removeDollEverywhere(house, dollId) || {
    uid: "drawer:" + dollId,
    id: dollId,
    kind: ageGroupOf(dollId) === "pet" ? "pet" : "character",
    x: 0, y: 0, decor: false
  };
  let spot;
  if (Number.isFinite(x) && Number.isFinite(y)) {
    spot = floorSpot(data, roomId, x, y);
  } else {
    // Tap-summon with no drop point: pick a clean floor spot that isn't stacked on another doll.
    const others = house.rooms[roomId].items.filter((it) => CAST_IDS.includes(it.id));
    const base = floorSpot(data, roomId, undefined, undefined);
    const cands = [];
    for (const dy of [0, -40, 40, -80]) for (const dx of [0, 170, -170, 330, -330, 490, -490]) cands.push(floorSpot(data, roomId, base.x + dx, base.y + dy));
    const clear = (c) => others.every((o) => Math.abs(o.x - c.x) >= 110 || Math.abs(o.y - c.y) >= 50);
    spot = cands.find(clear) || cands.reduce((best, c) => {
      const d = (q) => Math.min(...others.map((o) => Math.hypot(o.x - q.x, (o.y - q.y) * 2)), 1e9);
      return d(c) > d(best) ? c : best;
    }, cands[0]);
  }
  item.x = spot.x;
  item.y = spot.y;
  house.rooms[roomId].items.push(item);
  house.drawer = list.filter((id) => id !== dollId);
  house.activeDollId = dollId;
  return { ok: true, from: existing ? existing.roomId : "drawer", roomId, x: spot.x, y: spot.y };
}

/** Put a doll/pet away into the Doll Drawer. */
export function stowDoll(house, dollId) {
  if (!CAST_IDS.includes(dollId)) return { ok: false, reason: "not-cast" };
  if (dollId === "baby" && !babyIsBorn(house)) return { ok: false, reason: "baby-not-born" };
  const list = drawerList(house);
  const loc = findDollLocation(house, dollId);
  removeDollEverywhere(house, dollId);
  if (!list.includes(dollId)) list.push(dollId);
  if (house.activeDollId === dollId) {
    const room = loc ? house.rooms[loc.roomId] : null;
    const next = room && room.items.find((it) => CAST_IDS.includes(it.id) && isAdultDoll(it.id))
      || room && room.items.find((it) => CAST_IDS.includes(it.id))
      || null;
    house.activeDollId = next ? next.id : (dollId === "aria" ? "partner_ken" : "aria");
    if (list.includes(house.activeDollId)) house.activeDollId = "aria" === dollId ? "partner_ken" : "aria";
  }
  return { ok: true, from: loc ? loc.roomId : null };
}

/**
 * Keep every cast member in exactly one place: one room or the drawer.
 * Repairs duplicates (e.g. after Reset Room restored a doll that lives elsewhere or is stowed),
 * un-stows a baby that is not born, and re-homes missing dolls.
 */
// Props that used to float (old default spots) get seated on their surface, unless the player moved them.
const PROP_RESEAT = [
  ["coffee_shop", "coffee-cup", 420, 430, 520, 292],
  ["coffee_shop", "cream-jug", 560, 430, 640, 292],
  ["coffee_shop", "sugar-bowl", 680, 430, 735, 292],
  ["coffee_shop", "whipped-cream", 800, 430, 985, 300],
  ["doctors_office", "stethoscope-prop", 230, 465, 84, 340],
  ["doctors_office", "thermometer-prop", 320, 465, 55, 352],
  ["doctors_office", "bandage-prop", 410, 465, 112, 356],
  ["sports_zone", "baseball-bat", 1120, 550, 1290, 520],
  ["coffee_shop", "leo", 1180, 535, 1060, 560]
];
export function reseatProps(house) {
  if (!house || !house.rooms) return house;
  for (const [rid, id, ox, oy, nx, ny] of PROP_RESEAT) {
    const room = house.rooms[rid];
    if (!room || !Array.isArray(room.items)) continue;
    for (const it of room.items) {
      if (it.id === id && Math.abs(it.x - ox) < 1 && Math.abs(it.y - oy) < 1) { it.x = nx; it.y = ny; }
    }
  }
  return house;
}

export function reconcileCast(house, data) {
  reseatProps(house);
  if (!house || !house.rooms) return house;
  const list = drawerList(house);
  const born = babyIsBorn(house);
  if (!born) {
    house.drawer = list.filter((id) => id !== "baby");
    for (const room of Object.values(house.rooms)) room.items = room.items.filter((it) => it.id !== "baby");
  }
  for (const id of CAST_IDS) {
    if (id === "baby" && !born) continue;
    const spots = [];
    for (const [roomId, room] of Object.entries(house.rooms)) {
      for (const it of room.items) if (it.id === id) spots.push({ roomId, it });
    }
    const stowed = house.drawer.includes(id);
    if (stowed) {
      // stowed wins: drop any copies a reset put back into rooms
      for (const s of spots) house.rooms[s.roomId].items = house.rooms[s.roomId].items.filter((it) => it !== s.it);
      continue;
    }
    if (spots.length > 1) {
      // keep the copy outside its default home if there is one (it was moved), else the first
      const home = CAST[id].home;
      const keep = spots.find((s) => s.roomId !== home) || spots[0];
      for (const s of spots) if (s !== keep) house.rooms[s.roomId].items = house.rooms[s.roomId].items.filter((it) => it !== s.it);
    } else if (spots.length === 0) {
      const home = CAST[id].home;
      const def = roomById(data, home);
      if (def && house.rooms[home]) {
        const src = (def.items || []).find((it) => it.id === id) || { x: def.rect.w / 2, y: def.rect.h - 70 };
        house.rooms[home].items.push({ uid: home + ":" + id + ":rehome", id, kind: ageGroupOf(id) === "pet" ? "pet" : "character", x: src.x, y: src.y, decor: false });
      }
    }
  }
  if (CAST_IDS.includes(house.activeDollId) && isStowed(house, house.activeDollId)) {
    const here = house.rooms[house.currentRoom];
    const alt = here && here.items.find((it) => CAST_IDS.includes(it.id));
    house.activeDollId = alt ? alt.id : "aria";
    if (isStowed(house, house.activeDollId)) house.activeDollId = CAST_IDS.find((id) => !isStowed(house, id) && (id !== "baby" || born)) || "aria";
  }
  return house;
}
