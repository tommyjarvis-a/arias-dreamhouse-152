// 60fps In-World Object Interaction Animation Engine
// 6 reusable primitives: BeatTimeline, AnchorSnap, PathFollower, PendulumRig, HeldPropOverlay, LayerClip + ParticlePool

const NS = "http://www.w3.org/2000/svg";

// ---------------------------------------------------------------- Easing
export const EASE = Object.freeze({
  linear: (t) => t,
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
});

function svgEl(tag, attrs = {}, parent = null) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) n.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(n);
  return n;
}

// ---------------------------------------------------------------- Primitive 3: PathFollower
export function evalQuadBezier(p0, p1, p2, t) {
  const u = 1 - t;
  const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
  const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
  const dx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return { x, y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

export function evalCubicBezier(p0, p1, p2, p3, t) {
  const u = 1 - t;
  const x = u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x;
  const y = u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y;
  const dx = 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x);
  const dy = 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y);
  return { x, y, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI };
}

// ---------------------------------------------------------------- Primitive 4: PendulumRig
export function evalPendulumAngle(elapsedSec, opts = {}) {
  const amp = opts.amp ?? 38;
  const freq = opts.freq ?? 3.6;
  const damping = opts.damping ?? 0.35;
  const rampSec = opts.rampSec ?? 0.7;
  const ramp = rampSec > 0 ? Math.min(1, elapsedSec / rampSec) : 1;
  const decay = elapsedSec > rampSec ? Math.exp(-damping * (elapsedSec - rampSec)) : 1;
  return amp * ramp * decay * Math.sin(freq * elapsedSec);
}

// ---------------------------------------------------------------- Primitive 2: AnchorSnap
export const ANCHOR_SLOTS = Object.freeze({
  "living_room:sofa": {
    slots: [{ x: 590, y: 452, facing: 1 }, { x: 740, y: 452, facing: -1 }],
    pose: "sit", scale: 0.96, exitY: 515
  },
  "bedroom:bed": {
    slots: [{ x: 295, y: 418, facing: 1 }],
    pose: "idle", rotate: -78, scale: 0.94, exitY: 510
  },
  "bedroom:vanity": {
    slots: [{ x: 670, y: 465, facing: 1 }],
    pose: "sit", scale: 0.95, exitY: 520
  },
  "bedroom:nursery_corner": {
    slots: [{ x: 1060, y: 392, facing: 1 }],
    pose: "sleep", scale: 0.95, exitY: 515
  },
  "bedroom:baby_changing_table": {
    slots: [{ x: 1315, y: 342, facing: 1 }],
    pose: "happy", scale: 0.95, exitY: 515
  },
  "coffee_shop:date_table": {
    slots: [{ x: 1095, y: 485, facing: 1 }, { x: 1265, y: 485, facing: -1 }],
    pose: "sit", scale: 0.94, exitY: 535
  },
  "winter_room:fireplace": {
    slots: [{ x: 495, y: 472, facing: 1 }],
    pose: "sit", scale: 0.95, exitY: 530
  },
  "doctors_office:checkup_table": {
    slots: [{ x: 650, y: 318, facing: -1 }],
    pose: "sit", scale: 0.94, exitY: 530
  },
  "doctors_office:baby_checkup_table": {
    slots: [{ x: 650, y: 318, facing: -1 }],
    pose: "idle", scale: 0.96, exitY: 530
  },
  "playground:swings": {
    slots: [{ x: 852, y: 345, facing: 1 }],
    pose: "sit", scale: 0.92, exitY: 525
  },
  "playground:baby_swing": {
    slots: [{ x: 1096, y: 335, facing: 1 }],
    pose: "happy", scale: 0.95, exitY: 525
  },
  "playground:sandbox": {
    slots: [{ x: 1185, y: 485, facing: 1 }],
    pose: "sit", scale: 0.95, exitY: 535
  },
  "playground:seesaw": {
    slots: [{ x: 585, y: 430, facing: 1 }, { x: 775, y: 430, facing: -1 }],
    pose: "sit", scale: 0.93, exitY: 535
  }
});

// ---------------------------------------------------------------- Primitive 6B: ParticlePool (24-node SVG pool)
const POOL_SIZE = 24;

const PARTICLE_PRESETS = Object.freeze({
  hearts: { glyph: "💖", count: 6, vx: [-45, 45], vy: [-110, -60], gravity: 20, size: [18, 28], life: 1.0 },
  steam: { glyph: "〰️", count: 5, vx: [-14, 14], vy: [-58, -32], gravity: -8, size: [16, 22], life: 1.15, opacity: 0.72 },
  petals: { glyph: "🌸", count: 7, vx: [-70, 70], vy: [-85, -30], gravity: 95, size: [16, 24], life: 1.05 },
  snow: { glyph: "❄️", count: 10, vx: [-65, 65], vy: [-80, -20], gravity: 85, size: [14, 22], life: 1.1 },
  sand: { glyph: "✨", count: 8, vx: [-65, 65], vy: [-95, -40], gravity: 220, size: [12, 18], life: 0.75, fill: "#E7BA73" },
  paint: { glyph: "●", count: 7, vx: [-80, 80], vy: [-100, -40], gravity: 180, size: [14, 22], life: 0.85, colors: ["#FF5CA8", "#FFD55E", "#5CD4E8", "#7CE0B8", "#C5A3FF", "#FF8A45"] },
  confetti: { glyph: "★", count: 10, vx: [-110, 110], vy: [-140, -65], gravity: 210, size: [16, 26], life: 1.1, colors: ["#FF5CA8", "#FFD55E", "#5CD4E8", "#7CE0B8", "#C5A3FF"] },
  notes: { glyph: "🎵", count: 5, vx: [-45, 45], vy: [-95, -55], gravity: 10, size: [20, 28], life: 1.05 },
  zzz: { glyph: "💤", count: 3, vx: [8, 26], vy: [-48, -28], gravity: -4, size: [18, 26], life: 1.4 },
  water: { glyph: "💧", count: 8, vx: [25, 85], vy: [-30, 15], gravity: 260, size: [14, 20], life: 0.75 },
  coins: { glyph: "🪙", count: 3, vx: [-40, 40], vy: [-140, -90], gravity: 140, size: [22, 28], life: 0.95 },
  sparkles: { glyph: "✨", count: 6, vx: [-60, 60], vy: [-90, -35], gravity: 60, size: [16, 26], life: 0.85 },
  heartbeatRing: { ring: true, count: 3, size: [16, 22], life: 0.9, stroke: "#FF5CA8" }
});

function rand(min, max) { return min + Math.random() * (max - min); }

export class ParticlePool {
  constructor() {
    this.roomId = null;
    this.layer = null;
    this.nodes = [];
    this.active = [];
  }

  attach(roomId) {
    const roomG = document.querySelector(`[data-room-id="${roomId}"]`);
    if (!roomG) return null;
    let layer = roomG.querySelector(".fx-layer");
    if (!layer) {
      layer = svgEl("g", { class: "fx-layer", "pointer-events": "none" }, roomG);
    }
    if (this.layer !== layer) {
      this.layer = layer;
      this.roomId = roomId;
      this.nodes = [];
      this.active = [];
      layer.innerHTML = "";
      for (let i = 0; i < POOL_SIZE; i++) {
        const g = svgEl("g", { opacity: "0", style: "display:none" }, layer);
        const txt = svgEl("text", { "text-anchor": "middle", "dominant-baseline": "central" }, g);
        const circ = svgEl("circle", { cx: 0, cy: 0, r: 16, fill: "none", "stroke-width": 4, style: "display:none" }, g);
        this.nodes.push({ g, txt, circ, busy: false });
      }
    }
    return layer;
  }

  emit(roomId, presetName, x, y, opts = {}) {
    if (!this.attach(roomId)) return;
    const p = PARTICLE_PRESETS[presetName] || PARTICLE_PRESETS.sparkles;
    const count = opts.count ?? p.count ?? 6;
    for (let i = 0; i < count; i++) {
      const slot = this.nodes.find((n) => !n.busy);
      if (!slot) break;
      slot.busy = true;
      slot.g.style.display = "";
      const delay = p.ring ? i * 0.28 : (opts.stagger ? i * opts.stagger : 0);
      if (p.ring) {
        slot.txt.style.display = "none";
        slot.circ.style.display = "";
        slot.circ.setAttribute("stroke", opts.stroke || p.stroke || "#FF5CA8");
        slot.circ.setAttribute("r", "14");
      } else {
        slot.circ.style.display = "none";
        slot.txt.style.display = "";
        slot.txt.textContent = opts.glyph || p.glyph || "✨";
        const sz = rand(p.size[0], p.size[1]);
        slot.txt.setAttribute("font-size", sz.toFixed(0));
        if (p.colors) slot.txt.setAttribute("fill", p.colors[i % p.colors.length]);
        else if (p.fill) slot.txt.setAttribute("fill", p.fill);
        else slot.txt.removeAttribute("fill");
      }
      this.active.push({
        slot,
        ring: Boolean(p.ring),
        x: x + rand(-10, 10),
        y: y + rand(-8, 8),
        vx: p.vx ? rand(p.vx[0], p.vx[1]) : 0,
        vy: p.vy ? rand(p.vy[0], p.vy[1]) : 0,
        gravity: p.gravity || 0,
        age: -delay,
        life: p.life || 0.9,
        baseOpacity: p.opacity ?? 1
      });
    }
  }

  step(dt) {
    if (!this.active.length) return;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i];
      a.age += dt;
      if (a.age < 0) {
        a.slot.g.setAttribute("opacity", "0");
        continue;
      }
      const u = a.age / a.life;
      if (u >= 1) {
        a.slot.busy = false;
        a.slot.g.style.display = "none";
        a.slot.g.setAttribute("opacity", "0");
        this.active.splice(i, 1);
        continue;
      }
      if (a.ring) {
        const s = 0.6 + u * 3.4;
        a.slot.g.setAttribute("transform", `translate(${a.x.toFixed(1)}, ${a.y.toFixed(1)}) scale(${s.toFixed(2)})`);
        a.slot.g.setAttribute("opacity", ((1 - u) * 0.9).toFixed(2));
      } else {
        a.vy += a.gravity * dt;
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        const fade = u < 0.2 ? u / 0.2 : (1 - u) / 0.8;
        const sc = 0.85 + 0.25 * Math.sin(u * Math.PI);
        a.slot.g.setAttribute("transform", `translate(${a.x.toFixed(1)}, ${a.y.toFixed(1)}) scale(${sc.toFixed(2)})`);
        a.slot.g.setAttribute("opacity", (Math.max(0, fade) * a.baseOpacity).toFixed(2));
      }
    }
  }

  clear() {
    for (const a of this.active) {
      a.slot.busy = false;
      a.slot.g.style.display = "none";
      a.slot.g.setAttribute("opacity", "0");
    }
    this.active = [];
  }
}

// ---------------------------------------------------------------- Primitive 5: HeldPropOverlay
export function attachHeldProp(dollGroup, spec) {
  if (!dollGroup) return null;
  detachHeldProp(dollGroup);
  const bob = dollGroup.querySelector(".doll-bob");
  if (!bob) return null;
  const hx = spec.x ?? 42;
  const hy = spec.y ?? -105;
  const g = svgEl("g", {
    class: "held-prop",
    "data-prop": spec.id || "prop",
    transform: `translate(${hx}, ${hy}) rotate(${spec.rotate ?? 0})`,
    "pointer-events": "none"
  }, bob);
  if (spec.src) {
    const w = spec.w ?? 56;
    const h = spec.h ?? 56;
    svgEl("image", {
      href: spec.src,
      x: (-w / 2).toFixed(1),
      y: (-h / 2).toFixed(1),
      width: w,
      height: h,
      preserveAspectRatio: "xMidYMid meet"
    }, g);
  } else if (spec.svg) {
    g.innerHTML = spec.svg;
  }
  return g;
}

export function detachHeldProp(dollGroup) {
  if (!dollGroup) return;
  dollGroup.querySelectorAll(".held-prop").forEach((n) => n.remove());
}

// ---------------------------------------------------------------- Primitive 6A: LayerClip
export function getFgLayer(roomId) {
  const roomG = document.querySelector(`[data-room-id="${roomId}"]`);
  if (!roomG) return null;
  let fg = roomG.querySelector(".anim-fg-layer");
  if (!fg) {
    const fx = roomG.querySelector(".fx-layer");
    fg = svgEl("g", { class: "anim-fg-layer", "pointer-events": "none" });
    if (fx) roomG.insertBefore(fg, fx);
    else roomG.appendChild(fg);
  }
  return fg;
}

export function mountLayerClip(roomId, clipId, innerSvg, attrs = {}) {
  const fg = getFgLayer(roomId);
  if (!fg) return null;
  const prev = fg.querySelector(`[data-clip-id="${clipId}"]`);
  if (prev) prev.remove();
  const g = svgEl("g", { class: "layer-clip", "data-clip-id": clipId, ...attrs }, fg);
  g.innerHTML = innerSvg;
  return g;
}

export function removeLayerClip(roomId, clipId) {
  const roomG = document.querySelector(`[data-room-id="${roomId}"]`);
  if (!roomG) return;
  if (clipId) {
    roomG.querySelectorAll(`.layer-clip[data-clip-id="${clipId}"]`).forEach((n) => n.remove());
  } else {
    roomG.querySelectorAll(".layer-clip").forEach((n) => n.remove());
  }
}

// ---------------------------------------------------------------- Primitive 1: BeatTimeline + Room Animation Manager
export function createAnimationEngine(hooks) {
  // hooks: { setDollPose(roomId, dollId, pose), setDollPos(roomId, dollId, x, y, opts), restoreDoll(roomId, dollId), playSfx(name), playTone(kind), celebrate(text, ms), addCoin(n), getDollNode(roomId, dollId), getDollItem(roomId, dollId), getRoomDolls(roomId), getRoomItems(roomId) }
  const particles = new ParticlePool();
  const activeBeats = new Map(); // key (dollId or "room:<id>") -> runner
  const slotOwners = new Map(); // "roomId:station:slotIdx" -> dollId
  let rafId = 0;
  let inTick = false;
  let lastTs = 0;

  function ensureRaf() {
    if (rafId || inTick) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = 0;
    inTick = true;
    const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    particles.step(dt);

    for (const [key, runner] of [...activeBeats.entries()]) {
      if (runner.cancelled) { activeBeats.delete(key); continue; }
      const beat = runner.beats[runner.idx];
      if (!beat) {
        if (runner.hold) {
          runner.holdTime = (runner.holdTime || 0) + dt;
          if (runner.onHoldTick) runner.onHoldTick(runner.holdTime, dt);
          continue;
        }
        activeBeats.delete(key);
        if (runner.onComplete) runner.onComplete();
        continue;
      }
      if (!runner.started) {
        runner.started = true;
        runner.elapsed = 0;
        if (beat.onStart) beat.onStart();
      }
      runner.elapsed += dt;
      const dur = Math.max(0.01, beat.dur || 0.01);
      const rawT = Math.min(1, runner.elapsed / dur);
      const easeFn = typeof beat.ease === "function" ? beat.ease : (EASE[beat.ease] || EASE.linear);
      if (beat.onTick) beat.onTick(easeFn(rawT), rawT, runner.elapsed);
      if (rawT >= 1) {
        if (beat.onEnd) beat.onEnd();
        runner.idx++;
        runner.started = false;
      }
    }

    inTick = false;
    if (activeBeats.size > 0 || particles.active.length > 0) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function releaseSlotsFor(dollId) {
    for (const [k, owner] of [...slotOwners.entries()]) {
      if (owner === dollId) slotOwners.delete(k);
    }
  }

  function claimSlot(roomId, station, dollId) {
    const spec = ANCHOR_SLOTS[`${roomId}:${station}`];
    if (!spec) return null;
    for (let i = 0; i < spec.slots.length; i++) {
      const k = `${roomId}:${station}:${i}`;
      if (!slotOwners.has(k) || slotOwners.get(k) === dollId) {
        slotOwners.set(k, dollId);
        return { ...spec.slots[i], slotIndex: i, pose: spec.pose, scale: spec.scale, rotate: spec.rotate || 0, exitY: spec.exitY };
      }
    }
    const k0 = `${roomId}:${station}:0`;
    slotOwners.set(k0, dollId);
    return { ...spec.slots[0], slotIndex: 0, pose: spec.pose, scale: spec.scale, rotate: spec.rotate || 0, exitY: spec.exitY };
  }

  function cancelBeat(key) {
    const runner = activeBeats.get(key);
    if (!runner) return;
    runner.cancelled = true;
    activeBeats.delete(key);
    releaseSlotsFor(key);
    if (runner.onCancel) {
      try { runner.onCancel(); } catch {}
    }
  }

  function cancelAllBeats(roomId) {
    for (const [key, runner] of [...activeBeats.entries()]) {
      if (!roomId || runner.roomId === roomId) {
        cancelBeat(key);
      }
    }
    if (!roomId || particles.roomId === roomId) particles.clear();
  }

  function runTimeline(key, roomId, beats, opts = {}) {
    cancelBeat(key);
    const runner = {
      key,
      roomId,
      beats,
      idx: 0,
      started: false,
      elapsed: 0,
      hold: Boolean(opts.hold),
      holdTime: 0,
      onHoldTick: opts.onHoldTick || null,
      onComplete: opts.onComplete || null,
      onCancel: opts.onCancel || null,
      cancelled: false,
      station: opts.station || null
    };
    activeBeats.set(key, runner);
    ensureRaf();
    return runner;
  }

  function emit(roomId, preset, x, y, opts) {
    particles.emit(roomId, preset, x, y, opts);
    ensureRaf();
  }

  // Helper: smoothly reset a doll's SVG node transforms & detach held props
  function resetDollVisual(roomId, dollId, exitY) {
    const node = hooks.getDollNode(roomId, dollId);
    if (node) {
      detachHeldProp(node);
      const bob = node.querySelector(".doll-bob");
      if (bob) bob.removeAttribute("transform");
    }
    hooks.restoreDoll(roomId, dollId, exitY);
  }

  // Helper: set transform on doll's .doll-bob
  function setBob(roomId, dollId, tf) {
    const node = hooks.getDollNode(roomId, dollId);
    if (!node) return;
    const bob = node.querySelector(".doll-bob");
    if (bob) {
      if (tf) bob.setAttribute("transform", tf);
      else bob.removeAttribute("transform");
    }
  }

  // ---------------------------------------------------------------- Room & Object Choreographies

  function playSofaSit(roomId, dollId) {
    const slot = claimSlot(roomId, "sofa", dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const startX = item.x, startY = item.y;
    const clipId = `sofa-squish-${dollId}`;
    runTimeline(dollId, roomId, [
      {
        dur: 0.35, ease: "outQuad",
        onStart: () => { hooks.setDollPose(roomId, dollId, "happy"); },
        onTick: (e, raw) => {
          const x = startX + (slot.x - startX) * e;
          const y = startY + (slot.y - startY) * e - Math.sin(raw * Math.PI) * 28;
          hooks.setDollPos(roomId, dollId, x, y, { facing: slot.facing, scale: slot.scale });
        },
        onEnd: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.setDollPos(roomId, dollId, slot.x, slot.y, { facing: slot.facing, scale: slot.scale });
          hooks.playSfx("drag.drop");
          emit(roomId, "hearts", slot.x, slot.y - 120, { count: 4 });
        }
      },
      {
        dur: 0.25, ease: "outBack",
        onTick: (e) => {
          const sy = 1 - 0.07 * Math.sin(e * Math.PI);
          setBob(roomId, dollId, `scale(1, ${sy.toFixed(3)})`);
        },
        onEnd: () => setBob(roomId, dollId, "")
      }
    ], {
      hold: true,
      station: "sofa",
      onHoldTick: (t) => {
        const dy = Math.sin(t * 2.6) * 2.2;
        setBob(roomId, dollId, `translate(0, ${dy.toFixed(2)})`);
      },
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, dollId, slot.exitY);
      }
    });
    return true;
  }

  function playDanceSpot(roomId, dollId) {
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    hooks.playSfx("sfx_celebrate_chime");
    let step = 0;
    runTimeline(dollId, roomId, [
      {
        dur: 2.1, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          emit(roomId, "notes", item.x, item.y - 140, { count: 6, stagger: 0.18 });
        },
        onTick: (_e, raw, elapsed) => {
          const beatIdx = Math.floor(elapsed / 0.35);
          if (beatIdx !== step) {
            step = beatIdx;
            hooks.setDollPose(roomId, dollId, step % 2 === 0 ? "happy" : "wave");
          }
          const phase = (elapsed % 0.7) / 0.7;
          const hop = -Math.abs(Math.sin(phase * Math.PI * 2)) * 20;
          const sway = Math.sin(elapsed * 9) * 8;
          const sx = 1 + 0.05 * Math.sin(elapsed * 12);
          const sy = 1 - 0.05 * Math.sin(elapsed * 12);
          setBob(roomId, dollId, `translate(0, ${hop.toFixed(1)}) rotate(${sway.toFixed(1)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
        }
      },
      {
        dur: 0.35, ease: "outBack",
        onStart: () => { hooks.setDollPose(roomId, dollId, "happy"); emit(roomId, "sparkles", item.x, item.y - 120); },
        onTick: (e) => {
          const sx = Math.cos(e * Math.PI * 2);
          setBob(roomId, dollId, `scale(${(sx === 0 ? 0.05 : sx).toFixed(2)}, 1)`);
        },
        onEnd: () => resetDollVisual(roomId, dollId)
      }
    ], {
      station: "dance_spot",
      onCancel: () => resetDollVisual(roomId, dollId)
    });
    return true;
  }

  function playBedSleep(roomId, dollId) {
    const slot = claimSlot(roomId, "bed", dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const startX = item.x, startY = item.y;
    const clipId = "bed-quilt";
    runTimeline(dollId, roomId, [
      {
        dur: 0.4, ease: "outQuad",
        onStart: () => hooks.setDollPose(roomId, dollId, "happy"),
        onTick: (e, raw) => {
          const x = startX + (slot.x - startX) * e;
          const y = startY + (slot.y - startY) * e - Math.sin(raw * Math.PI) * 34;
          hooks.setDollPos(roomId, dollId, x, y, { facing: 1, scale: slot.scale });
        }
      },
      {
        dur: 0.45, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "idle");
          hooks.playTone("lullaby");
          mountLayerClip(roomId, clipId, `
            <rect x="215" y="346" width="248" height="106" rx="22" fill="#FF8AC4" stroke="#D63882" stroke-width="3.5" opacity="0.96"/>
            <path d="M218 372 Q339 354 460 372" fill="none" stroke="#FFF8F0" stroke-width="6" stroke-linecap="round"/>
            <text x="340" y="414" text-anchor="middle" font-size="28" opacity="0.85">✨ 🌙 ✨</text>
          `, { opacity: "0" });
        },
        onTick: (e) => {
          setBob(roomId, dollId, `translate(30, -30) rotate(${(-78 * e).toFixed(1)})`);
          const fg = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"]`);
          if (fg) fg.setAttribute("opacity", e.toFixed(2));
        },
        onEnd: () => emit(roomId, "zzz", slot.x - 20, slot.y - 80, { count: 3, stagger: 0.35 })
      }
    ], {
      hold: true,
      station: "bed",
      onHoldTick: (t) => {
        const s = 1 + 0.02 * Math.sin(t * 2.4);
        setBob(roomId, dollId, `translate(30, -30) rotate(-78) scale(${s.toFixed(3)})`);
        if (Math.floor(t / 2.6) > Math.floor((t - 0.02) / 2.6)) {
          emit(roomId, "zzz", slot.x - 20, slot.y - 80, { count: 2, stagger: 0.3 });
        }
      },
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, dollId, slot.exitY);
      }
    });
    return true;
  }

  function playVanityAdmire(roomId, dollId) {
    const slot = claimSlot(roomId, "vanity", dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const clipId = "vanity-shimmer";
    runTimeline(dollId, roomId, [
      {
        dur: 0.3, ease: "outQuad",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.setDollPos(roomId, dollId, slot.x, slot.y, { facing: 1, scale: slot.scale });
        }
      },
      {
        dur: 1.0, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          hooks.playSfx("sparkle.cue");
          emit(roomId, "sparkles", 670, 240, { count: 6, stagger: 0.1 });
          mountLayerClip(roomId, clipId, `
            <ellipse cx="670" cy="240" rx="68" ry="82" fill="none" stroke="#FFD55E" stroke-width="6" opacity="0.85"/>
            <line x1="620" y1="190" x2="720" y2="290" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" opacity="0.7"/>
          `);
        },
        onTick: (e) => {
          const sx = Math.cos(e * Math.PI * 2);
          setBob(roomId, dollId, `scale(${(Math.abs(sx) < 0.1 ? 0.1 : sx).toFixed(2)}, 1)`);
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          resetDollVisual(roomId, dollId, slot.exitY);
        }
      }
    ], {
      station: "vanity",
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId, slot.exitY); }
    });
    return true;
  }

  function playNurseryCrib(roomId, caregiverId) {
    const baby = hooks.getDollItem(roomId, "baby");
    const targetId = baby ? "baby" : caregiverId;
    const slot = claimSlot(roomId, "nursery_corner", targetId);
    const item = hooks.getDollItem(roomId, targetId);
    if (!slot || !item) return false;
    const startX = item.x, startY = item.y;
    const clipId = "crib-rails";
    runTimeline(targetId, roomId, [
      {
        dur: 0.45, ease: "outQuad",
        onStart: () => {
          hooks.setDollPose(roomId, targetId, targetId === "baby" ? "happy" : "sit");
          if (baby && caregiverId !== "baby") hooks.setDollPose(roomId, caregiverId, "happy");
        },
        onTick: (e, raw) => {
          const x = startX + (slot.x - startX) * e;
          const y = startY + (slot.y - startY) * e - Math.sin(raw * Math.PI) * 54;
          hooks.setDollPos(roomId, targetId, x, y, { facing: 1, scale: slot.scale });
        },
        onEnd: () => {
          hooks.setDollPose(roomId, targetId, targetId === "baby" ? "sleep" : "sit");
          hooks.setDollPos(roomId, targetId, slot.x, slot.y, { facing: 1, scale: slot.scale });
          mountLayerClip(roomId, clipId, `
            <rect x="948" y="308" width="224" height="14" rx="7" fill="#FF8AC4" stroke="#D63882" stroke-width="2.5"/>
            <line x1="980" y1="316" x2="980" y2="446" stroke="#FFF8F0" stroke-width="7" stroke-linecap="round"/>
            <line x1="1020" y1="316" x2="1020" y2="446" stroke="#FFF8F0" stroke-width="7" stroke-linecap="round"/>
            <line x1="1060" y1="316" x2="1060" y2="446" stroke="#FFF8F0" stroke-width="7" stroke-linecap="round"/>
            <line x1="1100" y1="316" x2="1100" y2="446" stroke="#FFF8F0" stroke-width="7" stroke-linecap="round"/>
            <line x1="1140" y1="316" x2="1140" y2="446" stroke="#FFF8F0" stroke-width="7" stroke-linecap="round"/>
          `);
          emit(roomId, "zzz", slot.x, slot.y - 75, { count: 3, stagger: 0.3 });
          hooks.playSfx("sfx_baby_giggle_chime");
        }
      }
    ], {
      hold: true,
      station: "nursery_corner",
      onHoldTick: (t) => {
        const dy = Math.sin(t * 2.2) * 2.5;
        setBob(roomId, targetId, `translate(0, ${dy.toFixed(2)})`);
      },
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, targetId, slot.exitY);
      }
    });
    return true;
  }

  function playBabyCare(roomId, caregiverId, mode) {
    const baby = hooks.getDollItem(roomId, "baby");
    const targetId = baby ? "baby" : caregiverId;
    const item = hooks.getDollItem(roomId, targetId);
    if (!item) return false;
    const isBottle = mode === "bottle";
    const slot = isBottle ? null : claimSlot(roomId, "baby_changing_table", targetId);
    const startX = item.x, startY = item.y;
    const caregiverNode = hooks.getDollNode(roomId, caregiverId);
    runTimeline(targetId, roomId, [
      {
        dur: 0.35, ease: "outQuad",
        onStart: () => {
          if (caregiverId !== targetId) {
            hooks.setDollPose(roomId, caregiverId, "interact");
            if (isBottle && caregiverNode) {
              attachHeldProp(caregiverNode, {
                id: "bottle", x: 38, y: -110,
                svg: `<rect x="-10" y="-18" width="20" height="34" rx="8" fill="#FFF8F0" stroke="#5CD4E8" stroke-width="3"/><rect x="-7" y="-26" width="14" height="10" rx="5" fill="#FFD55E"/>`
              });
            }
          }
          hooks.setDollPose(roomId, targetId, isBottle && targetId === "baby" ? "feed" : "happy");
          hooks.playSfx(isBottle ? "sfx_baby_bottle" : "sfx_baby_giggle_chime");
        },
        onTick: (e, raw) => {
          if (slot) {
            const x = startX + (slot.x - startX) * e;
            const y = startY + (slot.y - startY) * e - Math.sin(raw * Math.PI) * 44;
            hooks.setDollPos(roomId, targetId, x, y, { facing: 1, scale: slot.scale });
          }
        }
      },
      {
        dur: 1.1, ease: "inOutSine",
        onStart: () => {
          const px = slot ? slot.x : item.x;
          const py = slot ? slot.y - 50 : item.y - 70;
          emit(roomId, isBottle ? "hearts" : "sparkles", px, py, { count: 6, stagger: 0.14 });
        },
        onTick: (_e, _raw, elapsed) => {
          if (isBottle) {
            const dy = Math.sin(elapsed * 10) * 3.5;
            setBob(roomId, targetId, `translate(0, ${dy.toFixed(1)})`);
          } else {
            const rot = Math.sin(elapsed * 14) * 9;
            setBob(roomId, targetId, `rotate(${rot.toFixed(1)})`);
          }
        },
        onEnd: () => {
          hooks.setDollPose(roomId, targetId, "happy");
          hooks.playSfx("sfx_baby_giggle_chime");
          if (caregiverNode) detachHeldProp(caregiverNode);
          resetDollVisual(roomId, targetId, slot ? slot.exitY : undefined);
          if (caregiverId !== targetId) resetDollVisual(roomId, caregiverId);
        }
      }
    ], {
      station: "baby_changing_table",
      onCancel: () => {
        if (caregiverNode) detachHeldProp(caregiverNode);
        resetDollVisual(roomId, targetId, slot ? slot.exitY : undefined);
        if (caregiverId !== targetId) resetDollVisual(roomId, caregiverId);
      }
    });
    return true;
  }

  function playStorkDelivery(roomId) {
    const clipId = "stork-flight";
    const fg = getFgLayer(roomId);
    if (!fg) return false;
    hooks.playSfx("sfx_stork_sparkle");
    let frame = 0;
    runTimeline("room:stork", roomId, [
      {
        dur: 1.4, ease: "inOutSine",
        onStart: () => {
          mountLayerClip(roomId, clipId, `
            <svg class="stork-fly-svg" x="-80" y="-75" width="160" height="150" viewBox="0 0 512 512">
              <image href="assets/characters/stork/fly_sheet.webp" x="0" y="0" width="2048" height="512" preserveAspectRatio="none"/>
            </svg>
          `, { transform: "translate(-120, 90)" });
        },
        onTick: (e, _raw, elapsed) => {
          const x = -120 + (1060 - -120) * e;
          const y = 90 + Math.sin(e * Math.PI * 3) * 28 + e * 65;
          const g = fg.querySelector(`[data-clip-id="${clipId}"]`);
          if (g) {
            g.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
            const f = Math.floor(elapsed * 10) % 4;
            if (f !== frame) {
              frame = f;
              const s = g.querySelector("svg");
              if (s) s.setAttribute("viewBox", `${f * 512} 0 512 512`);
            }
          }
          if (Math.random() < 0.25) emit(roomId, "sparkles", x - 40, y, { count: 1 });
        }
      },
      {
        dur: 0.9, ease: "inOutSine",
        onStart: () => {
          mountLayerClip(roomId, clipId, `
            <image href="assets/characters/stork/deliver.webp" x="-80" y="-75" width="160" height="150" preserveAspectRatio="xMidYMid meet"/>
          `, { transform: "translate(1060, 155)" });
          emit(roomId, "hearts", 1060, 260, { count: 6 });
        },
        onTick: (e) => {
          const y = 155 + 78 * e;
          const g = fg.querySelector(`[data-clip-id="${clipId}"]`);
          if (g) g.setAttribute("transform", `translate(1060, ${y.toFixed(1)})`);
        },
        onEnd: () => {
          hooks.playSfx("sfx_baby_giggle_chime");
        }
      },
      {
        dur: 0.8, ease: "inQuad",
        onStart: () => {
          mountLayerClip(roomId, clipId, `
            <svg x="-80" y="-75" width="160" height="150" viewBox="0 0 512 512">
              <image href="assets/characters/stork/fly_sheet.webp" x="0" y="0" width="2048" height="512" preserveAspectRatio="none"/>
            </svg>
          `, { transform: "translate(1060, 220)" });
        },
        onTick: (e, _raw, elapsed) => {
          const x = 1060 + 540 * e;
          const y = 220 - 260 * e;
          const g = fg.querySelector(`[data-clip-id="${clipId}"]`);
          if (g) {
            g.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)})`);
            const s = g.querySelector("svg");
            if (s) s.setAttribute("viewBox", `${(Math.floor(elapsed * 10) % 4) * 512} 0 512 512`);
          }
        },
        onEnd: () => removeLayerClip(roomId, clipId)
      }
    ], {
      station: "stork",
      onCancel: () => removeLayerClip(roomId, clipId)
    });
    return true;
  }

  function playKeurigBrew(roomId, dollId) {
    const clipId = "keurig-pour";
    const node = hooks.getDollNode(roomId, dollId);
    runTimeline(dollId, roomId, [
      {
        dur: 1.25, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "interact");
          hooks.playSfx("sfx_keurig_brew");
          mountLayerClip(roomId, clipId, `
            <rect x="276" y="294" width="8" height="72" rx="4" fill="#6F3E21" opacity="0.92"/>
            <image href="assets/props/coffee-cup.webp" x="252" y="346" width="56" height="56"/>
            <circle cx="294" cy="262" r="7" fill="#7CE0B8"/>
          `);
          emit(roomId, "steam", 280, 345, { count: 5, stagger: 0.2 });
        },
        onTick: (_e, _raw, elapsed) => {
          const jx = Math.sin(elapsed * 55) * 1.6;
          const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"]`);
          if (g) g.setAttribute("transform", `translate(${jx.toFixed(2)}, 0)`);
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          hooks.setDollPose(roomId, dollId, "happy");
          if (node) attachHeldProp(node, { id: "coffee-cup", src: "assets/props/coffee-cup.webp", x: 42, y: -102, w: 50, h: 50 });
          emit(roomId, "sparkles", 280, 340, { count: 5 });
        }
      },
      {
        dur: 0.6, ease: "outQuad",
        onEnd: () => resetDollVisual(roomId, dollId)
      }
    ], {
      station: "keurig",
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId); }
    });
    return true;
  }

  function playCoffeeProp(roomId, dollId, propId) {
    const node = hooks.getDollNode(roomId, dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    const isSip = propId === "coffee-cup";
    const clipId = `coffee-prop-${propId}`;
    runTimeline(dollId, roomId, [
      {
        dur: 0.95, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, isSip ? "happy" : "interact");
          if (node) {
            attachHeldProp(node, {
              id: propId,
              src: `assets/props/${propId}.webp`,
              x: isSip ? 28 : 42,
              y: isSip ? -140 : -118,
              w: 52, h: 52,
              rotate: isSip ? -16 : -38
            });
          }
          if (propId === "whipped-cream") hooks.playSfx("sfx_whipped_cream");
          else if (!isSip) hooks.playSfx("kitchen.mix");
          else hooks.playSfx("sparkle.cue");
          emit(roomId, isSip ? "steam" : "sparkles", item.x + 25, item.y - 135, { count: 5, stagger: 0.12 });
        },
        onTick: (e) => {
          const rot = isSip ? -8 * Math.sin(e * Math.PI) : 8 * Math.sin(e * Math.PI * 2);
          setBob(roomId, dollId, `rotate(${rot.toFixed(1)})`);
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: propId,
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId); }
    });
    return true;
  }

  function playCafeDateTable(roomId, dollId, canRomance) {
    const slot = claimSlot(roomId, "date_table", dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const clipId = "cafe-tabletop";
    runTimeline(dollId, roomId, [
      {
        dur: 0.35, ease: "outQuad",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.setDollPos(roomId, dollId, slot.x, slot.y, { facing: slot.facing, scale: slot.scale });
          mountLayerClip(roomId, clipId, `
            <ellipse cx="1180" cy="436" rx="88" ry="20" fill="#FFF8F0" stroke="#FF8AC4" stroke-width="3.5" opacity="0.92"/>
            <image href="assets/props/coffee-cup.webp" x="1132" y="388" width="44" height="44"/>
            <image href="assets/props/coffee-cup.webp" x="1186" y="388" width="44" height="44"/>
          `);
          emit(roomId, canRomance ? "hearts" : "steam", 1180, 385, { count: 6, stagger: 0.12 });
          hooks.playSfx("sparkle.cue");
        }
      }
    ], {
      hold: true,
      station: "date_table",
      onHoldTick: (t) => {
        const dy = Math.sin(t * 2.5) * 2;
        setBob(roomId, dollId, `translate(0, ${dy.toFixed(2)})`);
      },
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, dollId, slot.exitY);
      }
    });
    return true;
  }

  function playFlowerAction(roomId, dollId, kind) {
    const node = hooks.getDollNode(roomId, dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    runTimeline(dollId, roomId, [
      {
        dur: 0.9, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, kind === "wrap" ? "interact" : kind === "water" ? "interact" : "happy");
          if (node) {
            const src = kind === "water" ? "assets/props/watering-can.webp" : "assets/props/bouquet-prop.webp";
            attachHeldProp(node, { id: kind, src, x: 44, y: -108, w: 58, h: 58, rotate: kind === "water" ? 32 : 0 });
          }
          if (kind === "wrap") hooks.playSfx("sfx_flower_wrap");
          else if (kind === "water") hooks.playSfx("sfx_pool_splash");
          else hooks.playSfx("sfx_edit_paint_swish");
          emit(roomId, kind === "water" ? "water" : "petals", item.x + 30, item.y - 110, { count: 8, stagger: 0.08 });
        },
        onTick: (_e, _raw, elapsed) => {
          const rot = Math.sin(elapsed * 11) * (kind === "water" ? 9 : 6);
          setBob(roomId, dollId, `rotate(${rot.toFixed(1)})`);
        },
        onEnd: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: kind,
      onCancel: () => resetDollVisual(roomId, dollId)
    });
    return true;
  }

  function playArtBrush(roomId, dollId, onReady) {
    const node = hooks.getDollNode(roomId, dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) { if (onReady) onReady(); return false; }
    runTimeline(dollId, roomId, [
      {
        dur: 0.75, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "interact");
          if (node) attachHeldProp(node, { id: "paint-palette", src: "assets/props/paint-palette.webp", x: 42, y: -106, w: 56, h: 56 });
          hooks.playSfx("sfx_edit_paint_swish");
          emit(roomId, "paint", 220, 270, { count: 7, stagger: 0.08 });
        },
        onTick: (_e, _raw, elapsed) => {
          const dx = Math.sin(elapsed * 12) * 14;
          const dy = Math.sin(elapsed * 24) * 8;
          setBob(roomId, dollId, `translate(${dx.toFixed(1)}, ${dy.toFixed(1)})`);
        },
        onEnd: () => {
          resetDollVisual(roomId, dollId);
          if (onReady) onReady();
        }
      }
    ], {
      station: "easel",
      onCancel: () => resetDollVisual(roomId, dollId)
    });
    return true;
  }

  function playWinterSnow(roomId, dollId, isSnowAngel) {
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    const clipId = "snow-angel-outline";
    runTimeline(dollId, roomId, [
      {
        dur: 1.0, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, isSnowAngel ? "happy" : "interact");
          hooks.playSfx("sfx_edit_paint_swish");
          emit(roomId, "snow", item.x, item.y - 70, { count: 10, stagger: 0.07 });
          if (isSnowAngel) {
            mountLayerClip(roomId, clipId, `
              <ellipse cx="${item.x}" cy="${item.y - 10}" rx="74" ry="26" fill="#E8FAFF" opacity="0.7" stroke="#5CD4E8" stroke-width="3" stroke-dasharray="8 6"/>
            `);
          }
        },
        onTick: (_e, _raw, elapsed) => {
          if (isSnowAngel) {
            const sy = 1 + 0.08 * Math.sin(elapsed * 16);
            setBob(roomId, dollId, `rotate(-76) scale(1, ${sy.toFixed(3)})`);
          } else {
            const rot = Math.sin(elapsed * 12) * 8;
            setBob(roomId, dollId, `rotate(${rot.toFixed(1)})`);
          }
        },
        onEnd: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          hooks.playSfx("sfx_celebrate_chime");
          setTimeout(() => removeLayerClip(roomId, clipId), 1200);
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: "snowman_spot",
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId); }
    });
    return true;
  }

  function playFireplace(roomId, dollId) {
    const slot = claimSlot(roomId, "fireplace", dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const clipId = "fireplace-glow";
    runTimeline(dollId, roomId, [
      {
        dur: 0.3, ease: "outQuad",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.setDollPos(roomId, dollId, slot.x, slot.y, { facing: 1, scale: slot.scale });
          hooks.playTone("crackle");
          mountLayerClip(roomId, clipId, `
            <ellipse cx="495" cy="405" rx="145" ry="95" fill="#FF9E44" opacity="0.24"/>
          `);
          emit(roomId, "sparkles", 495, 390, { count: 6, stagger: 0.14 });
        }
      }
    ], {
      hold: true,
      station: "fireplace",
      onHoldTick: (t) => {
        const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"] ellipse`);
        if (g) g.setAttribute("opacity", (0.2 + 0.08 * Math.sin(t * 7.5)).toFixed(2));
        const rot = Math.sin(t * 2.2) * 3;
        setBob(roomId, dollId, `rotate(${rot.toFixed(1)})`);
      },
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId, slot.exitY); }
    });
    return true;
  }

  function playSantaArrival(roomId) {
    const clipId = "santa-entry";
    const fg = getFgLayer(roomId);
    if (!fg) return false;
    hooks.playSfx("sfx_santa_sleigh_bells");
    runTimeline("room:santa", roomId, [
      {
        dur: 1.0, ease: "outBack",
        onStart: () => {
          mountLayerClip(roomId, clipId, `
            <image href="assets/characters/santa/wave.webp" x="-75" y="-175" width="150" height="175"/>
          `, { transform: "translate(490, 210)" });
          emit(roomId, "snow", 490, 180, { count: 10, stagger: 0.08 });
        },
        onTick: (e) => {
          const y = 210 + (480 - 210) * e;
          const g = fg.querySelector(`[data-clip-id="${clipId}"]`);
          if (g) g.setAttribute("transform", `translate(490, ${y.toFixed(1)})`);
        }
      },
      {
        dur: 0.85, ease: "linear",
        onStart: () => {
          mountLayerClip(roomId, "santa-gift", `
            <image href="assets/props/gift-box.webp" x="-30" y="-30" width="60" height="60"/>
          `, { transform: "translate(490, 390)" });
        },
        onTick: (_e, raw) => {
          const p = evalQuadBezier({ x: 490, y: 390 }, { x: 585, y: 245 }, { x: 650, y: 495 }, raw);
          const g = fg.querySelector('[data-clip-id="santa-gift"]');
          if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${(raw * 360).toFixed(0)})`);
        },
        onEnd: () => {
          emit(roomId, "confetti", 650, 480, { count: 10 });
          hooks.playSfx("sfx_celebrate_chime");
          setTimeout(() => {
            removeLayerClip(roomId, clipId);
            removeLayerClip(roomId, "santa-gift");
          }, 900);
        }
      }
    ], {
      station: "santa",
      onCancel: () => { removeLayerClip(roomId, clipId); removeLayerClip(roomId, "santa-gift"); }
    });
    return true;
  }

  function playGiftOpen(roomId, dollId) {
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    runTimeline(dollId, roomId, [
      {
        dur: 0.85, ease: "outBack",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          hooks.playSfx("sfx_celebrate_chime");
          emit(roomId, "confetti", item.x, item.y - 90, { count: 12 });
        },
        onTick: (e) => {
          const dy = -Math.sin(e * Math.PI) * 28;
          setBob(roomId, dollId, `translate(0, ${dy.toFixed(1)})`);
        },
        onEnd: () => resetDollVisual(roomId, dollId)
      }
    ], { station: "gift-box", onCancel: () => resetDollVisual(roomId, dollId) });
    return true;
  }

  function playDoctorCheckup(roomId, dollId, toolId) {
    const dolls = hooks.getRoomDolls(roomId);
    const patient = dolls.find((d) => d.id !== dollId) || dolls[0];
    const doctorId = dollId;
    const patientId = patient ? patient.id : dollId;
    const slot = claimSlot(roomId, "checkup_table", patientId);
    const clipId = `doc-${toolId || "table"}`;
    const docNode = hooks.getDollNode(roomId, doctorId);

    runTimeline(doctorId, roomId, [
      {
        dur: 0.35, ease: "outQuad",
        onStart: () => {
          if (slot && patientId !== doctorId) {
            hooks.setDollPose(roomId, patientId, patientId === "baby" ? "idle" : "sit");
            hooks.setDollPos(roomId, patientId, slot.x, slot.y, { facing: -1, scale: slot.scale });
          } else if (slot && !toolId) {
            hooks.setDollPose(roomId, doctorId, doctorId === "baby" ? "idle" : "sit");
            hooks.setDollPos(roomId, doctorId, slot.x, slot.y, { facing: -1, scale: slot.scale });
          }
          if (toolId) {
            hooks.setDollPose(roomId, doctorId, "interact");
            const propName = toolId.endsWith("-prop") ? toolId : `${toolId}-prop`;
            if (docNode) attachHeldProp(docNode, { id: propName, src: `assets/props/${propName}.webp`, x: 42, y: -112, w: 54, h: 54 });
          }
        }
      },
      {
        dur: 1.25, ease: "inOutSine",
        onStart: () => {
          const px = slot ? slot.x : 650;
          const py = slot ? slot.y - 80 : 340;
          if (toolId === "stethoscope" || toolId === "stethoscope-prop") {
            hooks.playSfx("sfx_stethoscope_heartbeat");
            emit(roomId, "heartbeatRing", px, py, { count: 3 });
          } else if (toolId === "thermometer" || toolId === "thermometer-prop") {
            hooks.playTone("beep");
            mountLayerClip(roomId, clipId, `
              <circle cx="${px}" cy="${py - 55}" r="28" fill="#FFF8F0" stroke="#7CE0B8" stroke-width="4"/>
              <text x="${px}" y="${py - 46}" text-anchor="middle" font-size="28">😊💚</text>
            `);
            emit(roomId, "sparkles", px, py - 40, { count: 6 });
          } else if (toolId === "bandage" || toolId === "bandage-prop") {
            hooks.playSfx("sfx_edit_place");
            mountLayerClip(roomId, clipId, `
              <rect x="${px - 24}" y="${py - 12}" width="48" height="22" rx="11" fill="#FF8AC4" stroke="#FFF8F0" stroke-width="3" transform="rotate(-14 ${px} ${py})"/>
              <text x="${px}" y="${py + 5}" text-anchor="middle" font-size="16">⭐</text>
            `);
            emit(roomId, "sparkles", px, py, { count: 6 });
          } else {
            hooks.playSfx("sparkle.cue");
            emit(roomId, "hearts", px, py - 30, { count: 5 });
          }
        },
        onTick: (_e, _raw, elapsed) => {
          if (toolId) {
            const lean = 6 * Math.sin(elapsed * 6);
            setBob(roomId, doctorId, `rotate(${lean.toFixed(1)})`);
          } else {
            const bob = Math.sin(elapsed * 5) * 4;
            setBob(roomId, doctorId, `translate(0, ${bob.toFixed(1)})`);
          }
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          resetDollVisual(roomId, doctorId, slot ? slot.exitY : undefined);
          if (patientId !== doctorId) resetDollVisual(roomId, patientId, slot ? slot.exitY : undefined);
        }
      }
    ], {
      station: toolId || "checkup_table",
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, doctorId, slot ? slot.exitY : undefined);
        if (patientId !== doctorId) resetDollVisual(roomId, patientId, slot ? slot.exitY : undefined);
      }
    });
    return true;
  }

  // ---------------------------------------------------------------- Playground Primitives (P0)
  function playSwing(roomId, dollId, isBabySwing) {
    const station = isBabySwing ? "baby_swing" : "swings";
    const pivotX = isBabySwing ? 1096 : 852;
    const pivotY = 120;
    const seatLen = isBabySwing ? 215 : 225;
    const slot = claimSlot(roomId, station, dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!slot || !item) return false;
    const clipId = `swing-rig-${station}`;

    runTimeline(dollId, roomId, [
      {
        dur: 0.3, ease: "outQuad",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, isBabySwing && dollId === "baby" ? "happy" : "sit");
          hooks.setDollPos(roomId, dollId, pivotX, pivotY + seatLen, { facing: 1, scale: slot.scale });
        }
      },
      {
        dur: 3.0, ease: "linear",
        onStart: () => {
          hooks.playSfx(isBabySwing ? "sfx_baby_giggle_chime" : "sparkle.cue");
          mountLayerClip(roomId, clipId, `
            <line x1="${pivotX - 24}" y1="${pivotY}" x2="${pivotX - 24}" y2="${pivotY + seatLen}" stroke="#C98E55" stroke-width="4" opacity="0.85"/>
            <line x1="${pivotX + 24}" y1="${pivotY}" x2="${pivotX + 24}" y2="${pivotY + seatLen}" stroke="#C98E55" stroke-width="4" opacity="0.85"/>
            <rect x="${pivotX - 36}" y="${pivotY + seatLen - 6}" width="72" height="14" rx="7" fill="#FF5CA8" stroke="#3B2840" stroke-width="2.5"/>
          `);
          emit(roomId, "sparkles", pivotX, pivotY + seatLen - 70, { count: 6, stagger: 0.25 });
        },
        onTick: (_e, _raw, elapsed) => {
          const deg = evalPendulumAngle(elapsed, { amp: isBabySwing ? 20 : 40, freq: 3.8, damping: 0.32, rampSec: 0.65 });
          const rad = (deg * Math.PI) / 180;
          const sx = pivotX + Math.sin(rad) * seatLen;
          const sy = pivotY + Math.cos(rad) * seatLen;
          hooks.setDollPos(roomId, dollId, sx, sy, { facing: 1, scale: slot.scale });
          setBob(roomId, dollId, `rotate(${(-deg * 0.65).toFixed(1)})`);
          const rig = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"]`);
          if (rig) rig.setAttribute("transform", `rotate(${(-deg).toFixed(1)} ${pivotX} ${pivotY})`);
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          hooks.setDollPose(roomId, dollId, "happy");
          resetDollVisual(roomId, dollId, slot.exitY);
        }
      }
    ], {
      station,
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId, slot.exitY); }
    });
    return true;
  }

  function playSlide(roomId, dollId) {
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    const p0 = { x: 235, y: 305 };
    const p1 = { x: 355, y: 345 };
    const p2 = { x: 480, y: 490 };
    runTimeline(dollId, roomId, [
      {
        dur: 0.65, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "walk");
          hooks.playTone("climb");
        },
        onTick: (_e, raw) => {
          const y = 470 + (305 - 470) * raw;
          const sway = Math.sin(raw * Math.PI * 8) * 5;
          hooks.setDollPos(roomId, dollId, 215, y, { facing: 1, scale: 0.9 });
          setBob(roomId, dollId, `rotate(${sway.toFixed(1)})`);
        }
      },
      {
        dur: 0.85, ease: "inQuad",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.playTone("slide");
          emit(roomId, "sparkles", 240, 290, { count: 7, stagger: 0.08 });
        },
        onTick: (e) => {
          const pt = evalQuadBezier(p0, p1, p2, e);
          const tilt = 12 + 26 * Math.sin(e * Math.PI);
          hooks.setDollPos(roomId, dollId, pt.x, pt.y, { facing: 1, scale: 0.94 });
          setBob(roomId, dollId, `rotate(${tilt.toFixed(1)})`);
        }
      },
      {
        dur: 0.42, ease: "outBack",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "happy");
          hooks.playSfx("sfx_celebrate_chime");
          emit(roomId, "confetti", 365, 450, { count: 8 });
        },
        onTick: (e, raw) => {
          const hop = -Math.sin(raw * Math.PI) * 30;
          hooks.setDollPos(roomId, dollId, 480 + 26 * e, 490 + 30 * e + hop, { facing: 1, scale: 1 });
          setBob(roomId, dollId, "");
        },
        onEnd: () => resetDollVisual(roomId, dollId, 520)
      }
    ], {
      station: "slide",
      onCancel: () => resetDollVisual(roomId, dollId, 520)
    });
    return true;
  }

  function playSandbox(roomId, dollId) {
    const slot = claimSlot(roomId, "sandbox", dollId);
    const clipId = "sandbox-castle";
    const node = hooks.getDollNode(roomId, dollId);
    if (!slot) return false;
    runTimeline(dollId, roomId, [
      {
        dur: 1.1, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          hooks.setDollPos(roomId, dollId, slot.x, slot.y, { facing: 1, scale: slot.scale });
          if (node) attachHeldProp(node, { id: "sand-bucket", src: "assets/props/sand-bucket.webp", x: 40, y: -62, w: 50, h: 50 });
          emit(roomId, "sand", slot.x + 36, slot.y - 24, { count: 8, stagger: 0.1 });
          hooks.playSfx("sfx_edit_place");
        },
        onTick: (_e, _raw, elapsed) => {
          const bob = Math.sin(elapsed * 14) * 5;
          setBob(roomId, dollId, `translate(0, ${bob.toFixed(1)})`);
        },
        onEnd: () => {
          if (node) detachHeldProp(node);
          hooks.setDollPose(roomId, dollId, "happy");
          hooks.playSfx("sparkle.cue");
          mountLayerClip(roomId, clipId, `
            <g transform="translate(1245, 478)">
              <rect x="-28" y="-34" width="56" height="34" rx="6" fill="#F2C879" stroke="#B67C46" stroke-width="2.5"/>
              <rect x="-32" y="-44" width="14" height="14" rx="3" fill="#F2C879" stroke="#B67C46" stroke-width="2"/>
              <rect x="-7" y="-48" width="14" height="18" rx="3" fill="#F2C879" stroke="#B67C46" stroke-width="2"/>
              <rect x="18" y="-44" width="14" height="14" rx="3" fill="#F2C879" stroke="#B67C46" stroke-width="2"/>
              <line x1="0" y1="-48" x2="0" y2="-66" stroke="#D63882" stroke-width="2.5"/>
              <polygon points="0,-66 16,-60 0,-54" fill="#FF5CA8"/>
            </g>
          `);
          emit(roomId, "sparkles", 1245, 434, { count: 6 });
        }
      },
      {
        dur: 0.7, ease: "outBack",
        onEnd: () => {
          setTimeout(() => removeLayerClip(roomId, clipId), 1500);
          resetDollVisual(roomId, dollId, slot.exitY);
        }
      }
    ], {
      station: "sandbox",
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId, slot.exitY); }
    });
    return true;
  }

  function playSeesaw(roomId, dollId) {
    const pivotX = 680, pivotY = 430, arm = 95;
    const slot = claimSlot(roomId, "seesaw", dollId);
    const dolls = hooks.getRoomDolls(roomId);
    const partner = dolls.find((d) => d.id !== dollId);
    const clipId = "seesaw-plank";
    if (!slot) return false;

    runTimeline(dollId, roomId, [
      {
        dur: 2.6, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "sit");
          if (partner) hooks.setDollPose(roomId, partner.id, "sit");
          mountLayerClip(roomId, clipId, `
            <rect x="${pivotX - arm - 24}" y="${pivotY - 7}" width="${(arm + 24) * 2}" height="14" rx="7" fill="#FFD55E" stroke="#3B2840" stroke-width="3"/>
            <polygon points="${pivotX},${pivotY + 4} ${pivotX - 24},${pivotY + 44} ${pivotX + 24},${pivotY + 44}" fill="#FF5CA8" stroke="#3B2840" stroke-width="3"/>
          `);
          hooks.playSfx("sparkle.cue");
        },
        onTick: (_e, _raw, elapsed) => {
          const deg = Math.sin(elapsed * 4.8) * 16;
          const rad = (deg * Math.PI) / 180;
          const lx = pivotX - Math.cos(rad) * arm;
          const ly = pivotY - Math.sin(rad) * arm;
          hooks.setDollPos(roomId, dollId, lx, ly, { facing: 1, scale: slot.scale });
          if (partner) {
            const rx = pivotX + Math.cos(rad) * arm;
            const ry = pivotY + Math.sin(rad) * arm;
            hooks.setDollPos(roomId, partner.id, rx, ry, { facing: -1, scale: slot.scale });
          }
          const plank = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"] rect`);
          if (plank) plank.setAttribute("transform", `rotate(${deg.toFixed(1)} ${pivotX} ${pivotY})`);
        },
        onEnd: () => {
          removeLayerClip(roomId, clipId);
          resetDollVisual(roomId, dollId, slot.exitY);
          if (partner) resetDollVisual(roomId, partner.id, slot.exitY);
        }
      }
    ], {
      station: "seesaw",
      onCancel: () => {
        removeLayerClip(roomId, clipId);
        resetDollVisual(roomId, dollId, slot.exitY);
        if (partner) resetDollVisual(roomId, partner.id, slot.exitY);
      }
    });
    return true;
  }

  function playBeachBall(roomId, dollId) {
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    const clipId = "beach-ball-flight";
    const startX = item.x + 36, startY = item.y - 45;
    const endX = Math.min(1380, Math.max(120, startX + 240));
    runTimeline(dollId, roomId, [
      {
        dur: 0.95, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "interact");
          hooks.playSfx("ui.tap");
          mountLayerClip(roomId, clipId, `<image href="assets/props/beach-ball.webp" x="-28" y="-28" width="56" height="56"/>`, {
            transform: `translate(${startX}, ${startY})`
          });
        },
        onTick: (_e, raw) => {
          const p = evalQuadBezier({ x: startX, y: startY }, { x: (startX + endX) / 2, y: startY - 190 }, { x: endX, y: 505 }, raw);
          const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"]`);
          if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${(raw * 540).toFixed(0)})`);
        },
        onEnd: () => {
          emit(roomId, "sparkles", endX, 490, { count: 6 });
          removeLayerClip(roomId, clipId);
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: "beach-ball",
      onCancel: () => { removeLayerClip(roomId, clipId); resetDollVisual(roomId, dollId); }
    });
    return true;
  }

  // ---------------------------------------------------------------- Sports Zone Parabolic In-World Animations (P1)
  function playSportInWorld(roomId, dollId, sportId, onScore) {
    const item = hooks.getDollItem(roomId, dollId);
    const node = hooks.getDollNode(roomId, dollId);
    if (!item) return false;
    const ballClip = `sport-ball-${sportId}`;
    const fxClip = `sport-fx-${sportId}`;

    if (sportId === "basketball") {
      const startP = { x: Math.max(360, item.x), y: item.y - 120 };
      const rimP = { x: 310, y: 228 };
      const ctrlP = { x: (startP.x + rimP.x) / 2, y: 45 };
      runTimeline(dollId, roomId, [
        {
          dur: 0.42, ease: "outQuad",
          onStart: () => {
            hooks.setDollPose(roomId, dollId, "interact");
            mountLayerClip(roomId, ballClip, `<image href="assets/props/basketball-prop.webp" x="-26" y="-26" width="52" height="52"/>`, {
              transform: `translate(${startP.x}, ${item.y - 30})`
            });
            hooks.playSfx("drag.drop");
          },
          onTick: (_e, raw) => {
            const dribble = Math.abs(Math.sin(raw * Math.PI * 2)) * 52;
            const jump = raw > 0.6 ? -Math.sin(((raw - 0.6) / 0.4) * Math.PI) * 44 : 0;
            setBob(roomId, dollId, `translate(0, ${jump.toFixed(1)})`);
            const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
            if (g) g.setAttribute("transform", `translate(${startP.x}, ${(item.y - 26 - dribble + jump).toFixed(1)})`);
          }
        },
        {
          dur: 0.72, ease: "linear",
          onStart: () => {
            setBob(roomId, dollId, "");
            hooks.playSfx("sfx_sports_swish");
          },
          onTick: (_e, raw) => {
            const p = evalQuadBezier(startP, ctrlP, rimP, raw);
            const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
            if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${(-raw * 360).toFixed(0)})`);
            if (Math.random() < 0.25) emit(roomId, "sparkles", p.x, p.y, { count: 1 });
          },
          onEnd: () => {
            mountLayerClip(roomId, fxClip, `
              <path d="M282,226 L292,272 L328,272 L338,226 Z" fill="none" stroke="#FFF8F0" stroke-width="4" stroke-dasharray="6 4"/>
            `, { transform: "translate(0,0)" });
            emit(roomId, "confetti", rimP.x, rimP.y + 10, { count: 10 });
            emit(roomId, "coins", rimP.x, rimP.y - 10, { count: 3, stagger: 0.1 });
            hooks.playSfx("sfx_sports_cheer");
            hooks.playSfx("sfx_cash_register");
            hooks.setDollPose(roomId, dollId, "happy");
            if (onScore) onScore();
          }
        },
        {
          dur: 0.55, ease: "outQuad",
          onTick: (_e, raw) => {
            const dropY = rimP.y + (495 - rimP.y) * Math.min(1, raw * 1.4);
            const bounce = raw > 0.7 ? -Math.sin(((raw - 0.7) / 0.3) * Math.PI) * 34 : 0;
            const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
            if (g) g.setAttribute("transform", `translate(${rimP.x}, ${(dropY + bounce).toFixed(1)})`);
            const net = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${fxClip}"]`);
            if (net) {
              const sx = 1 - 0.18 * Math.sin(raw * Math.PI * 3);
              net.setAttribute("transform", `translate(${rimP.x}, ${rimP.y}) scale(${sx.toFixed(2)}, 1) translate(${-rimP.x}, ${-rimP.y})`);
            }
          },
          onEnd: () => {
            removeLayerClip(roomId, ballClip);
            removeLayerClip(roomId, fxClip);
            resetDollVisual(roomId, dollId);
          }
        }
      ], {
        station: "basketball",
        onCancel: () => {
          removeLayerClip(roomId, ballClip);
          removeLayerClip(roomId, fxClip);
          resetDollVisual(roomId, dollId);
        }
      });
      return true;
    }

    if (sportId === "soccer") {
      const startP = { x: item.x, y: item.y - 26 };
      const goalP = { x: 715, y: 330 };
      const ctrlP = { x: (startP.x + goalP.x) / 2 - 40, y: 205 };
      runTimeline(dollId, roomId, [
        {
          dur: 0.34, ease: "outQuad",
          onStart: () => {
            hooks.setDollPose(roomId, dollId, "interact");
            mountLayerClip(roomId, ballClip, `<image href="assets/props/soccer-ball.webp" x="-26" y="-26" width="52" height="52"/>`, {
              transform: `translate(${startP.x}, ${startP.y})`
            });
          },
          onTick: (e) => {
            const rot = -12 + 24 * e;
            setBob(roomId, dollId, `rotate(${rot.toFixed(1)})`);
          }
        },
        {
          dur: 0.65, ease: "outQuad",
          onStart: () => {
            setBob(roomId, dollId, "");
            hooks.playSfx("sfx_sports_kick");
            emit(roomId, "sand", startP.x, startP.y + 10, { count: 6 });
          },
          onTick: (_e, raw) => {
            const p = evalQuadBezier(startP, ctrlP, goalP, raw);
            const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
            if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) rotate(${(raw * 720).toFixed(0)})`);
          },
          onEnd: () => {
            mountLayerClip(roomId, fxClip, `
              <rect x="612" y="254" width="210" height="142" rx="10" fill="none" stroke="#FFF8F0" stroke-width="5" stroke-dasharray="10 8" opacity="0.9"/>
            `);
            emit(roomId, "confetti", goalP.x, goalP.y, { count: 10 });
            emit(roomId, "coins", goalP.x, goalP.y - 20, { count: 3, stagger: 0.1 });
            hooks.playSfx("sfx_sports_cheer");
            hooks.playSfx("sfx_cash_register");
            hooks.setDollPose(roomId, dollId, "happy");
            if (onScore) onScore();
          }
        },
        {
          dur: 0.5, ease: "outBack",
          onTick: (_e, raw) => {
            const net = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${fxClip}"]`);
            if (net) {
              const sx = 1 + 0.08 * Math.sin(raw * Math.PI * 3);
              net.setAttribute("transform", `translate(715, 325) scale(${sx.toFixed(3)}, 1) translate(-715, -325)`);
            }
          },
          onEnd: () => {
            removeLayerClip(roomId, ballClip);
            removeLayerClip(roomId, fxClip);
            resetDollVisual(roomId, dollId);
          }
        }
      ], {
        station: "soccer",
        onCancel: () => {
          removeLayerClip(roomId, ballClip);
          removeLayerClip(roomId, fxClip);
          resetDollVisual(roomId, dollId);
        }
      });
      return true;
    }

    const isSoftball = sportId === "softball";
    const ballColor = isSoftball ? "#E9FF45" : "#FFF8F0";
    const ballR = isSoftball ? 18 : 13;
    const plateP = { x: 1125, y: 405 };
    const pitchStart = { x: 860, y: 390 };
    const hrEnd = { x: 1440, y: 65 };
    runTimeline(dollId, roomId, [
      {
        dur: 0.42, ease: "linear",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "interact");
          if (node) attachHeldProp(node, { id: "baseball-bat", src: "assets/props/baseball-bat.webp", x: 32, y: -115, w: 72, h: 72, rotate: -38 });
          mountLayerClip(roomId, ballClip, `
            <circle cx="0" cy="0" r="${ballR}" fill="${ballColor}" stroke="#D63882" stroke-width="2.5"/>
          `, { transform: `translate(${pitchStart.x}, ${pitchStart.y})` });
        },
        onTick: (_e, raw) => {
          const p = evalQuadBezier(pitchStart, { x: 990, y: 355 }, plateP, raw);
          const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
          if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
        }
      },
      {
        dur: 0.8, ease: "outQuad",
        onStart: () => {
          const hp = node && node.querySelector(".held-prop");
          if (hp) hp.setAttribute("transform", "translate(38, -115) rotate(92)");
          hooks.playSfx("sfx_sports_bat_crack");
          mountLayerClip(roomId, fxClip, `
            <path d="M1070,385 Q1135,340 1185,405" fill="none" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" opacity="0.85"/>
            <text x="1125" y="405" text-anchor="middle" font-size="36">💥</text>
          `);
          emit(roomId, "confetti", plateP.x, plateP.y, { count: 10 });
          emit(roomId, "coins", plateP.x, plateP.y - 30, { count: 3, stagger: 0.1 });
          hooks.playSfx("sfx_sports_cheer");
          hooks.playSfx("sfx_cash_register");
          hooks.setDollPose(roomId, dollId, "happy");
          if (onScore) onScore();
        },
        onTick: (_e, raw) => {
          const p = evalQuadBezier(plateP, { x: 1270, y: 120 }, hrEnd, raw);
          const g = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${ballClip}"]`);
          if (g) g.setAttribute("transform", `translate(${p.x.toFixed(1)}, ${p.y.toFixed(1)}) scale(${(1 - raw * 0.35).toFixed(2)})`);
          if (raw > 0.25) removeLayerClip(roomId, fxClip);
          if (Math.random() < 0.3) emit(roomId, "sparkles", p.x, p.y, { count: 1 });
        },
        onEnd: () => {
          removeLayerClip(roomId, ballClip);
          removeLayerClip(roomId, fxClip);
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: sportId,
      onCancel: () => {
        removeLayerClip(roomId, ballClip);
        removeLayerClip(roomId, fxClip);
        resetDollVisual(roomId, dollId);
      }
    });
    return true;
  }

  // ---------------------------------------------------------------- P2: Teddy / Decor / Pets
  function playTeddyHug(roomId, dollId) {
    const node = hooks.getDollNode(roomId, dollId);
    const item = hooks.getDollItem(roomId, dollId);
    if (!item) return false;
    runTimeline(dollId, roomId, [
      {
        dur: 0.95, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "hug");
          if (node) attachHeldProp(node, { id: "teddy-bear", src: "assets/props/teddy-bear.webp", x: 16, y: -96, w: 54, h: 54 });
          hooks.playTone("squeak");
          emit(roomId, "hearts", item.x, item.y - 125, { count: 5, stagger: 0.12 });
        },
        onTick: (_e, _raw, elapsed) => {
          const sx = 1 + 0.08 * Math.sin(elapsed * 12);
          const sy = 1 - 0.06 * Math.sin(elapsed * 12);
          setBob(roomId, dollId, `scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`);
        },
        onEnd: () => resetDollVisual(roomId, dollId)
      }
    ], { station: "teddy-bear", onCancel: () => resetDollVisual(roomId, dollId) });
    return true;
  }

  function playPetInteraction(roomId, dollId, petId) {
    const pet = hooks.getDollItem(roomId, petId);
    if (!pet) return false;
    runTimeline(petId, roomId, [
      {
        dur: 1.0, ease: "inOutSine",
        onStart: () => {
          hooks.setDollPose(roomId, dollId, "interact");
          hooks.setDollPose(roomId, petId, "happy");
          hooks.playSfx("sfx_baby_giggle_chime");
          emit(roomId, "hearts", pet.x, pet.y - 75, { count: 5, stagger: 0.12 });
        },
        onTick: (_e, _raw, elapsed) => {
          const rot = Math.sin(elapsed * 15) * 13;
          setBob(roomId, petId, `rotate(${rot.toFixed(1)})`);
        },
        onEnd: () => {
          resetDollVisual(roomId, petId);
          resetDollVisual(roomId, dollId);
        }
      }
    ], {
      station: "pet",
      onCancel: () => { resetDollVisual(roomId, petId); resetDollVisual(roomId, dollId); }
    });
    return true;
  }

  function playDecorMicroBeat(roomId, dollId, decorId, decorItem) {
    const x = decorItem ? decorItem.x : 600;
    const y = decorItem ? decorItem.y : 500;
    if (decorId === "plush-bear") return playTeddyHug(roomId, dollId);
    if (decorId === "lounger-pink") {
      runTimeline(dollId, roomId, [
        {
          dur: 0.3, ease: "outQuad",
          onStart: () => {
            hooks.setDollPose(roomId, dollId, "sit");
            hooks.setDollPos(roomId, dollId, x, y - 12, { facing: 1, scale: 0.95 });
            setBob(roomId, dollId, "rotate(-12)");
            emit(roomId, "sparkles", x, y - 90, { count: 5 });
          }
        }
      ], {
        hold: true,
        station: decorId,
        onHoldTick: (t) => setBob(roomId, dollId, `rotate(-12) translate(0, ${(Math.sin(t * 2.4) * 2).toFixed(2)})`),
        onCancel: () => resetDollVisual(roomId, dollId, y + 20)
      });
      return true;
    }
    if (decorId === "lamp-star" || decorId === "fairy-lights") {
      const clipId = `glow-${decorId}`;
      const existing = document.querySelector(`[data-room-id="${roomId}"] [data-clip-id="${clipId}"]`);
      if (existing) {
        removeLayerClip(roomId, clipId);
      } else {
        mountLayerClip(roomId, clipId, `<circle cx="${x}" cy="${y - 60}" r="74" fill="#FFD55E" opacity="0.28"/>`);
        emit(roomId, "sparkles", x, y - 60, { count: 6 });
      }
      hooks.playSfx("ui.tap");
      return true;
    }
    if (decorId === "tea-table") {
      hooks.setDollPose(roomId, dollId, "sit");
      emit(roomId, "steam", x, y - 60, { count: 4 });
      hooks.playSfx("sparkle.cue");
      runTimeline(dollId, roomId, [{ dur: 1.0, onEnd: () => resetDollVisual(roomId, dollId) }], {
        station: decorId, onCancel: () => resetDollVisual(roomId, dollId)
      });
      return true;
    }
    if (decorId === "plant-pot") {
      emit(roomId, "petals", x, y - 70, { count: 5 });
      hooks.playSfx("sfx_edit_paint_swish");
      return true;
    }
    if (decorId === "baby-stroller") {
      emit(roomId, "hearts", x, y - 70, { count: 5 });
      hooks.playSfx("sfx_baby_giggle_chime");
      return true;
    }
    return false;
  }

  return {
    activeBeats,
    particles,
    cancelBeat,
    cancelAllBeats,
    runTimeline,
    emit,
    playSofaSit,
    playDanceSpot,
    playBedSleep,
    playVanityAdmire,
    playNurseryCrib,
    playBabyCare,
    playStorkDelivery,
    playKeurigBrew,
    playCoffeeProp,
    playCafeDateTable,
    playFlowerAction,
    playArtBrush,
    playWinterSnow,
    playFireplace,
    playSantaArrival,
    playGiftOpen,
    playDoctorCheckup,
    playSwing,
    playSlide,
    playSandbox,
    playSeesaw,
    playBeachBall,
    playSportInWorld,
    playTeddyHug,
    playPetInteraction,
    playDecorMicroBeat
  };
}
