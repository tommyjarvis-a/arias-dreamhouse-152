import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SAVE_KEY,
  cameraForRoom,
  createHouse,
  loadHouse,
  moveItem,
  paintSurface,
  placeDecor,
  removeItem,
  resetRoom,
  restoreRoomSnapshot,
  sanitizeHouse,
  saveHouse,
  snapshotRoom,
  surfaceAt
} from "../src/engine.js";
import {
  addCoffeeTopping,
  addKenHeart,
  advanceStorkDelivery,
  applyDoctorTool,
  attemptSport,
  awardCash,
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
  wrapBouquet
} from "../src/features.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(fs.readFileSync(path.join(root, "src/data/rooms.json"), "utf8"));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("  ok - " + name);
  } catch (err) {
    console.error("  FAIL - " + name);
    console.error(err);
    process.exitCode = 1;
  }
}

function memStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// 1. Dollhouse shell (all 9 v1 rooms/zones)
test("v1 shell has all 9 locked rooms and zones", () => {
  const ids = data.rooms.map((r) => r.id);
  for (const expected of ["living_room", "bedroom", "coffee_shop", "flower_shop", "art_room", "winter_room", "doctors_office", "playground", "sports_zone"]) {
    assert.ok(ids.includes(expected), "missing room " + expected);
  }
  assert.equal(ids.length, 9);
  const house = createHouse(data);
  assert.equal(house.currentRoom, "living_room");
});

test("drag/move clamps inside room and moves across rooms", () => {
  const house = createHouse(data);
  const aria = house.rooms.living_room.items.find((it) => it.id === "aria");
  assert.ok(moveItem(house, data, aria.uid, "bedroom", 500, 520));
  assert.equal(house.rooms.living_room.items.some((it) => it.uid === aria.uid), false);
  assert.equal(house.rooms.bedroom.items.some((it) => it.uid === aria.uid), true);
});

test("4-tab Edit Mode: paint, flooring, wallpaper, furniture, stickers, undo & single-room reset", () => {
  const house = createHouse(data);
  const snap = snapshotRoom(house, "living_room");
  assert.equal(paintSurface(house, data, "living_room", "wall", "wall-blush"), true);
  assert.equal(paintSurface(house, data, "living_room", "wallpaper", "wall-pink-dots"), true);
  assert.equal(paintSurface(house, data, "living_room", "floor", "floor-pink-tile"), true);
  const dec = placeDecor(house, data, "living_room", "plant-pot", 400, 520);
  const st = placeDecor(house, data, "living_room", "sticker-star", 300, 150);
  assert.ok(dec && st);
  assert.equal(removeItem(house, st.uid), true);
  assert.equal(restoreRoomSnapshot(house, "living_room", snap), true);
  assert.equal(house.rooms.living_room.wall, "wall-cream");
  paintSurface(house, data, "living_room", "wall", "wall-mint");
  paintSurface(house, data, "bedroom", "floor", "floor-aqua");
  resetRoom(house, data, "living_room");
  assert.equal(house.rooms.living_room.wall, "wall-cream");
  assert.equal(house.rooms.bedroom.floor, "floor-aqua");
});

test("corrupt save recovers cleanly and surface/camera math work", () => {
  const store = memStorage();
  store.setItem(SAVE_KEY, "{bad");
  assert.equal(loadHouse(data, store).currentRoom, "living_room");
  const h = createHouse(data);
  assert.equal(saveHouse(h, store), true);
  const partial = sanitizeHouse({ schema: 1, rooms: { living_room: { wall: "nope" } } }, data);
  assert.equal(partial.rooms.living_room.wall, "wall-cream");
  const living = data.rooms.find((r) => r.id === "living_room");
  assert.equal(surfaceAt(living, 100, 80), "wall");
  assert.equal(surfaceAt(living, 100, 520), "floor");
  const cam = cameraForRoom(data, "living_room", 1180, 700);
  assert.ok(cam.scale > 0 && living.rect.w * cam.scale <= 1180);
});

// 2. Coffee Shop career
test("coffee shop loop awards +2 base and +1 first-try exact match (+Ken date heart)", () => {
  const house = createHouse(data);
  const c = createCoffeeState(1); // coffee_cream
  brewCoffee(c);
  addCoffeeTopping(c, "cream");
  c.isKenDate = true;
  const res = serveCoffee(house, c);
  assert.equal(res.ok, true);
  assert.equal(res.exact, true);
  assert.equal(res.reward, 3);
  assert.equal(house.cash.balance, 3);
  assert.equal(house.story.hearts, 1);
});

// 3. Flower Shop career
test("flower shop loop awards +2 base and +1 exact bouquet match", () => {
  const house = createHouse(data);
  const f = createFlowerState(0); // bouquet_pink
  pickFlowerStem(f, "pink");
  pickFlowerStem(f, "pink");
  pickFlowerStem(f, "pink");
  assert.equal(wrapBouquet(f), true);
  const res = deliverBouquet(house, f, true);
  assert.equal(res.ok, true);
  assert.equal(res.reward, 3);
  assert.equal(house.cash.balance, 3);
  assert.equal(house.story.hearts, 1);
});

// 4. Doctor's Office career
test("doctor's office awards +2 for regular patient and +3 for baby checkup", () => {
  const house = createHouse(data);
  const d1 = createDoctorState("maya");
  applyDoctorTool(d1, "stethoscope");
  applyDoctorTool(d1, "thermometer");
  applyDoctorTool(d1, "bandage");
  const r1 = completeDoctorCheckup(house, d1);
  assert.equal(r1.reward, 2);

  const d2 = createDoctorState("baby");
  applyDoctorTool(d2, "bandage");
  applyDoctorTool(d2, "stethoscope");
  applyDoctorTool(d2, "thermometer");
  const r2 = completeDoctorCheckup(house, d2);
  assert.equal(r2.reward, 3);
  assert.equal(house.cash.balance, 5);
});

// 5. Sports Zone (4 zero-fail mini-games + aim assist)
test("sports zone aim-assist grows target on miss and awards +1 on score", () => {
  const house = createHouse(data);
  const sp = createSportsState("basketball");
  const miss = attemptSport(house, sp, 0.1);
  assert.equal(miss.scored, false);
  assert.ok(miss.targetScale > 1);
  const hit = attemptSport(house, sp, 0.8);
  assert.equal(hit.scored, true);
  assert.equal(hit.reward, 1);
  assert.equal(house.cash.balance, 1);
});

// 6. Winter Room + Santa event
test("winter room decorating persists and Santa event triggers with December highlight", () => {
  const house = createHouse(data);
  assert.equal(toggleWinterDecor(house, "lights"), true);
  assert.ok(house.winter.decorations.includes("lights"));
  assert.equal(isDecemberHighlight(house, new Date("2026-12-26T12:00:00Z")), true);
  assert.equal(isDecemberHighlight(house, new Date("2026-07-04T12:00:00Z")), false);
  const santa = triggerSantaEvent(house);
  assert.equal(santa.ok, true);
  assert.equal(house.winter.santaActive, true);
});

// 7. Playground
test("playground equipment responds for dolls and baby", () => {
  assert.equal(playOnEquipment("slide", "aria").ok, true);
  assert.equal(playOnEquipment("baby_swing", "baby").ok, true);
  assert.equal(playOnEquipment("seesaw", "maya").ok, true);
});

// 8. Art Room gallery frames contract
test("art room defines 6 gallery wall frames", () => {
  const art = data.rooms.find((r) => r.id === "art_room");
  assert.equal(art.galleryFrames.length, 6);
});

// 9. Ken Romance -> Belly -> Stork -> Baby Care -> Doctor Checkup
test("Ken 5-heart storyline triggers growing belly, stork delivery, baby care, and replay", () => {
  const house = createHouse(data);
  for (let i = 0; i < 4; i++) addKenHeart(house, "dance");
  assert.equal(house.story.hearts, 4);
  assert.equal(house.story.stage, "friendship");

  const fifth = addKenHeart(house, "coffee_date");
  assert.equal(fifth.hearts, 5);
  assert.equal(fifth.triggeredBelly, true);
  assert.equal(house.story.stage, "belly");

  const s1 = advanceStorkDelivery(house);
  assert.equal(s1.stage, "stork");
  const s2 = advanceStorkDelivery(house);
  assert.equal(s2.stage, "baby");
  assert.equal(s2.delivered, true);
  assert.equal(house.story.baby.present, true);
  assert.ok(house.rooms.bedroom.items.some((it) => it.id === "baby"));

  // Baby care cycle: hungry -> diaper -> sleepy -> checkup (+3 cash)
  assert.equal(fulfillBabyNeed(house, "diaper").ok, false); // zero-fail gentle hint
  assert.equal(fulfillBabyNeed(house, "bottle").ok, true);
  assert.equal(fulfillBabyNeed(house, "diaper").ok, true);
  assert.equal(fulfillBabyNeed(house, "crib").ok, true);
  const check = fulfillBabyNeed(house, "checkup");
  assert.equal(check.ok, true);
  assert.equal(check.reward, 3);
  assert.equal(house.cash.balance, 3);

  replayStoryline(house);
  assert.equal(house.story.hearts, 0);
  assert.equal(house.story.baby.present, false);
});

// Shop Shelf & Sandbox Unlock All
test("shop shelf respects cash balance, unlocks forever, and honors sandboxUnlockAll", () => {
  const house = createHouse(data);
  const fail = buyShopItem(house, data, "shop_toy_teddy");
  assert.equal(fail.ok, false);
  assert.equal(fail.missing, 3);

  awardCash(house, 5);
  const ok = buyShopItem(house, data, "shop_toy_teddy");
  assert.equal(ok.ok, true);
  assert.equal(house.cash.balance, 2);
  assert.equal(isItemUnlocked(house, "shop_toy_teddy"), true);

  house.settings.sandboxUnlockAll = true;
  assert.equal(isItemUnlocked(house, "shop_furniture_lounger"), true);
});

import {
  WALK_SPEED,
  besideTarget,
  createWalkState,
  displayName,
  facingFor,
  nextSocialAction,
  sanitizeDollNames,
  spritePaths,
  startWalk,
  stepWalk
} from "../src/locomotion.js";
import * as storage from "../src/storage.js";
import { resetRoom as engineResetRoom } from "../src/engine.js";

test("tap-to-walk walks to floor, flips facing, and arrives idle", () => {
  const walk = createWalkState("aria", 520, 545);
  startWalk(walk, { x: 220, y: 545, intent: "floor" });
  assert.equal(walk.phase, "walking");
  assert.equal(walk.facing, -1);
  assert.equal(walk.intent, "floor");
  let guard = 0;
  let arrived = false;
  while (walk.phase === "walking" && guard++ < 400) {
    arrived = stepWalk(walk, 1 / 60).arrived;
  }
  assert.equal(arrived, true);
  assert.equal(walk.x, 220);
  assert.equal(walk.phase, "idle");
  startWalk(walk, { x: 900, y: 545, intent: "floor" });
  assert.equal(walk.facing, 1);
});

test("tap-to-walk to object and to doll ends in interaction", () => {
  const walk = createWalkState("aria", 400, 545);
  startWalk(walk, { x: 300, y: 530, intent: "object", targetId: "keurig" });
  assert.equal(walk.phase, "walking");
  assert.equal(walk.targetId, "keurig");
  let guard = 0;
  while (walk.phase === "walking" && guard++ < 400) stepWalk(walk, 1 / 60);
  assert.equal(walk.phase, "interacting");
  assert.equal(walk.anim, "interact");

  const social = createWalkState("aria", 520, 545);
  startWalk(social, { x: 680, y: 545, intent: "doll", targetId: "partner_ken", anim: "hug" });
  assert.equal(social.facing, 1);
  guard = 0;
  while (social.phase === "walking" && guard++ < 400) stepWalk(social, 1 / 60);
  assert.equal(social.phase, "interacting");
  assert.equal(social.anim, "hug");
  assert.equal(facingFor(100, 40, 1), -1);
});

test("designer sprite paths match locked character contract", () => {
  const aria = spritePaths("aria");
  assert.equal(aria.fallback, "assets/characters/aria.webp");
  assert.equal(aria.walkSheet, "assets/characters/aria/walk_sheet.webp");
  assert.equal(aria.idle, "assets/characters/aria/idle.webp");
  assert.deepEqual(aria.anchor, [0.5, 1]);
  const belly = spritePaths("aria", { belly: true });
  assert.equal(belly.idle, "assets/characters/aria/belly_idle.webp");
  assert.equal(belly.walkSheet, "assets/characters/aria/belly_walk_sheet.webp");
  assert.equal(belly.happy, "assets/characters/aria/belly_happy.webp");
  assert.equal(spritePaths("stork").flySheet, "assets/characters/stork/fly_sheet.webp");
  assert.equal(spritePaths("baby").sleep, "assets/characters/baby/sleep.webp");
  assert.equal(spritePaths("sunny").walkSheetSize.h, 512);
});

test("doll renaming persists across save, load, and room reset", () => {
  const store = memStorage();
  const house = storage.loadHouse(data, store);
  house.dollNames = sanitizeDollNames({ aria: "Star", partner: "Milo", baby: "Pip" });
  assert.equal(displayName(house.dollNames, "aria"), "Star");
  assert.equal(displayName(house.dollNames, "partner_ken"), "Milo");
  assert.equal(storage.saveHouse(house, store), true);
  const loaded = storage.loadHouse(data, store);
  assert.equal(loaded.dollNames.aria, "Star");
  assert.equal(loaded.dollNames.partner_ken, "Milo");
  assert.equal(loaded.dollNames.baby, "Pip");
  const reset = storage.resetRoom("living_room", data, store);
  assert.equal(reset.ok, true);
  const after = storage.loadHouse(data, store);
  assert.equal(after.dollNames.aria, "Star");
  assert.equal(after.dollNames.partner_ken, "Milo");
  assert.equal(after.dollNames.baby, "Pip");
  engineResetRoom(after, data, "bedroom");
  assert.equal(after.dollNames.aria, "Star");
});

test("interaction contract: speed, social spacing, name rules, active doll", () => {
  assert.equal(WALK_SPEED, 220);
  assert.equal(besideTarget(100, 400), 290);
  assert.equal(besideTarget(500, 400), 510);
  const cycle = {};
  assert.deepEqual([
    nextSocialAction(cycle, "maya"),
    nextSocialAction(cycle, "maya"),
    nextSocialAction(cycle, "maya"),
    nextSocialAction(cycle, "maya"),
    nextSocialAction(cycle, "maya")
  ], ["wave", "chat", "hug", "play", "wave"]);
  const names = sanitizeDollNames({ aria: "   ", maya: "  Daisy  Rose  ", leo: "ABCDEFGHIJKLMNOPQR", unknown: "Nope" });
  assert.equal(names.aria, "Aria");
  assert.equal(names.maya, "Daisy Rose");
  assert.equal(Array.from(names.leo).length, 16);
  assert.equal(names.unknown, undefined);
  assert.equal(names.partner_ken, "Ken");
  const store = memStorage();
  const house = storage.loadHouse(data, store);
  assert.equal(house.activeDollId, "aria");
  house.activeDollId = "maya";
  house.dollNames = sanitizeDollNames({ sofia: "Luna" });
  assert.equal(storage.saveHouse(house, store), true);
  const loaded = storage.loadHouse(data, store);
  assert.equal(loaded.activeDollId, "maya");
  assert.equal(loaded.dollNames.sofia, "Luna");
});

console.log("\n" + passed + " passed");

// ---------------------------------------------------------------- 2.5D floor-plane depth
import {
  floorBand as d_floorBand,
  clampToFloorBand as d_clamp,
  depthScale as d_scale,
  depthSort as d_sort,
  depthZIndex as d_z,
  stationInteractionAnchor as d_station,
  objectInteractionAnchor as d_object,
  dollInteractionAnchor as d_dollAnchor,
  createWalkState as d_createWalk,
  startWalk as d_startWalk,
  stepWalk as d_stepWalk
} from "../src/locomotion.js";
import { readFileSync as d_read } from "node:fs";

const d_rooms = JSON.parse(d_read(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
const d_room = (id) => d_rooms.rooms.find((r) => r.id === id);

test("2.5D: floor band clamps walking/drag placement in both X and Y", () => {
  const room = d_room("living_room");
  const band = d_floorBand(room);
  assert.ok(band.floorMinY > room.surfaces.floor.y, "band starts in front of the back wall line");
  assert.ok(band.floorMaxY <= room.rect.h && band.floorMaxY > band.floorMinY);
  const back = d_clamp(room, 600, 10);
  const front = d_clamp(room, 600, 5000);
  assert.equal(back.y, band.floorMinY);
  assert.equal(front.y, band.floorMaxY);
  const mid = d_clamp(room, 600, (band.floorMinY + band.floorMaxY) / 2);
  assert.equal(mid.y, (band.floorMinY + band.floorMaxY) / 2);
  assert.equal(d_clamp(room, -50, mid.y).x, 50);
});

test("2.5D: tap-to-walk moves diagonally in X and Y across the floor plane", () => {
  const room = d_room("living_room");
  const band = d_floorBand(room);
  const walk = d_createWalk("aria", 520, band.floorMaxY - 10);
  const dest = d_clamp(room, 800, band.floorMinY + 5);
  d_startWalk(walk, { ...dest, intent: "floor" });
  const y0 = walk.y;
  d_stepWalk(walk, 1 / 60);
  assert.ok(walk.x > 520, "moves in X");
  assert.ok(walk.y < y0, "moves back in Y (into the background)");
  let guard = 0;
  while (walk.phase === "walking" && guard++ < 600) d_stepWalk(walk, 1 / 60);
  assert.equal(walk.x, dest.x);
  assert.equal(walk.y, dest.y);
});

test("2.5D: perspective depth scale is smaller at the back than at the front (~0.82..~1.05)", () => {
  for (const id of ["living_room", "coffee_shop", "art_room", "playground"]) {
    const room = d_room(id);
    const band = d_floorBand(room);
    const back = d_scale(room, band.floorMinY);
    const front = d_scale(room, band.floorMaxY);
    assert.ok(Math.abs(back - 0.82) < 1e-9, id + " back scale");
    assert.ok(Math.abs(front - 1.05) < 1e-9, id + " front scale");
    assert.ok(back < d_scale(room, (band.floorMinY + band.floorMaxY) / 2));
    assert.ok(d_scale(room, (band.floorMinY + band.floorMaxY) / 2) < front);
  }
});

test("2.5D: Y-based ordering puts further-back figures behind closer ones", () => {
  const items = [{ id: "front", y: 600 }, { id: "back", y: 450 }, { id: "mid", y: 520 }];
  assert.deepEqual(d_sort(items).map((i) => i.id), ["back", "mid", "front"]);
  assert.ok(d_z(450) < d_z(600));
});

test("2.5D: tapping an object further back walks the doll to that object's deeper y and shrinks perspective scale", () => {
  const room = d_room("coffee_shop");
  const band = d_floorBand(room);
  const backProp = { id: "coffee-cup", x: 420, y: 430 };
  const frontProp = { id: "toy", x: 900, y: band.floorMaxY - 6 };
  const a = d_object(room, backProp);
  const b = d_object(room, frontProp);
  assert.ok(a.y < b.y, "back object anchor is deeper");
  assert.ok(a.y >= band.floorMinY && a.y <= band.floorMaxY);
  const walk = d_createWalk("aria", 1100, band.floorMaxY - 4);
  const scaleBefore = d_scale(room, walk.y);
  d_startWalk(walk, { x: a.x, y: a.y, intent: "object", targetId: backProp.id });
  let guard = 0;
  while (walk.phase === "walking" && guard++ < 600) d_stepWalk(walk, 1 / 60);
  assert.equal(walk.y, a.y);
  assert.equal(walk.x, a.x);
  assert.equal(walk.phase, "interacting");
  assert.ok(d_scale(room, walk.y) < scaleBefore, "perspective scale shrinks as doll walks back");

  const keurig = d_station(room, "keurig", 300, 530);
  assert.ok(keurig.y < band.floorMinY + 0.5 * (band.floorMaxY - band.floorMinY), "counter station sits toward the back");
  const sandbox = d_station(d_room("playground"), "sandbox", 1000, 545);
  assert.ok(sandbox.y > keurig.y, "foreground equipment sits closer to the front");

  const target = { id: "leo", x: 1180, y: band.floorMinY + 20 };
  const beside = d_dollAnchor(room, 600, target);
  assert.equal(beside.y, target.y);
  assert.ok(beside.x < target.x);
});

import {
  CAST,
  CAST_IDS,
  canDollRomance,
  ageGroupOf,
  canTriggerRomance,
  bringDollToRoom,
  stowDoll,
  reconcileCast,
  drawerCast,
  dollStatus,
  resetRoom as resetRoomEngine
} from "../src/engine.js";

test("doll drawer: stow and unstow persists across save/load", () => {
  const data = JSON.parse(fs.readFileSync(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
  const house = createHouse(data);
  assert.equal(stowDoll(house, "sunny").ok, true);
  assert.equal(dollStatus(house, "sunny").state, "drawer");
  assert.ok(!Object.values(house.rooms).some((r) => r.items.some((it) => it.id === "sunny")));
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  saveHouse(house, storage);
  const loaded = loadHouse(data, storage);
  assert.deepEqual(loaded.drawer, ["sunny"]);
  assert.equal(dollStatus(loaded, "sunny").state, "drawer");
  const back = bringDollToRoom(loaded, data, "sunny", "living_room");
  assert.equal(back.ok, true);
  assert.equal(dollStatus(loaded, "sunny").roomId, "living_room");
  assert.deepEqual(loaded.drawer, []);
  assert.equal(loaded.activeDollId, "sunny");
});

test("doll drawer: summon a doll from another room into the active room", () => {
  const data = JSON.parse(fs.readFileSync(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
  const house = createHouse(data);
  const res = bringDollToRoom(house, data, "maya", "living_room", 700, 560);
  assert.equal(res.ok, true);
  assert.equal(res.from, "bedroom");
  const copies = Object.values(house.rooms).flatMap((r) => r.items).filter((it) => it.id === "maya");
  assert.equal(copies.length, 1);
  assert.equal(dollStatus(house, "maya").roomId, "living_room");
  assert.equal(copies[0].x, 700);
  assert.equal(house.activeDollId, "maya");
});

test("doll drawer: baby hidden until born, reset room never duplicates or loses dolls, corrupt drawer safe", () => {
  const data = JSON.parse(fs.readFileSync(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
  const house = createHouse(data);
  assert.ok(!drawerCast(house).includes("baby"));
  assert.equal(bringDollToRoom(house, data, "baby", "living_room").ok, false);
  house.story.baby.present = true;
  house.rooms.bedroom.items.push({ uid: "bedroom:baby:stork", id: "baby", kind: "character", x: 1120, y: 525, decor: false });
  assert.ok(drawerCast(house).includes("baby"));

  bringDollToRoom(house, data, "aria", "coffee_shop");
  stowDoll(house, "peaches");
  resetRoomEngine(house, data, "living_room");
  reconcileCast(house, data);
  const all = Object.entries(house.rooms).flatMap(([rid, r]) => r.items.map((it) => ({ rid, id: it.id })));
  assert.equal(all.filter((x) => x.id === "aria").length, 1);
  assert.equal(all.find((x) => x.id === "aria").rid, "coffee_shop");
  assert.equal(all.filter((x) => x.id === "peaches").length, 0);
  assert.ok(house.drawer.includes("peaches"));

  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const bad = JSON.parse(JSON.stringify(house));
  bad.drawer = ["nope", 5, "peaches", "peaches"];
  saveHouse(bad, storage);
  const loaded = loadHouse(data, storage);
  assert.deepEqual(loaded.drawer, ["peaches"]);
});

test("age groups: adults, children, baby, pets; children render shorter than adults", () => {
  assert.equal(ageGroupOf("aria"), "adult");
  assert.equal(ageGroupOf("partner_ken"), "adult");
  for (const id of ["maya", "leo", "sofia"]) assert.equal(ageGroupOf(id), "child");
  assert.equal(ageGroupOf("baby"), "baby");
  assert.equal(ageGroupOf("sunny"), "pet");
  assert.equal(ageGroupOf("peaches"), "pet");
  assert.ok(CAST.maya.scale < CAST.aria.scale);
  assert.ok(CAST.leo.scale < CAST.partner_ken.scale);
});

test("romance rule: only adult dolls can trigger hearts, baby bump, and stork delivery", () => {
  const data = JSON.parse(fs.readFileSync(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
  for (const id of ["aria", "partner_ken"]) assert.equal(canTriggerRomance(id), true);
  for (const id of ["maya", "leo", "sofia", "baby", "sunny", "peaches"]) assert.equal(canTriggerRomance(id), false);

  const adult = createHouse(data);
  adult.activeDollId = "aria";
  const ok = addKenHeart(adult, "dance");
  assert.equal(ok.hearts, 1);
  assert.ok(!ok.blocked);

  for (const id of ["maya", "leo", "sofia", "baby", "sunny", "peaches"]) {
    const h = createHouse(data);
    h.activeDollId = id;
    for (let i = 0; i < 6; i++) {
      const r = addKenHeart(h, "dance");
      assert.equal(r.blocked, true, id + " blocked");
    }
    assert.equal(h.story.hearts, 0, id + " no hearts");
    assert.equal(h.story.stage, "friendship", id + " no belly");
    h.story.hearts = 5;
    h.story.stage = "stork";
    const s = advanceStorkDelivery(h);
    assert.equal(s.blocked, true);
    assert.equal(h.story.baby.present, false, id + " no stork delivery");
  }

  const ken = createHouse(data);
  ken.activeDollId = "partner_ken";
  for (let i = 0; i < 5; i++) addKenHeart(ken, "dance");
  assert.equal(ken.story.stage, "belly");
  advanceStorkDelivery(ken);
  const done = advanceStorkDelivery(ken);
  assert.equal(done.delivered, true);
  assert.equal(ken.story.baby.present, true);
});

test("romance rule: coffee date and flower gift hearts are adults-only; canDollRomance matches ageGroup", () => {
  const data = JSON.parse(fs.readFileSync(new URL("../src/data/rooms.json", import.meta.url), "utf8"));
  for (const id of CAST_IDS) assert.equal(canDollRomance(CAST[id]), ageGroupOf(id) === "adult");
  assert.equal(canDollRomance(null), false);
  for (const id of ["maya", "leo", "sofia", "baby", "sunny", "peaches", "aria"]) {
    const h = createHouse(data);
    const c = createCoffeeState();
    c.stage = "brewed";
    c.isKenDate = true;
    serveCoffee(h, c, id);
    const f = createFlowerState();
    f.stage = "wrapped";
    deliverBouquet(h, f, true, id);
    if (id === "aria") assert.ok(h.story.hearts >= 1, "adult earns hearts");
    else assert.equal(h.story.hearts, 0, id + " earns no romance hearts");
  }
});
