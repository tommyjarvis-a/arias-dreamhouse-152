import {
  roomById, paintSurface, surfaceAt, placeDecor, resetRoom, resolveDrop,
  compatibleZones, moveItem, cameraForRoom
} from "./engine.js";
import { loadHouse, saveHouse } from "./storage.js";
import { AudioManager } from "./audio.js";
import { itemSvg, furnitureSvg, patternDefs } from "./art.js";

const VERSION_FALLBACK = "0.1.0-proto";
const CHANGELOG_KEY = "dreamhouse152.changelog.seen";
const SVG_NS = "http://www.w3.org/2000/svg";

const CHANGELOG = {
  version: "0.1.0-proto",
  title: "Welcome to Dreamhouse 152!",
  items: [
    { icon: "🏠", text: "Explore the dollhouse" },
    { icon: "🧁", text: "Drag toys and friends" },
    { icon: "🖌️", text: "Paint the rooms" },
    { icon: "✨", text: "Tidy up with one tap" }
  ]
};

const state = {
  data: null,
  house: null,
  version: VERSION_FALLBACK,
  swCache: "dreamhouse152-v0.1.0",
  swPackCache: null,
  swStatus: "pending",
  drag: null,
  camera: { x: 0, y: 0, scale: 1 },
  pan: null
};

const audio = new AudioManager();

const $ = (sel, root = document) => root.querySelector(sel);

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

async function boot() {
  const [roomsRes, versionRes] = await Promise.all([
    fetch("src/data/rooms.json"),
    fetch("version.json").catch(() => null)
  ]);
  state.data = await roomsRes.json();
  if (versionRes && versionRes.ok) {
    const v = await versionRes.json();
    if (v && v.version) state.version = v.version;
  }
  state.house = loadHouse(state.data);
  audio.setMuted(state.house.muted);
  audio.bindUnlock(window);
  audio.loadManifest();

  $("#app-version").textContent = state.version;
  buildSwatches();
  buildMap();
  renderWorld();
  bindUi();
  layout();
  goToRoom(state.house.currentRoom, false);
  setMode(state.house.mode === "edit" ? "edit" : "play", false);
  updateMuteButton();
  maybeShowWhatsNew();
  registerSw();
  exposeDebug();
}

function askCacheInfo(worker) {
  return new Promise((resolve) => {
    if (!worker || typeof MessageChannel === "undefined") { resolve(null); return; }
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 2000);
    ch.port1.onmessage = (ev) => { clearTimeout(timer); resolve(ev.data || null); };
    try { worker.postMessage({ type: "GET_CACHE_INFO" }, [ch.port2]); } catch { clearTimeout(timer); resolve(null); }
  });
}

async function refreshSwCache() {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const worker = navigator.serviceWorker.controller || (reg && reg.active);
    const info = await askCacheInfo(worker);
    if (info && info.shell) {
      state.swCache = info.shell;
      state.swPackCache = info.packs || null;
      state.swStatus = info.active ? "active" : "installed";
    } else if (worker) {
      state.swStatus = "registered";
    }
  } catch { /* debug only */ }
}

function registerSw() {
  if (!("serviceWorker" in navigator)) { state.swStatus = "unsupported"; return; }
  navigator.serviceWorker.register("sw.js").then(async (reg) => {
    const sw = reg.active || reg.waiting || reg.installing;
    if (sw) { state.swCache = "dreamhouse152-shell-v" + state.version; state.swStatus = "registered"; }
    try { await navigator.serviceWorker.ready; } catch {}
    await refreshSwCache();
  }).catch(() => { state.swStatus = "failed"; });
  navigator.serviceWorker.addEventListener("controllerchange", () => { refreshSwCache(); });
}

function persist() {
  saveHouse(state.house);
}

function currentDef() {
  return roomById(state.data, state.house.currentRoom);
}

function swatchById(id) {
  return [...state.data.swatches.walls, ...state.data.swatches.floors].find((s) => s.id === id);
}

function renderWorld() {
  const svg = $("#world");
  svg.innerHTML = "";
  const defs = el("defs", {}, svg);
  defs.innerHTML = patternDefs() + `
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#D8F4FA"/>
      <stop offset="0.55" stop-color="#5CD4E8"/>
      <stop offset="1" stop-color="#FFD6EA"/>
    </linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="6" flood-color="#3B2840" flood-opacity="0.25"/>
    </filter>
  `;
  const l0 = el("g", { id: "layer-L0", "data-layer": "L0", "data-layer-name": "SKY", class: "layer-L0" }, svg);
  const sky = el("rect", { x: -2400, y: -2400, width: 7000, height: 7000, fill: "url(#sky)" }, l0);
  sky.setAttribute("class", "sky");
  el("circle", { cx: 180, cy: 40, r: 70, fill: "#FFD55E", opacity: "0.55" }, l0);
  el("ellipse", { cx: 80, cy: 120, r: 46, rx: 70, ry: 28, fill: "#FFF8F0", opacity: "0.75" }, l0);
  el("ellipse", { cx: 1900, cy: 90, rx: 80, ry: 26, fill: "#FFF8F0", opacity: "0.7" }, l0);
  el("rect", { x: -2400, y: 1680, width: 7000, height: 2600, fill: "#5CD4E8", opacity: "0.35" }, l0);

  const house = el("g", { id: "layer-L1-shell", "data-layer": "L1", "data-layer-name": "SHELL" }, svg);
  // outer cream frame
  el("rect", { x: 0, y: 0, width: 2120, height: 1880, rx: 48, fill: "#FFF8F0", stroke: "#EFE2D2", "stroke-width": 10 }, house);

  // elevator shaft
  const elev = el("g", { id: "elevator-art", "pointer-events": "none" }, house);
  el("rect", { x: 16, y: 24, width: 128, height: 1832, rx: 36, fill: "#FFD6EA" }, elev);
  el("rect", { x: 36, y: 70, width: 88, height: 1680, rx: 28, fill: "#FF8AC4", stroke: "#FF5CA8", "stroke-width": 6 }, elev);
  for (let i = 0; i < 22; i++) {
    el("circle", { cx: 52 + (i % 3) * 26, cy: 110 + i * 74, r: 4.5, fill: "#FFD55E", opacity: "0.95" }, elev);
  }

  const roomsLayer = el("g", { id: "rooms-layer" }, svg);
  for (const room of state.data.rooms) drawRoom(roomsLayer, room);

  // floor slabs
  for (const y of [620, 1240, 1880]) {
    el("rect", { x: 150, y: y - 16, width: 1970, height: 22, rx: 6, fill: "#D9A46E" }, svg);
  }

  state.fx = el("g", { id: "fx-layer", "data-layer": "L3", "pointer-events": "none" }, svg);
}

function drawRoom(parent, room) {
  const g = el("g", {
    class: "room",
    "data-room": room.id,
    transform: `translate(${room.rect.x} ${room.rect.y})`
  }, parent);
  const saved = state.house.rooms[room.id];

  const wall = swatchById(saved.wall) || state.data.swatches.walls[0];
  const floor = swatchById(saved.floor) || state.data.swatches.floors[0];
  const ws = room.surfaces.wall;
  const fs = room.surfaces.floor;

  const l1 = el("g", { class: "layer-L1", "data-layer": "L1", "data-layer-name": "SHELL" }, g);
  const wallRect = el("rect", {
    class: "surface wall",
    "data-surface": "wall",
    "data-room": room.id,
    x: ws.x, y: ws.y, width: ws.w, height: ws.h,
    fill: wall.color
  }, l1);
  if (wall.pattern && wall.pattern !== "plain") {
    el("rect", {
      class: "surface-pattern",
      "pointer-events": "none",
      x: ws.x, y: ws.y, width: ws.w, height: ws.h,
      fill: `url(#pat-${wall.pattern})`
    }, l1);
  }
  const floorRect = el("rect", {
    class: "surface floor",
    "data-surface": "floor",
    "data-room": room.id,
    x: fs.x, y: fs.y, width: fs.w, height: fs.h,
    fill: floor.color
  }, l1);
  if (floor.pattern && floor.pattern !== "plain") {
    el("rect", {
      class: "surface-pattern",
      "pointer-events": "none",
      x: fs.x, y: fs.y, width: fs.w, height: fs.h,
      fill: `url(#pat-${floor.pattern})`
    }, l1);
  }
  wallRect.dataset.surface = "wall";
  floorRect.dataset.surface = "floor";

  // window hint
  el("rect", {
    x: room.rect.w - 210, y: 48, width: 140, height: 150, rx: 70,
    fill: "#D8F4FA", stroke: "#FFF8F0", "stroke-width": 10, "pointer-events": "none"
  }, l1);

  const furn = el("g", { class: "furniture layer-L2", "data-layer": "L2", "data-layer-name": "MID", "pointer-events": "none" }, g);
  furn.innerHTML = furnitureSvg(room.id);

  const play = el("g", { class: "layer-L3", "data-layer": "L3", "data-layer-name": "PLAY" }, g);
  const zones = el("g", { class: "zones", "pointer-events": "none" }, play);
  for (const z of room.zones) {
    el("circle", {
      class: "zone-cue",
      "data-zone": z.id,
      cx: z.x, cy: z.y, r: Math.min(54, z.r * 0.35),
      fill: "none", stroke: "#FF5CA8", "stroke-width": 6, opacity: "0"
    }, zones);
  }

  const items = el("g", { class: "items" }, play);
  const sorted = [...saved.items].sort((a, b) => a.y - b.y);
  for (const item of sorted) drawItem(items, room, item);

  // room name plaque is visual only, no required reading; icon badge
  const badge = el("g", { transform: "translate(28 28)", "pointer-events": "none" }, play);
  el("circle", { cx: 26, cy: 26, r: 26, fill: "#FFF8F1", stroke: "#F2A9C0", "stroke-width": 3 }, badge);
  const icon = el("text", { x: 26, y: 35, "text-anchor": "middle", "font-size": "26" }, badge);
  icon.textContent = roomIcon(room.icon);
}

function roomIcon(icon) {
  return { pool: "🏊", bed: "🛏️", salon: "💇", music: "🎵", cake: "🧁" }[icon] || "⭐";
}

function drawItem(parent, room, item) {
  const g = el("g", {
    class: "item",
    "data-testid": "item-" + item.id,
    "data-uid": item.uid,
    "data-room": room.id,
    "data-item": item.id,
    transform: `translate(${item.x} ${item.y})`
  }, parent);
  el("ellipse", { class: "lift-shadow", cx: 0, cy: 2, rx: 36, ry: 8, fill: "#3B2840", opacity: "0" }, g);
  const art = el("g", { class: "item-art" }, g);
  art.innerHTML = itemSvg(item.id);
  // generous invisible hit target
  el("rect", {
    class: "hit",
    x: -48, y: -190, width: 96, height: 210,
    fill: "transparent"
  }, g);
  el("circle", {
    class: "idle-cue",
    cx: 0, cy: -70, r: 46,
    fill: "none", stroke: "#FF5CA8", "stroke-width": 5, opacity: "0.0"
  }, g);
}

function refreshRoom(roomId) {
  const layer = $("#rooms-layer");
  const old = layer.querySelector(`.room[data-room="${roomId}"]`);
  const room = roomById(state.data, roomId);
  const nextParent = document.createElementNS(SVG_NS, "g");
  drawRoom(nextParent, room);
  const fresh = nextParent.firstChild;
  if (old) old.replaceWith(fresh);
  else layer.appendChild(fresh);
}

function railWidth() {
  const rail = $("#elevator-shaft");
  return rail ? rail.getBoundingClientRect().width + 8 : 0;
}

function framedCamera(roomId, rect) {
  const rail = railWidth();
  const cam = cameraForRoom(state.data, roomId, Math.max(120, rect.width - rail), rect.height);
  cam.x += rail;
  return cam;
}

function layout() {
  const stage = $("#stage");
  const rect = stage.getBoundingClientRect();
  const vv = window.visualViewport;
  state.camera = framedCamera(state.house.currentRoom, rect);
  applyCamera();
  void vv;
}

function applyCamera() {
  const world = $("#world");
  const c = state.camera;
  world.setAttribute("transform", `translate(${c.x} ${c.y}) scale(${c.scale})`);
}

function goToRoom(roomId, animate = true) {
  if (!state.house.rooms[roomId]) return;
  state.house.currentRoom = roomId;
  persist();
  const stage = $("#stage");
  const rect = stage.getBoundingClientRect();
  const target = framedCamera(roomId, rect);
  if (!animate) {
    state.camera = target;
    applyCamera();
  } else {
    animateCamera(target);
  }
  audio.crossfadeTo("bgm." + roomId);
  highlightMap();
  updateElevator();
}

function animateCamera(target) {
  const start = { ...state.camera };
  const t0 = performance.now();
  const dur = 420;
  function step(now) {
    const t = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - t, 3);
    state.camera = {
      x: start.x + (target.x - start.x) * e,
      y: start.y + (target.y - start.y) * e,
      scale: start.scale + (target.scale - start.scale) * e
    };
    applyCamera();
    if (t < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function setMode(mode, sound = true) {
  state.house.mode = mode;
  document.body.dataset.mode = mode;
  $("#edit-drawer").hidden = mode !== "edit";
  $("#edit-mode-toggle").setAttribute("aria-pressed", mode === "edit" ? "true" : "false");
  $("#edit-mode-toggle").classList.toggle("active", mode === "edit");
  persist();
  if (sound) audio.play("ui.tap");
  layout();
}

function buildSwatches() {
  const walls = $("#wall-swatches");
  const floors = $("#floor-swatches");
  const decor = $("#decor-swatches");
  walls.innerHTML = "";
  floors.innerHTML = "";
  decor.innerHTML = "";
  for (const s of state.data.swatches.walls) walls.appendChild(swatchButton(s, "wall"));
  for (const s of state.data.swatches.floors) floors.appendChild(swatchButton(s, "floor"));
  for (const id of Object.keys(state.data.catalog.decor)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch decor-swatch";
    b.dataset.testid = "swatch-" + id;
    b.setAttribute("data-testid", "swatch-" + id);
    b.dataset.decor = id;
    b.setAttribute("aria-label", id);
    b.innerHTML = `<svg viewBox="-70 -180 140 200" aria-hidden="true">${itemSvg(id)}</svg>`;
    decor.appendChild(b);
  }
}

function swatchButton(s, surface) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "swatch";
  b.setAttribute("data-testid", "swatch-" + s.id);
  b.dataset.swatch = s.id;
  b.dataset.surface = surface;
  b.style.background = s.color;
  b.setAttribute("aria-label", s.id);
  return b;
}

function buildMap() {
  const grid = $("#map-grid");
  grid.innerHTML = "";
  const order = ["pool-garden", "bedroom-dressup", "living-lounge", "kitchen-bakery"];
  for (const id of order) {
    const room = roomById(state.data, id);
    if (!room) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "map-room map-" + room.floor;
    b.setAttribute("data-testid", "map-room-" + id);
    b.dataset.room = id;
    b.innerHTML = `<span class="map-ico">${roomIcon(room.icon)}</span><span class="map-name">${room.name}</span>`;
    b.addEventListener("click", () => {
      audio.play("ui.tap");
      closeMap();
      goToRoom(id, true);
    });
    grid.appendChild(b);
  }
}

function highlightMap() {
  document.querySelectorAll(".map-room").forEach((b) => {
    b.classList.toggle("current", b.dataset.room === state.house.currentRoom);
  });
}

function openMap() {
  $("#map-modal").hidden = false;
  highlightMap();
  audio.play("ui.tap");
}
function closeMap() {
  $("#map-modal").hidden = true;
}

function updateElevator() {
  const floor = currentDef().floor;
  document.querySelectorAll("[data-floor]").forEach((b) => {
    b.classList.toggle("active", b.dataset.floor === floor);
  });
}

function roomsOnFloor(floor) {
  return state.data.rooms.filter((r) => r.floor === floor);
}

function jumpFloor(floor) {
  const rooms = roomsOnFloor(floor);
  if (!rooms.length) return;
  const sameSide = rooms.find((r) => r.rect.x === currentDef().rect.x) || rooms[0];
  goToRoom(sameSide.id, true);
  audio.play("ui.tap");
}

function updateMuteButton() {
  const b = $("#audio-mute");
  b.classList.toggle("muted", state.house.muted);
  b.setAttribute("aria-pressed", state.house.muted ? "true" : "false");
  b.textContent = state.house.muted ? "🔇" : "🔊";
}

function maybeShowWhatsNew() {
  let seen = null;
  try { seen = localStorage.getItem(CHANGELOG_KEY); } catch {}
  if (seen === state.version) return;
  const modal = $("#whats-new");
  $("#whats-new-list").innerHTML = CHANGELOG.items.map((it) => `<li><span>${it.icon}</span></li>`).join("");
  modal.hidden = false;
}

function dismissWhatsNew() {
  $("#whats-new").hidden = true;
  try { localStorage.setItem(CHANGELOG_KEY, state.version); } catch {}
  audio.play("ui.tap");
}

function bindUi() {
  $("#edit-mode-toggle").addEventListener("click", () => {
    setMode(state.house.mode === "edit" ? "play" : "edit");
  });
  $("#room-reset").addEventListener("click", () => doReset());
  $("#house-map-btn").addEventListener("click", openMap);
  $("#map-close").addEventListener("click", () => { closeMap(); audio.play("ui.tap"); });
  $("#whats-new-close").addEventListener("click", dismissWhatsNew);
  $("#audio-mute").addEventListener("click", () => {
    state.house.muted = !state.house.muted;
    audio.setMuted(state.house.muted);
    persist();
    updateMuteButton();
    if (!state.house.muted) audio.play("ui.tap");
  });
  document.querySelectorAll("[data-floor]").forEach((b) => {
    b.addEventListener("click", () => jumpFloor(b.dataset.floor));
  });

  const stage = $("#stage");
  stage.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  stage.addEventListener("lostpointercapture", (e) => {
    if (state.drag && state.drag.pointerId === e.pointerId) cancelDrag();
  });

  $("#edit-drawer").addEventListener("pointerdown", onDrawerDown);

  window.addEventListener("resize", () => layout());
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => layout());
    window.visualViewport.addEventListener("scroll", () => layout());
  }
  window.addEventListener("gesturestart", (e) => e.preventDefault());
  document.addEventListener("dblclick", (e) => e.preventDefault());

  // idle pink cues
  setInterval(pulseIdleCues, 2400);
}

function doReset() {
  const id = state.house.currentRoom;
  resetRoom(state.house, state.data, id);
  persist();
  refreshRoom(id);
  audio.play("room.reset");
  sparkleAtRoom(id);
}

function sparkleAtRoom(roomId) {
  const room = roomById(state.data, roomId);
  const fx = state.fx;
  for (let i = 0; i < 14; i++) {
    const s = el("text", {
      x: room.rect.x + 80 + Math.random() * (room.rect.w - 160),
      y: room.rect.y + 80 + Math.random() * (room.rect.h - 140),
      "font-size": 28 + Math.random() * 18,
      class: "spark"
    }, fx);
    s.textContent = "✨";
    setTimeout(() => s.remove(), 900);
  }
}

function burst(room, x, y, glyph) {
  const fx = state.fx;
  for (let i = 0; i < 8; i++) {
    const s = el("text", {
      x: room.rect.x + x + (Math.random() - 0.5) * 80,
      y: room.rect.y + y - 40 + (Math.random() - 0.5) * 60,
      "font-size": 26,
      class: "spark"
    }, fx);
    s.textContent = glyph;
    setTimeout(() => s.remove(), 900);
  }
}

function pulseIdleCues() {
  if (state.drag) return;
  document.querySelectorAll(".idle-cue").forEach((c, i) => {
    c.style.animation = "none";
    void c.getBoundingClientRect();
    c.style.animation = "";
    c.classList.add("pulse");
    setTimeout(() => c.classList.remove("pulse"), 1200);
  });
}

function clientToWorld(clientX, clientY) {
  const svg = $("#scene");
  const world = $("#world");
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = world.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = pt.matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

function worldToRoom(room, wx, wy) {
  return { x: wx - room.rect.x, y: wy - room.rect.y };
}

function onDrawerDown(e) {
  const btn = e.target.closest(".swatch");
  if (!btn) return;
  if (state.drag) return;
  e.preventDefault();
  const decor = btn.dataset.decor;
  const swatch = btn.dataset.swatch;
  state.drag = {
    pointerId: e.pointerId,
    type: decor ? "decor" : "swatch",
    id: decor || swatch,
    surface: btn.dataset.surface || null,
    startX: e.clientX,
    startY: e.clientY,
    ghost: makeGhost(btn, e.clientX, e.clientY)
  };
  audio.play("drag.pickup");
  try { btn.setPointerCapture(e.pointerId); } catch {}
}

function makeGhost(btn, x, y) {
  const g = document.createElement("div");
  g.className = "drag-ghost";
  g.style.background = btn.style.background || "#fff";
  if (btn.dataset.decor) g.innerHTML = btn.innerHTML;
  g.style.left = x + "px";
  g.style.top = y + "px";
  document.body.appendChild(g);
  return g;
}

function onPointerDown(e) {
  if (e.button != null && e.button !== 0) return;
  if (state.drag) return; // ignore extra fingers
  if (!$("#whats-new").hidden || !$("#map-modal").hidden) return;

  const itemNode = e.target.closest(".item");
  if (itemNode) {
    e.preventDefault();
    startItemDrag(e, itemNode);
    return;
  }

  // tap mirror / salon sparkle
  const roomNode = e.target.closest(".room");
  if (roomNode && state.house.mode === "play") {
    const room = roomById(state.data, roomNode.dataset.room);
    const w = clientToWorld(e.clientX, e.clientY);
    const local = worldToRoom(room, w.x, w.y);
    const mirror = (room.zones || []).find((z) => z.kind === "mirror" && Math.hypot(local.x - z.x, local.y - z.y) < z.r);
    if (mirror) {
      audio.play("sparkle.cue");
      burst(room, mirror.x, mirror.y, "⭐");
    }
  }

  // background pan
  state.pan = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    camX: state.camera.x,
    camY: state.camera.y,
    moved: false
  };
}

function startItemDrag(e, node) {
  const roomId = node.dataset.room;
  const uid = node.dataset.uid;
  const roomState = state.house.rooms[roomId];
  const item = roomState.items.find((it) => it.uid === uid);
  if (!item) return;
  const room = roomById(state.data, roomId);
  node.classList.add("dragging");
  state.drag = {
    pointerId: e.pointerId,
    type: "item",
    roomId,
    uid,
    itemId: item.id,
    origin: { x: item.x, y: item.y },
    node,
    startClientX: e.clientX,
    startClientY: e.clientY
  };
  try { node.setPointerCapture(e.pointerId); } catch {}
  audio.play("drag.pickup");
  showCompatibleCues(room, item.id);
  if (roomId !== state.house.currentRoom) goToRoom(roomId, true);
}

function showCompatibleCues(room, itemId) {
  clearCues();
  const zones = compatibleZones(room, itemId);
  const g = document.querySelector(`.room[data-room="${room.id}"]`);
  if (!g) return;
  for (const z of zones) {
    const cue = g.querySelector(`.zone-cue[data-zone="${z.id}"]`);
    if (cue) cue.classList.add("show");
  }
  if (state.house.mode === "edit") return;
}

function clearCues() {
  document.querySelectorAll(".zone-cue.show").forEach((c) => c.classList.remove("show"));
  document.querySelectorAll(".surface.preview").forEach((s) => s.classList.remove("preview"));
}

function onPointerMove(e) {
  if (state.drag && e.pointerId === state.drag.pointerId) {
    moveDrag(e);
    return;
  }
  if (state.pan && e.pointerId === state.pan.pointerId && !state.drag) {
    const dx = e.clientX - state.pan.startX;
    const dy = e.clientY - state.pan.startY;
    if (Math.hypot(dx, dy) > 8) state.pan.moved = true;
    if (!state.pan.moved) return;
    state.camera.x = state.pan.camX + dx;
    // slight vertical follow so floors can be peeked, but keep gentle
    state.camera.y = state.pan.camY + dy * 0.35;
    applyCamera();
  }
}

function moveDrag(e) {
  const d = state.drag;
  if (d.type === "swatch" || d.type === "decor") {
    d.ghost.style.left = e.clientX + "px";
    d.ghost.style.top = e.clientY + "px";
    previewPaint(e, d);
    return;
  }
  if (d.type === "item") {
    const room = roomById(state.data, d.roomId);
    const w = clientToWorld(e.clientX, e.clientY);
    const local = worldToRoom(room, w.x, w.y);
    d.node.setAttribute("transform", `translate(${local.x} ${local.y - 18})`);
    d.last = local;
  }
}

function previewPaint(e, d) {
  document.querySelectorAll(".surface.preview").forEach((s) => s.classList.remove("preview"));
  if (d.type !== "swatch") return;
  const target = document.elementFromPoint(e.clientX, e.clientY);
  const surface = target && target.closest ? target.closest(".surface") : null;
  if (surface && surface.dataset.surface === d.surface) surface.classList.add("preview");
}

function onPointerUp(e) {
  if (state.drag && e.pointerId === state.drag.pointerId) {
    finishDrag(e);
    return;
  }
  if (state.pan && e.pointerId === state.pan.pointerId) {
    const pan = state.pan;
    state.pan = null;
    if (pan.moved) settlePan();
  }
}

function onPointerCancel(e) {
  if (state.drag && e.pointerId === state.drag.pointerId) {
    cancelDrag();
    return;
  }
  if (state.pan && e.pointerId === state.pan.pointerId) {
    state.pan = null;
    layout();
  }
}

function cancelDrag() {
  const d = state.drag;
  if (!d) return;
  if (d.ghost) d.ghost.remove();
  if (d.node) {
    d.node.classList.remove("dragging");
    d.node.setAttribute("transform", `translate(${d.origin.x} ${d.origin.y})`);
  }
  state.drag = null;
  clearCues();
}

function finishDrag(e) {
  const d = state.drag;
  state.drag = null;
  clearCues();
  if (d.type === "swatch" || d.type === "decor") {
    if (d.ghost) d.ghost.remove();
    dropEdit(e, d);
    return;
  }
  if (d.type === "item") {
    d.node.classList.remove("dragging");
    const room = roomById(state.data, d.roomId);
    const w = clientToWorld(e.clientX, e.clientY);
    const local = worldToRoom(room, w.x, w.y);
    const item = state.house.rooms[d.roomId].items.find((it) => it.uid === d.uid);
    const result = resolveDrop(room, item, local.x, local.y, d.origin);
    moveItem(state.house, d.roomId, d.uid, result.x, result.y);
    persist();
    refreshRoom(d.roomId);
    if (result.action === "snapback") audio.play("drag.drop");
    else if (result.reaction) {
      audio.play(result.reaction);
      const glyph = result.reaction === "pool.splash" ? "💦" : result.reaction === "bake.ding" ? "✨" : "⭐";
      burst(room, result.x, result.y, glyph);
      if (result.reaction === "pool.splash") ripple(room, result.x, result.y);
    } else audio.play("drag.drop");
  }
}

function ripple(room, x, y) {
  const fx = state.fx;
  const c = el("ellipse", {
    cx: room.rect.x + x,
    cy: room.rect.y + y,
    rx: 10, ry: 5,
    fill: "none", stroke: "#E8FBFF", "stroke-width": 5, class: "ripple"
  }, fx);
  setTimeout(() => c.remove(), 800);
}

function dropEdit(e, d) {
  const target = document.elementFromPoint(e.clientX, e.clientY);
  const roomNode = target && target.closest ? target.closest(".room") : null;
  if (!roomNode) {
    audio.play("drag.drop");
    return;
  }
  const roomId = roomNode.dataset.room;
  const room = roomById(state.data, roomId);
  const w = clientToWorld(e.clientX, e.clientY);
  const local = worldToRoom(room, w.x, w.y);

  if (d.type === "swatch") {
    const surfaceNode = target.closest(".surface");
    let surface = surfaceNode ? surfaceNode.dataset.surface : surfaceAt(room, local.x, local.y);
    if (surface !== d.surface) {
      // if dropped on the other surface, still allow if the swatch matches that surface type? No: wall swatches paint walls only.
      surface = surfaceAt(room, local.x, local.y);
    }
    if (surface === d.surface) {
      paintSurface(state.house, state.data, roomId, surface, d.id);
      persist();
      refreshRoom(roomId);
      audio.play("paint.apply");
      burst(room, local.x, local.y, "✨");
      goToRoom(roomId, true);
    } else {
      audio.play("drag.drop");
    }
    return;
  }

  if (d.type === "decor") {
    if (local.x < -20 || local.y < -20 || local.x > room.rect.w + 20 || local.y > room.rect.h + 20) {
      audio.play("drag.drop");
      return;
    }
    placeDecor(state.house, state.data, roomId, d.id, local.x, Math.max(local.y, room.surfaces.floor.y + 40));
    persist();
    refreshRoom(roomId);
    audio.play("drag.drop");
    burst(room, local.x, local.y, "✨");
    goToRoom(roomId, true);
  }
}

function settlePan() {
  // snap camera to nearest room center on the same floor if close, else current room
  const stage = $("#stage");
  const rect = stage.getBoundingClientRect();
  const c = state.camera;
  let best = currentDef();
  let bestD = Infinity;
  for (const room of state.data.rooms) {
    const cam = framedCamera(room.id, rect);
    const d = Math.hypot(cam.x - c.x, cam.y - c.y);
    if (d < bestD) { bestD = d; best = room; }
  }
  goToRoom(best.id, true);
}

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
      const drag = state.drag ? {
        type: state.drag.type,
        id: state.drag.itemId || state.drag.id,
        pointerId: state.drag.pointerId
      } : null;
      return Object.freeze({
        room: roomId,
        mode: state.house.mode,
        placedItems: Object.freeze(placed.map((p) => Object.freeze(p))),
        activeDrag: drag ? Object.freeze(drag) : null,
        audioUnlocked: audio.unlocked,
        muted: state.house.muted,
        version: state.version,
        swCache: state.swCache,
        swPackCache: state.swPackCache,
        swStatus: state.swStatus,
        audioState: audio.getAudioState(),
        rooms: Object.freeze(Object.fromEntries(Object.entries(state.house.rooms).map(([id, r]) => [id, Object.freeze({ wall: r.wall, floor: r.floor })])))
      });
    }
  });
}

boot().catch((err) => {
  console.error(err);
});
