// Every sound in the station, synthesised here: gun layers, metal, blasts, the storm, the drones' hum
// and a low score. They are rendered to samples while the title shows; until a sample is ready (and
// where none can be loaded) a plain synth effect of the same name stands in.

import type { AudioEngine, SfxSpec } from "@blackiron-studio/engine/audio";
import type { Vec3 } from "@blackiron-studio/engine/three";

const RATE = 24000;
type Handle = ReturnType<AudioEngine["play"]>;
const TAU = Math.PI * 2;

/** A small mono canvas to mix layers on. */
class Tape {
  readonly d: Float32Array;
  private seed = 1;
  constructor(seconds: number, seed = 1) {
    this.d = new Float32Array(Math.round(seconds * RATE));
    this.seed = seed;
  }
  private rnd(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2147483648 - 1;
  }
  /** Filtered noise: band between `lo` and `hi` Hz (swept to `hiEnd`), decaying over `decay` seconds. */
  noise(at: number, gain: number, decay: number, hi: number, lo = 0, hiEnd = hi, attack = 0.0008): this {
    const from = Math.floor(at * RATE),
      n = Math.min(this.d.length - from, Math.ceil(decay * 5.5 * RATE));
    const kb = 1 - Math.exp((-TAU * lo) / RATE),
      fade = Math.exp(-1 / (RATE * decay));
    let a = 0,
      a2 = 0,
      b = 0,
      ka = 0,
      env = gain;
    for (let i = 0; i < n; i++) {
      // The filter sweeps slowly: retune it every 16 samples.
      if (i % 16 === 0) ka = 1 - Math.exp((-TAU * (hiEnd + ((hi - hiEnd) * env) / gain)) / RATE);
      a += (this.rnd() - a) * ka;
      a2 += (a - a2) * ka;
      b += (a2 - b) * kb;
      this.d[from + i] += (a2 - (lo ? b : 0)) * env * Math.min(1, i / RATE / attack);
      env *= fade;
    }
    return this;
  }
  /** A tone falling from `f0` to `f1`, with optional overtones. */
  tone(at: number, gain: number, decay: number, f0: number, f1 = f0, fall = decay, partials: readonly number[] = [1], attack = 0.001): this {
    const from = Math.floor(at * RATE),
      n = Math.min(this.d.length - from, Math.ceil(decay * 5.5 * RATE));
    const fade = Math.exp(-1 / (RATE * decay)),
      drop = Math.exp(-1 / (RATE * fall));
    let ph = 0,
      env = gain,
      bend = f0 - f1;
    for (let i = 0; i < n; i++) {
      ph += (TAU * (f1 + bend)) / RATE;
      let v = 0;
      for (let k = 0; k < partials.length; k++) v += Math.sin(ph * partials[k]) / (1 + k * 0.7);
      this.d[from + i] += v * env * Math.min(1, i / RATE / attack);
      env *= fade;
      bend *= drop;
    }
    return this;
  }
  /** Struck metal: inharmonic partials that ring for different times. */
  metal(at: number, gain: number, f: number, decay: number): this {
    for (const [r, g, k] of [[1, 1, 1], [2.32, 0.7, 0.7], [3.87, 0.5, 0.5], [5.41, 0.4, 0.35], [7.93, 0.25, 0.22]]) this.tone(at, gain * g * 0.4, decay * k, f * r);
    return this.noise(at, gain * 0.8, 0.006, 9000, 1200);
  }
  /** Saturate, so layers glue together. */
  drive(k: number): this {
    for (let i = 0; i < this.d.length; i++) this.d[i] = Math.tanh(this.d[i] * k);
    return this;
  }
  /** Fold the last `s` seconds into the start, so it loops without a seam. */
  seamless(s: number): Float32Array {
    const n = Math.round(s * RATE),
      len = this.d.length - n,
      out = this.d.slice(0, len);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out[i] = this.d[i] * Math.sqrt(t) + this.d[len + i] * Math.sqrt(1 - t);
    }
    return out;
  }
}
function wav(d: Float32Array, peak: number): ArrayBuffer {
  let m = 1e-6;
  for (const v of d) m = Math.max(m, Math.abs(v));
  const buf = new ArrayBuffer(44 + d.length * 2),
    v = new DataView(buf),
    str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + d.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) v.setInt16(44 + i * 2, Math.round((d[i] / m) * peak * 32767), true);
  return buf;
}

const TRACKS: Record<string, () => ArrayBuffer> = {
  rifle: () =>
    wav(new Tape(0.42, 3).noise(0, 1.6, 0.012, 9000, 900).noise(0.002, 1.5, 0.045, 3600, 120, 700).tone(0, 1.1, 0.05, 210, 62, 0.02).tone(0, 0.35, 0.035, 1500, 380, 0.012).noise(0.03, 0.3, 0.11, 1800, 200, 500).drive(1.5).d, 0.5),
  scatter: () =>
    wav(new Tape(0.95, 5).noise(0, 1.8, 0.016, 9000, 500).noise(0.002, 2.4, 0.085, 2800, 60, 320).tone(0, 1.9, 0.1, 130, 38, 0.035).noise(0.05, 0.5, 0.2, 1100, 90, 260).drive(1.7).metal(0.34, 0.18, 620, 0.03).metal(0.47, 0.22, 480, 0.035).d, 0.72),
  blast: () =>
    wav(new Tape(1.9, 7).noise(0, 2, 0.03, 8000, 300).noise(0.004, 3, 0.26, 2400, 30, 160).tone(0, 2.4, 0.28, 92, 27, 0.09).noise(0.12, 0.9, 0.45, 700, 40, 140).drive(1.8).metal(0.09, 0.2, 340, 0.12).metal(0.21, 0.14, 510, 0.09).metal(0.38, 0.1, 275, 0.12).d, 0.85),
  thunder: () => {
    const t = new Tape(4.6, 9);
    for (const [at, g] of [[0, 1], [0.24, 0.8], [0.62, 1.1], [1.15, 0.7], [1.7, 0.5]]) t.noise(at, g * 2, 0.5, 420, 24, 90, 0.05);
    return wav(t.drive(1.3).d, 0.6);
  },
  hit: () => wav(new Tape(0.16, 11).metal(0, 0.9, 1150, 0.028).noise(0, 0.7, 0.014, 6000, 1500).d, 0.34),
  kill: () => wav(new Tape(0.34, 13).tone(0, 0.9, 0.05, 880).tone(0.055, 1, 0.08, 1320).tone(0.0, 0.5, 0.07, 110, 55, 0.03).d, 0.34),
  impact: () => wav(new Tape(0.24, 15).metal(0, 0.5, 760, 0.04).noise(0, 1.2, 0.03, 4200, 500, 1200).d, 0.4),
  clank: () => wav(new Tape(0.5, 17).metal(0, 1, 310, 0.11).metal(0.05, 0.3, 430, 0.06).tone(0, 0.5, 0.04, 90, 60).d, 0.5),
  casing: () => wav(new Tape(0.24, 19).metal(0, 0.7, 2650, 0.05).metal(0.07, 0.3, 2900, 0.03).d, 0.24),
  shell: () => wav(new Tape(0.24, 21).noise(0, 0.8, 0.014, 2600, 400).metal(0.004, 0.3, 1300, 0.03).noise(0.08, 0.3, 0.01, 2200, 400).d, 0.28),
  charge: () => {
    const t = new Tape(0.62, 23),
      n = t.d.length;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      ph += (TAU * (180 + 900 * x * x)) / RATE;
      t.d[i] = (Math.sin(ph) + 0.5 * Math.sin(ph * 2.01) + 0.3 * Math.sin(ph * 3.02)) * x * (1 - x ** 12) * (0.7 + 0.3 * Math.sin(x * 170));
    }
    return wav(t.d, 0.4);
  },
  drone: () => wav(new Tape(0.36, 25).tone(0, 1.2, 0.07, 980, 160, 0.03, [1, 1.51, 2.02]).noise(0, 0.9, 0.05, 3000, 300, 600).tone(0, 0.8, 0.06, 140, 60, 0.03).drive(1.4).d, 0.5),
  step: () => wav(new Tape(0.2, 27).noise(0, 1.1, 0.022, 1100, 90, 300).metal(0.002, 0.12, 270, 0.04).noise(0.03, 0.35, 0.05, 5200, 1800).d, 0.3),
  land: () => wav(new Tape(0.34, 29).noise(0, 1.5, 0.05, 900, 40, 200).tone(0, 1, 0.07, 88, 45, 0.03).metal(0.01, 0.2, 210, 0.08).d, 0.5),
  draw: () => wav(new Tape(0.42, 31).noise(0, 0.5, 0.07, 2600, 500, 900, 0.03).metal(0.17, 0.4, 900, 0.022).metal(0.25, 0.5, 680, 0.03).d, 0.34),
  reload: () =>
    wav(new Tape(1.35, 33).metal(0.18, 0.4, 720, 0.024).noise(0.24, 0.5, 0.07, 2200, 400, 700, 0.02).noise(0.62, 0.35, 0.05, 2600, 500, 900, 0.02).metal(0.855, 0.8, 520, 0.035).tone(0.86, 0.6, 0.03, 160, 90).metal(1.09, 0.5, 980, 0.022).metal(1.21, 0.8, 760, 0.03).d, 0.42),
  reload2: () => {
    const t = new Tape(1.75, 35);
    for (const at of [0.5, 0.71, 0.92, 1.13]) t.noise(at, 0.7, 0.018, 3000, 400).metal(at + 0.02, 0.35, 640, 0.024);
    return wav(t.metal(1.42, 0.7, 470, 0.035).metal(1.58, 0.9, 380, 0.045).d, 0.44);
  },
  relay: () => {
    const t = new Tape(2.6, 37).tone(0, 1.6, 0.35, 55, 41, 0.3, [1, 2, 3]).noise(0, 0.7, 0.12, 3000, 200, 400);
    for (const [i, f] of [220, 330, 440, 660, 880].entries()) t.tone(0.14 + i * 0.1, 0.42, 0.5, f, f, 1, [1, 2.0, 3.01], 0.02);
    return wav(t.d, 0.55);
  },
  hurt: () => wav(new Tape(0.42, 39).noise(0, 1.4, 0.04, 1800, 80, 300).tone(0, 1.5, 0.09, 130, 48, 0.04).tone(0, 0.24, 0.12, 2300).drive(1.4).d, 0.55),
  // Loops.
  storm: () => {
    const t = new Tape(9, 41).noise(0, 0.55, 99, 5200, 900).noise(0, 2.6, 99, 420, 30),
      d = t.d;
    for (let i = 0; i < d.length; i++) d[i] *= 0.72 + 0.28 * Math.sin((TAU * i) / RATE / 4) * Math.sin((TAU * i) / RATE / 2.67 + 1);
    return wav(t.seamless(1), 0.3);
  },
  hum: () => {
    const t = new Tape(2, 43);
    for (const [f, g] of [[87, 1], [174, 0.6], [263, 0.5], [349, 0.3], [527, 0.24]]) for (let i = 0; i < t.d.length; i++) t.d[i] += Math.sin((TAU * f * i) / RATE + 0.3 * Math.sin((TAU * 23 * i) / RATE)) * g * (0.8 + 0.2 * Math.sin((TAU * 11 * i) / RATE));
    return wav(t.noise(0, 0.6, 99, 1500, 300).seamless(1), 0.4);
  },
  core: () => {
    const t = new Tape(5, 45);
    for (const [f, g] of [[55, 1], [110, 0.55], [165.5, 0.3], [220.5, 0.18]]) for (let i = 0; i < t.d.length; i++) t.d[i] += Math.sin((TAU * f * i) / RATE) * g * (0.75 + 0.25 * Math.sin((TAU * i) / RATE / 2 + f));
    return wav(t.seamless(1), 0.36);
  },
  // Four bars at 100 bpm: a pulsing low D, a metal tick and a slow open fifth over it.
  score: () => {
    const beat = 0.6,
      t = new Tape(beat * 16 + 1, 47);
    for (let b = 0; b < 32; b++) {
      const at = (b * beat) / 2,
        root = b < 16 ? 36.71 : b < 24 ? 43.65 : 32.7;
      if (at > beat * 16 + 0.9) break;
      t.tone(at, b % 4 === 0 ? 1 : 0.55, 0.13, root * 2, root * 2, 1, [1, 2, 3, 4], 0.008);
      if (b % 8 === 0) t.tone(at, 1.3, 0.22, 80, 36, 0.05);
      if (b % 8 === 4) t.noise(at, 0.32, 0.07, 2600, 500, 700);
      if (b % 2) t.noise(at, 0.09, 0.02, 9000, 4000);
    }
    for (const [at, f] of [[0, 146.8], [0, 220], [4.8, 174.6], [4.8, 261.6], [7.2, 130.8], [7.2, 196]]) t.tone(at, 0.17, 1.1, f, f, 1, [1, 2.01], 0.7);
    return wav(t.seamless(1), 0.5);
  },
};

/** Stand-ins until the samples are ready. */
const PLAIN: Record<string, SfxSpec> = {
  rifle: { wave: "square", freq: 220, freqEnd: 58, duration: 0.085, volume: 0.15 },
  scatter: { wave: "noise", freq: 170, freqEnd: 38, duration: 0.2, volume: 0.24 },
  blast: { wave: "noise", freq: 110, freqEnd: 30, duration: 0.4, volume: 0.22 },
  thunder: { wave: "noise", freq: 60, freqEnd: 28, duration: 1.2, volume: 0.12 },
  hit: { wave: "sine", freq: 800, freqEnd: 520, duration: 0.04, volume: 0.14 },
  kill: { wave: "sine", freq: 880, freqEnd: 1320, duration: 0.12, volume: 0.14 },
  impact: { wave: "noise", freq: 500, freqEnd: 200, duration: 0.04, volume: 0.1 },
  clank: { wave: "triangle", freq: 320, freqEnd: 180, duration: 0.08, volume: 0.1 },
  casing: { wave: "sine", freq: 2600, freqEnd: 2300, duration: 0.03, volume: 0.05 },
  shell: { wave: "noise", freq: 900, freqEnd: 500, duration: 0.03, volume: 0.05 },
  charge: { wave: "triangle", freq: 180, freqEnd: 1000, duration: 0.45, volume: 0.07 },
  drone: { wave: "triangle", freq: 650, freqEnd: 130, duration: 0.12, volume: 0.13 },
  step: { wave: "noise", freq: 65, freqEnd: 32, duration: 0.035, volume: 0.12 },
  land: { wave: "noise", freq: 80, freqEnd: 32, duration: 0.09, volume: 0.16 },
  draw: { wave: "square", freq: 500, freqEnd: 240, duration: 0.05, volume: 0.05 },
  reload: { wave: "square", freq: 440, freqEnd: 140, duration: 0.12, volume: 0.09 },
  reload2: { wave: "square", freq: 380, freqEnd: 120, duration: 0.14, volume: 0.09 },
  relay: { wave: "sine", freq: 390, freqEnd: 1200, duration: 0.5, volume: 0.22 },
  hurt: { wave: "triangle", freq: 120, freqEnd: 45, duration: 0.18, volume: 0.21 },
};
const LOOPS = ["storm", "hum", "core", "score"];
/** Rendered files, kept so another run in the same page does not render them again. */
const files = new Map<string, ArrayBuffer>();

export function defineSounds(audio: AudioEngine): void {
  for (const [name, spec] of Object.entries(PLAIN)) audio.defineSfx(`breach-${name}`, spec);
  audio.bus("combat", { parent: "sfx" });
  audio.bus("blast", { parent: "combat" });
  audio.bus("weather", { parent: "sfx", volume: 0.8 });
  audio.duck("music", "blast", { level: 0.4, attack: 0.03, release: 0.9 });
  audio.duck("weather", "blast", { level: 0.55, attack: 0.03, release: 0.7 });
  for (const n of ["rifle", "scatter", "reload", "reload2", "draw", "hurt", "kill", "relay"]) audio.setSound(`breach-${n}`, { bus: "combat", priority: 6 });
  audio.setSound("breach-blast", { bus: "blast", priority: 5, range: 70, near: 5, max: 4 });
  audio.setSound("breach-hit", { bus: "combat", priority: 4, max: 4 });
  audio.setSound("breach-impact", { bus: "combat", max: 5, range: 40, near: 3 });
  audio.setSound("breach-drone", { bus: "combat", priority: 3, range: 48, near: 4, max: 5 });
  audio.setSound("breach-charge", { bus: "combat", priority: 3, range: 36, near: 4, max: 4 });
  audio.setSound("breach-clank", { bus: "combat", max: 4, range: 34, near: 3, priority: -1 });
  audio.setSound("breach-casing", { max: 3, range: 12, near: 2, priority: -2 });
  audio.setSound("breach-shell", { max: 3, range: 12, near: 2, priority: -2 });
  audio.setSound("breach-step", { max: 3, priority: -1 });
  audio.setSound("breach-thunder", { bus: "weather", max: 2, priority: 1 });
  for (const n of ["storm", "core"]) audio.setSound(`breach-${n}`, { bus: "weather", priority: 9 });
  audio.setSound("breach-core", { bus: "weather", priority: 9, range: 24, near: 4 });
  audio.setSound("breach-hum", { bus: "combat", priority: 8, range: 22, near: 2.5 });
  audio.setSound("breach-score", { bus: "music", priority: 9 });
  if (!audio.available || typeof window === "undefined") return;
  void (async () => {
    for (const [name, make] of Object.entries(TRACKS)) {
      // One sound per turn of the event loop: the title keeps moving while they render.
      await new Promise((r) => setTimeout(r, 12));
      let file = files.get(name);
      if (!file) files.set(name, (file = make()));
      await audio.loadSample(`breach-${name}`, file.slice(0)).catch(() => false);
    }
  })();
}

/** The loops that run through a mission: storm, core, score and a hum on the nearest drones. */
export class StationSound {
  private audio: AudioEngine | null = null;
  private readonly loops = new Map<string, Handle>();
  private readonly hums: (Handle | null)[] = [null, null, null];
  start(audio: AudioEngine): void {
    this.audio = audio;
  }
  private keep(name: string, o: { volume: number; x?: number; y?: number; z?: number }): void {
    const h = this.loops.get(name);
    if (h?.playing || !this.audio?.hasSample(`breach-${name}`)) return;
    this.loops.set(name, this.audio.play(`breach-${name}`, { ...o, loop: true }));
  }
  update(_dt: number, drones: readonly Readonly<Vec3>[]): void {
    const a = this.audio;
    // A host that cannot change a sound once it plays gets no loops at all.
    if (!a?.unlocked || !a.backend?.mix) return;
    this.keep("storm", { volume: 0.9 });
    this.keep("core", { volume: 0.7, x: 0, y: 4, z: -5 });
    this.keep("score", { volume: 0.55 });
    const l = a.listener,
      near = [...drones].sort((p, q) => (p.x - l.x) ** 2 + (p.z - (l.z ?? 0)) ** 2 - (q.x - l.x) ** 2 - (q.z - (l.z ?? 0)) ** 2);
    for (let i = 0; i < this.hums.length; i++) {
      const p = near[i];
      if (!p) {
        this.hums[i]?.stop(0.2);
        this.hums[i] = null;
      } else if (this.hums[i]?.playing) this.hums[i]!.setPosition(p.x, p.y, p.z);
      else if (a.hasSample("breach-hum")) this.hums[i] = a.play("breach-hum", { x: p.x, y: p.y, z: p.z, loop: true, volume: 0.5, pitch: 0.92 + i * 0.09 });
    }
  }
  /** The run is over: the score and the drones fall away, the storm stays. */
  end(won: boolean): void {
    this.loops.get("score")?.stop(won ? 2.5 : 0.8);
    this.loops.delete("score");
    for (const [i, h] of this.hums.entries()) {
      h?.stop(0.4);
      this.hums[i] = null;
    }
  }
  stop(): void {
    for (const h of [...this.loops.values(), ...this.hums]) h?.stop(0.3);
    this.loops.clear();
    this.hums.fill(null);
  }
}
