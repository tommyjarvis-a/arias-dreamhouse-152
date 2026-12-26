# Aria's Dreamhouse 152 — Architecture (`v0.2.0-v1core`)

Offline-first 2.5D cutaway dollhouse PWA for iPad, iPhone Air, and desktop browsers.

## v1 Base Scope (9 Locked Features)
1. **Dollhouse Shell**: 7 indoor rooms across 3 floors (`living_room`, `bedroom` w/ nursery, `coffee_shop`, `flower_shop`, `art_room`, `winter_room`, `doctors_office`) + 2 outdoor zones (`playground`, `sports_zone`), glowing pink elevator shaft, edge pan arrows, Visual House Map, 2-tap Quick Room Reset, and 4-tab Edit Mode tray (Paint+Flooring, Wallpaper, Furniture, Stickers + Undo/Eraser/Trashcan).
2. **Coffee Shop Career**: Zero-fail Keurig brew + Cream/Sugar/Whipped Cream toppings + picture-bubble orders (+$2, +$1 exact match) + Ken coffee date tie-in.
3. **Flower Shop Career**: Zero-fail bouquet stem picking + ribbon wrapping + delivery (+$2, +$1 exact match) + Ken bouquet gift tie-in.
4. **Doctor's Office Career**: Zero-fail Stethoscope/Thermometer/Bandage checkups (+$2, +$3 for Baby checkup).
5. **Sports Zone**: 4 playable zero-fail touch mini-games (Basketball, Soccer, Baseball, Softball) with growing aim-assist target (+$1 each).
6. **Snow / Winter Room**: Persistent winter decorating (tree, lights, ornaments, snowflakes, snowman parts) + always-playable Santa seasonal event (auto-highlighted in December).
7. **Playground Zone**: Interactive Slide, Swings, Baby Swing, Sandbox, and Seesaw.
8. **Art Room + Gallery**: Single-finger drawing easel (`touch-action: none`, 9 colors, 3 sizes, 4 stamps, 20-stroke undo, 2-tap clear) persisting PNG blobs in IndexedDB (max 24 drawings) rendered immediately as rearrangeable framed wall art.
9. **Ken Romance + Stork Storyline**: 5-heart meter (never decreases) -> Aria's visibly growing belly celebration -> stork delivery to `bedroom` nursery crib -> zero-fail Baby Care loop (bottle, diaper, crib, stethoscope -> Doctor's Office).

## Modules
- `src/data/rooms.json` — v1 room layout, swatches, decor/sticker catalogs, and 14-item Shop Shelf (coin-dot prices 3/5/8).
- `src/engine.js` — Pure dollhouse state, surface/wallpaper painting, drag/snap math, undo snapshots, and camera framing (zero DOM).
- `src/features.js` — Pure state machines for all 9 v1 features, cash economy, and Shop Shelf (zero DOM).
- `src/storage.js` — Versioned `schemaVersion: 1` persistence (IndexedDB primary + `localStorage` mirror), corrupt/future recovery, atomic `resetRoom`, and shared IndexedDB drawing/photo blob store (24-drawing cap).
- `src/audio.js` — Dual-format `.m4a`/`.mp3` audio manager with first-gesture unlock and Web Audio fallback.
- `src/art.js` — 2.5D vector artwork for all 9 rooms, cast characters (including Aria's belly stage & Baby), props, and patterns.
- `src/main.js` — DOM/SVG shell, single-finger pointer drag, HUD, modals, and `window.__DREAMHOUSE_DEBUG__`.
- `sw.js` — Two-tier Service Worker (`dreamhouse152-shell-v0.2.0-v1core` + `dreamhouse152-packs-v0.2.0-v1core`), same-origin GET only.
