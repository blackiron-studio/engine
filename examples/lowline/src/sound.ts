// Lowline's sound: short synthesised effects, two moods of music, and loops (engine, tyres,
// rain, rotor, siren, train) written as small waves at start-up. Loops are placed in the world and bent
// to the car's speed every frame; hosts without loop control simply keep the short effects.
import type { App } from "@blackiron-studio/engine/app";
import type { SoundHandle } from "@blackiron-studio/engine/audio";
import type { LowlineScene } from "./main.ts";

const RATE = 22050;
/** A mono 16-bit WAV of `f(t, u)`: t in seconds, u from 0 to 1 over the loop. */
function wave(seconds: number, f: (t: number, u: number) => number): ArrayBuffer {
  const n = Math.round(seconds * RATE),
    b = new ArrayBuffer(44 + n * 2),
    v = new DataView(b),
    s = (at: number, t: string) => [...t].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  s(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  s(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  s(36, "data");
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f(i / RATE, i / n))) * 32000, true);
  return b;
}
const TAU = Math.PI * 2;
/** Low-passed noise that joins up with itself. */
function hiss(seconds: number, soft: number) {
  const n = Math.round(seconds * RATE),
    d = new Float32Array(n);
  let seed = 9,
    y = 0;
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      y += (seed / 1073741824 - 1 - y) * soft;
      d[i] = y;
    }
  // The filter ran round twice, but the noise did not: blend the seam.
  const m = 800;
  for (let i = 0; i < m; i++) d[n - m + i] = d[n - m + i] * (1 - i / m) + d[0] * (i / m);
  return (u: number) => d[Math.min(n - 1, Math.floor(u * n))];
}

export function defineSounds(app: App) {
  const a = app.audio,
    fx = (name: string, wave: "sine" | "square" | "sawtooth" | "triangle" | "noise", freq: number, freqEnd: number, duration: number, release: number, volume: number, more: object = {}) => a.defineSfx("ll-" + name, { wave, freq, freqEnd, duration, release, volume, ...more });
  fx("start", "triangle", 330, 660, 0.12, 0.25, 0.25);
  fx("enter", "noise", 180, 120, 0.06, 0.07, 0.15, { lowpass: 650 });
  fx("crash", "noise", 260, 50, 0.14, 0.3, 0.34, { lowpass: 1300 });
  fx("glass", "noise", 3000, 1800, 0.03, 0.22, 0.1);
  fx("horn", "square", 220, 218, 0.22, 0.06, 0.13, { lowpass: 800 });
  fx("honk", "square", 311, 309, 0.12, 0.05, 0.09, { lowpass: 1100, repeat: 2, repeatGap: 0.07 });
  fx("thunder", "noise", 70, 30, 0.5, 2.6, 0.5, { lowpass: 210 });
  for (const event of ["pickup", "clear", "win"]) fx(event, "triangle", 440, 880, 0.12, 0.3, 0.2, { repeat: 2, repeatGap: 0.08 });
  fx("lost", "sawtooth", 220, 55, 0.5, 0.3, 0.2, { lowpass: 650 });
  a.defineMood("ll-night", { tempo: 94, root: 110, scale: [0, 2, 3, 5, 7, 10], wave: "triangle", density: 0.25, pad: true, bass: true, volume: 0.17, lowpass: 1100, seed: 71 });
  a.defineMood("ll-chase", { tempo: 138, root: 98, scale: [0, 1, 3, 5, 7, 8], wave: "sawtooth", density: 0.55, pad: true, bass: true, drums: true, arp: true, drive: 0.4, volume: 0.17, lowpass: 1500, seed: 19 });
  a.defineMood("ll-storm", { tempo: 112, root: 82, scale: [0, 2, 3, 7, 8, 10], wave: "triangle", density: 0.4, pad: true, bass: true, drums: true, volume: 0.19, lowpass: 1300, seed: 44 });
  // The loops: every partial fits the loop a whole number of times, so none of them click.
  const rough = hiss(1, 0.25),
    soft = hiss(2, 0.12),
    air = hiss(1, 0.6);
  void a.loadSample("ll-engine", wave(1, (t, u) => {
    let v = 0;
    for (let h = 1; h < 9; h++) v += Math.sin(TAU * 55 * h * t + h * h) / h ** 0.9;
    return v * 0.2 * (0.8 + 0.2 * Math.sin(TAU * 27 * t)) + rough(u) * 0.5;
  }));
  void a.loadSample("ll-rain", wave(2, (_t, u) => soft(u) * 1.1 + air((u * 2) % 1) * 0.12));
  void a.loadSample("ll-skid", wave(1, (t, u) => (Math.sin(TAU * 860 * t + 3 * Math.sin(TAU * 31 * t)) * 0.24 + air(u) * 0.3) * (0.75 + 0.25 * Math.sin(TAU * 47 * t))));
  void a.loadSample("ll-rotor", wave(0.5, (t, u) => Math.sin(TAU * 46 * t) * Math.max(0, Math.sin(TAU * 12 * t)) ** 3 * 0.8 + rough(u) * Math.max(0, Math.sin(TAU * 12 * t)) * 0.8));
  void a.loadSample("ll-siren", wave(2, (t) => {
    // Pitch slides 620 to 1180 Hz and back; the phase closes over the two seconds.
    const p = 900 * t - (280 * Math.sin(TAU * 0.5 * t)) / (TAU * 0.5);
    return (Math.sin(TAU * p) + 0.3 * Math.sin(TAU * 3 * p)) * 0.34;
  }));
  void a.loadSample("ll-train", wave(1, (t, u) => rough(u) * 0.9 + (Math.sin(TAU * 40 * t) * 0.3 + rough((u * 3) % 1)) * Math.exp(-((t * 4) % 1) * 9) * 0.8));
}

interface Loop {
  h: SoundHandle | null;
  retry: number;
}
/** Keeps the loops in step with the scene. */
export class SoundStage {
  private readonly loops = new Map<string, Loop>();
  private mood = "";
  constructor(readonly app: App) {
    const a = app.audio;
    for (const [n, range, near] of [["siren", 900, 90], ["rotor", 900, 120], ["train", 620, 60], ["honk", 520, 40]] as const) a.setSound("ll-" + n, { range, near });
    // A crash or a thunderclap pushes the music down for a moment.
    a.bus("impact", { parent: "sfx" });
    a.setSound("ll-crash", { bus: "impact", range: 800, near: 80 });
    a.setSound("ll-thunder", { bus: "impact" });
    a.duck("music", "impact", { level: 0.4, attack: 0.02, release: 0.8 });
    a.setSound("ll-engine", { priority: 6 });
    a.setSound("ll-rain", { priority: 5 });
    a.setSound("ll-honk", { max: 2 });
  }
  private loop(id: string, name: string, volume: number, pitch: number, dt: number, at?: { x: number; y: number }) {
    const a = this.app.audio,
      l = this.loops.get(id) ?? { h: null, retry: 0 };
    this.loops.set(id, l);
    if (volume < 0.004) {
      l.h?.stop(0.2);
      l.h = null;
      return;
    }
    l.retry -= dt;
    if (!l.h?.playing) {
      if (l.retry > 0 || !a.hasSample(name)) return;
      l.retry = 0.5;
      l.h = a.play(name, { loop: true, volume, pitch, ...at });
      // A host that cannot steer a loop would leave it running for ever.
      if (l.h.playing && !l.h.controllable) {
        a.stop("sfx");
        l.retry = Infinity;
        l.h = null;
      }
      return;
    }
    l.h.volume = volume;
    l.h.pitch = pitch;
    if (at) l.h.setPosition(at.x, at.y);
  }
  frame(s: LowlineScene, dt: number) {
    const r = s.run,
      on = r.phase === "playing" ? 1 : r.phase === "paused" ? 0 : 0.35,
      car = r.phase === "playing" ? r.vehicle : null,
      v = car ? Math.abs(car.motor.speed) : 0;
    this.app.audio.listener = { x: s.camera.x, y: s.camera.y, range: 700 };
    // Five gears: the note climbs through each, then drops.
    const gear = Math.min(4, Math.floor(v / 68)),
      rev = v / 340 + 0.35 * ((v - gear * 68) / 68) * (gear < 4 ? 1 : 0.6);
    this.loop("engine", "ll-engine", car ? 0.1 + rev * 0.13 : 0, 0.75 + rev * 1.35, dt);
    const slip = car ? (s.carNodes.get(car)?.slip ?? 0) : 0;
    this.loop("skid", "ll-skid", Math.min(0.2, Math.max(0, slip - 45) / 500), 0.85 + v / 900, dt);
    this.loop("rain", "ll-rain", on * (0.05 + s.mood.rain * 0.22), 1, dt);
    this.loop("rotor", "ll-rotor", on * s.heli.duty * 0.5, 1, dt, s.heli);
    let i = 0;
    for (const c of r.cars) if (c.kind === "police" && i < 3) this.loop("siren" + i, "ll-siren", r.heat ? on * 0.16 : 0, 1 + i++ * 0.07, dt, c.motor);
    const t = s.sky.train;
    this.loop("train", "ll-train", on * (t.distance(s.camera.y) < 1000 ? 0.45 : 0), 1, dt, { x: 1514, y: t.cars.reduce((a, c) => (Math.abs(c.y - s.camera.y) < Math.abs(a - s.camera.y) ? c.y : a), 1e5) });
    if (s.mood.thunder) this.app.audio.play("ll-thunder", { pitch: 0.8 + (s.mood.t % 1) * 0.4, volume: on });
    const want = r.phase === "title" ? "" : r.heat ? "ll-chase" : r.mission === 3 ? "ll-storm" : "ll-night";
    if (want && want !== this.mood) this.app.audio.setMood((this.mood = want));
  }
  stop() {
    for (const l of this.loops.values()) l.h?.stop(0.1);
  }
}
