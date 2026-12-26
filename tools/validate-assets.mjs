// Asset + PWA validator for Aria's Dreamhouse 152.
// Errors exit 1. Warnings are printed but keep exit 0 (proto art/audio is still "placeholder"/"pending").
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const problems = [];
const warnings = [];

const BUDGET = {
  icon: 150 * 1024,
  sprite: 1024 * 1024,    // characters, props, decor, and 4-frame walk sheets
  plate: 1500 * 1024,     // room plates / thumbs
  imageHard: 3 * 1024 * 1024,
  sfx: 300 * 1024,
  music: 3 * 1024 * 1024,
  audioHard: 6 * 1024 * 1024
};

function readJson(rel) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
  } catch (err) {
    problems.push(rel + " is missing or invalid JSON: " + err.message);
    return null;
  }
}

function exists(rel) {
  return fs.existsSync(path.join(root, rel));
}

function localPathOk(p) {
  return typeof p === "string" && p.length > 0 && !/^[a-z][a-z0-9+.-]*:/i.test(p) && !p.startsWith("/") && !p.startsWith("//") && !p.includes("..");
}

const assets = readJson("assets/manifest.json");
const audio = readJson("assets/audio/manifest.json");
const rooms = readJson("src/data/rooms.json");

// ---------------------------------------------------------------- art manifest
if (assets) {
  if (assets.schema !== 1) problems.push("assets/manifest.json schema should be 1");
  if (!["placeholder", "ready"].includes(assets.status)) problems.push("assets/manifest.json status must be placeholder or ready");
  if (assets.format && assets.format !== "webp") problems.push("assets/manifest.json format should be webp");
  if (assets.anchor?.name !== "bottom-center") problems.push("asset anchor should be bottom-center");
  if (!assets.rooms || typeof assets.rooms !== "object") problems.push("assets/manifest.json missing rooms");
}

function imageBudget(rel) {
  if (rel.startsWith("assets/icons/")) return BUDGET.icon;
  if (rel.startsWith("assets/rooms/")) return BUDGET.plate;
  return BUDGET.sprite;
}

function checkImageFile(rel, label) {
  if (!exists(rel)) return;
  const size = fs.statSync(path.join(root, rel)).size;
  if (size > BUDGET.imageHard) problems.push(label + " " + rel + " is " + size + " bytes (hard limit " + BUDGET.imageHard + ")");
  else if (size > imageBudget(rel)) warnings.push(label + " " + rel + " is " + size + " bytes (budget " + imageBudget(rel) + ")");
}

function walk(node, trail) {
  if (!node || typeof node !== "object") return;
  if (typeof node.src === "string") {
    if (!localPathOk(node.src)) problems.push(trail + " src is not a relative local path: " + node.src);
    if (!node.src.endsWith(".webp")) problems.push(trail + " src is not webp: " + node.src);
    if (assets.status === "ready" && !exists(node.src)) problems.push("missing ready asset " + node.src);
    else if (assets.status !== "ready" && !exists(node.src)) { /* placeholder: file may be absent */ }
    if (node.anchor && (node.anchor[0] !== 0.5 || node.anchor[1] !== 1)) {
      problems.push(trail + " anchor is not bottom-center");
    }
    checkImageFile(node.src, trail);
  }
  for (const [k, val] of Object.entries(node)) {
    if (typeof val === "string" && /^(assets|src)\//.test(val) && k !== "src") {
      if (!localPathOk(val)) problems.push(trail + "." + k + " is not a relative local path: " + val);
      if (assets.status === "ready" && !exists(val)) problems.push("missing ready asset " + val);
      checkImageFile(val, trail + "." + k);
    }
    if (val && typeof val === "object") walk(val, trail + "." + k);
  }
}
if (assets) walk(assets, "assets");

if (assets && rooms && assets.rooms) {
  for (const room of rooms.rooms || []) {
    if (!assets.rooms[room.id]) problems.push("asset manifest missing room " + room.id);
  }
}

for (const icon of ["assets/icons/icon.svg", "assets/icons/icon-192.png", "assets/icons/icon-512.png"]) {
  if (!exists(icon)) problems.push("missing icon " + icon);
  else checkImageFile(icon, "icon");
}

// ---------------------------------------------------------------- audio manifest
if (audio) {
  if (audio.schema !== 1) problems.push("assets/audio/manifest.json schema should be 1");
  if (!Array.isArray(audio.formats) || !audio.formats.includes("m4a") || !audio.formats.includes("mp3")) {
    problems.push("assets/audio/manifest.json formats must list m4a and mp3");
  }
  for (const g of ["events", "music", "stems"]) {
    if (!audio[g] || typeof audio[g] !== "object") problems.push("assets/audio/manifest.json missing group " + g);
  }
}

function audioBudget(rel) {
  return rel.includes("/sfx/") ? BUDGET.sfx : BUDGET.music;
}

function checkAudio(group, name) {
  for (const [key, entry] of Object.entries(group || {})) {
    if (!entry || typeof entry !== "object") { problems.push(name + " " + key + " is not an object"); continue; }
    if (!entry.m4a || !entry.mp3) problems.push(name + " " + key + " needs m4a and mp3");
    const status = entry.status === undefined ? "ready" : entry.status;
    if (!["pending", "placeholder", "ready"].includes(status)) problems.push(name + " " + key + " has unknown status " + status);
    for (const [fmt, f] of [["m4a", entry.m4a], ["mp3", entry.mp3]]) {
      if (!f) continue;
      if (!localPathOk(f)) problems.push(name + " " + key + " " + fmt + " is not a relative local path: " + f);
      if (!f.endsWith("." + fmt)) problems.push(name + " " + key + " " + fmt + " path does not end with ." + fmt + ": " + f);
    }
    if (entry.m4a && entry.mp3 && entry.m4a.replace(/\.m4a$/, "") !== entry.mp3.replace(/\.mp3$/, "")) {
      problems.push(name + " " + key + " m4a/mp3 are not a matching pair");
    }
    const present = [entry.m4a, entry.mp3].filter((f) => f && exists(f));
    if (status === "ready") {
      for (const f of [entry.m4a, entry.mp3]) {
        if (f && !exists(f)) problems.push("missing ready audio " + f);
      }
    } else if (present.length === 1) {
      warnings.push(name + " " + key + " is " + status + " but only one format is present (" + present[0] + "); ship m4a and mp3 together");
    }
    for (const f of present) {
      const size = fs.statSync(path.join(root, f)).size;
      if (size > BUDGET.audioHard) problems.push(f + " is " + size + " bytes (hard limit " + BUDGET.audioHard + ")");
      else if (size > audioBudget(f)) warnings.push(f + " is " + size + " bytes (budget " + audioBudget(f) + ")");
    }
  }
}
if (audio) {
  checkAudio(audio.events, "event");
  checkAudio(audio.music, "music");
  checkAudio(audio.stems, "stem");
  const required = ["ui.tap", "drag.pickup", "drag.drop", "paint.apply", "room.reset", "sparkle.cue", "bake.ding", "pool.splash", "salon.snip", "photo.shutter"];
  for (const key of required) if (!audio.events || !audio.events[key]) problems.push("missing audio event " + key);
  for (const room of (rooms && rooms.rooms) || []) {
    if (!audio.music || !audio.music["bgm." + room.id]) problems.push("missing room BGM bgm." + room.id);
  }
}

// ---------------------------------------------------------------- zero external URLs
const XML_NAMESPACES = new Set([
  "http://www.w3.org/2000/svg",
  "http://www.w3.org/1999/xlink",
  "http://www.w3.org/1999/xhtml"
]);

function listFiles(dir, exts, out = []) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return out;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    const rel = path.posix.join(dir, ent.name);
    if (ent.isDirectory()) listFiles(rel, exts, out);
    else if (exts.some((e) => ent.name.endsWith(e))) out.push(rel);
  }
  return out;
}

const scanFiles = [
  "index.html", "sw.js", "manifest.json", "manifest.webmanifest", "version.json",
  ...listFiles("src", [".js", ".css", ".json"]),
  ...listFiles("styles", [".css"]),
  ...listFiles("assets", [".json", ".svg"])
].filter((f, i, arr) => exists(f) && arr.indexOf(f) === i);

const URL_RE = /(?:https?|wss?|ftp):\/\/[^\s"'<>)\]]+|\/\/(?:cdn|unpkg|cdnjs|fonts|ajax|esm)\.[^\s"'<>)\]]+/gi;
for (const f of scanFiles) {
  const text = fs.readFileSync(path.join(root, f), "utf8");
  text.split("\n").forEach((line, i) => {
    for (const m of line.match(URL_RE) || []) {
      if (XML_NAMESPACES.has(m)) continue;
      problems.push("external URL in " + f + ":" + (i + 1) + " -> " + m);
    }
  });
  if (/<(script|link|img)[^>]+(src|href)\s*=\s*["']\/\//i.test(text)) problems.push("protocol-relative external reference in " + f);
}

// ---------------------------------------------------------------- web manifest
const wm = readJson("manifest.json");
if (wm) {
  for (const k of ["name", "start_url", "display", "icons"]) if (!wm[k]) problems.push("manifest.json missing " + k);
  for (const u of [wm.start_url, wm.scope]) {
    if (u !== undefined && !localPathOk(u) && u !== "./") problems.push("manifest.json has non-relative url " + u);
  }
  for (const ic of wm.icons || []) {
    if (!localPathOk(ic.src)) problems.push("manifest icon is not relative: " + ic.src);
    else if (!exists(ic.src)) problems.push("manifest icon missing: " + ic.src);
  }
}

// ---------------------------------------------------------------- service worker precache
if (exists("sw.js")) {
  const sw = fs.readFileSync(path.join(root, "sw.js"), "utf8");
  const m = sw.match(/CORE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  if (!m) problems.push("sw.js CORE_ASSETS list not found");
  else {
    const urls = [...m[1].matchAll(/["']([^"']+)["']/g)].map((x) => x[1]);
    if (!urls.length) problems.push("sw.js CORE_ASSETS is empty");
    for (const u of urls) {
      if (!localPathOk(u) && u !== "./") { problems.push("sw.js precache entry is not relative: " + u); continue; }
      const rel = u === "./" ? "index.html" : u.replace(/^\.\//, "");
      if (!exists(rel)) problems.push("sw.js precaches missing file " + u);
    }
    for (const must of ["index.html", "manifest.json", "assets/manifest.json", "assets/audio/manifest.json", "src/main.js", "src/storage.js", "src/audio.js"]) {
      if (!urls.some((u) => u.replace(/^\.\//, "") === must)) problems.push("sw.js precache missing shell file " + must);
    }
  }
  if (!/dreamhouse152-shell-v|dreamhouse152-v/.test(sw)) problems.push("sw.js shell cache is not versioned with the dreamhouse152 prefix");
  if (!/url\.origin\s*!==\s*self\.location\.origin/.test(sw) && !/sameOrigin\(url\)/.test(sw)) problems.push("sw.js does not guard same-origin requests");
}

function webpSize(buf) {
  if (buf.length < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (chunk === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  return null;
}

// ---------------------------------------------------------------- 3D shell / cutaway textures
{
  const expected = {
    "cutaway-indoor-floor": [1024, 72],
    "cutaway-ground-soil": [1024, 72],
    "cutaway-indoor-wall": [72, 1024],
    "cutaway-roof-trim": [1024, 80],
    "cutaway-elevator-shaft": [160, 512],
    "cutaway-basement-wall": [1024, 256]
  };
  const swText = exists("sw.js") ? fs.readFileSync(path.join(root, "sw.js"), "utf8") : "";
  const shellManifest = (assets && assets.shell) || {};
  for (const [id, [w, h]] of Object.entries(expected)) {
    const rel = "assets/shell/" + id + ".webp";
    if (!exists(rel)) { problems.push("missing shell texture " + rel); continue; }
    const buf = fs.readFileSync(path.join(root, rel));
    const dim = webpSize(buf);
    if (!dim) problems.push(rel + " is not a valid WebP");
    else if (dim.width !== w || dim.height !== h) problems.push(rel + " is " + dim.width + "x" + dim.height + ", expected " + w + "x" + h);
    const entry = shellManifest[id];
    if (!entry || entry.src !== rel) problems.push("assets/manifest.json shell missing " + id);
    if (!swText.includes("./" + rel)) problems.push("sw.js precache missing shell texture " + rel);
  }
}

if (warnings.length) console.warn("validate-assets warnings:\n" + warnings.map((w) => "  WARN " + w).join("\n"));
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("validate-assets: ok" + (warnings.length ? " (" + warnings.length + " warning" + (warnings.length === 1 ? "" : "s") + ")" : ""));
