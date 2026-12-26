import {
  cameraForRoom,
  clamp,
  moveItem,
  paintSurface,
  placeDecor,
  removeItem,
  resetRoom,
  restoreRoomSnapshot,
  CAST,
  CAST_IDS,
  ageGroupOf,
  castScale,
  canTriggerRomance,
  bringDollToRoom,
  stowDoll,
  reconcileCast,
  drawerCast,
  isStowed,
  babyIsBorn,
  dollStatus,
  findDollLocation,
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
  stepWalk,
  floorBand,
  clampToFloorBand,
  depthScale,
  depthSort,
  depthZIndex,
  stationInteractionAnchor,
  objectInteractionAnchor,
  dollInteractionAnchor
} from "./locomotion.js";
import { createAnimationEngine } from "./animations.js";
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

const VERSION_FALLBACK = "1.1.1";
const CHANGELOG_KEY = "dreamhouse152.changelog.seen";
// Screen px a background press may travel and still count as a tap-to-walk instead of a floor pan.
const PAN_TAP_THRESHOLD = 8;
// Screen px a finger may wobble on a doll/pet and still count as a tap (select) instead of a drag.
const DOLL_TAP_THRESHOLD = 10;
const NAME_TAG_DRAG_THRESHOLD = 24;
const SVG_NS = "http://www.w3.org/2000/svg";

const CHANGELOG = {
  version: VERSION_FALLBACK,
  v111: [
    { icon: "🧸", text: "Dragging a doll or wallpaper out of a drawer on a phone no longer switches floors" },
    { icon: "🛋️", text: "Tapping the living room sofa now seats Aria on the pink cushions" },
    { icon: "💖", text: "Ken's romance buttons update right away when you switch dolls" }
  ],
  v110: [
    { icon: "🪵", text: "Clean layered wood floor and wall cutaways, and the Playground and Sports Zone ceiling now shows wood instead of grass" },
    { icon: "🧸", text: "Pull-out Doll Drawer with Adults, Children, Babies, and Pets, different sizes, custom names, tap, drag, and stow. Only grown-up dolls can have romance" },
    { icon: "🏀", text: "New in-room animations: basketball, soccer, baseball, and softball fly in real arcs, plus sitting, baby sleep and feed, and stork delivery" },
    { icon: "📱", text: "Easier doll selection, empty rooms bring a doll in, smoother Edit Mode dragging, lined-up playground taps, props sitting in place, and rooms framed nicely on phones" }
  ],
  v102: [
    { icon: "👣", text: "Fixed tap-to-walk on empty floor alongside room panning" },
    { icon: "📱", text: "Improved top bar fit on compact portrait phones" }
  ],
  v101: [
    { icon: "🪵", text: "Slim 3D dollhouse floor, wall & ground cutaways" },
    { icon: "🛗", text: "Sculpted 3D elevator shaft & scalloped roof trim" },
    { icon: "📱", text: "Fixed phone portrait dock button layout across all rooms" }
  ],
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


// ---------------------------------------------------------------- Dollhouse shell (backdrop, roof, cutaway floor slabs, dividers, elevator shaft)
const SHELL = { left: 160, right: 3100, top: 0, bottom: 1880, outBottom: 2520, wall: 46, shaftL: -110, shaftR: 114 };

function shellDefs() {
  return `
    <linearGradient id="shell-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8FDDF2"/>
      <stop offset="0.45" stop-color="#C4F0FA"/>
      <stop offset="0.8" stop-color="#FFE6F2"/>
      <stop offset="1" stop-color="#FFF3E4"/>
    </linearGradient>
    <linearGradient id="shell-lawn" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9BE6BF"/>
      <stop offset="1" stop-color="#7CE0B8"/>
    </linearGradient>
    <linearGradient id="shell-wall" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FFEFE3"/>
      <stop offset="0.5" stop-color="#FFF8F0"/>
      <stop offset="1" stop-color="#FFE3D2"/>
    </linearGradient>
    <linearGradient id="shell-roof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FF8AC4"/>
      <stop offset="1" stop-color="#FF5CA8"/>
    </linearGradient>
    <linearGradient id="shell-cavity" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8E5A36"/>
      <stop offset="0.18" stop-color="#B67C46"/>
      <stop offset="0.55" stop-color="#C98E55"/>
      <stop offset="0.88" stop-color="#A86E3E"/>
      <stop offset="1" stop-color="#7E4E2E"/>
    </linearGradient>
    <linearGradient id="shell-copper" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFD1DC"/>
      <stop offset="0.35" stop-color="#F2A0B5"/>
      <stop offset="0.7" stop-color="#D9788F"/>
      <stop offset="1" stop-color="#B85A74"/>
    </linearGradient>
    <linearGradient id="shell-mintpipe" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#D8FBEC"/>
      <stop offset="0.4" stop-color="#7CE0B8"/>
      <stop offset="1" stop-color="#4FB890"/>
    </linearGradient>
    <linearGradient id="shell-joist" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#B67C46"/>
      <stop offset="0.45" stop-color="#E2B27C"/>
      <stop offset="1" stop-color="#C68E55"/>
    </linearGradient>
    <linearGradient id="shell-shaft" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#F7B7D4"/>
      <stop offset="0.5" stop-color="#FFD6EA"/>
      <stop offset="1" stop-color="#F3A9CB"/>
    </linearGradient>
  `;
}

function palmSilhouette(parent, x, baseY, h, flip) {
  const g = el("g", { transform: `translate(${x}, ${baseY}) scale(${flip ? -1 : 1}, 1)`, opacity: 0.55, "pointer-events": "none" }, parent);
  const c = "#5FBFA6";
  el("path", { d: `M -10 0 C -14 ${-h * 0.4}, -4 ${-h * 0.75}, 8 ${-h} L 26 ${-h + 4} C 12 ${-h * 0.72}, 6 ${-h * 0.38}, 12 0 Z`, fill: c }, g);
  const tx = 16, ty = -h;
  const fronds = [
    "M 0 0 C -40 -30, -90 -26, -120 6 C -86 -8, -44 -8, 0 8 Z",
    "M 0 0 C 40 -34, 92 -30, 124 4 C 88 -10, 44 -8, 0 8 Z",
    "M 0 0 C -20 -50, -60 -70, -96 -66 C -60 -52, -26 -30, 0 6 Z",
    "M 0 0 C 22 -52, 62 -72, 100 -66 C 62 -52, 26 -30, 0 6 Z",
    "M 0 0 C -4 -56, 6 -92, 30 -112 C 16 -80, 10 -44, 8 4 Z"
  ];
  for (const d of fronds) el("path", { d, fill: c, transform: `translate(${tx}, ${ty})` }, g);
}

function cloud(parent, x, y, s, opacity = 0.85) {
  const g = el("g", { transform: `translate(${x}, ${y}) scale(${s})`, opacity, "pointer-events": "none" }, parent);
  el("ellipse", { cx: 0, cy: 0, rx: 70, ry: 26, fill: "#FFFFFF" }, g);
  el("ellipse", { cx: -34, cy: 6, rx: 40, ry: 20, fill: "#FFFFFF" }, g);
  el("ellipse", { cx: 36, cy: 4, rx: 46, ry: 22, fill: "#FFFFFF" }, g);
  el("ellipse", { cx: 4, cy: -18, rx: 36, ry: 24, fill: "#FFFFFF" }, g);
}

function drawBackdrop(parent) {
  const W = state.data.world.width;
  const H = state.data.world.height;
  const g = el("g", { id: "dollhouse-backdrop", "pointer-events": "none" }, parent);
  el("rect", { x: -2400, y: -1600, width: W + 4800, height: H + 3600, fill: "url(#shell-sky)" }, g);
  // sun
  el("circle", { cx: 2860, cy: -330, r: 150, fill: "#FFD55E", opacity: 0.35 }, g);
  el("circle", { cx: 2860, cy: -330, r: 96, fill: "#FFE28A", opacity: 0.9 }, g);
  const clouds = [[-900, -420, 1.6], [-200, -250, 1.1], [520, -470, 1.4], [1300, -300, 1.0], [2050, -500, 1.5], [2700, -180, 0.9], [3500, -380, 1.3], [3900, -120, 1.0],
    [-1500, 300, 1.2], [3700, 520, 1.2], [-1100, 1200, 1.0], [3800, 1300, 1.1], [-700, -900, 1.3], [1800, -1000, 1.6]];
  for (const [x, y, s] of clouds) cloud(g, x, y, s);
  // distant ocean band + lawn
  el("rect", { x: -2400, y: 1700, width: W + 4800, height: 190, fill: "#5CD4E8", opacity: 0.45 }, g);
  el("path", { d: `M -2400 1860 Q -1200 1820 0 1862 T 2400 1856 T 4800 1860 L 4800 ${H + 2000} L -2400 ${H + 2000} Z`, fill: "url(#shell-lawn)" }, g);
  el("path", { d: "M -2400 1860 Q -1200 1820 0 1862 T 2400 1856 T 4800 1860", fill: "none", stroke: "#C6F5E1", "stroke-width": 10, opacity: 0.8 }, g);
  // palms flanking the house
  palmSilhouette(g, -150, 1900, 760, false);
  palmSilhouette(g, -520, 1910, 560, true);
  palmSilhouette(g, 3420, 1900, 780, true);
  palmSilhouette(g, 3800, 1910, 540, false);
  palmSilhouette(g, 3260, 2560, 420, true);
  palmSilhouette(g, -40, 2560, 400, false);
}

function scallops(parent, x1, x2, y, r, fill) {
  let d = `M ${x1} ${y}`;
  for (let x = x1; x < x2 - 0.5; x += r * 2) {
    const nx = Math.min(x + r * 2, x2);
    d += ` A ${r} ${r} 0 0 0 ${nx} ${y}`;
  }
  d += ` L ${x2} ${y - 2} L ${x1} ${y - 2} Z`;
  el("path", { d, fill }, parent);
}

function drawRoof(parent) {
  const { left, right, shaftL } = SHELL;
  const g = el("g", { id: "dollhouse-roof", "data-testid": "dollhouse-roof", "pointer-events": "none" }, parent);
  const eaveL = shaftL - 50;
  const eaveR = right + 110;
  const peakX = (left + right) / 2;
  const peakY = -290;
  const eaveY = -96;
  // gable wall (cream triangle under the roof)
  el("path", { d: `M ${left - 46} ${eaveY} L ${peakX} ${peakY + 70} L ${right + 46} ${eaveY} Z`, fill: "url(#shell-wall)", stroke: "#FFD6EA", "stroke-width": 4 }, g);
  // attic window
  el("circle", { cx: peakX, cy: -120, r: 54, fill: "#D8F4FA", stroke: "#FFF8F0", "stroke-width": 12 }, g);
  el("circle", { cx: peakX, cy: -120, r: 54, fill: "none", stroke: "#FF5CA8", "stroke-width": 5 }, g);
  el("path", { d: `M ${peakX - 54} -120 H ${peakX + 54} M ${peakX} -174 V -66`, stroke: "#FFF8F0", "stroke-width": 7 }, g);
  // cream attic band connecting eaves to the top-floor ceiling line
  el("rect", { x: left - 46, y: -28, width: right - left + 92, height: 28, fill: "#FFF8F0" }, g);
  el("rect", { x: left - 46, y: -8, width: right - left + 92, height: 8, fill: "#FFD6EA" }, g);
  // roof planes
  el("path", { d: `M ${eaveL} ${eaveY} L ${peakX} ${peakY} L ${eaveR} ${eaveY} L ${eaveR - 10} ${eaveY + 36} L ${eaveL + 10} ${eaveY + 36} Z`, fill: "url(#shell-roof)", stroke: "#D63882", "stroke-width": 5, "stroke-linejoin": "round" }, g);
  // shingle rows
  for (let i = 1; i <= 4; i++) {
    const t = i / 5.2;
    const y = peakY + (eaveY - peakY) * t;
    const xl = peakX + (eaveL - peakX) * t;
    const xr = peakX + (eaveR - peakX) * t;
    el("path", { d: `M ${xl} ${y} Q ${peakX} ${y + 14} ${xr} ${y}`, fill: "none", stroke: "#FFD6EA", "stroke-width": 5, opacity: 0.55 }, g);
  }
  // 3D scalloped roof eave / fascia trim (texture, undistorted)
  const trimH = wu(SHELL_PX.roof);
  // sit directly on top of the Floor 3 ceiling line (world y = 0)
  el("rect", { x: eaveL - 6, y: -trimH, width: eaveR - eaveL + 12, height: trimH, fill: "url(#tex-roof-trim)", "data-testid": "roof-trim" }, g);
  // dormers
  for (const dx of [peakX - 760, peakX + 760]) {
    el("path", { d: `M ${dx - 90} -150 L ${dx} -236 L ${dx + 90} -150 Z`, fill: "#FF5CA8", stroke: "#D63882", "stroke-width": 4, "stroke-linejoin": "round" }, g);
    el("rect", { x: dx - 66, y: -150, width: 132, height: 118, rx: 8, fill: "#FFF8F0", stroke: "#FFD6EA", "stroke-width": 3 }, g);
    el("path", { d: `M ${dx - 44} -44 V -104 A 44 44 0 0 1 ${dx + 44} -104 V -44 Z`, fill: "#BDEFFA", stroke: "#FF5CA8", "stroke-width": 5 }, g);
    el("path", { d: `M ${dx} -146 V -44 M ${dx - 44} -96 H ${dx + 44}`, stroke: "#FFF8F0", "stroke-width": 5 }, g);
    // "152" plaque on each dormer so the house number reads from any Floor 3 room
    el("rect", { x: dx - 52, y: -262, width: 104, height: 44, rx: 20, fill: "#FFF8F0", stroke: "#FFD55E", "stroke-width": 6 }, g);
    const dt = el("text", { x: dx, y: -230, "text-anchor": "middle", "font-size": 34, "font-weight": "900", fill: "#D63882", "font-family": "-apple-system, Segoe UI, sans-serif" }, g);
    dt.textContent = "152";
  }
  // "152" crest medallion at the peak
  el("circle", { cx: peakX, cy: peakY + 6, r: 78, fill: "#FFF8F0", stroke: "#FFD55E", "stroke-width": 10 }, g);
  el("circle", { cx: peakX, cy: peakY + 6, r: 62, fill: "#FFD6EA", stroke: "#FF5CA8", "stroke-width": 4 }, g);
  const t = el("text", { x: peakX, y: peakY + 24, "text-anchor": "middle", "font-size": 62, "font-weight": "900", fill: "#D63882", "font-family": "-apple-system, Segoe UI, sans-serif" }, g);
  t.textContent = "152";
  el("path", { d: `M ${peakX} ${peakY - 72} C ${peakX - 10} ${peakY - 120}, ${peakX - 4} ${peakY - 150}, ${peakX + 6} ${peakY - 176}`, stroke: "#FFD55E", "stroke-width": 8, fill: "none", "stroke-linecap": "round" }, g);
  el("circle", { cx: peakX + 6, cy: peakY - 180, r: 12, fill: "#FFD55E" }, g);
}

// Slim 3D shell textures (Designer pack). Target on-screen sizes in CSS px; world
// sizes are derived from the current camera scale so slabs stay slim at every zoom.
const SHELL_PX = { floor: 30, ground: 32, wall: 30, roof: 38 };
const SHELL_TEX = {
  "tex-indoor-floor": { src: "assets/shell/cutaway-indoor-floor.webp", tw: 1024, th: 72, axis: "x" },
  "tex-ground-soil": { src: "assets/shell/cutaway-ground-soil.webp", tw: 1024, th: 72, axis: "x" },
  "tex-roof-trim": { src: "assets/shell/cutaway-roof-trim.webp", tw: 1024, th: 80, axis: "x" },
  "tex-basement": { src: "assets/shell/cutaway-basement-wall.webp", tw: 1024, th: 256, axis: "x" },
  "tex-indoor-wall": { src: "assets/shell/cutaway-indoor-wall.webp", tw: 72, th: 1024, axis: "y" },
  "tex-elevator": { src: "assets/shell/cutaway-elevator-shaft.webp", tw: 160, th: 512, axis: "y" }
};

function shellScale() {
  const s = state.camera && state.camera.scale;
  return s && s > 0 ? s : 0.75;
}
// world units for a target CSS-pixel size
function wu(px) { return px / shellScale(); }

function shellTextureDefs() {
  let out = "";
  for (const [id, t] of Object.entries(SHELL_TEX)) {
    out += `<pattern id="${id}" patternUnits="userSpaceOnUse" x="0" y="0" width="${t.tw}" height="${t.th}"><image href="${t.src}" x="0" y="0" width="${t.tw}" height="${t.th}" preserveAspectRatio="none"></image></pattern>`;
  }
  return out;
}

// Resize pattern tiles proportionally so textures are never stretched.
function syncShellTextures() {
  const svg = $("#scene");
  if (!svg) return;
  for (const [id, t] of Object.entries(SHELL_TEX)) {
    const pat = svg.querySelector("#" + id);
    if (!pat) continue;
    let w, h;
    if (t.axis === "x") {
      const px = id === "tex-indoor-floor" ? SHELL_PX.floor : id === "tex-ground-soil" ? SHELL_PX.ground : id === "tex-roof-trim" ? SHELL_PX.roof : null;
      h = px ? wu(px) : 150;
      w = h * (t.tw / t.th);
    } else {
      w = id === "tex-indoor-wall" ? wu(SHELL_PX.wall) : (SHELL.shaftR - SHELL.shaftL);
      h = w * (t.th / t.tw);
    }
    pat.setAttribute("width", w.toFixed(2));
    pat.setAttribute("height", h.toFixed(2));
    const img = pat.querySelector("image");
    if (img) { img.setAttribute("width", w.toFixed(2)); img.setAttribute("height", h.toFixed(2)); }
  }
}

function drawCutawaySlab(parent, seamY, label) {
  const { left, right, wall } = SHELL;
  const x1 = left - wall;
  const x2 = right + wall;
  const h = wu(SHELL_PX.floor);
  const top = seamY - h / 2;
  const g = el("g", { class: "cutaway-slab", "data-testid": "cutaway-slab-" + label, "pointer-events": "none" }, parent);
  el("rect", { x: x1, y: top + h, width: x2 - x1, height: h * 0.25, fill: "#3B2840", opacity: 0.14 }, g);
  el("rect", { x: x1, y: top, width: x2 - x1, height: h, fill: "url(#tex-indoor-floor)" }, g);
}

function drawDivider(parent, x, yTop, yBot) {
  const w = wu(SHELL_PX.wall);
  const g = el("g", { class: "wall-divider", "data-testid": "wall-divider", "pointer-events": "none" }, parent);
  el("rect", { x: x - w / 2 + w * 0.18, y: yTop, width: w, height: yBot - yTop, fill: "#3B2840", opacity: 0.12 }, g);
  el("rect", { x: x - w / 2, y: yTop, width: w, height: yBot - yTop, fill: "url(#tex-indoor-wall)" }, g);
}

function drawSideWall(parent, x, yTop, yBot) {
  const w = wu(SHELL_PX.wall);
  // x is the left edge of the old exterior wall slot; keep the outer edge aligned
  const outerRight = x < SHELL.left ? x + SHELL.wall : null;
  const rx = outerRight !== null ? outerRight - w : x;
  const g = el("g", { class: "side-wall", "pointer-events": "none" }, parent);
  el("rect", { x: rx, y: yTop, width: w, height: yBot - yTop, fill: "url(#tex-indoor-wall)" }, g);
  el("rect", { x: rx, y: yTop, width: w, height: yBot - yTop, fill: "none", stroke: "#D9A46E", "stroke-width": 2, opacity: 0.7 }, g);
}

function drawElevatorShaft(parent) {
  const { shaftL, shaftR, bottom } = SHELL;
  const g = el("g", { id: "dollhouse-elevator-shaft", "data-testid": "dollhouse-elevator-shaft", "pointer-events": "none" }, parent);
  const top = -40;
  el("rect", { x: shaftL, y: top, width: shaftR - shaftL, height: bottom - top + 40, fill: "url(#tex-elevator)" }, g);
  const floors = [[3, 0], [2, 620], [1, 1240]];
  for (const [n, y0] of floors) {
    el("circle", { cx: (shaftL + shaftR) / 2, cy: y0 + 70, r: 30, fill: "#FFF8F0", stroke: "#FFD55E", "stroke-width": 6 }, g);
    const t = el("text", { x: (shaftL + shaftR) / 2, y: y0 + 81, "text-anchor": "middle", "font-size": 34, "font-weight": "900", fill: "#D63882", "font-family": "-apple-system, Segoe UI, sans-serif" }, g);
    t.textContent = String(n);
  }
  el("path", { d: `M ${shaftL - 16} ${top + 40} V ${top - 20} Q ${(shaftL + shaftR) / 2} ${top - 150} ${shaftR + 16} ${top - 20} V ${top + 40} Z`, fill: "#FF5CA8", stroke: "#D63882", "stroke-width": 4 }, g);
  scallops(g, shaftL - 16, shaftR + 16, top + 40, 14, "#FFF8F0");
  el("rect", { x: shaftL - 16, y: top + 34, width: shaftR - shaftL + 32, height: 8, fill: "#FFD55E" }, g);
}

function drawGroundCrossSection(parent, seamY, label, x1, x2) {
  const h = wu(SHELL_PX.ground);
  // grass top overlaps the floor edge above by a hair so there is no gap/halo
  const top = seamY - h * 0.12;
  const g = el("g", { class: "ground-section", "data-testid": "ground-section-" + (label || "base"), "pointer-events": "none" }, parent);
  el("rect", { x: x1, y: top, width: x2 - x1, height: h, fill: "url(#tex-ground-soil)" }, g);
}

function drawBaseAndYard(parent) {
  const { left, right, wall, bottom, outBottom, shaftL } = SHELL;
  const g = el("g", { id: "dollhouse-base", "pointer-events": "none" }, parent);
  // patio / fence transition around the outdoor yard
  const fy = bottom + 96;
  for (const [fx1, fx2] of [[-260, left - 60], [right + 60, right + 300]]) {
    el("rect", { x: fx1, y: fy + 26, width: fx2 - fx1, height: 10, fill: "#FFF8F0", opacity: 0.9 }, g);
  }
  for (let x = -250; x < right + 280; x += 70) {
    if (x > left - 60 && x < right + 60) continue;
    el("path", { d: `M ${x} ${fy + 70} V ${fy + 8} L ${x + 14} ${fy - 10} L ${x + 28} ${fy + 8} V ${fy + 70} Z`, fill: "#FFF8F0", stroke: "#F3D9C8", "stroke-width": 2 }, g);
  }
  for (const [fx1, fx2] of [[-260, left - 60], [right + 60, right + 300]]) {
    el("rect", { x: fx1, y: fy + 4, width: fx2 - fx1, height: 8, fill: "#FFF8F0", opacity: 0.9 }, g);
  }
  // little archway sign over yard entrance on the left
  void outBottom;
}

function drawDollhouseShell() {
  const world = $("#world");
  if (!world) return;
  const old = $("#layer-shell");
  if (old) old.remove();
  const shell = el("g", { id: "layer-shell", "pointer-events": "none" });
  world.appendChild(shell);
  const { left, right, wall, bottom } = SHELL;

  // soft drop shadow of the whole house onto sky/lawn
  el("rect", { x: SHELL.shaftL + 26, y: -20, width: right + wall - SHELL.shaftL + 10, height: bottom + 110, rx: 20, fill: "#3B2840", opacity: 0.14 }, shell);

  drawElevatorShaft(shell);
  drawRoof(shell);
  // exterior side walls
  drawSideWall(shell, left - wall, 0, bottom);
  drawSideWall(shell, right, 0, bottom);
  // vertical interior dividers between rooms on the same floor
  drawDivider(shell, 1630, 1240, bottom);
  drawDivider(shell, 1630, 620, 1240);
  drawDivider(shell, 1140, 0, 620);
  drawDivider(shell, 2120, 0, 620);
  drawDivider(shell, 1630, 1880, SHELL.outBottom);
  // cutaway floor slabs
  drawCutawaySlab(shell, 620, "3F");
  drawCutawaySlab(shell, 1240, "2F");
  drawCutawaySlab(shell, 1880, "1F");
  drawBaseAndYard(shell);
  drawGroundCrossSection(shell, SHELL.outBottom, null, SHELL.shaftL - 30, SHELL.right + SHELL.wall + 30);
  // basement foundation (cinder-block texture) under the outdoor ground cutaway
  const bx1 = SHELL.shaftL - 30, bx2 = SHELL.right + SHELL.wall + 30;
  const bTop = SHELL.outBottom - wu(SHELL_PX.ground) * 0.12 + wu(SHELL_PX.ground);
  el("rect", { x: bx1, y: bTop, width: bx2 - bx1, height: 150, fill: "url(#tex-basement)", "data-testid": "basement-wall", "pointer-events": "none" }, shell);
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
  defs.innerHTML = patternDefs() + shellDefs() + shellTextureDefs();

  // L0: Pastel Malibu backdrop (sky, clouds, palms, lawn)
  const l0 = el("g", { id: "layer-l0" }, world);
  drawBackdrop(l0);

  // L1-L3 per room
  const roomsGroup = el("g", { id: "layer-rooms" }, world);
  for (const room of state.data.rooms) {
    drawRoom(roomsGroup, room);
  }
  drawDollhouseShell();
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
        fill: wallSw.color, opacity: 0.46, class: "surface-wall surface-tint",
        style: "mix-blend-mode: multiply", "pointer-events": "none"
      }, g);
      if (wallSw.pattern && wallSw.pattern !== "plain") {
        el("rect", { x: 0, y: 0, width: room.rect.w, height: room.surfaces.floor.y, fill: `url(#pat-${wallSw.pattern})`, opacity: 0.38, style: "mix-blend-mode: overlay", "pointer-events": "none" }, g);
      }
    }
    if (floorChanged) {
      el("rect", {
        x: 0, y: room.surfaces.floor.y, width: room.rect.w, height: room.surfaces.floor.h,
        fill: floorSw.color, opacity: 0.44, class: "surface-floor surface-tint",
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
  const sorted = depthSort(rs.items);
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

function selectDoll(dollId) {
  if (!dollId || !isDollId(dollId)) return;
  setActiveDoll(dollId);
  audio.play("sparkle.cue");
}

function setActiveDoll(dollId) {
  if (!dollId) return;
  state.house.activeDollId = dollId;
  if (state.walk.phase === "walking" && state.walk.dollId !== dollId) cancelWalk();
  syncWalkToActiveDoll();
  persist();
  refreshRoom(state.house.currentRoom);
  renderStationDock();
}

function cancelWalk() {
  if (state.walk && state.walk.dollId && typeof animEngine !== "undefined") {
    animEngine.cancelBeat(state.walk.dollId);
  }
  if (!state.walk) return;
  if (state.walkRaf) cancelAnimationFrame(state.walkRaf);
  state.walkRaf = 0;
  state.walk.phase = "idle";
  state.walk.anim = "idle";
  state.walk.intent = null;
  state.walk.targetId = null;
  state.walk.arrivedAction = null;
}

// ---------------------------------------------------------------- In-World Object Interaction Animation Engine
let animToneCtx = null;
function playAnimTone(kind) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!animToneCtx) animToneCtx = new AC();
    if (animToneCtx.state === "suspended") animToneCtx.resume().catch(() => {});
    const now = animToneCtx.currentTime;
    const osc = animToneCtx.createOscillator();
    const gain = animToneCtx.createGain();
    osc.connect(gain);
    gain.connect(animToneCtx.destination);
    if (kind === "slide") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.45);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.start(now); osc.stop(now + 0.5);
    } else if (kind === "lullaby") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.16);
      osc.frequency.setValueAtTime(783.99, now + 0.32);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.start(now); osc.stop(now + 0.58);
    } else if (kind === "beep") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1174, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now); osc.stop(now + 0.3);
    } else if (kind === "squeak") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(720, now);
      osc.frequency.exponentialRampToValueAtTime(1280, now + 0.12);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now); osc.stop(now + 0.18);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.14);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now); osc.stop(now + 0.2);
    }
  } catch {}
}

function getDollNodeInRoom(roomId, dollId) {
  const rs = state.house && state.house.rooms && state.house.rooms[roomId];
  if (!rs) return null;
  const item = rs.items.find((it) => it.id === dollId);
  if (!item) return null;
  return document.querySelector(`[data-room-id="${roomId}"] .item-group[data-uid="${item.uid}"]`);
}

function setDollPoseVisual(roomId, dollId, pose) {
  const rs = state.house && state.house.rooms && state.house.rooms[roomId];
  if (!rs) return;
  const item = rs.items.find((it) => it.id === dollId);
  const node = item && document.querySelector(`[data-room-id="${roomId}"] .item-group[data-uid="${item.uid}"]`);
  if (!node) return;
  const bob = node.querySelector(".doll-bob");
  const face = node.querySelector(".doll-facing");
  if (face) face.setAttribute("class", "doll-facing pose-" + pose);
  if (bob) {
    bob.setAttribute("data-pose", pose);
    const held = [...bob.querySelectorAll(".held-prop")];
    if (state.artReady && isDollId(item.id)) {
      bob.innerHTML = spriteMarkup(item, pose);
    }
    for (const h of held) bob.appendChild(h);
  }
}

function setDollPosVisual(roomId, dollId, x, y, opts = {}) {
  const rsPos = state.house.rooms[roomId];
  const itemPos = rsPos && rsPos.items.find((it) => it.id === dollId);
  if (itemPos) { itemPos.x = x; itemPos.y = y; }
  const def = roomById(state.data, roomId);
  const node = getDollNodeInRoom(roomId, dollId);
  if (!def || !node) return;
  node.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
  node.setAttribute("data-foot-y", String(Math.round(y)));
  node.setAttribute("data-z", String(depthZIndex(y)));
  node.style.zIndex = String(depthZIndex(y));
  if (opts.facing != null) {
    const face = node.querySelector(".doll-facing");
    if (face) face.setAttribute("transform", `scale(${opts.facing < 0 ? -1 : 1}, 1)`);
  }
  const dg = node.querySelector(".depth-scale");
  if (dg) {
    const sc = opts.scale != null ? opts.scale : depthScale(def, y);
    dg.setAttribute("data-depth-scale", sc.toFixed(3));
    dg.setAttribute("transform", `scale(${sc.toFixed(3)})`);
  }
  const layer = document.querySelector(`[data-room-id="${roomId}"] .layer-items`);
  if (layer) resortDepth(layer);
}

function restoreDollVisual(roomId, dollId, exitY) {
  const def = roomById(state.data, roomId);
  const rs = state.house && state.house.rooms && state.house.rooms[roomId];
  if (!def || !rs) return;
  const item = rs.items.find((it) => it.id === dollId);
  if (!item) return;
  if (Number.isFinite(exitY)) {
    const clamped = clampToFloorBand(def, item.x, exitY);
    item.x = clamped.x;
    item.y = clamped.y;
  }
  setDollPoseVisual(roomId, dollId, "idle");
  setDollPosVisual(roomId, dollId, item.x, item.y);
  if (state.walk && state.walk.dollId === dollId && state.walk.roomId === roomId && state.walk.phase !== "walking") {
    state.walk.x = item.x;
    state.walk.y = item.y;
    state.walk.anim = "idle";
    state.walk.phase = "idle";
  }
}

const animEngine = createAnimationEngine({
  setDollPose: setDollPoseVisual,
  setDollPos: setDollPosVisual,
  restoreDoll: restoreDollVisual,
  playSfx: (name) => audio.play(name),
  playTone: playAnimTone,
  celebrate: (text, ms) => showCelebration(text, ms),
  getDollNode: getDollNodeInRoom,
  getDollItem: (roomId, dollId) => {
    const rs = state.house && state.house.rooms && state.house.rooms[roomId];
    return rs ? rs.items.find((it) => it.id === dollId) || null : null;
  },
  getRoomDolls: (roomId) => {
    const rs = state.house && state.house.rooms && state.house.rooms[roomId];
    return rs ? rs.items.filter((it) => isDollId(it.id)) : [];
  },
  getRoomItems: (roomId) => {
    const rs = state.house && state.house.rooms && state.house.rooms[roomId];
    return rs ? rs.items : [];
  }
});

function ensureDollForRoom(roomId) {
  let doll = activeDollInRoom(roomId);
  if (doll) return doll;
  const def = roomById(state.data, roomId);
  if (!def) return null;
  const want = state.house.activeDollId || "aria";
  const pick = (CAST_IDS.includes(want) && !(want === "baby" && !babyIsBorn(state.house)) && !isStowed(state.house, want)) ? want : "aria";
  const spot = floorSpotForSummon(def);
  const brought = bringDollToRoom(state.house, state.data, pick, roomId, spot.x, spot.y);
  if (brought && brought.ok) {
    state.house.activeDollId = pick;
    for (const rid of Object.keys(state.house.rooms)) refreshRoom(rid);
    syncWalkToActiveDoll();
    persist();
    renderStationDock();
    return activeDollInRoom(roomId);
  }
  return null;
}

function runSportInWorld(sportId) {
  const roomId = "sports_zone";
  const doll = ensureDollForRoom(roomId);
  const dollId = doll ? doll.id : (state.house.activeDollId || "aria");
  state.sports = createSportsState(sportId);
  animEngine.playSportInWorld(roomId, dollId, sportId, () => {
    const res = attemptSport(state.house, state.sports, 0.85);
    if (res.scored) {
      showCelebration("🎉 🪙 +1");
      persist();
      updateHud();
    }
  });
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
  const dispH = item.id === "stork" ? 110 : 220 * castScale(item.id);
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

function active0(id) { return (state.house.activeDollId || "aria") === id; }

const tagYByUid = {};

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
  const wallMounted = item.kind === "sticker" || item.id === "fairy-lights";
  const dScale = wallMounted ? 1 : depthScale(room, y);
  const depthG = el("g", { class: "depth-scale", "data-depth-scale": dScale.toFixed(3), transform: "scale(" + dScale.toFixed(3) + ")" }, faceG);
  if (!wallMounted) {
    el("ellipse", { cx: 0, cy: 2, rx: isDollId(item.id) ? 44 : 34, ry: 10, fill: "#3B2840", opacity: 0.16, class: "ground-shadow", "pointer-events": "none" }, depthG);
  }
  if (isDollId(item.id) && (state.house.activeDollId || "aria") === item.id) {
    // Soft pastel glow ring under the active doll's feet.
    const glow = el("g", { class: "active-doll-glow", "data-testid": "active-doll-glow", "pointer-events": "none" }, depthG);
    el("ellipse", { cx: 0, cy: 3, rx: 62, ry: 18, fill: "#FFD6EA", opacity: 0.55 }, glow);
    el("ellipse", { cx: 0, cy: 3, rx: 54, ry: 15, fill: "none", stroke: "#FF5CA8", "stroke-width": 5, opacity: 0.9, class: "active-doll-ring", "data-testid": "active-doll-ring" }, glow);
    el("ellipse", { cx: 0, cy: 3, rx: 44, ry: 11, fill: "none", stroke: "#FFD55E", "stroke-width": 3, opacity: 0.9 }, glow);
  }
  const bob = el("g", { class: "doll-bob doll-figure", "data-pose": pose }, depthG);
  g.setAttribute("data-foot-y", String(Math.round(y)));
  g.setAttribute("data-z", String(depthZIndex(y)));
  g.style.zIndex = String(depthZIndex(y));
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
    // Invisible, generous touch target (>= 52 screen px) that owns taps on the doll,
    // including transparent sprite margins, and sits above props/overlays in this group.
    const sc = (state.camera && state.camera.scale) || 1;
    const ds = dScale || 1;
    const minWorld = 56 / (sc * ds);
    const figH = 220 * castScale(item.id);
    const hw = Math.max(figH * 0.28, minWorld / 2);
    const hh = Math.max(figH + 8, minWorld);
    el("rect", {
      x: (-hw).toFixed(1), y: (-hh).toFixed(1), width: (hw * 2).toFixed(1), height: hh.toFixed(1),
      fill: "#FFF", opacity: 0.001, class: "doll-hit", "data-testid": "doll-hit-" + item.id, "pointer-events": "all"
    }, depthG);
  }

  if (isDollId(item.id)) {
    // Anchor the pill just above this character's actual rendered height
    // (Adults 220, Children ~158, Babies ~92, Pets ~99) times its depth scale.
    const tagY = -Math.round(220 * castScale(item.id) * dScale) - 10;
    tagYByUid[item.uid] = tagY;
    const tag = el("g", {
      class: "doll-name-tag" + (active0(item.id) ? " is-active" : ""),
      "data-rename-id": item.id,
      "data-testid": "name-tag-" + item.id,
      "data-anchor-y": String(tagY),
      transform: "translate(0, " + tagY + ")"
    }, g);
    const label = displayName(state.house.dollNames, item.id);
    const active = (state.house.activeDollId || "aria") === item.id;
    const shown = active ? label + " ✏️" : label;
    const width = Math.max(64, Math.min(180, 22 + shown.length * 11));
    // Generous invisible hit pad so a small finger easily lands on the name pill.
    el("rect", { x: -width / 2 - 10, y: -26, width: width + 20, height: 48, rx: 20, fill: "#FFF", opacity: 0.001, class: "name-tag-hit", "pointer-events": "all" }, tag);
    if (active) el("rect", { x: -width / 2 - 5, y: -21, width: width + 10, height: 38, rx: 19, fill: "none", stroke: "#FFD55E", "stroke-width": 4, opacity: 0.95, "pointer-events": "none" }, tag);
    el("rect", { x: -width / 2, y: -16, width, height: 28, rx: 14, fill: active ? "#FF8AC4" : "#FFF8F0", stroke: active ? "#D63882" : "#FF5CA8", "stroke-width": active ? 3.5 : 2.5, "pointer-events": "none" }, tag);
    const text = el("text", { x: 0, y: 4, "text-anchor": "middle", "font-size": 16, "font-weight": "800", fill: active ? "#FFFFFF" : "#3B2840", "pointer-events": "none" }, tag);
    text.textContent = shown;
  }

  if (item.id === "baby" && state.house.story && state.house.story.baby && state.house.story.baby.present) {
    const need = state.house.story.baby.need || "none";
    if (need !== "none") {
      const bubY = tagYByUid[item.uid] != null ? tagYByUid[item.uid] - 40 : -Math.round(220 * castScale("baby") * dScale) - 50;
      const bub = el("g", { transform: "translate(0, " + bubY + ")", "pointer-events": "none", class: "baby-need-bubble", "data-anchor-y": String(bubY) }, g);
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

function isPhonePortrait(rect) {
  return rect.width <= 600 && rect.height > rect.width;
}

// Phone portrait: zoom so the active floor is big & tappable, pan horizontally across it.
function phoneView(rect) {
  const rail = railWidth();
  const left = rail + 6;
  const right = rect.width - 6;
  const top = 6;
  const bottom = rect.height - 150; // keep clear of the bottom station dock
  return { left, right, top, bottom, w: right - left, h: bottom - top };
}

function phonePanBounds(def, scale, view) {
  const visW = view.w / scale;
  const marginL = def.rect.x <= 160 ? 150 : 40; // show elevator shaft / exterior wall on the leftmost room
  const lo = def.rect.x - marginL;
  const hi = def.rect.x + def.rect.w + 40 - visW;
  return { lo, hi: Math.max(lo, hi), visW };
}

// Vertical world span to frame: roof above Floor 3, cutaway slabs above/below other floors.
function frameSpanY(def) {
  const r = def.rect;
  const top = def.floor === "floor_3" ? -440 : r.y - 34;
  const bot = def.floor === "outdoor" ? r.y + r.h + 30 : r.y + r.h + 108;
  return { top, bot };
}

// Visible vertical band of the stage (SVG px) between its top and the station dock.
function visibleBandY(rect) {
  const top = 6;
  let bottom = rect.height - 6;
  const dock = $("#station-dock");
  const stage = $("#stage");
  if (dock && stage && dock.children.length) {
    const d = dock.getBoundingClientRect();
    const st = stage.getBoundingClientRect();
    if (d.height > 0) bottom = Math.min(bottom, d.top - st.top - 6);
  }
  return { top, bottom, h: Math.max(160, bottom - top) };
}

// Slim cutaway thickness (CSS px) above and below the active room.
// Distance (CSS px) from the room edge to the outer edge of the cutaway above/below.
function frameBandsPx(def) {
  const top = def.floor === "floor_3" ? SHELL_PX.roof : SHELL_PX.floor / 2;
  const bot = def.floor === "outdoor" ? SHELL_PX.ground * 0.88 : SHELL_PX.floor / 2;
  return { top, bot };
}

function framedCamera(roomId, rect) {
  const def = roomById(state.data, roomId) || state.data.rooms[0];
  const r = def.rect;
  const rail = railWidth();
  const band = visibleBandY(rect);
  const bp = frameBandsPx(def);
  // Scale so the active room + slim cutaways fill the visible band: 90%+ of the
  // height belongs to the room, and the next floor above/below stays out of view.
  let scale = (band.h - bp.top - bp.bot) / r.h;
  scale = Math.max(0.2, scale);
  const worldTop = r.y - bp.top / scale;
  const y = band.top - worldTop * scale;

  const phone = isPhonePortrait(rect);
  const margin = phone ? 6 : 10;
  const left = rail + margin;
  const right = rect.width - margin;
  const availW = Math.max(120, right - left);
  const visW = availW / scale;
  // Pan across the whole floor so the vertical wall cutaway and a peek of the
  // neighbouring room can be reached; include the elevator shaft on the left.
  const floorRooms = roomsOnFloor(def.floor);
  const fL = Math.min(...floorRooms.map((q) => q.rect.x));
  const fR = Math.max(...floorRooms.map((q) => q.rect.x + q.rect.w));
  const lo = Math.min(fL - 150, fL - 40);
  const hi = Math.max(lo, fR + 40 - visW);
  if (state.panRoom !== def.id || state.panWorldX == null) {
    state.panRoom = def.id;
    if (phone) {
      const rs = state.house.rooms[def.id];
      const activeId = state.house.activeDollId || "aria";
      // Frame the active doll if it's here, otherwise any doll/pet in this room, so rooms
      // never open with their dolls off-screen on portrait phones.
      const doll = rs && (rs.items.find((it) => it.id === activeId)
        || rs.items.find((it) => isDollId(it.id) && it.kind !== "pet")
        || rs.items.find((it) => isDollId(it.id)));
      const focus = r.x + (doll ? doll.x : r.w / 2);
      state.panWorldX = focus - visW / 2;
    } else {
      state.panWorldX = r.x + r.w / 2 - visW / 2;
    }
  }
  let panX = clamp(state.panWorldX, lo, hi);
  if (hi <= lo + 1) panX = (fL + fR) / 2 - visW / 2;
  state.panWorldX = panX;
  const x = left - panX * scale;
  state.panBounds = { lo, hi, visW };
  return { x, y, scale, phone };
}

function panPhoneBy(dxScreen) {
  const rect = $("#stage").getBoundingClientRect();
  if (!state.camera) return;
  const def = currentDef();
  if (!state.panBounds) return;
  const b = state.panBounds;
  state.panWorldX = clamp((state.panWorldX == null ? b.lo : state.panWorldX) - dxScreen / state.camera.scale, b.lo, b.hi);
  state.camera = framedCamera(def.id, rect);
  applyCamera();
  updateEdgeArrows();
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
  if (c && Math.abs((state.shellScaleDrawn || 0) - c.scale) > 0.0005 && $("#layer-shell")) {
    state.shellScaleDrawn = c.scale;
    syncShellTextures();
    drawDollhouseShell();
  }
}

function goToRoom(roomId, animate = true) {
  const def = roomById(state.data, roomId);
  if (!def) return;
  animEngine.cancelAllBeats();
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

function phoneCanPan(dir) {
  const rect = $("#stage").getBoundingClientRect();
  if (!state.camera) return false;
  const def = currentDef();
  if (!state.panBounds) return false;
  const b = state.panBounds;
  const cur = state.panWorldX == null ? b.lo : state.panWorldX;
  return dir > 0 ? cur < b.hi - 2 : cur > b.lo + 2;
}

function updateEdgeArrows() {
  const def = currentDef();
  const list = roomsOnFloor(def.floor);
  const idx = list.findIndex((r) => r.id === def.id);
  $("#pan-left").hidden = idx <= 0 && !phoneCanPan(-1);
  $("#pan-right").hidden = (idx < 0 || idx >= list.length - 1) && !phoneCanPan(1);
}

function panOrRoom(delta) {
  if (phoneCanPan(delta)) {
    const rect = $("#stage").getBoundingClientRect();
    const view = phoneView(rect);
    panPhoneBy(-delta * view.w * 0.7);
    audio.play("ui.tap");
    return;
  }
  panFloor(delta);
}

// ---------------------------------------------------------------- Station Interactions (All 9 Features + 17 Props + Decor)
function onStationTap(roomId, station) {
  audio.play("ui.tap");
  const doll = activeDollInRoom(roomId);
  const dollId = doll ? doll.id : (state.house.activeDollId || "aria");

  // Living Room
  if (station === "sofa") { return animEngine.playSofaSit(roomId, dollId); }
  if (station === "dance_spot") { return animEngine.playDanceSpot(roomId, dollId); }
  if (station === "shop_shelf") { openShop(); return false; }
  if (station === "outdoor_door") { goToRoom("playground", true); return true; }

  // Bedroom + Nursery
  if (station === "bed") { return animEngine.playBedSleep(roomId, dollId); }
  if (station === "vanity") { return animEngine.playVanityAdmire(roomId, dollId); }
  if (station === "nursery_corner") { return animEngine.playNurseryCrib(roomId, dollId); }
  if (station === "baby_changing_table") { return animEngine.playBabyCare(roomId, dollId, "diaper"); }

  // Coffee Shop
  if (station === "keurig") {
    brewCoffee(state.coffee);
    showCelebration("☕✨");
    renderStationDock();
    return animEngine.playKeurigBrew(roomId, dollId);
  }
  if (station === "counter_toppings") {
    if (state.coffee.stage === "idle") brewCoffee(state.coffee);
    addCoffeeTopping(state.coffee, "whipped");
    renderStationDock();
    return animEngine.playCoffeeProp(roomId, dollId, "whipped-cream");
  }
  if (station === "coffee-cup" || station === "cream-jug" || station === "sugar-bowl" || station === "whipped-cream") {
    return animEngine.playCoffeeProp(roomId, dollId, station);
  }
  if (station === "date_table") {
    const canRom = activeDollCanRomance();
    if (canRom) state.coffee.isKenDate = true;
    showCelebration(canRom ? "💖☕" : "☕✨");
    renderStationDock();
    return animEngine.playCafeDateTable(roomId, dollId, canRom);
  }

  // Flower Shop
  if (station === "flower_buckets") {
    pickFlowerStem(state.flower, "pink");
    renderStationDock();
    return animEngine.playFlowerAction(roomId, dollId, "pick");
  }
  if (station === "wrapping_table" || station === "bouquet-prop") {
    if (!state.flower.stems.length) pickFlowerStem(state.flower, "pink");
    wrapBouquet(state.flower);
    showCelebration("💐🎀");
    renderStationDock();
    return animEngine.playFlowerAction(roomId, dollId, "wrap");
  }
  if (station === "watering-can") {
    return animEngine.playFlowerAction(roomId, dollId, "water");
  }

  // Art Room
  if (station === "easel") {
    return animEngine.playArtBrush(roomId, dollId, () => openEasel());
  }
  if (station === "paint-palette") {
    return animEngine.playArtBrush(roomId, dollId, null);
  }

  // Winter Room
  if (station === "tree_spot") {
    toggleWinterDecor(state.house, "lights");
    persist();
    refreshRoom("winter_room");
    renderStationDock();
    animEngine.emit("winter_room", "sparkles", 200, 260, { count: 8 });
    return false;
  }
  if (station === "snowman_spot") {
    const hadSnowman = ((state.house.winter && state.house.winter.decorations) || []).includes("snowball_middle");
    if (!hadSnowman) {
      toggleWinterDecor(state.house, "snowball_bottom");
      toggleWinterDecor(state.house, "snowball_middle");
      persist();
      refreshRoom("winter_room");
      renderStationDock();
    }
    return animEngine.playWinterSnow("winter_room", dollId, hadSnowman);
  }
  if (station === "fireplace") {
    return animEngine.playFireplace(roomId, dollId);
  }
  if (station === "gift-box") {
    return animEngine.playGiftOpen(roomId, dollId);
  }

  // Doctor's Office
  if (station === "checkup_table" || station === "baby_checkup_table") {
    return animEngine.playDoctorCheckup(roomId, dollId, null);
  }
  if (station === "stethoscope-prop" || station === "thermometer-prop" || station === "bandage-prop") {
    return animEngine.playDoctorCheckup(roomId, dollId, station);
  }

  // Playground
  if (station === "swings") {
    const res = playOnEquipment("swings", dollId);
    showCelebration(res.emoji + " 🎉");
    return animEngine.playSwing(roomId, dollId, false);
  }
  if (station === "baby_swing") {
    const who = (state.house.rooms[roomId] && state.house.rooms[roomId].items.find((i) => i.id === "baby")) ? "baby" : dollId;
    const res = playOnEquipment("baby_swing", who);
    showCelebration(res.emoji + " 🎉");
    return animEngine.playSwing(roomId, who, true);
  }
  if (station === "slide") {
    const res = playOnEquipment("slide", dollId);
    showCelebration(res.emoji + " 🎉");
    return animEngine.playSlide(roomId, dollId);
  }
  if (station === "sandbox" || station === "sand-bucket") {
    const res = playOnEquipment("sandbox", dollId);
    showCelebration(res.emoji + " 🎉");
    return animEngine.playSandbox(roomId, dollId);
  }
  if (station === "seesaw") {
    const res = playOnEquipment("seesaw", dollId);
    showCelebration(res.emoji + " 🎉");
    return animEngine.playSeesaw(roomId, dollId);
  }
  if (station === "beach-ball") {
    return animEngine.playBeachBall(roomId, dollId);
  }

  // Sports Zone — real in-world parabolic animations!
  if (station === "basketball" || station === "basketball-prop") { runSportInWorld("basketball"); return true; }
  if (station === "soccer" || station === "soccer-ball") { runSportInWorld("soccer"); return true; }
  if (station === "baseball" || station === "baseball-bat") { runSportInWorld("baseball"); return true; }
  if (station === "softball") { runSportInWorld("softball"); return true; }

  // Props & Shared Decor
  if (station === "teddy-bear") { return animEngine.playTeddyHug(roomId, dollId); }
  const rs = state.house.rooms[roomId];
  const decorItem = rs && rs.items.find((it) => it.id === station);
  if (decorItem) { return animEngine.playDecorMicroBeat(roomId, dollId, station, decorItem); }
  return false;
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

  const romanceOk = canTriggerRomance(state.house.activeDollId || "aria");
  if (st.stage === "friendship" && romanceOk) {
    pill.appendChild(btn("💃💖", "ken-heart-btn", () => triggerKenHeart("dance")));
    if (isItemUnlocked(state.house, "shop_gift_for_ken")) {
      pill.appendChild(btn("🎁💖", "ken-gift-btn", () => triggerKenHeart("give_gift")));
    }
  } else if (st.stage === "friendship" && !romanceOk) {
    // child / baby / pet selected: romance buttons hidden
  } else if ((st.stage === "belly" || st.stage === "stork") && !romanceOk) {
    // stork delivery is adults-only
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

function activeDollCanRomance() {
  return canTriggerRomance(state.house.activeDollId || "aria");
}

function triggerKenHeart(momentId) {
  if (!activeDollCanRomance()) {
    // Hard rule: only adult dolls (Aria, Ken) can do romance / start the baby bump.
    audio.play("ui.tap");
    showCelebration("💖 " + displayName(state.house.dollNames, "aria") + " & " + displayName(state.house.dollNames, "partner_ken"));
    return;
  }
  const res = addKenHeart(state.house, momentId, state.house.activeDollId || "aria");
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
  if (!activeDollCanRomance()) {
    audio.play("ui.tap");
    showCelebration("🕊️💖");
    return;
  }
  const actor = state.house.activeDollId || "aria";
  if (state.house.story.stage === "belly") advanceStorkDelivery(state.house, actor);
  const res = advanceStorkDelivery(state.house, actor);
  persist();
  refreshRoom("living_room");
  refreshRoom("bedroom");
  audio.play(res.delivered ? SPECIALTY_SFX.storkSparkle : "sparkle.cue");
  if (res.delivered) {
    audio.play(SPECIALTY_SFX.babyGiggle);
    showCelebration("🕊️✨👶🛏️", 2800);
    goToRoom("bedroom", true);
    setTimeout(() => animEngine.playStorkDelivery("bedroom"), 120);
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
  const careId = (activeDollInRoom("bedroom") && activeDollInRoom("bedroom").id) || "aria";
  if (action === "crib") animEngine.playNurseryCrib("bedroom", careId);
  else animEngine.playBabyCare("bedroom", careId, action);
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

  if (canTriggerRomance(state.house.activeDollId || "aria")) pill.appendChild(btn("💖☕", "coffee-ken-date", () => {
    c.isKenDate = !c.isKenDate;
    renderStationDock();
  }, c.isKenDate ? "active" : ""));

  pill.appendChild(btn("🎁🪙", "coffee-serve", () => {
    if (c.stage === "idle") brewCoffee(c);
    const res = serveCoffee(state.house, c, state.house.activeDollId || "aria");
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

  if (canTriggerRomance(state.house.activeDollId || "aria")) pill.appendChild(btn("💐💖", "flower-ken-gift", () => {
    if (!f.stems.length) pickFlowerStem(f, "pink");
    if (f.stage !== "wrapped") wrapBouquet(f);
    const res = deliverBouquet(state.house, f, true, state.house.activeDollId || "aria");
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
    animEngine.playSantaArrival("winter_room");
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
      ensureDollForRoom("playground");
      onStationTap("playground", eq.id);
    }));
  }
  dock.appendChild(pill);
}

function renderSportsDock(dock) {
  const pill = document.createElement("div");
  pill.className = "station-pill";
  pill.setAttribute("data-testid", "sports-dock");
  for (const sp of SPORTS_GAMES) {
    pill.appendChild(btn(sp.icon, "sport-" + sp.id, () => runSportInWorld(sp.id)));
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
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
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
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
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
  animEngine.cancelAllBeats();
  { const t = $("#doll-drawer-tab"); if (t) { if (mode === "edit") { closeDollDrawerSafe(); t.hidden = true; } else if ($("#doll-drawer") && $("#doll-drawer").hidden) t.hidden = false; } }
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
    state.drag = { type: "swatch", surface, id: sw.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, el: b };
    try { b.setPointerCapture(e.pointerId); } catch {}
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
    state.drag = { type: "decor", id: item.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, el: b };
    try { b.setPointerCapture(e.pointerId); } catch {}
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
  reconcileCast(state.house, state.data);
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
  const items = state.version === "1.1.1" && CHANGELOG.v111 ? CHANGELOG.v111
    : state.version === "1.1.0" && CHANGELOG.v110 ? CHANGELOG.v110
    : state.version === "1.0.2" && CHANGELOG.v102 ? CHANGELOG.v102
    : state.version === "1.0.1" && CHANGELOG.v101 ? CHANGELOG.v101 : CHANGELOG.items;
  $("#whats-new-list").innerHTML = items.map((it) => `<li><span>${it.icon}</span>${it.text ? `<span class="whats-text"> ${it.text}</span>` : ""}</li>`).join("");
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
  const walkRoom = roomById(state.data, state.walk.roomId);
  const walkDepth = node.querySelector(".depth-scale");
  if (walkRoom && walkDepth) {
    const sc = depthScale(walkRoom, state.walk.y);
    walkDepth.setAttribute("transform", "scale(" + sc.toFixed(3) + ")");
    walkDepth.setAttribute("data-depth-scale", sc.toFixed(3));
  }
  node.setAttribute("data-foot-y", String(Math.round(state.walk.y)));
  node.setAttribute("data-z", String(depthZIndex(state.walk.y)));
  node.style.zIndex = String(depthZIndex(state.walk.y));
  resortDepth(node.parentNode);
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

// Re-stack dolls/props by foot Y so figures further back render behind closer ones.
function resortDepth(layer) {
  if (!layer) return;
  const nodes = [...layer.children].filter((n) => n.classList && n.classList.contains("item-group"));
  const order = depthSort(nodes, (n) => Number(n.getAttribute("data-foot-y")) || 0);
  let same = order.length === nodes.length;
  for (let i = 0; same && i < order.length; i++) if (order[i] !== nodes[i]) same = false;
  if (same) { state.depthSkips = (state.depthSkips || 0) + 1; return; }
  state.depthMoves = (state.depthMoves || 0) + 1;
  for (const n of order) layer.appendChild(n);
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
    const handled = onStationTap(roomId, targetId);
    if (!handled) {
      audio.play("sparkle.cue");
      const room = roomById(state.data, roomId);
      if (room) animEngine.emit(roomId, "sparkles", state.walk.x, state.walk.y - 60);
      setTimeout(() => {
        finishInteraction(state.walk);
        applyWalkTransform();
      }, 700);
    } else {
      finishInteraction(state.walk);
    }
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
    } else if (targetId === "sunny" || targetId === "peaches") {
      animEngine.playPetInteraction(roomId, state.walk.dollId || "aria", targetId);
      showCelebration("🐾💖");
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


function floorSpotForSummon(def) {
  const y = Math.min(def.rect.h - 30, def.surfaces.floor.y + 120);
  return { x: Math.round(def.rect.w * 0.42), y: Math.round(y) };
}

function commandWalk(dest) {
  syncWalkToActiveDoll();
  const doll = activeDollInRoom(state.house.currentRoom);
  if (!doll) return;
  state.walk.dollId = doll.id;
  state.walk.roomId = state.house.currentRoom;
  state.walk.x = doll.x;
  state.walk.y = doll.y;
  // 2.5D: walk in both X and Y across the walkable floor band.
  const destDef = roomById(state.data, state.house.currentRoom);
  if (destDef) {
    const c = clampToFloorBand(destDef, dest.x, Number.isFinite(dest.y) ? dest.y : state.walk.y);
    dest = { ...dest, x: dest.intent === "floor" ? c.x : dest.x, y: c.y };
  }
  startWalk(state.walk, dest);
  beginWalkLoop();
  if (state.walk.phase !== "walking") onWalkArrived();
}

function handlePlayTap(e, pressed) {
  return handlePlayTapInner(e, pressed);
}

function handlePlayTapInner(e, pressed) {
  if (pressed && pressed.onTag && pressed.dollUid && state.house && state.house.mode === "play") {
    const node = document.querySelector('.item-group[data-uid="' + pressed.dollUid + '"]');
    const id = node ? node.dataset.itemId : null;
    if (id) {
      if ((state.house.activeDollId || "aria") === id) openRename(id);
      else selectDoll(id);
      return;
    }
  }
  if (!state.house || state.house.mode !== "play") return;
  if (state.house.currentRoom == null) return;
  const tag = e.target.closest && e.target.closest(".doll-name-tag");
  if (tag) {
    const id = tag.dataset.renameId;
    if ((state.house.activeDollId || "aria") === id) openRename(id);
    else selectDoll(id);
    return;
  }
  if (e.target.closest && e.target.closest(".gallery-frame")) return;

  let stationEl = (pressed && pressed.dollUid) ? null : (e.target.closest && e.target.closest(".station-hit"));
  // Use the station captured on pointerdown if the finger lifted just off it.
  const pressedStation = pressed && pressed.station ? pressed.station : (state.pressStationDown || null);
  if (!stationEl && pressedStation && !(pressed && pressed.dollUid)) {
    stationEl = { dataset: { station: pressedStation } };
  }
  state.pressStationDown = null;
  let itemG = e.target.closest && e.target.closest(".item-group");
  // If the finger started on a doll/pet but lifted over something else (doll walked, jitter),
  // still treat it as a tap on that doll.
  if (pressed && pressed.dollUid && (!itemG || itemG.dataset.uid !== pressed.dollUid)) {
    const node = document.querySelector('.item-group[data-uid="' + pressed.dollUid + '"]');
    if (node) itemG = node;
  } else if (!itemG && state.lastPressDoll && state.lastPressDoll.uid) {
    const node = document.querySelector('.item-group[data-uid="' + state.lastPressDoll.uid + '"]');
    if (node && Math.hypot(e.clientX - state.lastPressDoll.x, e.clientY - state.lastPressDoll.y) < DOLL_TAP_THRESHOLD) itemG = node;
  }
  state.lastPressDoll = null;
  const def = currentDef();
  const w = clientToWorld(e.clientX, e.clientY);
  const lx = w.x - def.rect.x;
  const ly = w.y - def.rect.y;

  if (stationEl && stationEl.dataset.station) {
    const station = stationEl.dataset.station;
    if (!activeDollInRoom(def.id)) {
      // Empty room: magically bring the active doll (or Aria) in, then walk to the station.
      const want = state.house.activeDollId || "aria";
      const pick = (CAST_IDS.includes(want) && !(want === "baby" && !babyIsBorn(state.house)) && !isStowed(state.house, want)) ? want : "aria";
      const who = (pick === "aria" && isStowed(state.house, "aria")) ? (drawerCast(state.house).find((id) => !isStowed(state.house, id)) || "aria") : pick;
      const spot = floorSpotForSummon(def);
      const brought = bringDollToRoom(state.house, state.data, who, def.id, spot.x, spot.y);
      if (brought && brought.ok) {
        state.house.activeDollId = who;
        cancelWalk();
        for (const rid of Object.keys(state.house.rooms)) refreshRoom(rid);
        syncWalkToActiveDoll();
        persist();
        renderStationDock();
        audio.play("sparkle.cue");
        burst(def, spot.x, spot.y - 60, "✨");
      }
    }
    const anchor = stationInteractionAnchor(def, station, lx, def.surfaces.floor.y + 110);
    commandWalk({ x: anchor.x, y: anchor.y, intent: "object", targetId: station, roomId: def.id, anim: "interact" });
    return;
  }

  if (itemG) {
    const id = itemG.dataset.itemId;
    const uid = itemG.dataset.uid;
    const item = state.house.rooms[def.id].items.find((it) => it.uid === uid);
    if (item && isDollId(id) && id !== (state.house.activeDollId || "aria")) {
      // Tapping another doll/pet selects it (it becomes the doll that walks on floor taps).
      selectDoll(id);
      return;
    }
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
      const social = dollInteractionAnchor(def, state.walk.x, item);
      commandWalk({
        x: social.x,
        y: social.y,
        intent: "doll",
        targetId: id,
        roomId: def.id,
        anim: socialPose(action)
      });
      return;
    }
    if (item && !isDollId(id)) {
      const oa = objectInteractionAnchor(def, item);
      commandWalk({ x: oa.x, y: oa.y, intent: "object", targetId: id, roomId: def.id });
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

function gestureFromDrawer(e) {
  const t = e && e.target;
  return Boolean(t && t.closest && t.closest("#doll-drawer, #doll-drawer-tab, #edit-drawer"));
}

function onPointerDown(e) {
  if (gestureFromDrawer(e) || state.drawerGesture) return;
  if (state.drag && state.drag.pointerId !== e.pointerId) return; // single-finger rule
  if (state.press && state.press.pointerId !== e.pointerId) return;
  state.press = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  const tagDown = e.target.closest && e.target.closest(".doll-name-tag");
  const itemG = tagDown ? tagDown.closest(".item-group") : (e.target.closest && e.target.closest(".item-group"));
  state.press.dollId = itemG && isDollId(itemG.dataset.itemId) ? itemG.dataset.itemId : null;
  state.press.dollUid = state.press.dollId ? itemG.dataset.uid : null;
  state.press.onTag = Boolean(tagDown);
  const stDown = e.target.closest && e.target.closest(".station-hit");
  state.press.station = stDown && stDown.dataset.station ? stDown.dataset.station : null;
  state.press.target = e.target;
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
    const gw = clientToWorld(e.clientX, e.clientY);
    const gRoom = state.house.rooms[state.house.currentRoom];
    const gItem = gRoom && gRoom.items.find((it) => it.uid === uid);
    state.drag = { type: "item", uid, itemId: itemG.dataset.itemId, el: itemG, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false, grabDX: 0, grabDY: 0, originX: null, originY: null, dollUid: isDollId(itemG.dataset.itemId) ? itemG.dataset.uid : null, onTag: Boolean(state.press && state.press.onTag) };
    itemG.classList.add("dragging");
    state.drawerRoomDrag = isDollId(itemG.dataset.itemId) ? { dollId: itemG.dataset.itemId, moved: false } : null;
    audio.play("drag.pickup");
    return;
  }
  const rect = $("#stage").getBoundingClientRect();
  if (isPhonePortrait(rect) || (state.panBounds && state.panBounds.hi > state.panBounds.lo + 2)) {
    // Background drag pans across a zoomed-in floor (phone portrait also swipes between floors).
    state.drag = { type: "pan", pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, moved: false, playMode: state.house.mode === "play" };
  }
}

function onPointerMove(e) {
  if ((gestureFromDrawer(e) || state.drawerGesture) && state.drag && state.drag.type === "pan") return;
  if (state.press && state.press.pointerId === e.pointerId) {
    if (Math.hypot(e.clientX - state.press.x, e.clientY - state.press.y) > 12) state.press.moved = true;
  }
  const d = state.drag;
  if (!d || d.pointerId !== e.pointerId) return;
  if (d.type === "pan") {
    // Pan only once the finger travels past the tap threshold; smaller motion stays a tap.
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= PAN_TAP_THRESHOLD) d.moved = true;
    if (d.moved) panPhoneBy(e.clientX - d.lastX);
    d.lastX = e.clientX;
    return;
  }
  const itemThreshold = d.type === "item" && isDollId(d.itemId) && state.house.mode === "play" ? (d.onTag ? NAME_TAG_DRAG_THRESHOLD : DOLL_TAP_THRESHOLD) : 12;
  if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= itemThreshold) {
    if (!d.moved && d.type === "item" && isDollId(d.itemId) && state.walk && state.walk.dollId === d.itemId) cancelWalk();
    d.moved = true;
    if (state.drawerRoomDrag) state.drawerRoomDrag.moved = true;
  }
  if (d.type === "item" && d.el && d.moved) {
    const w = clientToWorld(e.clientX, e.clientY);
    if (!d.grabSet) {
      d.grabSet = true;
      const m = /translate\(\s*(-?[\d.]+)[, ]+\s*(-?[\d.]+)/.exec(d.el.getAttribute("transform") || "");
      const sw = clientToWorld(d.startX, d.startY);
      d.grabWX = m ? Number(m[1]) - sw.x : 0;
      d.grabWY = m ? Number(m[2]) - sw.y : 0;
    }
    w.x += d.grabWX || 0;
    w.y += d.grabWY || 0;
    const def = currentDef();
    const lx = clamp(w.x - def.rect.x, 20, def.rect.w - 20);
    let ly = clamp(w.y - def.rect.y, 40, def.rect.h - 10);
    const dragId = d.el.dataset.itemId;
    if (isDollId(dragId)) ly = clampToFloorBand(def, lx, ly).y;
    d.el.setAttribute("transform", `translate(${lx.toFixed(1)}, ${ly.toFixed(1)})`);
    const ds = d.el.querySelector(".depth-scale");
    if (ds && isDollId(dragId)) {
      const sc = depthScale(def, ly);
      ds.setAttribute("transform", "scale(" + sc.toFixed(3) + ")");
      ds.setAttribute("data-depth-scale", sc.toFixed(3));
    }
  }
}

function onPointerUp(e) {
  const fromDrawer = gestureFromDrawer(e) || state.drawerGesture;
  state.drawerGesture = false;
  if (fromDrawer && state.drag && state.drag.type === "pan") {
    state.drag = null;
    state.press = null;
    return;
  }
  if (fromDrawer && !state.drag) {
    state.press = null;
    return;
  }
  const press = state.press;
  if (press && press.pointerId === e.pointerId) state.press = null;
  const d = state.drag;
  if (!d || d.pointerId !== e.pointerId) {
    if (press && press.pointerId === e.pointerId && !press.moved && state.house && state.house.mode === "play") {
      handlePlayTap(e, press);
    }
    return;
  }
  state.drag = null;
  if (d.type === "pan") {
    const dy = e.clientY - d.startY;
    const dx = e.clientX - d.startX;
    const stageRect = $("#stage").getBoundingClientRect();
    if (!d.moved && Math.hypot(dx, dy) < PAN_TAP_THRESHOLD && d.playMode && state.house.mode === "play") {
      // A tap on empty floor (no real pan): walk the active doll to the tapped 2.5D spot.
      handlePlayTap(e, press && press.pointerId === e.pointerId ? press : null);
      return;
    }
    if (isPhonePortrait(stageRect) && d.moved && Math.abs(dy) > 70 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      // Vertical swipe moves between floors via the elevator order (3, 2, 1, outdoor).
      const order = ["floor_3", "floor_2", "floor_1", "outdoor"];
      const i = order.indexOf(currentDef().floor);
      const next = order[i + (dy < 0 ? 1 : -1)];
      if (i >= 0 && next) jumpFloor(next);
    }
    return;
  }
  const dollTapSlop = d.type === "item" && isDollId(d.itemId) && state.house.mode === "play"
    && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < (d.onTag ? NAME_TAG_DRAG_THRESHOLD : DOLL_TAP_THRESHOLD);
  const tapped = press && press.pointerId === e.pointerId && ((!press.moved && !d.moved) || (dollTapSlop && !d.moved));

  if (d.type === "item") {
    if (d.el) d.el.classList.remove("dragging");
    if (tapped && state.house.mode === "play") {
      handlePlayTap(e, d);
      return;
    }
    if (d.moved && isDollId(d.itemId)) {
      state.house.activeDollId = d.itemId;
      cancelWalk();
      renderStationDock();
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
    w.x += d.grabWX || 0;
    w.y += d.grabWY || 0;
    const hitRoom = roomAtWorldPoint(state.data, w.x, w.y) || currentDef();
    moveItem(state.house, state.data, d.uid, hitRoom.id, w.x - hitRoom.rect.x, w.y - hitRoom.rect.y);
    if (isDollId(d.itemId)) syncWalkToActiveDoll();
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
    const surf = d.surface || surfaceAt(hitRoom, lx, ly);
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
  bindDollDrawer();
  bindDrawerGestureGuards();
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
  $("#pan-left").addEventListener("click", () => panOrRoom(-1));
  $("#pan-right").addEventListener("click", () => panOrRoom(1));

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
    const ctx = $("#easel-canvas").getContext("2d", { willReadFrequently: true });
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
    const ctx = c.getContext("2d", { willReadFrequently: true });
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
  window.addEventListener("pointercancel", (e) => {
    const d = state.drag;
    // iOS Safari sometimes cancels a touch that was really a tap; keep doll selection reliable.
    if (d && d.pointerId === e.pointerId && d.type === "item" && !d.moved && isDollId(d.itemId) && state.house && state.house.mode === "play") {
      handlePlayTap(e, d);
    }
    if (d && d.el) d.el.classList.remove("dragging");
    document.querySelectorAll(".dragging").forEach((n) => n.classList.remove("dragging"));
    document.querySelectorAll(".doll-card-ghost").forEach((n) => n.remove());
    state.drag = null;
    state.press = null;
    state.drawerRoomDrag = null;
  });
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
        activeBeats: [...animEngine.activeBeats.keys()],
        animEngine,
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

// ---------------------------------------------------------------- Doll Drawer (pull-out cast tray)
const DRAWER_TABS = [
  { id: "all", icon: "🌈", label: "All" },
  { id: "adult", icon: "🧑", label: "Adults" },
  { id: "child", icon: "🧒", label: "Children" },
  { id: "baby", icon: "👶", label: "Babies" },
  { id: "pet", icon: "🐾", label: "Pets" }
];

function dollThumb(id) {
  return "assets/characters/" + id + "/idle.webp";
}

function roomLabel(roomId) {
  const def = roomById(state.data, roomId);
  return def ? (def.name || def.id) : roomId;
}

function renderDollDrawer() {
  const drawer = $("#doll-drawer");
  if (!drawer || drawer.hidden) return;
  const tabs = $("#doll-drawer-tabs");
  tabs.innerHTML = "";
  const filter = state.drawerTab || "all";
  for (const t of DRAWER_TABS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "doll-drawer-tabbtn" + (filter === t.id ? " active" : "");
    b.dataset.testid = "doll-drawer-group-" + t.id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(filter === t.id));
    b.setAttribute("aria-label", t.label);
    b.textContent = t.icon;
    b.addEventListener("click", () => { state.drawerTab = t.id; audio.play("ui.tap"); renderDollDrawer(); });
    tabs.appendChild(b);
  }
  const cards = $("#doll-drawer-cards");
  cards.innerHTML = "";
  const here = state.house.currentRoom;
  const active = state.house.activeDollId || "aria";
  for (const id of drawerCast(state.house)) {
    if (filter !== "all" && ageGroupOf(id) !== filter) continue;
    const st = dollStatus(state.house, id);
    const card = document.createElement("div");
    card.className = "doll-card" + (id === active ? " is-active" : "") + (st.roomId === here ? " is-here" : "");
    card.dataset.dollId = id;
    card.dataset.testid = "doll-card-" + id;
    card.dataset.ageGroup = ageGroupOf(id);
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", displayName(state.house.dollNames, id));
    const img = document.createElement("img");
    img.src = dollThumb(id);
    img.alt = "";
    img.draggable = false;
    card.appendChild(img);
    const nm = document.createElement("div");
    nm.className = "doll-card-name";
    nm.dataset.testid = "doll-card-name-" + id;
    nm.textContent = displayName(state.house.dollNames, id);
    card.appendChild(nm);
    const badge = document.createElement("div");
    badge.className = "doll-card-badge";
    badge.dataset.testid = "doll-card-badge-" + id;
    if (st.state === "drawer") { badge.textContent = "🧺 In drawer"; badge.classList.add("drawer"); }
    else if (st.roomId === here) { badge.textContent = "📍 Here"; badge.classList.add("here"); }
    else { badge.textContent = roomLabel(st.roomId); }
    card.appendChild(badge);
    if (st.state !== "drawer") {
      const stow = document.createElement("button");
      stow.type = "button";
      stow.className = "doll-card-stow";
      stow.dataset.testid = "doll-card-stow-" + id;
      stow.setAttribute("aria-label", "Stow " + displayName(state.house.dollNames, id));
      stow.textContent = "🧺";
      stow.addEventListener("pointerdown", (e) => e.stopPropagation());
      stow.addEventListener("click", (e) => { e.stopPropagation(); stowDollFromDrawer(id); });
      card.appendChild(stow);
    }
    if (id === active) {
      const ren = document.createElement("button");
      ren.type = "button";
      ren.className = "doll-card-rename";
      ren.dataset.testid = "doll-card-rename-" + id;
      ren.setAttribute("aria-label", "Rename " + displayName(state.house.dollNames, id));
      ren.textContent = "✏️";
      ren.addEventListener("pointerdown", (e) => e.stopPropagation());
      ren.addEventListener("click", (e) => { e.stopPropagation(); openRename(id); });
      card.appendChild(ren);
    }
    bindDollCardPointer(card, id);
    cards.appendChild(card);
  }
}

function refreshAfterCastChange() {
  persist();
  for (const rid of Object.keys(state.house.rooms)) refreshRoom(rid);
  syncWalkToActiveDoll();
  renderStationDock();
  renderDollDrawer();
  layout();
}

function summonDoll(id, x, y) {
  const roomId = state.house.currentRoom;
  const def = roomById(state.data, roomId);
  const res = bringDollToRoom(state.house, state.data, id, roomId, x, y);
  if (!res.ok) return res;
  cancelWalk();
  refreshAfterCastChange();
  audio.play("sparkle.cue");
  const loc = findDollLocation(state.house, id);
  if (loc && def) burst(def, loc.item.x, loc.item.y - 60, "✨");
  return res;
}

function stowDollFromDrawer(id) {
  const res = stowDoll(state.house, id);
  if (!res.ok) return;
  cancelWalk();
  refreshAfterCastChange();
  audio.play("drag.drop");
}

function focusDoll(id) {
  const loc = findDollLocation(state.house, id);
  if (!loc || loc.roomId !== state.house.currentRoom) return;
  setActiveDoll(id);
  // Pan so the doll is in view on zoomed-in floors.
  if (state.panBounds && state.camera) {
    const def = currentDef();
    const rect = $("#stage").getBoundingClientRect();
    const worldX = def.rect.x + loc.item.x;
    state.panWorldX = worldX - (state.panBounds.visW || 0) / 2;
    state.camera = framedCamera(def.id, rect);
    applyCamera();
    updateEdgeArrows();
  }
  renderDollDrawer();
  audio.play("sparkle.cue");
}

function bindDollCardPointer(card, id) {
  let start = null;
  let ghost = null;
  let dragging = false;
  card.addEventListener("pointerdown", (e) => {
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dragging = false;
    try { card.setPointerCapture(e.pointerId); } catch {}
  });
  card.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (!dragging && dist > 10 && e.clientY < start.y - 6) {
      dragging = true;
      ghost = document.createElement("img");
      ghost.src = dollThumb(id);
      ghost.className = "doll-card-ghost";
      ghost.alt = "";
      document.body.appendChild(ghost);
    }
    if (ghost) {
      ghost.style.left = e.clientX + "px";
      ghost.style.top = e.clientY + "px";
    }
  });
  const finish = (e, cancelled) => {
    if (!start || e.pointerId !== start.id) return;
    const wasDrag = dragging;
    start = null;
    dragging = false;
    if (ghost) { ghost.remove(); ghost = null; }
    if (cancelled) return;
    if (wasDrag) {
      const drawer = $("#doll-drawer").getBoundingClientRect();
      if (e.clientY < drawer.top) {
        const w = clientToWorld(e.clientX, e.clientY);
        const def = currentDef();
        summonDoll(id, w.x - def.rect.x, w.y - def.rect.y);
      }
      return;
    }
    // Tap
    const st = dollStatus(state.house, id);
    if (st.state === "room" && st.roomId === state.house.currentRoom) focusDoll(id);
    else summonDoll(id);
  };
  card.addEventListener("pointerup", (e) => finish(e, false));
  card.addEventListener("pointercancel", (e) => finish(e, true));
}

function closeDollDrawerSafe() { const dr = $("#doll-drawer"); if (dr) dr.hidden = true; }

function openDollDrawer() {
  const drawer = $("#doll-drawer");
  drawer.hidden = false;
  $("#doll-drawer-tab").setAttribute("aria-expanded", "true");
  $("#doll-drawer-tab").hidden = true;
  renderDollDrawer();
  audio.play("ui.tap");
}

function closeDollDrawer() {
  const drawer = $("#doll-drawer");
  if (!drawer || drawer.hidden) return;
  drawer.hidden = true;
  $("#doll-drawer-tab").setAttribute("aria-expanded", "false");
  $("#doll-drawer-tab").hidden = state.house.mode === "edit";
  audio.play("ui.tap");
}

function bindDrawerGestureGuards() {
  const mark = (e) => {
    state.drawerGesture = true;
    e.stopPropagation();
  };
  const clear = (e) => {
    e.stopPropagation();
    state.drawerGesture = false;
  };
  for (const sel of ["#doll-drawer", "#doll-drawer-tab", "#edit-drawer"]) {
    const node = document.querySelector(sel);
    if (!node) continue;
    node.addEventListener("pointerdown", mark);
    node.addEventListener("pointercancel", () => { state.drawerGesture = false; });
  }
}

function bindDollDrawer() {
  const tab = $("#doll-drawer-tab");
  if (!tab) return;
  tab.addEventListener("click", () => {
    if ($("#doll-drawer").hidden) openDollDrawer();
    else closeDollDrawer();
  });
  $("#doll-drawer-close").addEventListener("click", closeDollDrawer);
  $("#doll-drawer-handle").addEventListener("click", closeDollDrawer);
  // Dragging a doll from the room down onto the open drawer stows it.
  window.addEventListener("pointerup", (e) => {
    const d = state.drawerRoomDrag;
    state.drawerRoomDrag = null;
    if (!d || !d.moved) return;
    const drawer = $("#doll-drawer");
    if (!drawer || drawer.hidden) return;
    const r = drawer.getBoundingClientRect();
    if (e.clientY >= r.top && e.clientX >= r.left && e.clientX <= r.right) {
      stowDollFromDrawer(d.dollId);
    }
  }, true);
}
