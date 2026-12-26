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
        if (items.length) dst.items = items;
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
    return sanitizeHouse(JSON.parse(text), data);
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
