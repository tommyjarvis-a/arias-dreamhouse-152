#!/usr/bin/env node
// Checks drop-in asset and audio manifests. Pending files are allowed; ready files must exist.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
}

const assets = readJson("assets/manifest.json");
const audio = readJson("assets/audio/manifest.json");
const rooms = readJson("src/data/rooms.json");

if (assets.anchor?.name !== "bottom-center") problems.push("asset anchor should be bottom-center");

function walk(node, trail) {
  if (!node || typeof node !== "object") return;
  if (typeof node.src === "string") {
    if (!node.src.endsWith(".webp")) problems.push(trail + " src is not webp: " + node.src);
    if (assets.status === "ready" && !fs.existsSync(path.join(root, node.src))) {
      problems.push("missing ready asset " + node.src);
    }
    if (node.anchor && (node.anchor[0] !== 0.5 || node.anchor[1] !== 1)) {
      problems.push(trail + " anchor is not bottom-center");
    }
  }
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === "object") walk(v, trail + "." + k);
  }
}
walk(assets, "assets");

for (const room of rooms.rooms) {
  if (!assets.rooms[room.id]) problems.push("asset manifest missing room " + room.id);
}

function checkAudio(group, name) {
  for (const [key, entry] of Object.entries(group || {})) {
    if (!entry.m4a || !entry.mp3) problems.push(name + " " + key + " needs m4a and mp3");
    if (entry.status === "ready") {
      for (const f of [entry.m4a, entry.mp3]) {
        if (!fs.existsSync(path.join(root, f))) problems.push("missing ready audio " + f);
      }
    }
  }
}
checkAudio(audio.events, "event");
checkAudio(audio.music, "music");
checkAudio(audio.stems, "stem");

const required = ["ui.tap", "drag.pickup", "drag.drop", "paint.apply", "room.reset", "sparkle.cue", "bake.ding", "pool.splash", "salon.snip", "photo.shutter"];
for (const key of required) if (!audio.events[key]) problems.push("missing audio event " + key);

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("validate-assets: ok");
