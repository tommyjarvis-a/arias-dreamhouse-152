// Audio manager: dual m4a/mp3 manifest loader, first-gesture unlock, visibility suspend/resume,
// crossfade between room BGM loops, and Web Audio micro-SFX fallback while files are pending.

const FALLBACK = {
  "ui.tap": { freq: 660, dur: 0.08, type: "sine", gain: 0.08 },
  "drag.pickup": { freq: 520, dur: 0.12, type: "triangle", gain: 0.09, slide: 180 },
  "drag.drop": { freq: 340, dur: 0.14, type: "sine", gain: 0.1, slide: -80 },
  "paint.apply": { freq: 740, dur: 0.16, type: "sine", gain: 0.07, slide: 220 },
  "room.reset": { freq: 880, dur: 0.28, type: "triangle", gain: 0.08, slide: 320 },
  "sparkle.cue": { freq: 1180, dur: 0.18, type: "sine", gain: 0.06, slide: 400 },
  "bake.ding": { freq: 1320, dur: 0.45, type: "sine", gain: 0.12 },
  "pool.splash": { freq: 220, dur: 0.32, type: "sawtooth", gain: 0.05, slide: -120 },
  "salon.snip": { freq: 980, dur: 0.09, type: "square", gain: 0.04 },
  "photo.shutter": { freq: 180, dur: 0.07, type: "square", gain: 0.06 }
};

export const AAC_MIME = 'audio/mp4; codecs="mp4a.40.2"';
const MAX_SFX_VOICES = 12;

/** True when the browser reports AAC-in-MP4 playback support (Safari/iOS yes; some Chromium builds no). */
export function supportsM4a(probeFactory) {
  try {
    let probe = null;
    if (typeof probeFactory === "function") probe = probeFactory();
    else if (typeof document !== "undefined" && document.createElement) probe = document.createElement("audio");
    if (!probe || typeof probe.canPlayType !== "function") return false;
    const a = probe.canPlayType(AAC_MIME);
    if (a === "probably" || a === "maybe") return true;
    const b = probe.canPlayType("audio/aac");
    return b === "probably" || b === "maybe";
  } catch {
    return false;
  }
}

/**
 * Choose the file for a manifest entry. Returns null unless status is "ready"
 * (pending/placeholder entries are never requested). Prefers .m4a when AAC is supported.
 */
export function selectAudioSrc(entry, preferM4a) {
  if (!entry || typeof entry !== "object") return null;
  const status = entry.status === undefined ? "ready" : entry.status;
  if (status !== "ready") return null;
  const m4a = typeof entry.m4a === "string" && entry.m4a ? entry.m4a : null;
  const mp3 = typeof entry.mp3 === "string" && entry.mp3 ? entry.mp3 : null;
  if (preferM4a && m4a) return m4a;
  if (mp3) return mp3;
  return m4a;
}

/** Ordered candidate list (preferred first, alternate second) for decode/network fallback. */
export function audioCandidates(entry, preferM4a) {
  const first = selectAudioSrc(entry, preferM4a);
  if (!first) return [];
  const out = [first];
  for (const alt of [entry.mp3, entry.m4a]) {
    if (typeof alt === "string" && alt && !out.includes(alt)) out.push(alt);
  }
  return out;
}

export class AudioManager {
  constructor(options = {}) {
    this.ctx = null;
    this.manifest = null;
    this.manifestLoaded = false;
    this.buffers = new Map();
    this.unlocked = false;
    this.muted = false;
    this.bgm = null;
    this.bgmGain = null;
    this.bgmKey = null;
    this.activeBgm = null; // room id or key of the audible BGM (null while pending/silent)
    this.master = null;
    this.sfxVoices = 0;
    this.stems = new Map();
    this._unlockBound = false;
    this._preferM4a = null;
    this._bgmToken = 0;
    this._persistMute = typeof options.persistMute === "function" ? options.persistMute : null;
    this._probeFactory = options.probeFactory || null;
  }

  async loadManifest(url = "assets/audio/manifest.json") {
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) { this.manifestLoaded = false; return null; }
      const json = await res.json();
      if (!json || typeof json !== "object") { this.manifestLoaded = false; return null; }
      this.manifest = json;
      this.manifestLoaded = true;
      return this.manifest;
    } catch {
      this.manifestLoaded = false;
      return null;
    }
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch {
      this.ctx = null;
      return null;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
    try {
      this.ctx.addEventListener?.("statechange", () => {
        if (this.ctx && this.ctx.state !== "running" && this.ctx.state !== "closed") {
          // iOS can move to "interrupted" after a call/Siri; next gesture re-unlocks.
          if (this.ctx.state === "interrupted") this.unlocked = false;
        }
      });
    } catch { /* ignore */ }
    return this.ctx;
  }

  bindUnlock(target = globalThis) {
    if (this._unlockBound) return;
    this._unlockBound = true;
    const unlock = () => { this.unlock(); };
    try {
      target.addEventListener("pointerdown", unlock, { passive: true, capture: true });
      target.addEventListener("touchend", unlock, { passive: true, capture: true });
      target.addEventListener("mousedown", unlock, { passive: true, capture: true });
      target.addEventListener("keydown", unlock, { passive: true, capture: true });
    } catch { /* non-DOM target */ }
    const doc = globalThis.document;
    if (doc && doc.addEventListener) {
      doc.addEventListener("visibilitychange", () => {
        if (doc.hidden) this.suspendForBackground();
        else this.resumeFromBackground();
      });
    }
    if (target && target.addEventListener) {
      target.addEventListener("pagehide", () => this.suspendForBackground());
      target.addEventListener("pageshow", () => this.resumeFromBackground());
    }
  }

  suspendForBackground() {
    if (!this.ctx) return;
    try {
      const p = this.ctx.suspend();
      if (p && p.catch) p.catch(() => {});
    } catch { /* ignore */ }
  }

  resumeFromBackground() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    try {
      if (this.ctx.state !== "running") {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    } catch { /* ignore */ }
  }

  async unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      // iOS needs a sound to start inside the gesture.
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.master);
      src.start(0);
      if (ctx.state !== "running") {
        try { await ctx.resume(); } catch { /* ignore */ }
      }
      this.unlocked = ctx.state === "running";
    } catch {
      this.unlocked = false;
    }
    return this.unlocked;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      try { this.master.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime); }
      catch { this.master.gain.value = this.muted ? 0 : 1; }
    }
    if (!this.muted && this.ctx && this.ctx.state !== "running" && this.unlocked) {
      try { this.ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
    if (this._persistMute) {
      try { this._persistMute(this.muted); } catch { /* storage unavailable */ }
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  /** Optional: persist mute through src/storage.js (main.js already persists house.muted itself). */
  setMutePersistence(fn) {
    this._persistMute = typeof fn === "function" ? fn : null;
  }

  prefersM4a() {
    if (this._preferM4a === null) this._preferM4a = supportsM4a(this._probeFactory);
    return this._preferM4a;
  }

  pickSrc(entry) {
    return selectAudioSrc(entry, this.prefersM4a());
  }

  findEntry(key, groups = ["events", "music", "stems"]) {
    if (!this.manifest || typeof key !== "string") return null;
    for (const g of groups) {
      const group = this.manifest[g];
      if (group && typeof group === "object" && group[key]) return { group: g, entry: group[key] };
    }
    return null;
  }

  async decodeFrom(candidates) {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    for (const src of candidates) {
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const buf = await new Promise((resolve) => {
          // callback form works on older iOS Safari that lacks the promise form
          let settled = false;
          const done = (b) => { if (!settled) { settled = true; resolve(b || null); } };
          try {
            const p = ctx.decodeAudioData(arr, done, () => done(null));
            if (p && typeof p.then === "function") p.then(done, () => done(null));
          } catch { done(null); }
        });
        if (buf) return buf;
      } catch {
        // try the alternate format
      }
    }
    return null;
  }

  async bufferFor(key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    const found = this.findEntry(key, ["events"]);
    const candidates = audioCandidates(found && found.entry, this.prefersM4a());
    if (!candidates.length) return null;
    const buf = await this.decodeFrom(candidates);
    if (buf) this.buffers.set(key, buf);
    return buf;
  }

  play(key) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running" && this.unlocked) {
      try { ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
    this.bufferFor(key).then((buf) => {
      if (this.muted) return;
      if (buf) this.playBuffer(buf);
      else this.synth(key);
    }).catch(() => { try { this.synth(key); } catch { /* ignore */ } });
  }

  /** Alias used by the module contract; overlapping SFX voices are allowed. */
  playSfx(cueId) {
    return this.play(cueId);
  }

  playBuffer(buf) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    if (this.sfxVoices >= MAX_SFX_VOICES) return; // rapid kid tapping: drop extras instead of clipping
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.master);
    this.sfxVoices++;
    src.onended = () => { this.sfxVoices = Math.max(0, this.sfxVoices - 1); };
    src.start();
  }

  synth(key) {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const spec = FALLBACK[key] || FALLBACK["ui.tap"];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq, now);
    if (spec.slide) osc.frequency.linearRampToValueAtTime(Math.max(60, spec.freq + spec.slide), now + spec.dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(spec.gain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + spec.dur + 0.02);
    if (key === "bake.ding" || key === "sparkle.cue" || key === "room.reset") {
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(spec.freq * 1.5, now + 0.05);
      g2.gain.setValueAtTime(0.0001, now + 0.05);
      g2.gain.exponentialRampToValueAtTime(spec.gain * 0.7, now + 0.08);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur + 0.08);
      osc2.connect(g2);
      g2.connect(this.master);
      osc2.start(now + 0.05);
      osc2.stop(now + spec.dur + 0.1);
    }
  }

  fadeOutNode(node, gainNode, seconds) {
    if (!node || !gainNode || !this.ctx) return;
    const t = this.ctx.currentTime;
    try {
      gainNode.gain.cancelScheduledValues(t);
      gainNode.gain.setValueAtTime(gainNode.gain.value, t);
      gainNode.gain.linearRampToValueAtTime(0.0001, t + seconds);
      node.stop(t + seconds + 0.05);
    } catch { /* already stopped */ }
  }

  async crossfadeTo(key, seconds = 0.8) {
    if (this.bgmKey === key) return;
    this.bgmKey = key;
    const token = ++this._bgmToken;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const fade = Math.max(0, Number(seconds) || 0);
    const found = this.findEntry(key, ["music"]);
    const candidates = audioCandidates(found && found.entry, this.prefersM4a());
    const old = this.bgm;
    const oldGain = this.bgmGain;
    this.fadeOutNode(old, oldGain, fade);
    this.bgm = null;
    this.bgmGain = null;
    this.activeBgm = null;
    if (!candidates.length) return; // pending music: stay silent rather than drone a fallback loop
    const buf = await this.decodeFrom(candidates);
    if (!buf || token !== this._bgmToken || this.bgmKey !== key) return;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buf;
      src.loop = !found.entry || found.entry.loop !== false;
      const t = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.35, t + fade);
      src.connect(g);
      g.connect(this.master);
      src.start();
      this.bgm = src;
      this.bgmGain = g;
      this.activeBgm = key;
    } catch {
      // undecodable music is non-fatal
    }
  }

  /** Room BGM crossfade. Accepts a room id ("kitchen-bakery") or a music key ("bgm.kitchen-bakery"). */
  setRoomBgm(roomId, fadeMs = 800) {
    if (typeof roomId !== "string" || !roomId) return Promise.resolve();
    const key = roomId.startsWith("bgm.") ? roomId : "bgm." + roomId;
    const ms = Number.isFinite(fadeMs) ? Math.max(0, fadeMs) : 800;
    return this.crossfadeTo(key, ms / 1000).catch(() => {});
  }

  stopBgm(fadeMs = 400) {
    this._bgmToken++;
    this.fadeOutNode(this.bgm, this.bgmGain, Math.max(0, fadeMs) / 1000);
    this.bgm = null;
    this.bgmGain = null;
    this.bgmKey = null;
    this.activeBgm = null;
  }

  // ---- Music mixer stems (lightweight; Game Sound stems L1-L4 / design mixer lanes) ----
  // Starts a looping stem. Pending stems resolve false without any network request.
  async startStem(stemKey, gain = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const found = this.findEntry(stemKey, ["stems"]);
    const candidates = audioCandidates(found && found.entry, this.prefersM4a());
    if (!candidates.length) return false;
    if (this.stems.has(stemKey)) { this.setStemGain(stemKey, gain); return true; }
    const buf = await this.decodeFrom(candidates);
    if (!buf || this.stems.has(stemKey)) return !!buf;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buf;
      src.loop = !found.entry || found.entry.loop !== false;
      g.gain.value = Math.max(0, Math.min(1, gain));
      src.connect(g);
      g.connect(this.master);
      // Align to the loop grid so stems stay in sync.
      const dur = buf.duration || 1;
      const offset = ctx.currentTime % dur;
      src.start(0, offset);
      this.stems.set(stemKey, { src, gain: g });
      return true;
    } catch {
      return false;
    }
  }

  setStemGain(stemKey, gain, rampMs = 120) {
    const s = this.stems.get(stemKey);
    if (!s || !this.ctx) return false;
    const v = Math.max(0, Math.min(1, Number(gain) || 0));
    try {
      const t = this.ctx.currentTime;
      s.gain.gain.cancelScheduledValues(t);
      s.gain.gain.setValueAtTime(s.gain.gain.value, t);
      s.gain.gain.linearRampToValueAtTime(v, t + Math.max(0, rampMs) / 1000);
    } catch {
      s.gain.gain.value = v;
    }
    return true;
  }

  stopStem(stemKey, fadeMs = 200) {
    const s = this.stems.get(stemKey);
    if (!s) return false;
    this.stems.delete(stemKey);
    this.fadeOutNode(s.src, s.gain, Math.max(0, fadeMs) / 1000);
    return true;
  }

  stopAllStems(fadeMs = 200) {
    for (const key of [...this.stems.keys()]) this.stopStem(key, fadeMs);
  }

  getAudioState() {
    return {
      unlocked: !!this.unlocked,
      muted: !!this.muted,
      activeBgm: this.activeBgm,
      manifestLoaded: !!this.manifestLoaded,
      contextState: this.ctx ? this.ctx.state : "none",
      format: this.prefersM4a() ? "m4a" : "mp3",
      bgmKey: this.bgmKey,
      activeStems: [...this.stems.keys()]
    };
  }
}
