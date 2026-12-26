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

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.manifest = null;
    this.buffers = new Map();
    this.unlocked = false;
    this.muted = false;
    this.bgm = null;
    this.bgmGain = null;
    this.bgmKey = null;
    this.master = null;
    this._unlockBound = false;
  }

  async loadManifest(url = "assets/audio/manifest.json") {
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) return null;
      this.manifest = await res.json();
      return this.manifest;
    } catch {
      return null;
    }
  }

  ensureContext() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 1;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  bindUnlock(target = globalThis) {
    if (this._unlockBound) return;
    this._unlockBound = true;
    const unlock = () => { this.unlock(); };
    target.addEventListener("pointerdown", unlock, { passive: true });
    target.addEventListener("touchend", unlock, { passive: true });
    target.addEventListener("keydown", unlock, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else if (this.unlocked && !this.muted) this.ctx.resume().catch(() => {});
    });
  }

  async unlock() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      if (ctx.state === "suspended") await ctx.resume();
      // iOS needs a sound to start inside the gesture.
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.master);
      src.start(0);
      this.unlocked = ctx.state === "running";
    } catch {
      this.unlocked = false;
    }
    return this.unlocked;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 1;
    if (!this.muted && this.ctx && this.ctx.state === "suspended" && this.unlocked) {
      this.ctx.resume().catch(() => {});
    }
  }

  pickSrc(entry) {
    if (!entry || entry.status !== "ready") return null;
    const probe = document.createElement("audio");
    const canM4a = probe.canPlayType("audio/mp4; codecs=\"mp4a.40.2\"") || probe.canPlayType("audio/aac");
    if (canM4a && entry.m4a) return entry.m4a;
    if (entry.mp3) return entry.mp3;
    return entry.m4a || null;
  }

  async bufferFor(key) {
    if (this.buffers.has(key)) return this.buffers.get(key);
    const entry = this.manifest && this.manifest.events && this.manifest.events[key];
    const src = this.pickSrc(entry);
    if (!src) return null;
    try {
      const res = await fetch(src);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const ctx = this.ensureContext();
      const buf = await ctx.decodeAudioData(arr);
      this.buffers.set(key, buf);
      return buf;
    } catch {
      return null;
    }
  }

  play(key) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    this.bufferFor(key).then((buf) => {
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.master);
        src.start();
      } else {
        this.synth(key);
      }
    }).catch(() => this.synth(key));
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

  async crossfadeTo(key, seconds = 0.8) {
    if (this.bgmKey === key) return;
    this.bgmKey = key;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const entry = this.manifest && this.manifest.music && this.manifest.music[key];
    const srcUrl = this.pickSrc(entry);
    const old = this.bgm;
    const oldGain = this.bgmGain;
    if (old && oldGain) {
      const t = ctx.currentTime;
      oldGain.gain.cancelScheduledValues(t);
      oldGain.gain.setValueAtTime(oldGain.gain.value, t);
      oldGain.gain.linearRampToValueAtTime(0.0001, t + seconds);
      try { old.stop(t + seconds + 0.05); } catch {}
    }
    this.bgm = null;
    this.bgmGain = null;
    if (!srcUrl) return; // pending music: stay silent rather than drone a fallback loop
    try {
      const res = await fetch(srcUrl);
      if (!res.ok) return;
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      if (this.bgmKey !== key) return;
      const src = ctx.createBufferSource();
      const g = ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      g.gain.value = 0.0001;
      src.connect(g);
      g.connect(this.master);
      src.start();
      const t = ctx.currentTime;
      g.gain.linearRampToValueAtTime(0.35, t + seconds);
      this.bgm = src;
      this.bgmGain = g;
    } catch {
      // missing or undecodable music is non-fatal
    }
  }
}
