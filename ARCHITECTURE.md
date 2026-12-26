# Aria's Dreamhouse 152 — Shared Team Contract

Version: `0.1.0-proto` · Local repo only until Steven approves a push.
Visual source of truth: `/workspace/arias-dreamhouse-152-concepts/ART_BIBLE.md` and sheets 01–04. Do not edit that folder from this repo.

Original IP only. Ages 4–8, pre-reader, zero-fail, no paywalls, no external links, no CDNs.

## 1. Tech stack

- Vanilla ES modules. No bundler required. No external CDNs, fonts, analytics, or third-party scripts.
- Offline PWA: `manifest.json`, `sw.js` (cache `dreamhouse152-v0.1.0`), `version.json`.
- Tauri-ready: relative paths only (`./`), no server-only APIs, no absolute `/` asset URLs.
- Once-per-version What's New modal. Seen key: `dreamhouse152.changelog.seen` stores the version string. Shows when the stored value differs from `version.json`.
- Viewports: iPad landscape `1180×820`, iPad portrait `820×1180`, iPhone Air `420×912`. `viewport-fit=cover`, safe-area insets via `env(safe-area-inset-*)`, relayout on `visualViewport` resize/scroll.
- `touch-action: none` on `html`, `body`, `#stage`, and the Edit Mode tray. No pull-to-refresh, pinch zoom, or text selection.
- Kid hit targets: primary controls are **≥56×56 px**. Art Bible floor is 52 px on iPhone Air and 56–64 px on iPad; this build uses 56 px minimum everywhere. Icon-only controls, no required reading.

## 2. Locked palette (Art Bible)

| Role | Name | Hex |
|---|---|---|
| Interactive cue / hero | Dreamhouse Pink | `#FF5CA8` |
| Cutaway architecture | Sunlit Cream | `#FFF8F0` |
| Coastal sky & pool | Coastal Aqua | `#5CD4E8` |
| Kitchen & botanicals | Mint Sage | `#7CE0B8` |
| Warm lighting & gold | Buttercup Sun | `#FFD55E` |
| Bedroom | Lavender Dream | `#C5A3FF` |
| Floors & woodwork | Honey Oak | `#D9A46E` |
| Ink & contact shadow | Warm Plum Ink | `#3B2840` |

Supporting tints already in `src/data/rooms.json` `palette`: glow `#FF8AC4`, deep `#D63882`, blush `#FFD6EA`, sky wash `#D8F4FA`, soft mint `#C6F5E1`, soft lilac `#E9DCFF`, light maple `#ECC59B`. Never use `#000000`.

## 3. House layout (Designer sheet 01)

Data-driven from `src/data/rooms.json`. Four rooms plus the Glowing Pink Elevator Shaft:

| id | Name | Floor | Rect (world px) |
|---|---|---|---|
| `pool-garden` | Rooftop Pool & Garden Terrace | roof | x 160, y 0, 1960×620 |
| `bedroom-dressup` | Aria's Bedroom | upper | x 160, y 620, 1960×620 |
| `living-lounge` | Sunlit Living Room | ground, left | x 160, y 1240, 980×640 |
| `kitchen-bakery` | Baking Kitchen | ground, right | x 1140, y 1240, 980×640 |

Elevator shaft occupies world x 0–160. Hair & Nail Salon is an activity inside **Aria's Bedroom** (vanity + salon chair), not a fifth room. Dress-up closet is the right side of the same bedroom. Photo Booth is a future activity, not a room in v0.1.0-proto.

World size: 2120×1880.

## 4. 2.5D depth layers (exact Art Bible names)

Straight-on front-facing cutaway. Draw order back to front:

| Layer | Name | Contents |
|---|---|---|
| `L0` | SKY coastal backdrop | Parallax ocean horizon, palms, sunlit clouds. DOM: `#layer-L0` `data-layer="L0"`. |
| `L1` | SHELL cutaway walls & floors | Thick `#FFF8F0` shell, paintable wall and floor zones, elevator art. DOM: `#layer-L1-shell` and each room's `.layer-L1`. |
| `L2` | MID modular furniture | Straight-on furniture with warm plum contact AO `rgba(59, 40, 64, 0.16)` under the base. DOM: `.layer-L2`. |
| `L3` | PLAY characters, pets, props & `#FF5CA8` pink sparkle cues | Y-sorted draggables, snap-zone cues, sparkle FX. DOM: `.layer-L3`. |

Camera: smooth pan by dragging empty stage; release settles on the nearest room. Instant jump via the left **Glowing Pink Elevator Shaft** (floor buttons) or the **Visual House Map** modal. The elevator is a screen-space rail on the left of the stage so it stays visible in every room, matching sheet 04.

## 5. Touch drag, cues, zero-fail

- Unified Pointer Events. One active pointer; extra fingers are ignored.
- Drag lifts the item (scale + soft shadow). Drop snaps to a compatible zone when the item anchor is within the zone radius.
- Compatible zones glow with a pulsing `#FF5CA8` ring while dragging. Idle items get a soft pink cue pulse.
- Out-of-bounds drop (more than 40 px outside the room) snaps back to the drag origin. In-bounds free drops clamp inside the room.
- `pointercancel` and `lostpointercapture` clear the drag and restore the item. Nothing stays stuck to the pointer.
- Reactions: cupcake/bowl on oven → `bake.ding` + sparkles; beach ball in pool → `pool.splash` + ripple; hairbrush/dryer on vanity mirror → `salon.snip`; tap mirror → sparkle stars.
- **Quick Room Reset** (`data-testid="room-reset"`): one tap restores the current room's default paints and items, sparkle burst, no confirmation.
- Activities are room plugins keyed by `room.activity`: `pool`, `dressup-salon`, `music`, `bake`. v0.1.0-proto implements the drop reactions; full mini-games come later.

## 6. Edit Mode

- Toggle: big paintbrush, `data-testid="edit-mode-toggle"`, ≥56 px.
- Bottom frosted `#FFF8F0` tray: wall swatches, floor swatches, decor. Each swatch `data-testid="swatch-<id>"`.
- Drag a wall swatch onto a wall, or a floor swatch onto a floor. Live highlight on the matching surface, immediate swap.
- Drag decor (plant, lamp, pillow, flamingo) into the room. Placed decor is draggable afterwards.
- Auto-save to `localStorage` key `dreamhouse152.save.v1`, schema 1. Corrupt or partial saves recover to a clean house.

## 7. Module boundaries (for Dev)

| Module | Owns |
|---|---|
| `sw.js` | Two-tier cache. Tier 1 precaches the app shell on install. Tier 2 runtime-caches `assets/rooms/`, `assets/characters/`, `assets/props/`, `assets/decor/`, and `assets/audio/` on first request. Old `dreamhouse152-*` caches are deleted on activate. |
| `src/storage.js` | Versioned `localStorage` house save (`dreamhouse152.save.v1`) and IndexedDB `dreamhouse152.photos` / store `photos` for future Photo Booth blobs (`putPhoto`, `getPhoto`, `listPhotos`). |
| `src/audio.js` | `AudioManager`: loads `assets/audio/manifest.json`, prefers `.m4a` then `.mp3`, skips network requests while `status` is `pending`, Web Audio micro-SFX fallback, first-gesture unlock on `pointerdown` / `touchend` / `keydown`, `visibilitychange` suspend/resume, mute, BGM `crossfadeTo`. |
| `src/engine.js` | Pure state, snap math, paint, decor, reset, save sanitizing, camera fit. No DOM. |
| `src/main.js` | Rendering, pointer handling, HUD, map, What's New, debug hook. |
| `src/art.js` | Vector placeholders, bottom-center anchored. |
| `src/data/rooms.json` | Rooms, zones, defaults, catalog, swatches, palette. |
| `tools/validate-assets.mjs` | Manifest check. Pending files may be absent. `status: "ready"` files must exist. |

## 8. QA hooks

Stable `data-testid`:

- House map nodes: `map-room-<id>` (`map-room-pool-garden`, `map-room-bedroom-dressup`, `map-room-living-lounge`, `map-room-kitchen-bakery`)
- `edit-mode-toggle`, `swatch-<id>`, `item-<id>`, `room-reset`, `audio-mute`, `app-version`
- Also: `house-map`, `map-close`, `elevator`, `elevator-roof`, `elevator-upper`, `elevator-ground`, `stage`, `whats-new-close`

Read-only `window.__DREAMHOUSE_DEBUG__` getter returns:

`{ room, mode, placedItems, activeDrag, audioUnlocked, muted, version, swCache }`

`placedItems` entries are `{ id, uid, x, y, roomId, kind }`. `mode` is `play` or `edit`. The prototype also includes `rooms` paint snapshot `{ wall, floor }` per room id.

## 9. Drop-in asset contract — `assets/manifest.json`

Format: **WebP**. Anchor: **bottom-center** `[0.5, 1.0]` for standing characters, pets, furniture, props, and decor. Room plates are full-room rectangles, origin top-left of the room.

While `status` is `"placeholder"`, the engine draws vectors and **does not request** the WebP paths (so missing files never 404). Set `status` to `"ready"` only after every listed file is in place. Swapping art must not require code changes beyond that flag and the files.

### Export dimensions

| Asset | Path | Pixels | Anchor |
|---|---|---|---|
| Aria | `assets/characters/aria.webp` | 512×1024 | bottom-center |
| Friend (mint overalls) | `assets/characters/friend-mint.webp` | 512×1024 | bottom-center |
| Friend (braids) | `assets/characters/friend-braids.webp` | 512×1024 | bottom-center |
| Puppy | `assets/characters/puppy.webp` | 512×512 | bottom-center |
| Kitten | `assets/characters/kitten.webp` | 512×512 | bottom-center |
| Cupcake | `assets/props/cupcake.webp` | 256×320 | bottom-center |
| Mixing bowl | `assets/props/mixing-bowl.webp` | 320×256 | bottom-center |
| Hairbrush | `assets/props/hairbrush.webp` | 192×384 | bottom-center |
| Hair dryer | `assets/props/hair-dryer.webp` | 320×320 | bottom-center |
| Beach ball | `assets/props/beach-ball.webp` | 320×320 | bottom-center |
| Watering can | `assets/props/watering-can.webp` | 384×320 | bottom-center |
| Guitar | `assets/props/guitar.webp` | 256×512 | bottom-center |
| Teddy | `assets/props/teddy.webp` | 320×320 | bottom-center |
| Plant / lamp / pillow / flamingo | `assets/decor/<id>.webp` | 320×448, 256×448, 320×256, 384×320 | bottom-center |
| Rooftop plates | `assets/rooms/pool-garden/{background,furniture,foreground}.webp` | 1960×620 | top-left plate |
| Bedroom plates | `assets/rooms/bedroom-dressup/{background,furniture,foreground}.webp` | 1960×620 | top-left plate |
| Living plates | `assets/rooms/living-lounge/{background,furniture,foreground}.webp` | 980×640 | top-left plate |
| Kitchen plates | `assets/rooms/kitchen-bakery/{background,furniture,foreground}.webp` | 980×640 | top-left plate |
| Map thumbs | `assets/rooms/<id>/thumb.webp` | 320×200 | top-left |

Room `background` is L1 shell (walls/floors may be separate paintable overlays later). `furniture` is L2 with contact shadow included or drawn by the engine. `foreground` is optional L3 trim. Transparent background on characters, props, decor, furniture, and foreground.

Naming: lowercase kebab-case ids, matching `rooms.json`.

## 10. Drop-in audio contract — `assets/audio/manifest.json`

Dual format: every entry has `m4a` and `mp3`. `status: "pending"` means do not ship a request; synth fallback plays for SFX. Set `status: "ready"` when both files exist.

iOS Safari unlock: first `pointerdown` or `touchend` resumes `AudioContext` and plays a silent buffer. `visibilitychange` suspends when hidden and resumes when visible if unlocked and not muted.

Event keys:

| Key | File stem |
|---|---|
| `ui.tap` | `assets/audio/sfx/ui_tap` |
| `drag.pickup` | `assets/audio/sfx/drag_pickup` |
| `drag.drop` | `assets/audio/sfx/drag_drop` |
| `paint.apply` | `assets/audio/sfx/paint_apply` |
| `room.reset` | `assets/audio/sfx/room_reset` |
| `sparkle.cue` | `assets/audio/sfx/sparkle_cue` |
| `bake.ding` | `assets/audio/sfx/bake_ding` |
| `pool.splash` | `assets/audio/sfx/pool_splash` |
| `salon.snip` | `assets/audio/sfx/salon_snip` |
| `photo.shutter` | `assets/audio/sfx/photo_shutter` |

Room BGM loops: `bgm.pool-garden`, `bgm.bedroom-dressup`, `bgm.living-lounge`, `bgm.kitchen-bakery` → `assets/audio/music/<room-id>.{m4a,mp3}`.

Music-mixer stems: `mixer.drums`, `mixer.bass`, `mixer.melody`, `mixer.sparkle` → `assets/audio/stems/<name>.{m4a,mp3}`.

## 11. Run

```bash
python3 -m http.server 8152
node tests/engine.test.js
node tools/validate-assets.mjs
```
