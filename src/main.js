import {
  cameraForRoom,
  clamp,
  moveItem,
  paintSurface,
  placeDecor,
  removeItem,
  resetRoom,
  restoreRoomSnapshot,
  roomAtWorldPoint,
  roomById,
  snapshotRoom,
  surfaceAt
} from "./engine.js";
import {
  BABY_NEED_ICONS,
  DOCTOR_PATIENTS,
  DOCTOR_TOOLS,
  PLAYGROUND_EQUIPMENT,
  SPORTS_GAMES,
  WINTER_DECORS,
  addCoffeeTopping,
  addKenHeart,
  advanceStorkDelivery,
  applyDoctorTool,
  attemptSport,
  brewCoffee,
  buyShopItem,
  completeDoctorCheckup,
  createCoffeeState,
  createDoctorState,
  createFlowerState,
  createSportsState,
  deliverBouquet,
  fulfillBabyNeed,
  isDecemberHighlight,
  isItemUnlocked,
  pickFlowerStem,
  playOnEquipment,
  replayStoryline,
  serveCoffee,
  toggleWinterDecor,
  triggerSantaEvent,
  SPORT_SFX,
  SPECIALTY_SFX,
  wrapBouquet
} from "./features.js";
import {
  NAME_PRESETS,
  createWalkState,
  displayName,
  finishInteraction,
  poseSprite,
  sanitizeDollNames,
  spritePaths,
  besideTarget,
  nextSocialAction,
  socialPose,
  startWalk,
  stationAnchor,
  stepWalk
} from "./locomotion.js";
import {
  listDrawings,
  loadHouseAsync,
  saveDrawing,
  saveHouse,
  saveHouseAsync,
  setDrawingPlacement
} from "./storage.js";
import { AudioManager } from "./audio.js";
import { furnitureSvg, itemSvg, patternDefs } from "./art.js";

const VERSION_FALLBACK = "0.2.0-v1core";
const CHANGELOG_KEY = "dreamhouse152.changelog.seen";
const SVG_NS = "http://www.w3.org/2000/svg";

const CHANGELOG = {
  version: VERSION_FALLBACK,
  items: [
    { icon: "🏡" },
    { icon: "☕" },
    { icon: "💐" },
    { icon: "🩺" },
    { icon: "🏀" },
    { icon: "❄️" },
    { icon: "🛝" },
    { icon: "🎨" },
    { icon: "💖" }
  ]
};

const EASEL_COLORS = [
  "#FF5CA8", "#5CD4E8", "#7CE0B8", "#FFD55E",
  "#C5A3FF", "#D9A46E", "#3B2840", "#FFF8F0", "#FF8A75"
];

const state = {
  data: null,
  house: null,
  version: VERSION_FALLBACK,
  camera: { x: 0, y: 0, scale: 1 },
  anim: null,
  drag: null,
  editTab: "paint",
  eraserActive: false,
  undoStack: [],
  resetArmedUntil: 0,
  swCache: null,
  swPackCache: null,
  swStatus: "unsupported",
  saveTimer: null,
  walk: createWalkState("aria", 520, 545),
  walkRaf: 0,
  walkLast: 0,
  press: null,
  artReady: false,
  renameTarget: "aria",
  socialCycle: {},
  lastKenHeartAt: 0,
  coffee: createCoffeeState(0),
  flower: createFlowerState(0),
  doctor: createDoctorState("maya"),
  sports: createSportsState("basketball"),
  drawingsCache: [], // [{ id, dataUrl, placement }]
  selectedGalleryFrame: null,
  easel: {
    color: "#FF5CA8",
    size: 12,
    stamp: null,
    drawing: false,
    pointerId: null,
    strokes: [],
    clearArmedUntil: 0
  }
};

const audio = new AudioManager({
  persistMute(m) {
    if (state.house) {
      state.house.muted = Boolean(m);
      if (state.house.settings) state.house.settings.audio = !m;
      persist();
    }
  }
});

const $ = (sel) => document.querySelector(sel);

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (parent) parent.appendChild(node);
  return node;
}

// ---------------------------------------------------------------- Boot & Persistence
async function boot() {
  const [roomsRes, verRes] = await Promise.all([
    fetch("src/data/rooms.json"),
    fetch("version.json").catch(() => null)
  ]);
  state.data = await roomsRes.json();
  if (verRes && verRes.ok) {
    try {
      const v = await verRes.json();
      if (v && v.version) state.version = v.version;
    } catch {}
  }
  $("#app-version").textContent = state.version;

  state.house = await loadHouseAsync(state.data);
  state.house.dollNames = sanitizeDollNames(state.house.dollNames);
  if (!state.house.activeDollId) state.house.activeDollId = "aria";
  try {
    const artRes = await fetch("assets/manifest.json");
    if (artRes.ok) {
      const artManifest = await artRes.json();
      state.artReady = Boolean(artManifest && artManifest.status === "ready");
    }
  } catch { state.artReady = false; }
  syncWalkToActiveDoll();
  audio.setMuted(Boolean(state.house.muted));
  audio.bindUnlock();
  audio.loadManifest().then(() => {
    if (state.house) audio.setRoomBgm(state.house.currentRoom, 400).catch(() => null);
  }).catch(() => null);

  await loadGalleryDrawings();
  renderWorld();
  buildEditTray();
  buildMap();
  buildRoster();
  buildEaselColors();
  bindUi();
  setMode(state.house.mode || "play", false);
  updateHud();
  layout();
  goToRoom(state.house.currentRoom, false);
  renderStationDock();
  maybeShowWhatsNew();
  showWelcomeCredit();
  registerSw();
  exposeDebug();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPersist();
  });
}

function persist() {
  if (!state.house) return;
  saveHouse(state.house);
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    saveHouseAsync(state.house).catch(() => null);
  }, 250);
}

function flushPersist() {
  if (!state.house) return;
  clearTimeout(state.saveTimer);
  saveHouse(state.house);
  saveHouseAsync(state.house).catch(() => null);
}

// ---------------------------------------------------------------- Service Worker
function askCacheInfo(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 1500);
    ch.port1.onmessage = (e) => { clearTimeout(timer); resolve(e.data || null); };
    try { worker.postMessage({ type: "GET_CACHE_INFO" }, [ch.port2]); }
    catch { clearTimeout(timer); resolve(null); }
  });
}

async function refreshSwCache() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const worker = navigator.serviceWorker.controller || (reg && (reg.active || reg.waiting || reg.installing));
    if (!worker) return;
    const info = await askCacheInfo(worker);
    if (info && info.shell) {
      state.swCache = info.shell;
      state.swPackCache = info.packs || null;
      state.swStatus = navigator.serviceWorker.controller ? "controlled" : "registered";
    }
  } catch {}
}

function registerSw() {
  if (!("serviceWorker" in navigator)) return;
  state.swStatus = "registering";
  navigator.serviceWorker.register("./sw.js").then(() => {
    state.swStatus = navigator.serviceWorker.controller ? "controlled" : "registered";
    refreshSwCache();
  }).catch(() => { state.swStatus = "error"; });
  navigator.serviceWorker.addEventListener("controllerchange", () => refreshSwCache());
}

// ---------------------------------------------------------------- Helpers
function currentDef() {
  return roomById(state.data, state.house.currentRoom) || state.data.rooms[0];
}

function swatchById(id) {
  const sw = state.data.swatches;
  return (sw.walls || []).find((s) => s.id === id)
    || (sw.wallpapers || []).find((s) => s.id === id)
    || (sw.floors || []).find((s) => s.id === id)
    || null;
}

function showCelebration(text, ms = 2200) {
  const b = $("#celebration-banner");
  b.textContent = text;
  b.hidden = false;
  clearTimeout(b._timer);
  b._timer = setTimeout(() => { b.hidden = true; }, ms);
}

function updateHud() {
  const bal = (state.house.cash && state.house.cash.balance) || 0;
  $("#cash-balance").textContent = String(bal);
  const shopBal = $("#shop-cash-display");
  if (shopBal) shopBal.textContent = String(bal);
  updateElevator();
  updateEdgeArrows();
  updateParentLabels();
}

// ---------------------------------------------------------------- Gallery (IndexedDB Blobs)
function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    if (!blob) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function loadGalleryDrawings() {
  try {
    const list = await listDrawings();
    const out = [];
    for (const rec of list) {
      const dataUrl = await blobToDataUrl(rec.blob);
      out.push({ id: rec.id, dataUrl, placement: rec.placement || { roomId: "art_room", frameId: null }, createdAt: rec.createdAt || 0 });
    }
    state.drawingsCache = out;
    syncDrawingsMetaToHouse();
  } catch {
    state.drawingsCache = [];
  }
}

function syncDrawingsMetaToHouse() {
  if (!state.house) return;
  state.house.drawings = state.drawingsCache.map((d) => ({
    id: d.id,
    createdAt: d.createdAt || Date.now(),
    placement: d.placement || { roomId: "art_room", frameId: null }
  }));
}

function placedDrawingsMap() {
  const map = {};
  for (const d of state.drawingsCache) {
    if (d.placement && d.placement.roomId === "art_room" && d.placement.frameId) {
      map[d.placement.frameId] = d;
    }
  }
  return map;
}

// ---------------------------------------------------------------- SVG World Rendering (L0-L3)
function renderWorld() {
  const svg = $("#scene");
  const world = $("#world");
  world.innerHTML = "";
  let defs = svg.querySelector("defs");
  if (!defs) {
    defs = el("defs");
    svg.insertBefore(defs, world);
  }
  defs.innerHTML = patternDefs();

  // L0: Coastal backdrop
  const l0 = el("g", { id: "layer-l0" }, world);
  el("rect", { x: -400, y: -300, width: state.data.world.width + 800, height: state.data.world.height + 600, fill: "#D8F4FA" }, l0);

  // L1-L3 per room
  const roomsGroup = el("g", { id: "layer-rooms" }, world);
  for (const room of state.data.rooms) {
    drawRoom(roomsGroup, room);
  }
}

function drawRoom(parent, room) {
  const rs = state.house.rooms[room.id];
  const g = el("g", {
    class: "room-group",
    "data-room-id": room.id,
    "data-testid": "room-" + room.id,
    transform: `translate(${room.rect.x}, ${room.rect.y})`
  }, parent);

  const wallSw = swatchById(rs.wallpaper || rs.wall) || { color: "#FFF8F0", pattern: "plain" };
  const floorSw = swatchById(rs.floor) || { color: "#D9A46E", pattern: "planks" };
  const defaults = room.defaults || {};

  if (state.artReady) {
    g.classList.add("has-plate");
    el("image", {
      href: "assets/rooms/" + room.id + ".webp",
      x: 0,
      y: 0,
      width: room.rect.w,
      height: room.rect.h,
      preserveAspectRatio: "none",
      class: "room-plate",
      "data-testid": "room-plate-" + room.id
    }, g);
    const wallChanged = (rs.wallpaper || rs.wall) !== (defaults.wallpaper || defaults.wall);
    const floorChanged = rs.floor !== defaults.floor;
    if (wallChanged) {
      el("rect", {
        x: 0, y: 0, width: room.rect.w, height: room.surfaces.floor.y,
        fill: wallSw.color, opacity: 0.28, class: "surface-wall surface-tint",
        style: "mix-blend-mode: multiply", "pointer-events": "none"
      }, g);
      if (wallSw.pattern && wallSw.pattern !== "plain") {
        el("rect", { x: 0, y: 0, width: room.rect.w, height: room.surfaces.floor.y, fill: `url(#pat-${wallSw.pattern})`, opacity: 0.22, style: "mix-blend-mode: overlay", "pointer-events": "none" }, g);
      }
    }
    if (floorChanged) {
      el("rect", {
        x: 0, y: room.surfaces.floor.y, width: room.rect.w, height: room.surfaces.floor.h,
        fill: floorSw.color, opacity: 0.26, class: "surface-floor surface-tint",
        style: "mix-blend-mode: multiply", "pointer-events": "none"
      }, g);
    }
  } else {
    // L1: Room Shell (wall + wallpaper pattern + floor + trim)
    el("rect", { x: 0, y: 0, width: room.rect.w, height: room.surfaces.floor.y, fill: wallSw.color, class: "surface-wall" }, g);
    if (wallSw.pattern && wallSw.pattern !== "plain") {
      el("rect", { x: 0, y: 0, width: room.rect.w, height: room.surfaces.floor.y, fill: `url(#pat-${wallSw.pattern})`, "pointer-events": "none" }, g);
    }
    el("rect", { x: 0, y: room.surfaces.floor.y, width: room.rect.w, height: room.surfaces.floor.h, fill: floorSw.color, class: "surface-floor" }, g);
    if (floorSw.pattern && floorSw.pattern !== "plain") {
      el("rect", { x: 0, y: room.surfaces.floor.y, width: room.rect.w, height: room.surfaces.floor.h, fill: `url(#pat-${floorSw.pattern})`, "pointer-events": "none" }, g);
    }
    // Baseboard & dollhouse frame
    el("rect", { x: 0, y: room.surfaces.floor.y - 8, width: room.rect.w, height: 14, fill: "#FFF8F0", opacity: 0.9 }, g);
    el("rect", { x: 0, y: 0, width: room.rect.w, height: room.rect.h, fill: "none", stroke: "#FF5CA8", "stroke-width": 10 }, g);
  }

  // L2: Modular Furniture & Interactive Stations
  const furn = el("g", { class: "layer-l2" }, g);
  if (state.artReady && room.id === "winter_room" && state.house.winter && state.house.winter.santaActive) {
    el("image", {
      href: "assets/characters/santa/wave.webp",
      x: room.rect.w - 280,
      y: room.rect.h - 250,
      width: 120,
      height: 240,
      preserveAspectRatio: "xMidYMax meet",
      class: "santa-sprite",
      "data-testid": "santa-sprite"
    }, g);
  }
  if (state.artReady && room.id === "bedroom" && state.house.story && state.house.story.stage === "stork") {
    const storkClip = el("svg", {
      x: 80, y: 16, width: 180, height: 180,
      viewBox: "0 0 512 512",
      class: "stork-sprite",
      "data-testid": "stork-sprite"
    }, g);
    el("image", {
      href: "assets/characters/stork/fly_sheet.webp",
      x: 0, y: 0, width: 2048, height: 512,
      preserveAspectRatio: "none"
    }, storkClip);
  }

  furn.innerHTML = furnitureSvg(room.id, {
    galleryFrames: room.galleryFrames || [],
    placedDrawings: room.id === "art_room" ? placedDrawingsMap() : null,
    winterDecorations: state.house.winter ? state.house.winter.decorations : ["christmas_tree"],
    santaActive: Boolean(state.house.winter && state.house.winter.santaActive)
  });

  // L3: Characters, Pets, Baby, Props, Decor, Stickers
  const itemsG = el("g", { class: "layer-l3" }, g);
  const sorted = [...rs.items].sort((a, b) => a.y - b.y);
  for (const item of sorted) drawItem(itemsG, room, item);

  // Bind gallery frame click-to-rearrange in Art Room
  if (room.id === "art_room") {
    g.querySelectorAll(".gallery-frame").forEach((fg) => {
      fg.addEventListener("click", (e) => {
        e.stopPropagation();
        onGalleryFrameTap(fg.dataset.frameId);
      });
    });
  }

  // Bind interactive station taps inside SVG
  g.querySelectorAll(".station-hit").forEach((sg) => {
    sg.addEventListener("click", (e) => {
      if (state.house.mode === "edit") return;
      e.stopPropagation();
      // Play-mode station taps are handled by tap-to-walk on pointerup.
    });
  });
}

const PROP_SPRITES = Object.freeze({
  "teddy-bear": { nw: 320, nh: 320, h: 110 },
  "coffee-cup": { nw: 256, nh: 320, h: 96 },
  "cream-jug": { nw: 256, nh: 320, h: 96 },
  "sugar-bowl": { nw: 256, nh: 256, h: 84 },
  "whipped-cream": { nw: 256, nh: 320, h: 96 },
  "bouquet-prop": { nw: 320, nh: 384, h: 120 },
  "watering-can": { nw: 384, nh: 320, h: 100 },
  "paint-palette": { nw: 320, nh: 320, h: 100 },
  "gift-box": { nw: 320, nh: 320, h: 104 },
  "stethoscope-prop": { nw: 320, nh: 320, h: 100 },
  "thermometer-prop": { nw: 256, nh: 320, h: 100 },
  "bandage-prop": { nw: 256, nh: 256, h: 84 },
  "sand-bucket": { nw: 320, nh: 320, h: 104 },
  "beach-ball": { nw: 320, nh: 320, h: 100 },
  "basketball-prop": { nw: 320, nh: 320, h: 100 },
  "soccer-ball": { nw: 320, nh: 320, h: 100 },
  "baseball-bat": { nw: 256, nh: 384, h: 130 }
});

function isDollId(id) {
  return ["aria", "partner_ken", "maya", "leo", "sofia", "baby", "sunny", "peaches"].includes(id);
}

function findDoll(roomId, dollId) {
  const room = state.house.rooms[roomId];
  if (!room) return null;
  return room.items.find((it) => it.id === dollId) || null;
}

function activeDollInRoom(roomId) {
  const room = state.house.rooms[roomId];
  if (!room) return null;
  const wanted = state.house.activeDollId || "aria";
  return room.items.find((it) => it.id === wanted)
    || room.items.find((it) => it.id === "aria")
    || room.items.find((it) => it.kind === "character")
    || room.items.find((it) => it.kind === "pet")
    || null;
}

function setActiveDoll(dollId) {
  if (!dollId) return;
  state.house.activeDollId = dollId;
  if (state.walk.phase === "walking" && state.walk.dollId !== dollId) cancelWalk();
  syncWalkToActiveDoll();
  persist();
  refreshRoom(state.house.currentRoom);
}

function cancelWalk() {
  if (!state.walk) return;
  if (state.walkRaf) cancelAnimationFrame(state.walkRaf);
  state.walkRaf = 0;
  state.walk.phase = "idle";
  state.walk.anim = "idle";
  state.walk.intent = null;
  state.walk.targetId = null;
  state.walk.arrivedAction = null;
}

function syncWalkToActiveDoll() {
  const roomId = state.house.currentRoom;
  const doll = activeDollInRoom(roomId);
  if (!doll) return;
  if (state.walk.phase === "walking" && state.walk.dollId === doll.id && state.walk.roomId === roomId) return;
  state.walk.dollId = doll.id;
  state.walk.roomId = roomId;
  state.walk.x = doll.x;
  state.walk.y = doll.y;
  if (state.walk.phase !== "walking") {
    state.walk.targetX = doll.x;
    state.walk.targetY = doll.y;
  }
}

function dollOptions(item) {
  const opts = {};
  if (item.id === "aria") {
    opts.belly = state.house.story && (state.house.story.stage === "belly" || state.house.story.stage === "stork");
    opts.tiara = isItemUnlocked(state.house, "shop_acc_tiara") && state.house.owned.includes("shop_acc_tiara");
    if (state.house.owned.includes("shop_outfit_rainbow_dress")) opts.outfit = "shop_outfit_rainbow_dress";
    else if (state.house.owned.includes("shop_outfit_star_pajamas")) opts.outfit = "shop_outfit_star_pajamas";
  }
  return opts;
}

function spriteMarkup(item, pose) {
  const opts = dollOptions(item);
  const paths = spritePaths(item.id, opts);
  const sheet = pose === "walk";
  const href = poseSprite(item.id, pose, opts);
  const pet = item.id === "sunny" || item.id === "peaches" || item.id === "stork";
  const baby = item.id === "baby";
  const frameW = baby ? 384 : 512;
  const frameH = pet ? 512 : (baby ? 512 : 1024);
  const dispH = pet ? 110 : (baby ? 128 : 220);
  const dispW = dispH * (frameW / frameH);
  const frame = sheet ? (Math.floor((state.walk.stride || 0) * 8) % 4) : 0;
  const x = -dispW / 2;
  const y = -dispH;
  if (sheet) {
    return `<svg class="sprite-clip" x="${x}" y="${y}" width="${dispW}" height="${dispH}" viewBox="${frame * frameW} 0 ${frameW} ${frameH}" preserveAspectRatio="xMidYMax meet">
      <image href="${href}" x="0" y="0" width="${frameW * 4}" height="${frameH}" preserveAspectRatio="none"/>
    </svg>`;
  }
  return `<image href="${href}" x="${x}" y="${y}" width="${dispW}" height="${dispH}" preserveAspectRatio="xMidYMax meet"/>`;
}

function drawItem(parent, room, item) {
  const isActive = state.walk && item.id === state.walk.dollId && room.id === state.walk.roomId && state.walk.phase === "walking";
  const x = isActive ? state.walk.x : item.x;
  const y = isActive ? state.walk.y : item.y;
  const g = el("g", {
    class: "item-group",
    "data-uid": item.uid,
    "data-item-id": item.id,
    "data-testid": "item-" + item.id,
    transform: `translate(${x}, ${y})`
  }, parent);

  const facing = (state.walk && item.id === state.walk.dollId && room.id === state.house.currentRoom) ? state.walk.facing : 1;
  const pose = (state.walk && item.id === state.walk.dollId && room.id === state.house.currentRoom) ? state.walk.anim : "idle";
  const faceG = el("g", {
    class: "doll-facing pose-" + pose,
    transform: `scale(${facing < 0 ? -1 : 1}, 1)`
  }, g);
  const bob = el("g", { class: "doll-bob doll-figure", "data-pose": pose }, faceG);
  if (state.artReady && isDollId(item.id)) {
    bob.innerHTML = spriteMarkup(item, pose);
  } else if (state.artReady && PROP_SPRITES[item.id]) {
    const spec = PROP_SPRITES[item.id];
    const dispH = spec.h;
    const dispW = dispH * (spec.nw / spec.nh);
    bob.innerHTML = `<image class="prop-sprite" href="assets/props/${item.id}.webp" x="${(-dispW / 2).toFixed(1)}" y="${(-dispH).toFixed(1)}" width="${dispW.toFixed(1)}" height="${dispH.toFixed(1)}" preserveAspectRatio="xMidYMax meet"/>`;
  } else {
    bob.innerHTML = itemSvg(item.id, dollOptions(item));
  }

  if (isDollId(item.id)) {
    const tag = el("g", {
      class: "doll-name-tag",
      "data-rename-id": item.id,
      "data-testid": "name-tag-" + item.id,
      transform: "translate(0, -228)"
    }, g);
    const label = displayName(state.house.dollNames, item.id);
    const active = (state.house.activeDollId || "aria") === item.id;
    const shown = active ? label + " ✏️" : label;
    const width = Math.max(64, Math.min(180, 22 + shown.length * 11));
    el("rect", { x: -width / 2, y: -16, width, height: 28, rx: 14, fill: active ? "#FFD6EA" : "#FFF8F0", stroke: "#FF5CA8", "stroke-width": active ? 3.5 : 2.5 }, tag);
    const text = el("text", { x: 0, y: 4, "text-anchor": "middle", "font-size": 16, "font-weight": "800", fill: "#3B2840" }, tag);
    text.textContent = shown;
    if (active) {
      el("ellipse", { cx: 0, cy: 4, rx: 46, ry: 12, fill: "none", stroke: "#FF5CA8", "stroke-width": 5, opacity: 0.85, class: "active-doll-ring", "data-testid": "active-doll-ring" }, g);
    }
  }

  if (item.id === "baby" && state.house.story && state.house.story.baby && state.house.story.baby.present) {
    const need = state.house.story.baby.need || "none";
    if (need !== "none") {
      const bub = el("g", { transform: "translate(0, -118)" }, g);
      el("circle", { cx: 0, cy: 0, r: 26, fill: "#FFF8F0", stroke: "#FF5CA8", "stroke-width": 3.5 }, bub);
      const t = el("text", { x: 0, y: 9, "text-anchor": "middle", "font-size": 26 }, bub);
      t.textContent = BABY_NEED_ICONS[need] || "💖";
    }
  }
}

function refreshRoom(roomId) {
  const parent = $("#layer-rooms");
  if (!parent) return;
  const old = parent.querySelector(`[data-room-id="${roomId}"]`);
  const def = roomById(state.data, roomId);
  if (!def) return;
  if (old) old.remove();
  drawRoom(parent, def);
}

function burst(room, lx, ly, emoji = "✨") {
  const g = $( `[data-room-id="${room.id}"]` );
  if (!g) return;
  const t = el("text", { x: lx, y: ly - 20, "text-anchor": "middle", "font-size": 40, "pointer-events": "none" }, g);
  t.textContent = emoji;
  setTimeout(() => t.remove(), 650);
}

// ---------------------------------------------------------------- Camera & Navigation
function railWidth() {
  return window.innerWidth <= 600 ? 64 : 80;
}

function framedCamera(roomId, rect) {
  const rail = railWidth();
  const cam = cameraForRoom(state.data, roomId, Math.max(160, rect.width - rail), Math.max(160, rect.height - 76), 10);
  cam.x += rail;
  return cam;
}

function layout() {
  const stage = $("#stage");
  if (!stage || !state.house) return;
  const rect = stage.getBoundingClientRect();
  state.camera = framedCamera(state.house.currentRoom, rect);
  applyCamera();
}

function applyCamera() {
  const c = state.camera;
  const world = $("#world");
  if (world) world.setAttribute("transform", `translate(${c.x.toFixed(1)}, ${c.y.toFixed(1)}) scale(${c.scale.toFixed(4)})`);
}

function goToRoom(roomId, animate = true) {
  const def = roomById(state.data, roomId);
  if (!def) return;
  state.house.currentRoom = def.id;
  if (state.walk) cancelWalk();
  syncWalkToActiveDoll();
  persist();
  const rect = $("#stage").getBoundingClientRect();
  const target = framedCamera(def.id, rect);
  if (animate) animateCamera(target);
  else { state.camera = target; applyCamera(); }
  audio.setSantaVisit(def.id === "winter_room" && Boolean(state.house.winter && state.house.winter.santaActive));
  audio.setRoomBgm(def.id, 800).catch(() => null);
  updateHud();
  renderStationDock();
  highlightMap();
}

function animateCamera(target) {
  if (state.anim) cancelAnimationFrame(state.anim);
  const start = { ...state.camera };
  const t0 = performance.now();
  const dur = 240;
  function step(now) {
    const p = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - p, 3);
    state.camera = {
      x: start.x + (target.x - start.x) * e,
      y: start.y + (target.y - start.y) * e,
      scale: start.scale + (target.scale - start.scale) * e
    };
    applyCamera();
    if (p < 1) state.anim = requestAnimationFrame(step);
    else state.anim = null;
  }
  state.anim = requestAnimationFrame(step);
}

function roomsOnFloor(floor) {
  return state.data.rooms.filter((r) => r.floor === floor);
}

function jumpFloor(floor) {
  const rooms = roomsOnFloor(floor);
  if (!rooms.length) return;
  goToRoom(rooms[0].id, true);
  audio.play("elevator.ding");
}

function panFloor(delta) {
  const def = currentDef();
  const list = roomsOnFloor(def.floor);
  const idx = list.findIndex((r) => r.id === def.id);
  const next = list[idx + delta];
  if (next) {
    goToRoom(next.id, true);
    audio.play("ui.tap");
  }
}

function updateElevator() {
  const floor = currentDef().floor;
  document.querySelectorAll("[data-floor]").forEach((b) => {
    b.classList.toggle("active", b.dataset.floor === floor);
  });
}

function updateEdgeArrows() {
  const def = currentDef();
  const list = roomsOnFloor(def.floor);
  const idx = list.findIndex((r) => r.id === def.id);
  $("#pan-left").hidden = idx <= 0;
  $("#pan-right").hidden = idx < 0 || idx >= list.length - 1;
}

// ---------------------------------------------------------------- Station Interactions (All 9 Features)
function onStationTap(roomId, station) {
  audio.play("ui.tap");
  if (station === "shop_shelf") { openShop(); return; }
  if (station === "outdoor_door") { goToRoom("playground", true); return; }
  if (station === "easel") { openEasel(); return; }
  if (station === "keurig") {
    brewCoffee(state.coffee);
    audio.play(SPECIALTY_SFX.keurigBrew);
    showCelebration("☕✨");
    renderStationDock();
    return;
  }
  if (station === "date_table") {
    state.coffee.isKenDate = true;
    showCelebration("💖☕");
    renderStationDock();
    return;
  }
  if (station === "flower_buckets") {
    pickFlowerStem(state.flower, "pink");
    renderStationDock();
    return;
  }
  if (station === "wrapping_table") {
    wrapBouquet(state.flower);
    renderStationDock();
    return;
  }
  if (station === "tree_spot") {
    toggleWinterDecor(state.house, "lights");
    persist();
    refreshRoom("winter_room");
    renderStationDock();
    return;
  }
  if (station === "snowman_spot") {
    toggleWinterDecor(state.house, "snowball_bottom");
    toggleWinterDecor(state.house, "snowball_middle");
    persist();
    refreshRoom("winter_room");
    renderStationDock();
    return;
  }
  if (station === "slide" || station === "swings" || station === "sandbox" || station === "seesaw") {
    const res = playOnEquipment(station, "aria");
    showCelebration(res.emoji + " 🎉");
    return;
  }
  if (station === "basketball" || station === "soccer" || station === "baseball") {
    openSports(station);
  }
}

function renderStationDock() {
  const dock = $("#station-dock");
  dock.innerHTML = "";
  if (state.house.mode === "edit") return;

  const rid = state.house.currentRoom;
  if (rid === "living_room") renderLivingDock(dock);
  else if (rid === "bedroom") renderBedroomDock(dock);
  else if (rid === "coffee_shop") renderCoffeeDock(dock);
  else if (rid === "flower_shop") renderFlowerDock(dock);
  else if (rid === "doctors_office") renderDoctorDock(dock);
  else if (rid === "art_room") renderArtDock(dock);
  else if (rid === "winter_room") renderWinterDock(dock);
  else if (rid === "playground") renderPlaygroundDock(dock);
  else if (rid === "sports_zone") renderSportsDock(dock);
}

function btn(text, testid, onClick, cls = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "kid-btn " + cls;
  b.setAttribute("data-testid", testid);
  b.textContent = text;
  b.addEventListener("click", () => {
    audio.play("ui.tap");
    onClick();
  });
  return b;
}

function renderLivingDock(dock) {
  const st = state.house.story;
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "ken-dock");

  const hearts = document.createElement("span");
  hearts.className = "heart-row";
  hearts.setAttribute("data-testid", "ken-hearts");
  const partnerName = document.createElement("span");
  partnerName.className = "order-bubble";
  partnerName.setAttribute("data-testid", "partner-name-hud");
  partnerName.textContent = displayName(state.house.dollNames, "partner_ken");
  pill.appendChild(partnerName);
  hearts.textContent = "❤️".repeat(st.hearts) + "🤍".repeat(Math.max(0, 5 - st.hearts));
  pill.appendChild(hearts);

  if (st.stage === "friendship") {
    pill.appendChild(btn("💃💖", "ken-heart-btn", () => triggerKenHeart("dance")));
    if (isItemUnlocked(state.house, "shop_gift_for_ken")) {
      pill.appendChild(btn("🎁💖", "ken-gift-btn", () => triggerKenHeart("give_gift")));
    }
  } else if (st.stage === "belly") {
    pill.appendChild(btn("🕊️👶", "stork-deliver-btn", () => runStorkSequence()));
  } else if (st.stage === "stork") {
    pill.appendChild(btn("👶✨", "stork-deliver-btn", () => runStorkSequence()));
  } else {
    pill.appendChild(btn("👶🛏️", "visit-baby-btn", () => goToRoom("bedroom", true)));
  }

  dock.appendChild(pill);
  dock.appendChild(btn("🛍️", "open-shop-btn", openShop));
  dock.appendChild(btn("🌳", "outdoor-door-btn", () => goToRoom("playground", true)));
}

function triggerKenHeart(momentId) {
  const res = addKenHeart(state.house, momentId);
  persist();
  refreshRoom(state.house.currentRoom);
  audio.play("sparkle.cue");
  if (res.triggeredBelly) {
    showCelebration("💖💖💖💖💖 ✨🤰✨", 3000);
    setTimeout(() => {
      if (state.house.story.stage === "belly") {
        advanceStorkDelivery(state.house); // belly -> stork
        persist();
        refreshRoom(state.house.currentRoom);
        renderStationDock();
      }
    }, 1200);
  } else {
    showCelebration("💖 +" + res.hearts + "/5");
  }
  renderStationDock();
}

function runStorkSequence() {
  if (state.house.story.stage === "belly") advanceStorkDelivery(state.house);
  const res = advanceStorkDelivery(state.house);
  persist();
  refreshRoom("living_room");
  refreshRoom("bedroom");
  audio.play(res.delivered ? SPECIALTY_SFX.storkSparkle : "sparkle.cue");
  if (res.delivered) {
    audio.play(SPECIALTY_SFX.babyGiggle);
    showCelebration("🕊️✨👶🛏️", 2800);
    goToRoom("bedroom", true);
  }
  renderStationDock();
}

function renderBedroomDock(dock) {
  const baby = state.house.story && state.house.story.baby;
  if (!baby || !baby.present) {
    const pill = document.createElement("div");
    pill.className = "station-pill";
    pill.appendChild(btn("💖➡️", "goto-living-story", () => goToRoom("living_room", true)));
    dock.appendChild(pill);
    return;
  }
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "baby-care-dock");

  const needBubble = document.createElement("span");
  needBubble.className = "order-bubble";
  needBubble.setAttribute("data-testid", "baby-need-bubble");
  needBubble.textContent = displayName(state.house.dollNames, "baby") + " " + (BABY_NEED_ICONS[baby.need] || "😊");
  pill.appendChild(needBubble);

  pill.appendChild(btn("🍼", "baby-care-bottle", () => handleBabyCare("bottle")));
  pill.appendChild(btn("🧷", "baby-care-diaper", () => handleBabyCare("diaper")));
  pill.appendChild(btn("🌙", "baby-care-crib", () => handleBabyCare("crib")));
  pill.appendChild(btn("🩺", "baby-care-checkup", () => {
    state.doctor = createDoctorState("baby");
    goToRoom("doctors_office", true);
  }));
  dock.appendChild(pill);
}

function handleBabyCare(action) {
  const res = fulfillBabyNeed(state.house, action);
  persist();
  refreshRoom("bedroom");
  updateHud();
  if (res.ok) {
    audio.play(action === "bottle" ? SPECIALTY_SFX.babyBottle : SPECIALTY_SFX.babyGiggle);
    showCelebration("👶💖✨");
  } else {
    showCelebration("👶 " + (BABY_NEED_ICONS[res.need] || "😊"));
  }
  renderStationDock();
}

function renderCoffeeDock(dock) {
  const c = state.coffee;
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "coffee-dock");

  const order = document.createElement("span");
  order.className = "order-bubble";
  order.setAttribute("data-testid", "coffee-order");
  order.textContent = (c.isKenDate ? "💖 " : "🙂 ") + c.order.icon;
  pill.appendChild(order);

  const cupStatus = c.stage === "idle" ? "☕⚡" : c.stage === "brewed" || c.stage === "topping" ? "☕✅" : "☕";
  pill.appendChild(btn(cupStatus, "coffee-brew", () => {
    brewCoffee(c);
    audio.play(SPECIALTY_SFX.keurigBrew);
    showCelebration("☕✨");
    renderStationDock();
  }, c.stage !== "idle" ? "active" : ""));

  pill.appendChild(btn("🥛", "coffee-cream", () => {
    if (c.stage === "idle") brewCoffee(c);
    addCoffeeTopping(c, "cream");
    audio.play("kitchen.mix");
    renderStationDock();
  }, c.toppings.includes("cream") ? "active" : ""));

  pill.appendChild(btn("🍬", "coffee-sugar", () => {
    if (c.stage === "idle") brewCoffee(c);
    addCoffeeTopping(c, "sugar");
    audio.play("kitchen.mix");
    renderStationDock();
  }, c.toppings.includes("sugar") ? "active" : ""));

  pill.appendChild(btn("🍦", "coffee-whipped", () => {
    if (c.stage === "idle") brewCoffee(c);
    addCoffeeTopping(c, "whipped");
    audio.play(SPECIALTY_SFX.whippedCream);
    renderStationDock();
  }, c.toppings.includes("whipped") ? "active" : ""));

  pill.appendChild(btn("💖☕", "coffee-ken-date", () => {
    c.isKenDate = !c.isKenDate;
    renderStationDock();
  }, c.isKenDate ? "active" : ""));

  pill.appendChild(btn("🎁🪙", "coffee-serve", () => {
    if (c.stage === "idle") brewCoffee(c);
    const res = serveCoffee(state.house, c);
    if (res.ok) {
      audio.play(SPECIALTY_SFX.cashRegister);
      showCelebration("🪙 +" + res.reward + (res.kenHeart ? " 💖" : " ✨"));
      state.coffee = createCoffeeState(c.orderIndex + 1);
      persist();
      updateHud();
      renderStationDock();
    }
  }));

  dock.appendChild(pill);
}

function renderFlowerDock(dock) {
  const f = state.flower;
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "flower-dock");

  const order = document.createElement("span");
  order.className = "order-bubble";
  order.setAttribute("data-testid", "flower-order");
  const wantIcons = f.order.stems.map((s) => s === "pink" ? "🌷" : s === "yellow" ? "🌻" : "🪻").join("");
  order.textContent = "🙂 " + wantIcons;
  pill.appendChild(order);

  pill.appendChild(btn("🌷", "flower-stem-pink", () => { pickFlowerStem(f, "pink"); audio.play("sfx_edit_paint_swish"); renderStationDock(); }));
  pill.appendChild(btn("🌻", "flower-stem-yellow", () => { pickFlowerStem(f, "yellow"); audio.play("sfx_edit_paint_swish"); renderStationDock(); }));
  pill.appendChild(btn("🪻", "flower-stem-lavender", () => { pickFlowerStem(f, "lavender"); audio.play("sfx_edit_paint_swish"); renderStationDock(); }));
  pill.appendChild(btn("🎀", "flower-wrap", () => {
    if (!f.stems.length) pickFlowerStem(f, "pink");
    wrapBouquet(f);
    audio.play(SPECIALTY_SFX.flowerWrap);
    showCelebration("💐🎀");
    renderStationDock();
  }, f.stage === "wrapped" ? "active" : ""));

  pill.appendChild(btn("💐🪙", "flower-deliver", () => {
    if (!f.stems.length) pickFlowerStem(f, "pink");
    if (f.stage !== "wrapped") wrapBouquet(f);
    const res = deliverBouquet(state.house, f, false);
    if (res.ok) {
      audio.play(SPECIALTY_SFX.cashRegister);
      showCelebration("💐 🪙 +" + res.reward);
      state.flower = createFlowerState(f.orderIndex + 1);
      persist();
      updateHud();
      renderStationDock();
    }
  }));

  pill.appendChild(btn("💐💖", "flower-ken-gift", () => {
    if (!f.stems.length) pickFlowerStem(f, "pink");
    if (f.stage !== "wrapped") wrapBouquet(f);
    const res = deliverBouquet(state.house, f, true);
    if (res.ok) {
      audio.play(SPECIALTY_SFX.cashRegister);
      showCelebration("💐💖 🪙 +" + res.reward);
      state.flower = createFlowerState(f.orderIndex + 1);
      persist();
      updateHud();
      renderStationDock();
    }
  }));

  dock.appendChild(pill);
}

function renderDoctorDock(dock) {
  const d = state.doctor;
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "doctor-dock");

  const pat = document.createElement("span");
  pat.className = "order-bubble";
  pat.setAttribute("data-testid", "doctor-patient");
  pat.textContent = (d.patient === "baby" ? "👶" : "🙂") + " " + d.doneTools.length + "/3";
  pill.appendChild(pat);

  for (const t of DOCTOR_TOOLS) {
    const done = d.doneTools.includes(t.id);
    pill.appendChild(btn(t.icon, "doctor-tool-" + t.id, () => {
      applyDoctorTool(d, t.id);
      audio.play(t.id === "stethoscope" ? SPECIALTY_SFX.stethoscope : "ui.tap");
      renderStationDock();
    }, done ? "active" : ""));
  }

  pill.appendChild(btn("⭐🪙", "doctor-complete", () => {
    if (d.doneTools.length < 3) {
      for (const t of DOCTOR_TOOLS) applyDoctorTool(d, t.id);
    }
    const res = completeDoctorCheckup(state.house, d);
    if (res.ok) {
      audio.play(SPECIALTY_SFX.cashRegister);
      if (res.isBaby) audio.play(SPECIALTY_SFX.babyGiggle);
      showCelebration((res.isBaby ? "👶❤️ " : "⭐ ") + "🪙 +" + res.reward);
      const nextPat = DOCTOR_PATIENTS[Math.floor(Math.random() * DOCTOR_PATIENTS.length)];
      state.doctor = createDoctorState(nextPat);
      persist();
      updateHud();
      refreshRoom("bedroom");
      renderStationDock();
    }
  }));

  if (state.house.story && state.house.story.baby && state.house.story.baby.present && d.patient !== "baby") {
    pill.appendChild(btn("👶🩺", "doctor-baby-btn", () => {
      state.doctor = createDoctorState("baby");
      renderStationDock();
    }));
  }

  dock.appendChild(pill);
}

function renderArtDock(dock) {
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "art-dock");
  pill.appendChild(btn("🎨✏️", "open-easel-btn", openEasel));
  const count = document.createElement("span");
  count.className = "order-bubble";
  count.setAttribute("data-testid", "gallery-count");
  count.textContent = "🖼️ " + state.drawingsCache.length + "/24";
  pill.appendChild(count);
  dock.appendChild(pill);
}

function renderWinterDock(dock) {
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "winter-dock");
  const dec = new Set((state.house.winter && state.house.winter.decorations) || []);
  for (const item of WINTER_DECORS.slice(0, 6)) {
    pill.appendChild(btn(item.icon, "winter-" + item.id, () => {
      toggleWinterDecor(state.house, item.id);
      persist();
      refreshRoom("winter_room");
      renderStationDock();
    }, dec.has(item.id) ? "active" : ""));
  }
  const santaCls = isDecemberHighlight(state.house) ? "december-glow" : "";
  pill.appendChild(btn("🎅🎁", "santa-event-btn", () => {
    const res = triggerSantaEvent(state.house);
    persist();
    refreshRoom("winter_room");
    audio.play(SPECIALTY_SFX.santaSleighBells);
    audio.setSantaVisit(true);
    showCelebration("🎅✨ " + res.giftIcon, 2600);
    renderStationDock();
  }, santaCls));
  dock.appendChild(pill);
}

function renderPlaygroundDock(dock) {
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "playground-dock");
  for (const eq of PLAYGROUND_EQUIPMENT) {
    pill.appendChild(btn(eq.icon, "playground-" + eq.id, () => {
      const charId = eq.id === "baby_swing" ? "baby" : "aria";
      const res = playOnEquipment(eq.id, charId);
      audio.play("sparkle.cue");
      showCelebration(res.emoji + " 😆✨");
    }));
  }
  dock.appendChild(pill);
}

function renderSportsDock(dock) {
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "sports-dock");
  for (const sp of SPORTS_GAMES) {
    pill.appendChild(btn(sp.icon, "sport-" + sp.id, () => openSports(sp.id)));
  }
  dock.appendChild(pill);
}

// ---------------------------------------------------------------- Sports Mini-Game Modal
function openSports(sportId) {
  state.sports = createSportsState(sportId);
  const sp = SPORTS_GAMES.find((s) => s.id === sportId) || SPORTS_GAMES[0];
  $("#sports-title").textContent = sp.icon;
  $("#sports-ball").textContent = sp.icon;
  $("#sports-target").textContent = sportId === "basketball" ? "🏀🥅" : sportId === "soccer" ? "🥅" : "🎯";
  $("#sports-target").style.transform = "translateX(-50%) scale(1)";
  $("#sports-ball").style.transform = "translateX(-50%) translateY(0)";
  $("#sports-modal").hidden = false;
}

function playSportsShot() {
  const res = attemptSport(state.house, state.sports, 0.72);
  const ball = $("#sports-ball");
  const target = $("#sports-target");
  ball.style.transform = res.scored
    ? "translateX(-50%) translateY(-145px) scale(0.9)"
    : "translateX(-20%) translateY(-90px)";
  setTimeout(() => { ball.style.transform = "translateX(-50%) translateY(0)"; }, 420);
  audio.play(SPORT_SFX[state.sports.sport] || "sfx_sports_swish");
  if (res.scored) {
    target.style.transform = "translateX(-50%) scale(1)";
    audio.play(SPECIALTY_SFX.sportsCheer);
    audio.play(SPECIALTY_SFX.cashRegister);
    showCelebration("🎉 🪙 +1");
    persist();
    updateHud();
  } else {
    target.style.transform = `translateX(-50%) scale(${res.targetScale})`;
  }
}

// ---------------------------------------------------------------- Art Room Easel & Gallery
function buildEaselColors() {
  const wrap = $("#easel-colors");
  wrap.innerHTML = "";
  for (const hex of EASEL_COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color-dot" + (hex === state.easel.color ? " active" : "");
    b.style.background = hex;
    b.addEventListener("click", () => {
      state.easel.color = hex;
      state.easel.stamp = null;
      wrap.querySelectorAll(".color-dot").forEach((d) => d.classList.remove("active"));
      b.classList.add("active");
      document.querySelectorAll(".stamp-btn").forEach((s) => s.classList.remove("active"));
    });
    wrap.appendChild(b);
  }
}

function openEasel() {
  const canvas = $("#easel-canvas");
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  state.easel.strokes = [ctx.getImageData(0, 0, canvas.width, canvas.height)];
  state.easel.clearArmedUntil = 0;
  $("#easel-clear").classList.remove("confirm-armed");
  $("#easel-modal").hidden = false;
}

function canvasPoint(canvas, e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * canvas.width,
    y: ((e.clientY - r.top) / r.height) * canvas.height
  };
}

function bindEaselCanvas() {
  const canvas = $("#easel-canvas");
  const ctx = canvas.getContext("2d");
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  canvas.addEventListener("pointerdown", (e) => {
    if (state.easel.pointerId !== null) return; // single-finger only
    state.easel.pointerId = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    const pt = canvasPoint(canvas, e);
    if (state.easel.stamp) {
      ctx.font = "44px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(state.easel.stamp, pt.x, pt.y);
      pushEaselUndo(ctx, canvas);
      return;
    }
    state.easel.drawing = true;
    audio.play("sfx_edit_paint_swish");
    ctx.strokeStyle = state.easel.color;
    ctx.lineWidth = state.easel.size;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!state.easel.drawing || e.pointerId !== state.easel.pointerId) return;
    const pt = canvasPoint(canvas, e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  });

  const endStroke = (e) => {
    if (e.pointerId !== state.easel.pointerId) return;
    if (state.easel.drawing) pushEaselUndo(ctx, canvas);
    state.easel.drawing = false;
    state.easel.pointerId = null;
  };
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
}

function pushEaselUndo(ctx, canvas) {
  state.easel.strokes.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
  if (state.easel.strokes.length > 21) state.easel.strokes.shift();
}

async function saveEaselDrawing() {
  const canvas = $("#easel-canvas");
  const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
  if (!blob) return;
  const artDef = roomById(state.data, "art_room");
  const used = new Set(Object.keys(placedDrawingsMap()));
  const openFrame = (artDef.galleryFrames || []).find((f) => !used.has(f.id)) || (artDef.galleryFrames || [])[0];
  const placement = { roomId: "art_room", frameId: openFrame ? openFrame.id : null };
  const res = await saveDrawing(blob, { placement });
  if (res.ok) {
    await loadGalleryDrawings();
    persist();
    refreshRoom("art_room");
    renderStationDock();
    audio.play("sparkle.cue");
    showCelebration("🖼️✨");
    $("#easel-modal").hidden = true;
  } else {
    showCelebration("🖼️ 24/24");
  }
}

async function onGalleryFrameTap(frameId) {
  const map = placedDrawingsMap();
  if (!state.selectedGalleryFrame) {
    if (!map[frameId]) return;
    state.selectedGalleryFrame = frameId;
    showCelebration("🖼️↔️");
    return;
  }
  const fromId = state.selectedGalleryFrame;
  state.selectedGalleryFrame = null;
  if (fromId === frameId) return;
  const dFrom = map[fromId];
  const dTo = map[frameId];
  if (dFrom) {
    await setDrawingPlacement(dFrom.id, { roomId: "art_room", frameId });
    dFrom.placement = { roomId: "art_room", frameId };
  }
  if (dTo) {
    await setDrawingPlacement(dTo.id, { roomId: "art_room", frameId: fromId });
    dTo.placement = { roomId: "art_room", frameId: fromId };
  }
  syncDrawingsMetaToHouse();
  persist();
  refreshRoom("art_room");
  audio.play("drag.drop");
  showCelebration("🖼️✨");
}

// ---------------------------------------------------------------- Edit Mode (4-Tab Tray + Undo/Eraser/Trash)
function setMode(mode, sound = true) {
  state.house.mode = mode === "edit" ? "edit" : "play";
  document.body.dataset.mode = state.house.mode;
  $("#edit-drawer").hidden = state.house.mode !== "edit";
  const btnEl = $("#edit-mode-toggle");
  btnEl.setAttribute("aria-pressed", state.house.mode === "edit" ? "true" : "false");
  btnEl.classList.toggle("active", state.house.mode === "edit");
  if (state.house.mode === "edit") buildEditTray();
  else {
    state.eraserActive = false;
    $("#edit-eraser").setAttribute("aria-pressed", "false");
  }
  renderStationDock();
  layout();
  if (sound) audio.play("ui.tap");
  persist();
}

function pushUndo(roomId) {
  const snap = snapshotRoom(state.house, roomId);
  if (!snap) return;
  state.undoStack.push({ roomId, snap });
  if (state.undoStack.length > 20) state.undoStack.shift();
}

function performUndo() {
  const last = state.undoStack.pop();
  if (!last) return;
  restoreRoomSnapshot(state.house, last.roomId, last.snap);
  persist();
  refreshRoom(last.roomId);
  audio.play("ui.tap");
}

function buildEditTray() {
  const row = $("#edit-items");
  row.innerHTML = "";
  const tab = state.editTab;

  if (tab === "paint") {
    for (const s of state.data.swatches.walls) row.appendChild(makeSwatchBtn(s, "wall"));
    for (const s of state.data.swatches.floors) row.appendChild(makeSwatchBtn(s, "floor"));
  } else if (tab === "wallpaper") {
    for (const s of state.data.swatches.wallpapers) row.appendChild(makeSwatchBtn(s, "wallpaper"));
  } else if (tab === "furniture") {
    for (const d of state.data.catalog.decor) row.appendChild(makePlaceBtn(d));
  } else if (tab === "stickers") {
    for (const st of state.data.catalog.stickers) row.appendChild(makePlaceBtn(st));
  }
}

function makeSwatchBtn(sw, surface) {
  const unlocked = isItemUnlocked(state.house, sw.shopId);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "swatch-btn" + (unlocked ? "" : " locked");
  b.style.background = sw.color;
  b.setAttribute("data-testid", "swatch-" + sw.id);
  b.textContent = surface === "floor" ? "🪵" : surface === "wallpaper" ? "🌸" : "🎨";
  if (!unlocked) {
    const lock = document.createElement("span");
    lock.className = "lock-badge";
    lock.textContent = "🔒";
    b.appendChild(lock);
  }
  b.addEventListener("click", () => {
    if (!unlocked) { openShop(); return; }
    const rid = state.house.currentRoom;
    pushUndo(rid);
    paintSurface(state.house, state.data, rid, surface, sw.id);
    persist();
    refreshRoom(rid);
    audio.play("paint.apply");
    burst(currentDef(), currentDef().rect.w / 2, surface === "floor" ? 500 : 200, "✨");
  });
  b.addEventListener("pointerdown", (e) => {
    if (!unlocked) return;
    state.drag = { type: "swatch", surface, id: sw.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
  });
  return b;
}

function makePlaceBtn(item) {
  const unlocked = isItemUnlocked(state.house, item.shopId);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "swatch-btn" + (unlocked ? "" : " locked");
  b.style.background = "#FFF8F0";
  b.setAttribute("data-testid", "place-" + item.id);
  b.textContent = item.icon || "✨";
  if (!unlocked) {
    const lock = document.createElement("span");
    lock.className = "lock-badge";
    lock.textContent = "🔒";
    b.appendChild(lock);
  }
  b.addEventListener("click", () => {
    if (!unlocked) { openShop(); return; }
    const def = currentDef();
    pushUndo(def.id);
    const y = item.kind === "sticker" ? 180 : def.surfaces.floor.y + 110;
    placeDecor(state.house, state.data, def.id, item.id, def.rect.w * 0.5 + (Math.random() * 140 - 70), y);
    persist();
    refreshRoom(def.id);
    audio.play("drag.drop");
    burst(def, def.rect.w * 0.5, y, "✨");
  });
  b.addEventListener("pointerdown", (e) => {
    if (!unlocked) return;
    state.drag = { type: "decor", id: item.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
  });
  return b;
}

// ---------------------------------------------------------------- Quick Room Reset (2-Tap Confirm)
function onResetTap() {
  const now = Date.now();
  const b = $("#room-reset");
  if (now > state.resetArmedUntil) {
    state.resetArmedUntil = now + 3500;
    b.textContent = "✨✅";
    b.classList.add("confirm-armed");
    audio.play("ui.tap");
    setTimeout(() => {
      if (Date.now() >= state.resetArmedUntil) {
        b.textContent = "✨";
        b.classList.remove("confirm-armed");
      }
    }, 3600);
    return;
  }
  state.resetArmedUntil = 0;
  b.textContent = "✨";
  b.classList.remove("confirm-armed");
  const rid = state.house.currentRoom;
  pushUndo(rid);
  resetRoom(state.house, state.data, rid);
  persist();
  refreshRoom(rid);
  audio.play("room.reset");
  showCelebration("✨🏡✨");
}

// ---------------------------------------------------------------- House Map, Shop Shelf & Parent Settings
function buildRoster() {
  const roster = $("#doll-roster");
  if (!roster) return;
  roster.innerHTML = "";
  for (const did of renameableDolls()) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rename-chip";
    b.dataset.testid = "roster-" + did;
    b.textContent = "✏️ " + displayName(state.house.dollNames, did);
    b.addEventListener("click", () => {
      $("#map-modal").hidden = true;
      openRename(did);
    });
    roster.appendChild(b);
  }
}

function buildMap() {
  const grid = $("#map-grid");
  grid.innerHTML = "";
  for (const room of state.data.rooms) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "map-room";
    b.setAttribute("data-testid", "map-room-" + room.id);
    b.dataset.room = room.id;
    const thumb = state.artReady
      ? `<img class="map-thumb" src="assets/rooms/${room.id}_thumb.webp" alt="" width="320" height="200" data-testid="map-thumb-${room.id}">`
      : `<span class="map-ico">${room.icon}</span>`;
    b.innerHTML = thumb + `<span class="map-name">${room.name}</span>`;
    b.addEventListener("click", () => {
      audio.play("ui.tap");
      $("#map-modal").hidden = true;
      goToRoom(room.id, true);
    });
    grid.appendChild(b);
  }
}

function highlightMap() {
  document.querySelectorAll(".map-room").forEach((b) => {
    b.classList.toggle("current", b.dataset.room === state.house.currentRoom);
  });
}

function openShop() {
  const grid = $("#shop-grid");
  grid.innerHTML = "";
  $("#shop-cash-display").textContent = String((state.house.cash && state.house.cash.balance) || 0);
  for (const it of state.data.shopItems) {
    const owned = isItemUnlocked(state.house, it.id);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "shop-item" + (owned ? " owned" : "");
    b.setAttribute("data-testid", "shop-item-" + it.id);
    const dots = owned ? "✅" : "🪙".repeat(Math.min(it.price, 8));
    b.innerHTML = `<span style="font-size:34px">${it.icon}</span><span class="coin-dots">${dots}</span>`;
    b.addEventListener("click", () => {
      const res = buyShopItem(state.house, state.data, it.id);
      if (res.ok) {
        audio.play("sparkle.cue");
        persist();
        updateHud();
        buildEditTray();
        refreshRoom(state.house.currentRoom);
        renderStationDock();
        openShop();
      } else {
        b.classList.remove("wiggle");
        void b.offsetWidth;
        b.classList.add("wiggle");
      }
    });
    grid.appendChild(b);
  }
  $("#shop-modal").hidden = false;
}

function updateParentLabels() {
  if (!state.house || !state.house.settings) return;
  const s = state.house.settings;
  $("#toggle-sandbox").textContent = (s.sandboxUnlockAll ? "🔓" : "🔒") + " Sandbox Unlock All: " + (s.sandboxUnlockAll ? "ON" : "OFF");
  $("#toggle-mute").textContent = (state.house.muted ? "🔇 Sound: OFF" : "🔊 Sound: ON");
  $("#toggle-december").textContent = "🎅 December Highlight: " + (s.santaDecemberHighlight ? "ON" : "OFF");
}

function showWelcomeCredit() {
  const credit = $("#welcome-credit");
  if (!credit) return;
  credit.hidden = false;
  window.setTimeout(() => {
    credit.classList.add("is-gone");
    window.setTimeout(() => { credit.hidden = true; }, 700);
  }, 4200);
}

function maybeShowWhatsNew() {
  let seen = null;
  try { seen = localStorage.getItem(CHANGELOG_KEY); } catch {}
  if (seen === state.version) return;
  $("#whats-new-list").innerHTML = CHANGELOG.items.map((it) => `<li><span>${it.icon}</span></li>`).join("");
  $("#whats-new").hidden = false;
}


// ---------------------------------------------------------------- Tap-to-walk locomotion
function applyWalkTransform() {
  const doll = findDoll(state.walk.roomId, state.walk.dollId);
  if (!doll) return;
  doll.x = Math.round(state.walk.x);
  doll.y = Math.round(state.walk.y);
  const node = document.querySelector(`[data-room-id="${state.walk.roomId}"] [data-uid="${doll.uid}"]`);
  if (!node) return;
  node.setAttribute("transform", `translate(${state.walk.x.toFixed(1)}, ${state.walk.y.toFixed(1)})`);
  const facing = node.querySelector(".doll-facing");
  if (facing) {
    facing.setAttribute("transform", `scale(${state.walk.facing < 0 ? -1 : 1}, 1)`);
    facing.setAttribute("class", "doll-facing pose-" + state.walk.anim);
  }
  if (state.artReady && isDollId(doll.id)) {
    const bob = node.querySelector(".doll-bob");
    const poseKey = state.walk.anim || "idle";
    if (bob && bob.dataset.pose !== poseKey) {
      bob.innerHTML = spriteMarkup(doll, poseKey);
      bob.dataset.pose = poseKey;
    }
    const liveClip = node.querySelector(".sprite-clip");
    if (poseKey === "walk" && liveClip) {
      const pet = doll.id === "sunny" || doll.id === "peaches";
      const frameW = doll.id === "baby" ? 384 : 512;
      const frame = Math.floor((state.walk.stride || 0) * 8) % 4;
      liveClip.setAttribute("viewBox", frame * frameW + " 0 " + frameW + " " + (pet ? 512 : 1024));
      liveClip.setAttribute("data-frame", String(frame));
    }
  }
}

function tickWalk(now) {
  state.walkRaf = 0;
  if (!state.walk || state.walk.phase !== "walking") return;
  const dt = Math.min(0.05, Math.max(0, (now - (state.walkLast || now)) / 1000));
  state.walkLast = now;
  const res = stepWalk(state.walk, dt);
  applyWalkTransform();
  if (res.arrived) {
    onWalkArrived();
    return;
  }
  state.walkRaf = requestAnimationFrame(tickWalk);
}

function beginWalkLoop() {
  if (state.walkRaf) cancelAnimationFrame(state.walkRaf);
  state.walkLast = performance.now();
  if (state.walk.phase === "walking") state.walkRaf = requestAnimationFrame(tickWalk);
  else applyWalkTransform();
}

function onWalkArrived() {
  const intent = state.walk.intent;
  const targetId = state.walk.targetId;
  const roomId = state.walk.roomId;
  persist();
  if (intent === "object" && targetId) {
    state.walk.anim = "interact";
    applyWalkTransform();
    audio.play("sparkle.cue");
    const room = roomById(state.data, roomId);
    if (room) burst(room, state.walk.x, state.walk.y - 40, "✨");
    onStationTap(roomId, targetId);
    setTimeout(() => {
      finishInteraction(state.walk);
      applyWalkTransform();
    }, 700);
  } else if (intent === "doll" && targetId) {
    const social = state.walk.arrivedAction || (targetId === "partner_ken" ? "hug" : "wave");
    state.walk.anim = social;
    const other = findDoll(roomId, targetId);
    if (other) {
      const otherNode = document.querySelector('[data-room-id="' + roomId + '"] [data-uid="' + other.uid + '"] .doll-facing');
      if (otherNode) otherNode.setAttribute("transform", "scale(" + (other.x >= state.walk.x ? -1 : 1) + ", 1)");
    }
    applyWalkTransform();
    if (targetId === "partner_ken") {
      const friendship = state.house.story && state.house.story.stage === "friendship";
      const now = Date.now();
      if (friendship && now - (state.lastKenHeartAt || 0) >= 4000) {
        state.lastKenHeartAt = now;
        triggerKenHeart("hang_out");
      } else {
        audio.play("ui.tap");
        showCelebration("💖");
      }
    } else if (targetId === "baby") {
      audio.play("sfx_baby_giggle_chime");
      showCelebration("👶💖");
    } else {
      audio.play("ui.tap");
      showCelebration("👋💖");
    }
    const room = roomById(state.data, roomId);
    if (room) burst(room, state.walk.x, state.walk.y - 80, targetId === "partner_ken" ? "💖" : "👋");
    setTimeout(() => {
      finishInteraction(state.walk);
      applyWalkTransform();
    }, 900);
  } else {
    finishInteraction(state.walk);
    applyWalkTransform();
  }
}

function commandWalk(dest) {
  syncWalkToActiveDoll();
  const doll = activeDollInRoom(state.house.currentRoom);
  if (!doll) return;
  state.walk.dollId = doll.id;
  state.walk.roomId = state.house.currentRoom;
  state.walk.x = doll.x;
  state.walk.y = doll.y;
  dest = { ...dest, y: state.walk.y };
  startWalk(state.walk, dest);
  beginWalkLoop();
  if (state.walk.phase !== "walking") onWalkArrived();
}

function handlePlayTap(e) {
  if (!state.house || state.house.mode !== "play") return;
  if (state.house.currentRoom == null) return;
  const tag = e.target.closest && e.target.closest(".doll-name-tag");
  if (tag) {
    const id = tag.dataset.renameId;
    if ((state.house.activeDollId || "aria") === id) openRename(id);
    else setActiveDoll(id);
    return;
  }
  if (e.target.closest && e.target.closest(".gallery-frame")) return;

  const stationEl = e.target.closest && e.target.closest(".station-hit");
  const itemG = e.target.closest && e.target.closest(".item-group");
  const def = currentDef();
  const w = clientToWorld(e.clientX, e.clientY);
  const lx = w.x - def.rect.x;
  const ly = w.y - def.rect.y;

  if (stationEl && stationEl.dataset.station) {
    const station = stationEl.dataset.station;
    const anchor = stationAnchor(def.id, station, lx, def.surfaces.floor.y + 110);
    commandWalk({ x: anchor.x, y: anchor.y, intent: "object", targetId: station, roomId: def.id, anim: "interact" });
    return;
  }

  if (itemG) {
    const id = itemG.dataset.itemId;
    const uid = itemG.dataset.uid;
    const item = state.house.rooms[def.id].items.find((it) => it.uid === uid);
    if (item && isDollId(id) && id === (state.house.activeDollId || state.walk.dollId)) {
      state.walk.anim = "happy";
      state.walk.phase = "interacting";
      applyWalkTransform();
      audio.play("sparkle.cue");
      setTimeout(() => { finishInteraction(state.walk); applyWalkTransform(); }, 800);
      return;
    }
    if (item && isDollId(id) && id !== state.walk.dollId) {
      if ((state.house.activeDollId || "aria") === "baby") return;
      const action = nextSocialAction(state.socialCycle, id);
      commandWalk({
        x: besideTarget(state.walk.x, item.x),
        y: item.y,
        intent: "doll",
        targetId: id,
        roomId: def.id,
        anim: socialPose(action)
      });
      return;
    }
    if (item && !isDollId(id)) {
      commandWalk({ x: item.x, y: Math.max(item.y, def.surfaces.floor.y + 40), intent: "object", targetId: id, roomId: def.id });
      return;
    }
    return;
  }

  if (lx < 0 || ly < 0 || lx > def.rect.w || ly > def.rect.h) return;
  if (ly < def.surfaces.floor.y - 8) return; // wall taps don't walk
  const floorY = Math.max(ly, def.surfaces.floor.y + 36);
  commandWalk({
    x: Math.max(50, Math.min(def.rect.w - 50, lx)),
    y: Math.min(def.rect.h - 16, floorY),
    intent: "floor",
    roomId: def.id
  });
}

// ---------------------------------------------------------------- Rename dolls
function renameableDolls() {
  const ids = ["aria", "partner_ken", "baby", "maya", "leo", "sofia", "sunny", "peaches"];
  return ids;
}

function openRename(dollId) {
  state.renameTarget = dollId || state.renameTarget || "aria";
  const modal = $("#rename-modal");
  renderRename();
  modal.hidden = false;
  audio.play("ui.tap");
}

function renderRename() {
  const id = state.renameTarget || "aria";
  const portrait = $("#rename-portrait");
  portrait.innerHTML = `<svg viewBox="-70 -230 140 250" xmlns="http://www.w3.org/2000/svg">${itemSvg(id === "partner_ken" ? "partner_ken" : id, dollOptions({ id }))}</svg>`;
  const sw = $("#rename-doll-switch");
  sw.innerHTML = "";
  for (const did of renameableDolls()) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rename-chip" + (did === id ? " active" : "");
    b.dataset.testid = "rename-switch-" + did;
    b.textContent = displayName(state.house.dollNames, did);
    b.addEventListener("click", () => {
      state.renameTarget = did;
      renderRename();
    });
    sw.appendChild(b);
  }
  const presets = $("#rename-presets");
  presets.innerHTML = "";
  const current = displayName(state.house.dollNames, id);
  for (const name of NAME_PRESETS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rename-chip" + (name === current ? " active" : "");
    b.dataset.testid = "rename-preset-" + name;
    b.textContent = name;
    b.addEventListener("click", () => {
      $("#rename-input").value = name;
    });
    presets.appendChild(b);
  }
  $("#rename-input").value = current;
}

function saveRename() {
  const id = state.renameTarget || "aria";
  const raw = String($("#rename-input").value || "");
  const names = sanitizeDollNames(state.house.dollNames);
  names[id] = raw;
  state.house.dollNames = sanitizeDollNames(names);
  persist();
  refreshRoom(state.house.currentRoom);
  renderStationDock();
  $("#rename-modal").hidden = true;
  audio.play("sparkle.cue");
}


// ---------------------------------------------------------------- Pointer Dragging (Single-Finger Ownership)
function clientToWorld(cx, cy) {
  const rect = $("#stage").getBoundingClientRect();
  return {
    x: (cx - rect.left - state.camera.x) / state.camera.scale,
    y: (cy - rect.top - state.camera.y) / state.camera.scale
  };
}

function onPointerDown(e) {
  if (state.drag && state.drag.pointerId !== e.pointerId) return; // single-finger rule
  if (state.press && state.press.pointerId !== e.pointerId) return;
  state.press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  const itemG = e.target.closest && e.target.closest(".item-group");
  if (itemG) {
    const uid = itemG.dataset.uid;
    if (state.house.mode === "edit" && state.eraserActive) {
      pushUndo(state.house.currentRoom);
      if (removeItem(state.house, uid)) {
        persist();
        refreshRoom(state.house.currentRoom);
        audio.play("drag.drop");
      }
      return;
    }
    state.drag = { type: "item", uid, itemId: itemG.dataset.itemId, el: itemG, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, originX: null, originY: null };
    itemG.classList.add("dragging");
    audio.play("drag.pickup");
  }
}

function onPointerMove(e) {
  if (state.press && state.press.pointerId === e.pointerId) {
    if (Math.hypot(e.clientX - state.press.x, e.clientY - state.press.y) > 12) state.press.moved = true;
  }
  const d = state.drag;
  if (!d || d.pointerId !== e.pointerId) return;
  if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 12) {
    if (!d.moved && d.type === "item" && isDollId(d.itemId) && state.walk && state.walk.dollId === d.itemId) cancelWalk();
    d.moved = true;
  }
  if (d.type === "item" && d.el && d.moved) {
    const w = clientToWorld(e.clientX, e.clientY);
    const def = currentDef();
    const lx = clamp(w.x - def.rect.x, 20, def.rect.w - 20);
    const ly = clamp(w.y - def.rect.y, 40, def.rect.h - 10);
    d.el.setAttribute("transform", `translate(${lx.toFixed(1)}, ${ly.toFixed(1)})`);
  }
}

function onPointerUp(e) {
  const press = state.press;
  if (press && press.pointerId === e.pointerId) state.press = null;
  const d = state.drag;
  if (!d || d.pointerId !== e.pointerId) {
    if (press && press.pointerId === e.pointerId && !press.moved && state.house && state.house.mode === "play") {
      handlePlayTap(e);
    }
    return;
  }
  state.drag = null;
  const tapped = press && press.pointerId === e.pointerId && !press.moved && !d.moved;

  if (d.type === "item") {
    if (d.el) d.el.classList.remove("dragging");
    if (tapped && state.house.mode === "play") {
      handlePlayTap(e);
      return;
    }
    if (d.moved && isDollId(d.itemId)) {
      state.house.activeDollId = d.itemId;
      cancelWalk();
    }
    // Check drop on Trashcan in edit mode
    const trash = $("#edit-trash");
    if (state.house.mode === "edit" && trash) {
      const tr = trash.getBoundingClientRect();
      if (e.clientX >= tr.left && e.clientX <= tr.right && e.clientY >= tr.top && e.clientY <= tr.bottom) {
        pushUndo(state.house.currentRoom);
        if (removeItem(state.house, d.uid)) {
          persist();
          refreshRoom(state.house.currentRoom);
          audio.play("drag.drop");
          return;
        }
      }
    }
    const w = clientToWorld(e.clientX, e.clientY);
    const hitRoom = roomAtWorldPoint(state.data, w.x, w.y) || currentDef();
    moveItem(state.house, state.data, d.uid, hitRoom.id, w.x - hitRoom.rect.x, w.y - hitRoom.rect.y);
    persist();
    refreshRoom(hitRoom.id);
    audio.play("drag.drop");
    return;
  }

  if (!d.moved) return;
  const w = clientToWorld(e.clientX, e.clientY);
  const hitRoom = roomAtWorldPoint(state.data, w.x, w.y) || currentDef();
  const lx = w.x - hitRoom.rect.x;
  const ly = w.y - hitRoom.rect.y;
  if (d.type === "swatch") {
    const surf = d.surface === "wallpaper" ? "wallpaper" : (surfaceAt(hitRoom, lx, ly) || d.surface);
    pushUndo(hitRoom.id);
    paintSurface(state.house, state.data, hitRoom.id, surf, d.id);
    persist();
    refreshRoom(hitRoom.id);
    audio.play("paint.apply");
    burst(hitRoom, lx, ly, "✨");
  } else if (d.type === "decor") {
    pushUndo(hitRoom.id);
    placeDecor(state.house, state.data, hitRoom.id, d.id, lx, ly);
    persist();
    refreshRoom(hitRoom.id);
    audio.play("drag.drop");
    burst(hitRoom, lx, ly, "✨");
  }
}

// ---------------------------------------------------------------- UI Bindings
function bindUi() {
  $("#house-map-btn").addEventListener("click", () => {
    highlightMap();
    $("#map-modal").hidden = false;
    audio.play("ui.tap");
  });
  $("#map-close").addEventListener("click", () => { $("#map-modal").hidden = true; audio.play("ui.tap"); });
  $("#map-shop-btn").addEventListener("click", () => { $("#map-modal").hidden = true; openShop(); });
  $("#shop-close").addEventListener("click", () => { $("#shop-modal").hidden = true; audio.play("ui.tap"); });
  $("#parent-close").addEventListener("click", () => { $("#parent-modal").hidden = true; audio.play("ui.tap"); });
  $("#sports-close").addEventListener("click", () => { $("#sports-modal").hidden = true; audio.play("ui.tap"); });
  $("#sports-action-btn").addEventListener("click", playSportsShot);
  $("#whats-new-close").addEventListener("click", () => {
    $("#whats-new").hidden = true;
    try { localStorage.setItem(CHANGELOG_KEY, state.version); } catch {}
    audio.play("ui.tap");
  });

  // Cash Purse: tap = Shop Shelf, 3-second hold = Parent Settings
  const purse = $("#hud-cash-purse");
  let holdTimer = null;
  let held = false;
  purse.addEventListener("pointerdown", () => {
    held = false;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      held = true;
      updateParentLabels();
      $("#parent-modal").hidden = false;
      audio.play("ui.tap");
    }, 3000);
  });
  const endPurse = () => { clearTimeout(holdTimer); };
  purse.addEventListener("pointerup", () => {
    clearTimeout(holdTimer);
    if (!held) openShop();
  });
  purse.addEventListener("pointercancel", endPurse);
  purse.addEventListener("pointerleave", endPurse);

  // Parent Settings toggles
  $("#toggle-sandbox").addEventListener("click", () => {
    state.house.settings.sandboxUnlockAll = !state.house.settings.sandboxUnlockAll;
    persist();
    updateHud();
    buildEditTray();
    renderStationDock();
  });
  $("#toggle-mute").addEventListener("click", () => {
    state.house.muted = !state.house.muted;
    state.house.settings.audio = !state.house.muted;
    audio.setMuted(state.house.muted);
    persist();
    updateHud();
  });
  $("#toggle-december").addEventListener("click", () => {
    state.house.settings.santaDecemberHighlight = !state.house.settings.santaDecemberHighlight;
    persist();
    updateHud();
    renderStationDock();
  });
  $("#replay-story-btn").addEventListener("click", () => {
    replayStoryline(state.house);
    persist();
    refreshRoom("living_room");
    refreshRoom("bedroom");
    renderStationDock();
    $("#parent-modal").hidden = true;
    showCelebration("💖🔄");
  });

  $("#rename-doll-btn").addEventListener("click", () => openRename(state.walk.dollId || "aria"));
  $("#rename-close").addEventListener("click", () => { $("#rename-modal").hidden = true; });
  $("#rename-save").addEventListener("click", saveRename);
  $("#edit-mode-toggle").addEventListener("click", () => setMode(state.house.mode === "edit" ? "play" : "edit"));
  $("#room-reset").addEventListener("click", onResetTap);
  $("#pan-left").addEventListener("click", () => panFloor(-1));
  $("#pan-right").addEventListener("click", () => panFloor(1));

  document.querySelectorAll("[data-floor]").forEach((b) => {
    b.addEventListener("click", () => jumpFloor(b.dataset.floor));
  });

  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.addEventListener("click", () => {
      state.editTab = b.dataset.tab;
      document.querySelectorAll(".tab-btn").forEach((t) => t.classList.toggle("active", t === b));
      buildEditTray();
      audio.play("ui.tap");
    });
  });

  $("#edit-undo").addEventListener("click", performUndo);
  $("#edit-eraser").addEventListener("click", () => {
    state.eraserActive = !state.eraserActive;
    $("#edit-eraser").setAttribute("aria-pressed", state.eraserActive ? "true" : "false");
    audio.play("ui.tap");
  });

  // Easel controls
  bindEaselCanvas();
  $("#easel-close").addEventListener("click", () => { $("#easel-modal").hidden = true; });
  $("#easel-save").addEventListener("click", saveEaselDrawing);
  $("#easel-undo").addEventListener("click", () => {
    if (state.easel.strokes.length <= 1) return;
    state.easel.strokes.pop();
    const ctx = $("#easel-canvas").getContext("2d");
    ctx.putImageData(state.easel.strokes[state.easel.strokes.length - 1], 0, 0);
  });
  $("#easel-clear").addEventListener("click", () => {
    const now = Date.now();
    const b = $("#easel-clear");
    if (now > state.easel.clearArmedUntil) {
      state.easel.clearArmedUntil = now + 3000;
      b.classList.add("confirm-armed");
      return;
    }
    state.easel.clearArmedUntil = 0;
    b.classList.remove("confirm-armed");
    const c = $("#easel-canvas");
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, c.width, c.height);
    pushEaselUndo(ctx, c);
  });
  document.querySelectorAll(".size-btn").forEach((b) => {
    b.addEventListener("click", () => {
      state.easel.size = Number(b.dataset.size) || 12;
      state.easel.stamp = null;
      document.querySelectorAll(".size-btn").forEach((x) => x.classList.toggle("active", x === b));
      document.querySelectorAll(".stamp-btn").forEach((s) => s.classList.remove("active"));
    });
  });
  document.querySelectorAll(".stamp-btn").forEach((b) => {
    b.addEventListener("click", () => {
      state.easel.stamp = state.easel.stamp === b.dataset.stamp ? null : b.dataset.stamp;
      document.querySelectorAll(".stamp-btn").forEach((s) => s.classList.toggle("active", s.dataset.stamp === state.easel.stamp));
    });
  });

  const stage = $("#stage");
  stage.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", () => { state.drag = null; state.press = null; });
  window.addEventListener("resize", layout);
}

// ---------------------------------------------------------------- QA Debug Hook
function exposeDebug() {
  Object.defineProperty(window, "__DREAMHOUSE_DEBUG__", {
    configurable: true,
    get() {
      const roomId = state.house.currentRoom;
      const placed = [];
      for (const [rid, room] of Object.entries(state.house.rooms)) {
        for (const it of room.items) {
          placed.push({ id: it.id, uid: it.uid, x: it.x, y: it.y, roomId: rid, kind: it.kind });
        }
      }
      return Object.freeze({
        room: roomId,
        activeRoom: roomId,
        mode: state.house.mode,
        cash: Object.freeze({ ...state.house.cash }),
        story: Object.freeze({
          hearts: state.house.story.hearts,
          stage: state.house.story.stage,
          baby: Object.freeze({ ...state.house.story.baby })
        }),
        baby: Object.freeze({ ...state.house.story.baby }),
        drawingsCount: state.drawingsCache.length,
        sandboxUnlockAll: Boolean(state.house.settings && state.house.settings.sandboxUnlockAll),
        dollNames: Object.freeze({ ...sanitizeDollNames(state.house.dollNames) }),
        activeDollId: state.house.activeDollId || "aria",
        walkState: Object.freeze({ ...state.walk }),
        placedItems: Object.freeze(placed.map((p) => Object.freeze(p))),
        activeDrag: state.drag ? Object.freeze({ type: state.drag.type, id: state.drag.itemId || state.drag.id }) : null,
        audioUnlocked: audio.unlocked,
        muted: state.house.muted,
        version: state.version,
        swCache: state.swCache,
        swPackCache: state.swPackCache,
        swStatus: state.swStatus,
        audioState: audio.getAudioState(),
        rooms: Object.freeze(Object.fromEntries(Object.entries(state.house.rooms).map(([id, r]) => [id, Object.freeze({ wall: r.wall, wallpaper: r.wallpaper, floor: r.floor })])))
      });
    }
  });
}

boot().catch((err) => { console.error(err); });
