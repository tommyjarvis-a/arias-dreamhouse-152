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
    this.limiter = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.sfxVoices = 0;
    this._lastTake = new Map();
    this._groupVoices = new Map();
    this._themeRoom = null;
    this._santaVisit = false;
    this._loopKey = null;
    this._loopToken = 0;
    this._musicTarget = null;
    this._themeStarted = false;
    this._themeStartAt = 0;
    this._themeStarting = null;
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
      if (this._themeRoom && this.unlocked) this.applyRoomMusic(this._themeRoom).catch(() => {});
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
      this.ctx = new AC({ sampleRate: 48000 });
    } catch {
      try { this.ctx = new AC(); }
      catch { this.ctx = null; return null; }
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.musicBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.75;
    this.sfxBus.gain.value = 0.9;
    this.musicBus.connect(this.master);
    this.sfxBus.connect(this.master);
    // Master safety limiter from AUDIO_SPEC.md: threshold -2 dB, knee 6, ratio 12.
    if (typeof this.ctx.createDynamicsCompressor === "function") {
      this.limiter = this.ctx.createDynamicsCompressor();
      try {
        this.limiter.threshold.value = -2;
        this.limiter.knee.value = 6;
        this.limiter.ratio.value = 12;
        this.limiter.attack.value = 0.002;
        this.limiter.release.value = 0.08;
      } catch { /* older implementations */ }
      this.master.connect(this.limiter);
      this.limiter.connect(this.ctx.destination);
    } else {
      this.master.connect(this.ctx.destination);
    }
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
    if (this.unlocked && this._themeRoom) this.applyRoomMusic(this._themeRoom).catch(() => {});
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

  takeList(entry) {
    if (!entry || !Array.isArray(entry.takes) || !entry.takes.length) return entry ? [entry] : [];
    return entry.takes.filter((t) => t && typeof t === "object");
  }

  /** No-immediate-repeat take picker. Returns the chosen take index. */
  pickTakeIndex(groupId, count) {
    if (count <= 1) return 0;
    const last = this._lastTake.has(groupId) ? this._lastTake.get(groupId) : -1;
    let idx = Math.floor(Math.random() * count);
    if (idx === last) idx = (idx + 1 + Math.floor(Math.random() * (count - 1))) % count;
    this._lastTake.set(groupId, idx);
    return idx;
  }

  async bufferForTake(cacheKey, takeEntry) {
    if (this.buffers.has(cacheKey)) return this.buffers.get(cacheKey);
    const candidates = audioCandidates(takeEntry, this.prefersM4a());
    if (!candidates.length) return null;
    const buf = await this.decodeFrom(candidates);
    if (buf) this.buffers.set(cacheKey, buf);
    return buf;
  }

  play(key) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state !== "running" && this.unlocked) {
      try { ctx.resume().catch(() => {}); } catch { /* ignore */ }
    }
    const found = this.findEntry(key, ["events"]);
    const entry = found && found.entry;
    const status = entry && entry.status !== undefined ? entry.status : (entry ? "ready" : "pending");
    if (!entry || status !== "ready") {
      try { this.synth(key); } catch { /* ignore */ }
      return;
    }
    const takes = this.takeList(entry);
    const groupId = entry.group || key;
    const idx = this.pickTakeIndex(groupId, takes.length);
    const take = takes[idx] || entry;
    const cacheKey = (take.m4a || take.mp3 || key) + "|" + idx;
    this.bufferForTake(cacheKey, { ...take, status: "ready" }).then((buf) => {
      if (this.muted) return;
      if (buf) this.playBuffer(buf, entry, groupId);
      else this.synth(key);
    }).catch(() => { try { this.synth(key); } catch { /* ignore */ } });
  }

  /** Alias used by the module contract; overlapping SFX voices are allowed. */
  playSfx(cueId) {
    return this.play(cueId);
  }

  playBuffer(buf, entry = null, groupId = "sfx") {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    if (this.sfxVoices >= MAX_SFX_VOICES) return; // rapid kid tapping: drop extras instead of clipping
    const maxVoices = entry && Number.isFinite(entry.maxVoices) ? entry.maxVoices : MAX_SFX_VOICES;
    const groupCount = this._groupVoices.get(groupId) || 0;
    if (groupCount >= maxVoices) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const rate = 0.975 + Math.random() * 0.05; // ±2.5%
    try { src.playbackRate.value = rate; } catch { /* ignore */ }
    const g = ctx.createGain();
    const base = entry && Number.isFinite(entry.defaultGain) ? entry.defaultGain : 1;
    const db = -1 + Math.random() * 2; // ±1 dB
    g.gain.value = base * Math.pow(10, db / 20);
    src.connect(g);
    g.connect(this.sfxBus || this.master);
    this.sfxVoices++;
    this._groupVoices.set(groupId, groupCount + 1);
    src.onended = () => {
      this.sfxVoices = Math.max(0, this.sfxVoices - 1);
      this._groupVoices.set(groupId, Math.max(0, (this._groupVoices.get(groupId) || 1) - 1));
    };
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
    gain.connect(this.sfxBus || this.master);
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
      g2.connect(this.sfxBus || this.master);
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
    const room = roomId.startsWith("bgm.") ? roomId.slice(4) : roomId;
    const map = this.manifest && this.manifest.roomMusicMap;
    const theme = this.manifest && this.manifest.mainTheme;
    if ((map && map[room]) || (theme && theme.roomStemPresets && theme.roomStemPresets[room])) {
      this._themeRoom = room;
      this._musicFadeMs = Number.isFinite(fadeMs) ? Math.max(0, fadeMs) : 800;
      return this.applyRoomMusic(room).catch(() => {});
    }
    const key = roomId.startsWith("bgm.") ? roomId : "bgm." + roomId;
    const ms = Number.isFinite(fadeMs) ? Math.max(0, fadeMs) : 800;
    return this.crossfadeTo(key, ms / 1000).catch(() => {});
  }

  /** Santa seasonal event swaps winter_room to mus_santa_festive while the visit is active. */
  setSantaVisit(active) {
    this._santaVisit = !!active;
    if (this._themeRoom === "winter_room") return this.applyRoomMusic("winter_room").catch(() => {});
    return Promise.resolve();
  }

  desiredTrack(roomId) {
    if (roomId === "winter_room" && this._santaVisit) {
      return (this.manifest && this.manifest.santaMusic) || "mus_santa_festive";
    }
    const map = this.manifest && this.manifest.roomMusicMap;
    if (map && map[roomId]) return map[roomId];
    return "dreamhouse_main";
  }

  fadeStemBed(gain, fadeMs) {
    for (const key of this.themeStemKeys()) {
      if (this.stems.has(key)) this.setStemGain(key, gain, fadeMs);
    }
  }

  async applyRoomMusic(roomId) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    this._themeRoom = roomId;
    if (!this.unlocked && ctx.state !== "running") return false;
    const track = this.desiredTrack(roomId);
    const fadeMs = Number.isFinite(this._musicFadeMs) ? this._musicFadeMs : 800;
    if (track === "dreamhouse_main") {
      this.fadeOutLoop(fadeMs);
      const ok = await this.applyRoomStems(roomId);
      this._musicTarget = "dreamhouse_main";
      return ok;
    }
    // Per-room single-file loop: duck the stem bed, crossfade the loop.
    this.fadeStemBed(0, fadeMs);
    return this.crossfadeLoop(track, fadeMs);
  }

  fadeOutLoop(fadeMs) {
    if (!this.bgm) {
      this._loopKey = null;
      return;
    }
    this._loopToken++;
    this.fadeOutNode(this.bgm, this.bgmGain, Math.max(0, fadeMs) / 1000);
    this.bgm = null;
    this.bgmGain = null;
    this._loopKey = null;
  }

  async crossfadeLoop(track, fadeMs) {
    if (this._loopKey === track && this.bgm) {
      this.activeBgm = track;
      this.bgmKey = track;
      this._musicTarget = track;
      return true;
    }
    const found = this.findEntry(track, ["music"]);
    const candidates = audioCandidates(found && found.entry, this.prefersM4a());
    if (!candidates.length) return false;
    const token = ++this._loopToken;
    const old = this.bgm;
    const oldGain = this.bgmGain;
    this.fadeOutNode(old, oldGain, Math.max(0, fadeMs) / 1000);
    this.bgm = null;
    this.bgmGain = null;
    const buf = await this.decodeFrom(candidates);
    if (!buf || token !== this._loopToken) return false;
    const ctx = this.ctx;
    if (!ctx) return false;
    try {
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      const loopStart = Number(found.entry && found.entry.loopStart);
      const loopEnd = Number(found.entry && found.entry.loopEnd);
      if (Number.isFinite(loopStart)) src.loopStart = loopStart;
      if (Number.isFinite(loopEnd)) src.loopEnd = Math.min(loopEnd, buf.duration || loopEnd);
      const t = ctx.currentTime;
      const fade = Math.max(0.02, fadeMs / 1000);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(1, t + fade);
      src.connect(g);
      g.connect(this.musicBus || this.master);
      src.start(t, Number.isFinite(loopStart) ? loopStart : 0);
      this.bgm = src;
      this.bgmGain = g;
      this._loopKey = track;
      this._musicTarget = track;
      this.activeBgm = track;
      this.bgmKey = track;
      return true;
    } catch {
      return false;
    }
  }

  themeStemKeys() {
    const theme = this.manifest && this.manifest.mainTheme;
    return theme && Array.isArray(theme.stems) ? theme.stems : [];
  }

  async applyRoomStems(roomId) {
    const theme = this.manifest && this.manifest.mainTheme;
    if (!theme || !theme.roomStemPresets) return false;
    const preset = new Set(theme.roomStemPresets[roomId] || []);
    const keys = this.themeStemKeys();
    if (!keys.length) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    // Don't start audible stems until the first gesture unlocks audio.
    if (!this.unlocked && ctx.state !== "running") {
      this._themeRoom = roomId;
      return false;
    }
    if (this._themeStarting) await this._themeStarting;
    if (!this._themeStarted) {
      this._themeStarting = this.startThemeTogether(keys);
      try { await this._themeStarting; } finally { this._themeStarting = null; }
    }
    const fadeMs = Number(theme.stemFadeMs) || 80;
    for (const key of keys) {
      if (!this.stems.has(key)) continue;
      this.setStemGain(key, preset.has(key) ? 1 : 0, fadeMs);
    }
    this.activeBgm = this._themeStarted ? "dreamhouse_main" : null;
    this.bgmKey = this.activeBgm;
    return this._themeStarted;
  }

  async startThemeTogether(keys) {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const decoded = [];
    for (const key of keys) {
      const found = this.findEntry(key, ["stems"]);
      const candidates = audioCandidates(found && found.entry, this.prefersM4a());
      if (!candidates.length) continue;
      const buf = await this.decodeFrom(candidates);
      if (buf) decoded.push({ key, buf, entry: found.entry });
    }
    if (!decoded.length) return false;
    const when = ctx.currentTime + 0.05;
    this._themeStartAt = when;
    for (const item of decoded) {
      if (this.stems.has(item.key)) continue;
      try {
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        src.buffer = item.buf;
        src.loop = true;
        const loopStart = Number(item.entry.loopStart);
        const loopEnd = Number(item.entry.loopEnd);
        if (Number.isFinite(loopStart)) src.loopStart = loopStart;
        if (Number.isFinite(loopEnd)) src.loopEnd = Math.min(loopEnd, item.buf.duration || loopEnd);
        g.gain.value = 0.0001;
        src.connect(g);
        g.connect(this.musicBus || this.master);
        src.start(when);
        this.stems.set(item.key, { src, gain: g });
      } catch { /* non-fatal */ }
    }
    this._themeStarted = [...this.stems.keys()].some((k) => k.startsWith("dreamhouse."));
    return this._themeStarted;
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
      const loopStart = Number(found.entry && found.entry.loopStart);
      const loopEnd = Number(found.entry && found.entry.loopEnd);
      if (Number.isFinite(loopStart)) src.loopStart = loopStart;
      if (Number.isFinite(loopEnd)) src.loopEnd = Math.min(loopEnd, buf.duration || loopEnd);
      g.gain.value = Math.max(0, Math.min(1, gain));
      src.connect(g);
      g.connect(this.musicBus || this.master);
      // Align to the shared theme clock so stems stay in sync.
      if (this._themeStartAt && ctx.currentTime > this._themeStartAt) {
        const loopLen = (Number.isFinite(loopEnd) && Number.isFinite(loopStart)) ? (loopEnd - loopStart) : (buf.duration || 1);
        const elapsed = ctx.currentTime - this._themeStartAt;
        const offset = (Number.isFinite(loopStart) ? loopStart : 0) + (elapsed % loopLen);
        src.start(0, offset);
      } else {
        src.start(ctx.currentTime + 0.05);
      }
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
      activeStems: [...this.stems.keys()],
      themeRoom: this._themeRoom,
      musicTrack: this._musicTarget || this.activeBgm,
      loopKey: this._loopKey,
      santaVisit: !!this._santaVisit,
      limiter: this.limiter ? "DynamicsCompressorNode" : null
    };
  }
}
