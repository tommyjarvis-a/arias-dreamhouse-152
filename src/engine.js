// Pure dollhouse state + drag/snap math. No DOM access, so Node tests can import it.
export const SCHEMA = 1;
export const SAVE_KEY = "dreamhouse152.save.v1";

export function roomById(data, id) {
  return data.rooms.find((r) => r.id === id) || null;
}

export function defaultRoomState(room) {
  return {
    wall: room.defaults.wall,
    floor: room.defaults.floor,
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

export function createHouse(data) {
  const rooms = {};
  for (const room of data.rooms) rooms[room.id] = defaultRoomState(room);
  return {
    schema: SCHEMA,
    currentRoom: data.rooms.some((r) => r.id === "kitchen-bakery") ? "kitchen-bakery" : data.rooms[0].id,
    mode: "play",
    muted: false,
    rooms
  };
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

export function cloneHouse(state) {
  return clone(state);
}

const WALL_IDS = (data) => new Set(data.swatches.walls.map((s) => s.id));
const FLOOR_IDS = (data) => new Set(data.swatches.floors.map((s) => s.id));

export function paintSurface(state, data, roomId, surface, swatchId) {
  const room = state.rooms[roomId];
  if (!room) return { ok: false, reason: "no-room" };
  if (surface !== "wall" && surface !== "floor") return { ok: false, reason: "bad-surface" };
  const allowed = surface === "wall" ? WALL_IDS(data) : FLOOR_IDS(data);
  if (!allowed.has(swatchId)) return { ok: false, reason: "bad-swatch" };
  room[surface] = swatchId;
  return { ok: true, roomId, surface, swatchId };
}

export function surfaceAt(roomDef, x, y) {
  const w = roomDef.surfaces.wall;
  const f = roomDef.surfaces.floor;
  if (x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h) return "floor";
  if (x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h) return "wall";
  return null;
}

let decorSeq = 1;
export function placeDecor(state, data, roomId, decorId, x, y) {
  const room = state.rooms[roomId];
  const def = roomById(data, roomId);
  if (!room || !def) return { ok: false, reason: "no-room" };
  if (!data.catalog.decor[decorId]) return { ok: false, reason: "bad-decor" };
  const p = clampToRoom(def, x, y);
  const item = {
    uid: roomId + ":decor:" + decorId + ":" + decorSeq++,
    id: decorId,
    kind: "decor",
    x: p.x,
    y: p.y,
    decor: true
  };
  room.items.push(item);
  return { ok: true, item };
}

export function resetRoom(state, data, roomId) {
  const def = roomById(data, roomId);
  if (!def || !state.rooms[roomId]) return { ok: false, reason: "no-room" };
  state.rooms[roomId] = defaultRoomState(def);
  return { ok: true, roomId };
}

export function clampToRoom(roomDef, x, y, margin = 36) {
  const maxX = roomDef.rect.w - margin;
  const minY = 80;
  const maxY = roomDef.rect.h - 18;
  return {
    x: Math.min(maxX, Math.max(margin, x)),
    y: Math.min(maxY, Math.max(minY, y))
  };
}

export function isOutOfBounds(roomDef, x, y, slack = 40) {
  return x < -slack || y < -slack || x > roomDef.rect.w + slack || y > roomDef.rect.h + slack;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function findSnapZone(roomDef, itemId, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const z of roomDef.zones || []) {
    if (!z.accepts.includes(itemId)) continue;
    const d = dist(x, y, z.x, z.y);
    if (d <= z.r && d < bestD) {
      best = z;
      bestD = d;
    }
  }
  return best;
}

export function compatibleZones(roomDef, itemId) {
  return (roomDef.zones || []).filter((z) => z.accepts.includes(itemId));
}

// Resolve a drop in room-local coordinates.
// Returns { action: "snap"|"place"|"snapback", x, y, zone, reaction }
export function resolveDrop(roomDef, item, x, y, origin) {
  if (isOutOfBounds(roomDef, x, y)) {
    return { action: "snapback", x: origin.x, y: origin.y, zone: null, reaction: null };
  }
  const zone = findSnapZone(roomDef, item.id, x, y);
  if (zone) {
    return {
      action: "snap",
      x: zone.x,
      y: zone.y,
      zone: zone.id,
      reaction: reactionFor(zone, item)
    };
  }
  const p = clampToRoom(roomDef, x, y);
  return { action: "place", x: p.x, y: p.y, zone: null, reaction: null };
}

export function reactionFor(zone, item) {
  if (!zone) return null;
  if (zone.kind === "oven" && (item.id === "cupcake" || item.id === "mixing-bowl")) return "bake.ding";
  if (zone.kind === "pool") return "pool.splash";
  if (zone.kind === "mirror") return "salon.snip";
  if (zone.kind === "garden") return "sparkle.cue";
  if (zone.kind === "stage") return "sparkle.cue";
  if (zone.kind === "outfit") return "sparkle.cue";
  if (zone.kind === "chair" || zone.kind === "counter") return "sparkle.cue";
  return "sparkle.cue";
}

export function moveItem(state, roomId, uid, x, y) {
  const room = state.rooms[roomId];
  if (!room) return false;
  const item = room.items.find((it) => it.uid === uid);
  if (!item) return false;
  item.x = x;
  item.y = y;
  return true;
}

export function sanitizeHouse(raw, data) {
  const fresh = createHouse(data);
  if (!raw || typeof raw !== "object" || raw.schema !== SCHEMA || !raw.rooms || typeof raw.rooms !== "object") {
    return fresh;
  }
  const walls = WALL_IDS(data);
  const floors = FLOOR_IDS(data);
  for (const def of data.rooms) {
    const saved = raw.rooms[def.id];
    if (!saved || typeof saved !== "object") continue;
    const room = fresh.rooms[def.id];
    if (walls.has(saved.wall)) room.wall = saved.wall;
    if (floors.has(saved.floor)) room.floor = saved.floor;
    if (Array.isArray(saved.items)) {
      const items = [];
      for (const it of saved.items) {
        if (!it || typeof it !== "object") continue;
        if (typeof it.uid !== "string" || typeof it.id !== "string") continue;
        if (!Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
        const known = data.catalog.characters[it.id] || data.catalog.props[it.id] || data.catalog.decor[it.id];
        if (!known) continue;
        const p = clampToRoom(def, it.x, it.y);
        items.push({
          uid: it.uid,
          id: it.id,
          kind: typeof it.kind === "string" ? it.kind : "prop",
          x: p.x,
          y: p.y,
          decor: !!it.decor
        });
      }
      if (items.length) room.items = items;
    }
  }
  if (typeof raw.currentRoom === "string" && fresh.rooms[raw.currentRoom]) fresh.currentRoom = raw.currentRoom;
  if (raw.mode === "edit" || raw.mode === "play") fresh.mode = raw.mode;
  if (typeof raw.muted === "boolean") fresh.muted = raw.muted;
  return fresh;
}

export function cameraForRoom(data, roomId, viewW, viewH) {
  const room = roomById(data, roomId);
  if (!room || viewW <= 0 || viewH <= 0) return { x: 0, y: 0, scale: 1 };
  const pad = 8;
  const scale = Math.min((viewW - pad * 2) / room.rect.w, (viewH - pad * 2) / room.rect.h);
  const cx = room.rect.x + room.rect.w / 2;
  const cy = room.rect.y + room.rect.h / 2;
  return {
    scale,
    x: viewW / 2 - cx * scale,
    y: viewH / 2 - cy * scale
  };
}
