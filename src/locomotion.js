// Pure tap-to-walk state + Designer sprite path contract. No DOM.

export const WALK_SPEED = 220;
export const SOCIAL_SPACING = 110;
export const TAP_MAX_TRAVEL_PX = 12;
export const SOCIAL_CYCLE = Object.freeze(["wave", "chat", "hug", "play"]);
export const ARRIVE_EPS = 4;
export const DOLL_IDS = Object.freeze(["aria", "partner_ken", "maya", "leo", "sofia", "baby", "sunny", "peaches"]);

export const DEFAULT_DOLL_NAMES = Object.freeze({
  aria: "Aria",
  partner_ken: "Ken",
  baby: "Baby",
  maya: "Maya",
  leo: "Leo",
  sofia: "Sofia",
  sunny: "Sunny",
  peaches: "Peaches",
  santa: "Santa",
  stork: "Stork"
});

export const NAME_PRESETS = Object.freeze(["Aria", "Ken", "Sunny", "Daisy", "Poppy", "Luna", "Honey", "Pip", "Star", "Joy", "Coco", "Milo"]);

export const SPRITE_ANCHOR = Object.freeze([0.5, 1.0]);

export function spritePaths(id, opts = {}) {
  const belly = Boolean(opts.belly) && id === "aria";
  return {
    anchor: SPRITE_ANCHOR,
    fallback: "assets/characters/" + id + ".webp",
    walkSheet: belly ? "assets/characters/aria/belly_walk_sheet.webp" : "assets/characters/" + id + "/walk_sheet.webp",
    idle: belly ? "assets/characters/aria/belly_idle.webp" : "assets/characters/" + id + "/idle.webp",
    sit: "assets/characters/" + id + "/sit.webp",
    interact: "assets/characters/" + id + "/interact.webp",
    happy: belly ? "assets/characters/aria/belly_happy.webp" : "assets/characters/" + id + "/happy.webp",
    wave: "assets/characters/" + id + "/wave.webp",
    hug: "assets/characters/" + id + "/hug.webp",
    sleep: id === "baby" ? "assets/characters/baby/sleep.webp" : null,
    flySheet: id === "stork" ? "assets/characters/stork/fly_sheet.webp" : null,
    walkSheetSize: (id === "sunny" || id === "peaches") ? { w: 2048, h: 512, frames: 4 } : { w: 2048, h: 1024, frames: 4 },
    facingRight: true
  };
}

const POSE_FILES = Object.freeze({
  aria: ["idle", "sit", "interact", "happy", "wave", "hug", "belly_idle", "belly_happy"],
  maya: ["idle", "sit", "interact", "happy", "wave", "hug"],
  leo: ["idle", "sit", "interact", "happy", "wave", "hug"],
  sofia: ["idle", "sit", "interact", "happy", "wave", "hug"],
  partner_ken: ["idle", "sit", "interact", "happy", "wave", "hug"],
  sunny: ["idle", "sit", "happy"],
  peaches: ["idle", "sit", "happy"],
  baby: ["idle", "happy", "sleep", "feed"],
  santa: ["idle", "wave", "happy"],
  stork: ["idle", "deliver"]
});

export function poseSprite(id, pose, opts = {}) {
  const paths = spritePaths(id, opts);
  const belly = Boolean(opts.belly) && id === "aria";
  if (pose === "walk" || pose === "walk1" || pose === "walk2") {
    if (id === "stork") return paths.flySheet;
    if (id === "baby" || id === "santa") return paths.idle;
    return paths.walkSheet;
  }
  if (pose === "fly" && paths.flySheet) return paths.flySheet;
  if (pose === "deliver" && id === "stork") return "assets/characters/stork/deliver.webp";
  if (pose === "feed" && id === "baby") return "assets/characters/baby/feed.webp";
  if (pose === "sleep" && paths.sleep) return paths.sleep;
  const available = POSE_FILES[id] || ["idle"];
  let wanted = pose || "idle";
  if (belly && (wanted === "idle" || wanted === "happy")) wanted = "belly_" + wanted;
  if (available.includes(wanted)) {
    if (wanted === "belly_idle") return paths.idle;
    if (wanted === "belly_happy") return paths.happy;
    return "assets/characters/" + id + "/" + wanted + ".webp";
  }
  if ((wanted === "wave" || wanted === "hug" || wanted === "interact" || wanted === "sit") && available.includes("happy")) {
    return paths.happy;
  }
  return paths.idle;
}

export function nameKey(dollId) {
  return dollId === "partner" ? "partner_ken" : dollId;
}

export function sanitizeDollNames(input) {
  const keys = ["aria", "maya", "leo", "sofia", "partner_ken", "baby", "sunny", "peaches"];
  const out = {};
  for (const k of keys) out[k] = DEFAULT_DOLL_NAMES[k];
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  const src = { ...input };
  if (typeof src.partner === "string" && src.partner_ken === undefined) src.partner_ken = src.partner;
  for (const k of keys) {
    if (typeof src[k] !== "string") continue;
    let clean = src[k].replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
    const chars = Array.from(clean);
    if (chars.length > 16) clean = chars.slice(0, 16).join("");
    out[k] = clean || DEFAULT_DOLL_NAMES[k];
  }
  return out;
}

export function displayName(names, dollId) {
  const n = sanitizeDollNames(names);
  const key = nameKey(dollId);
  return n[key] || n[dollId] || dollId;
}

export function createWalkState(dollId = "aria", x = 520, y = 545) {
  return {
    dollId,
    roomId: "living_room",
    x,
    y,
    targetX: x,
    targetY: y,
    facing: 1,
    phase: "idle",
    intent: null,
    targetId: null,
    anim: "idle",
    stride: 0,
    arrivedAction: null
  };
}

export function facingFor(fromX, toX, current = 1) {
  if (toX < fromX - 1) return -1;
  if (toX > fromX + 1) return 1;
  return current === -1 ? -1 : 1;
}

export function startWalk(walk, dest) {
  const targetX = Number(dest.x);
  const targetY = Number.isFinite(dest.y) ? Number(dest.y) : walk.y;
  walk.targetX = targetX;
  walk.targetY = targetY;
  walk.facing = facingFor(walk.x, targetX, walk.facing);
  walk.intent = dest.intent || "floor";
  walk.targetId = dest.targetId || null;
  walk.arrivedAction = dest.anim || dest.action || null;
  walk.roomId = dest.roomId || walk.roomId;
  const dist = Math.hypot(targetX - walk.x, targetY - walk.y);
  if (dist <= ARRIVE_EPS) {
    walk.phase = dest.intent && dest.intent !== "floor" ? "interacting" : "idle";
    walk.anim = walk.phase === "interacting" ? (dest.anim || "interact") : "idle";
    walk.x = targetX;
    walk.y = targetY;
  } else {
    walk.phase = "walking";
    walk.anim = "walk";
  }
  return walk;
}

export function stepWalk(walk, dtSec) {
  if (!walk || walk.phase !== "walking") return { arrived: false, walk };
  const dx = walk.targetX - walk.x;
  const dy = walk.targetY - walk.y;
  const dist = Math.hypot(dx, dy);
  const step = WALK_SPEED * Math.max(0, dtSec);
  walk.stride = (walk.stride || 0) + dtSec;
  if (dist <= Math.max(ARRIVE_EPS, step)) {
    walk.x = walk.targetX;
    walk.y = walk.targetY;
    const social = walk.intent === "doll";
    const object = walk.intent === "object";
    walk.phase = social || object ? "interacting" : "idle";
    walk.anim = social ? (walk.arrivedAction || "wave") : object ? "interact" : "idle";
    return { arrived: true, walk };
  }
  walk.x += (dx / dist) * step;
  walk.y += (dy / dist) * step;
  walk.facing = facingFor(walk.x, walk.targetX, walk.facing);
  walk.anim = "walk";
  return { arrived: false, walk };
}

export function finishInteraction(walk) {
  if (!walk) return walk;
  walk.phase = "idle";
  walk.anim = "idle";
  walk.intent = null;
  walk.targetId = null;
  walk.arrivedAction = null;
  return walk;
}

export const STATION_ANCHORS = Object.freeze({
  living_room: { shop_shelf: { x: 1180, y: 540 }, outdoor_door: { x: 180, y: 540 }, ken_hangout: { x: 700, y: 545 }, dance_spot: { x: 670, y: 560 }, sofa: { x: 670, y: 545 } },
  bedroom: { bed: { x: 320, y: 545 }, vanity: { x: 670, y: 535 }, nursery_corner: { x: 1060, y: 540 }, baby_changing_table: { x: 1310, y: 540 } },
  coffee_shop: { keurig: { x: 300, y: 530 }, counter_toppings: { x: 620, y: 530 }, customer_spot: { x: 1100, y: 535 }, date_table: { x: 1120, y: 535 } },
  flower_shop: { flower_buckets: { x: 320, y: 540 }, wrapping_table: { x: 760, y: 540 }, customer_spot: { x: 1120, y: 535 } },
  art_room: { easel: { x: 240, y: 530 }, gallery_wall: { x: 680, y: 520 } },
  winter_room: { tree_spot: { x: 280, y: 540 }, fireplace: { x: 495, y: 530 }, snowman_spot: { x: 760, y: 540 }, santa_button: { x: 500, y: 520 } },
  doctors_office: { checkup_table: { x: 640, y: 540 }, baby_checkup_table: { x: 700, y: 540 }, tool_tray: { x: 320, y: 530 } },
  playground: { slide: { x: 250, y: 540 }, seesaw: { x: 680, y: 540 }, swings: { x: 852, y: 540 }, baby_swing: { x: 1096, y: 540 }, sandbox: { x: 1185, y: 545 } },
  sports_zone: { basketball: { x: 340, y: 545 }, soccer: { x: 720, y: 545 }, baseball: { x: 1140, y: 545 }, softball: { x: 1140, y: 545 } }
});

export function stationAnchor(roomId, station, fallbackX, fallbackY) {
  const room = STATION_ANCHORS[roomId] || {};
  if (room[station]) return { ...room[station] };
  return { x: fallbackX, y: fallbackY };
}

export function nextSocialAction(cycleState, targetId) {
  const prev = cycleState[targetId] || 0;
  const action = SOCIAL_CYCLE[prev % SOCIAL_CYCLE.length];
  cycleState[targetId] = (prev + 1) % SOCIAL_CYCLE.length;
  return action;
}

export function socialPose(action) {
  if (action === "chat") return "interact";
  if (action === "play") return "happy";
  if (action === "hug") return "hug";
  return "wave";
}

export function besideTarget(activeX, targetX, spacing = SOCIAL_SPACING) {
  return targetX + (activeX <= targetX ? -spacing : spacing);
}

// ---------------------------------------------------------------- 2.5D floor-plane depth
export const DEPTH_SCALE_BACK = 0.82;
export const DEPTH_SCALE_FRONT = 1.05;

// Walkable floor band in room-local coordinates: from just in front of the back-wall
// baseboard / furniture line (floorMinY) to near the front floor edge (floorMaxY).
export function floorBand(room) {
  const floorY = room && room.surfaces && room.surfaces.floor ? room.surfaces.floor.y : 400;
  const h = room && room.rect ? room.rect.h : 620;
  const floorMinY = floorY + 24;
  const floorMaxY = Math.max(floorMinY + 40, h - 14);
  return { floorMinY, floorMaxY };
}

export function clampToFloorBand(room, x, y) {
  const { floorMinY, floorMaxY } = floorBand(room);
  const w = room && room.rect ? room.rect.w : 1000;
  const cx = Math.max(50, Math.min(w - 50, Number.isFinite(x) ? x : w / 2));
  const cy = Math.max(floorMinY, Math.min(floorMaxY, Number.isFinite(y) ? y : floorMaxY));
  return { x: cx, y: cy };
}

export function depthT(room, footY) {
  const { floorMinY, floorMaxY } = floorBand(room);
  const t = (footY - floorMinY) / (floorMaxY - floorMinY);
  return Math.max(0, Math.min(1, Number.isFinite(t) ? t : 1));
}

export function depthScale(room, footY) {
  return DEPTH_SCALE_BACK + depthT(room, footY) * (DEPTH_SCALE_FRONT - DEPTH_SCALE_BACK);
}

// Painter's order: smaller foot y (further back) draws first, larger y (closer) on top.
export function depthSort(items, yOf = (it) => it.y) {
  return items
    .map((it, i) => ({ it, i, y: yOf(it) }))
    .sort((a, b) => (a.y - b.y) || (a.i - b.i))
    .map((e) => e.it);
}

export function depthZIndex(footY) {
  return Math.round(footY);
}

// 2.5D interaction anchors: depth (0 = back of walkable floor, 1 = front edge) for each station.
export const STATION_DEPTH = Object.freeze({
  shop_shelf: 0.12, outdoor_door: 0.2, ken_hangout: 0.55, dance_spot: 0.6, sofa: 0.3,
  bed: 0.3, nursery_corner: 0.18, baby_changing_table: 0.22,
  keurig: 0.14, counter_toppings: 0.14, customer_spot: 0.5, date_table: 0.42,
  flower_buckets: 0.16, wrapping_table: 0.3, customer_spot_flower: 0.5,
  easel: 0.28, gallery_wall: 0.1,
  tree_spot: 0.16, snowman_spot: 0.3, santa_button: 0.2,
  checkup_table: 0.22, baby_checkup_table: 0.22, tool_tray: 0.14,
  slide: 0.3, swings: 0.36, baby_swing: 0.36, sandbox: 0.7, seesaw: 0.55,
  basketball: 0.4, soccer: 0.55, baseball: 0.45, softball: 0.45
});

export function stationInteractionAnchor(room, station, fallbackX, fallbackY) {
  const base = stationAnchor(room.id, station, fallbackX, fallbackY);
  const { floorMinY, floorMaxY } = floorBand(room);
  const depth = STATION_DEPTH[station];
  const y = depth == null ? base.y : floorMinY + depth * (floorMaxY - floorMinY);
  return clampToFloorBand(room, base.x, y);
}

// Where the active doll stands to interact with a floor prop/object: at the object's own depth.
export function objectInteractionAnchor(room, item) {
  const { floorMinY } = floorBand(room);
  const y = Math.max(item.y, floorMinY);
  return clampToFloorBand(room, item.x, y);
}

// Where the active doll stands beside another doll: same depth as that doll.
export function dollInteractionAnchor(room, activeX, target) {
  return clampToFloorBand(room, besideTarget(activeX, target.x), target.y);
}
