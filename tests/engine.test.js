import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createHouse, paintSurface, placeDecor, resetRoom, resolveDrop,
  findSnapZone, sanitizeHouse, surfaceAt, isOutOfBounds, cameraForRoom
} from "../src/engine.js";
import { loadHouse, saveHouse } from "../src/storage.js";
import { SAVE_KEY } from "../src/engine.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(fs.readFileSync(path.join(root, "src/data/rooms.json"), "utf8"));

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("PASS", name);
  } catch (err) {
    console.error("FAIL", name);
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

test("house has four designer-aligned rooms", () => {
  const ids = data.rooms.map((r) => r.id).sort();
  assert.deepEqual(ids, ["bedroom-dressup", "kitchen-bakery", "living-lounge", "pool-garden"]);
  const house = createHouse(data);
  assert.equal(house.currentRoom, "kitchen-bakery");
  assert.equal(house.schema, 1);
  for (const id of ids) assert.ok(house.rooms[id].items.length > 0);
});

test("cupcake snaps to oven and triggers bake ding", () => {
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  const oven = kitchen.zones.find((z) => z.id === "oven");
  const zone = findSnapZone(kitchen, "cupcake", oven.x + 10, oven.y - 8);
  assert.equal(zone.id, "oven");
  const result = resolveDrop(kitchen, { id: "cupcake" }, oven.x + 10, oven.y - 8, { x: 360, y: 575 });
  assert.equal(result.action, "snap");
  assert.equal(result.zone, "oven");
  assert.equal(result.reaction, "bake.ding");
  assert.equal(result.x, oven.x);
  assert.equal(result.y, oven.y);
});

test("beach ball snaps to pool with splash", () => {
  const pool = data.rooms.find((r) => r.id === "pool-garden");
  const zone = pool.zones.find((z) => z.id === "pool");
  const result = resolveDrop(pool, { id: "beach-ball" }, zone.x, zone.y, { x: 820, y: 560 });
  assert.equal(result.action, "snap");
  assert.equal(result.reaction, "pool.splash");
});

test("incompatible item does not snap to oven", () => {
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  const oven = kitchen.zones.find((z) => z.id === "oven");
  assert.equal(findSnapZone(kitchen, "guitar", oven.x, oven.y), null);
  const result = resolveDrop(kitchen, { id: "guitar" }, oven.x, oven.y, { x: 200, y: 500 });
  assert.equal(result.action, "place");
});

test("out-of-bounds drop snaps back to origin", () => {
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.equal(isOutOfBounds(kitchen, -200, 100), true);
  const origin = { x: 360, y: 575 };
  const result = resolveDrop(kitchen, { id: "cupcake" }, -240, 900, origin);
  assert.equal(result.action, "snapback");
  assert.equal(result.x, origin.x);
  assert.equal(result.y, origin.y);
});

test("free placement clamps inside the room", () => {
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  const result = resolveDrop(kitchen, { id: "cupcake" }, 8, 20, { x: 360, y: 575 });
  assert.equal(result.action, "place");
  assert.ok(result.x >= 36);
  assert.ok(result.y >= 80);
});

test("edit mode paint persists wall and floor", () => {
  const house = createHouse(data);
  assert.equal(paintSurface(house, data, "kitchen-bakery", "wall", "wall-lavender").ok, true);
  assert.equal(paintSurface(house, data, "kitchen-bakery", "floor", "floor-aqua").ok, true);
  assert.equal(house.rooms["kitchen-bakery"].wall, "wall-lavender");
  assert.equal(house.rooms["kitchen-bakery"].floor, "floor-aqua");
  assert.equal(paintSurface(house, data, "kitchen-bakery", "wall", "floor-aqua").ok, false);
  const store = memStorage();
  saveHouse(house, store);
  const loaded = loadHouse(data, store);
  assert.equal(loaded.rooms["kitchen-bakery"].wall, "wall-lavender");
  assert.equal(loaded.rooms["kitchen-bakery"].floor, "floor-aqua");
});

test("decor placement persists and stays in room", () => {
  const house = createHouse(data);
  const placed = placeDecor(house, data, "bedroom-dressup", "plant", 400, 520);
  assert.equal(placed.ok, true);
  assert.equal(placed.item.id, "plant");
  const store = memStorage();
  saveHouse(house, store);
  const loaded = loadHouse(data, store);
  assert.ok(loaded.rooms["bedroom-dressup"].items.some((it) => it.id === "plant" && it.decor));
});

test("room reset restores defaults without touching other rooms", () => {
  const house = createHouse(data);
  paintSurface(house, data, "kitchen-bakery", "wall", "wall-gold-stars");
  placeDecor(house, data, "kitchen-bakery", "lamp", 300, 540);
  paintSurface(house, data, "pool-garden", "floor", "floor-mint");
  const beforeOther = house.rooms["pool-garden"].floor;
  resetRoom(house, data, "kitchen-bakery");
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.equal(house.rooms["kitchen-bakery"].wall, kitchen.defaults.wall);
  assert.equal(house.rooms["kitchen-bakery"].floor, kitchen.defaults.floor);
  assert.equal(house.rooms["kitchen-bakery"].items.some((it) => it.decor), false);
  assert.equal(house.rooms["kitchen-bakery"].items.length, kitchen.items.length);
  assert.equal(house.rooms["pool-garden"].floor, beforeOther);
});

test("corrupt save recovers to a clean house", () => {
  const store = memStorage();
  store.setItem(SAVE_KEY, "{not json");
  const loaded = loadHouse(data, store);
  assert.equal(loaded.currentRoom, "kitchen-bakery");
  store.setItem(SAVE_KEY, JSON.stringify({ schema: 99, rooms: {} }));
  const loaded2 = loadHouse(data, store);
  assert.equal(loaded2.schema, 1);
  const partial = sanitizeHouse({ schema: 1, rooms: { "kitchen-bakery": { wall: "nope", items: [{ uid: 1 }] } } }, data);
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.equal(partial.rooms["kitchen-bakery"].wall, kitchen.defaults.wall);
});

test("surface hit test distinguishes wall and floor", () => {
  const kitchen = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.equal(surfaceAt(kitchen, 100, 80), "wall");
  assert.equal(surfaceAt(kitchen, 100, 520), "floor");
});

test("camera fits a room inside the viewport", () => {
  const cam = cameraForRoom(data, "kitchen-bakery", 1180, 700);
  const room = data.rooms.find((r) => r.id === "kitchen-bakery");
  assert.ok(cam.scale > 0);
  assert.ok(room.rect.w * cam.scale <= 1180);
  assert.ok(room.rect.h * cam.scale <= 700);
});

console.log(`\n${passed} passed`);
