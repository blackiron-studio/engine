import type { AudioEngine, SoundHandle } from "@blackiron-studio/engine/audio";
import { CHAPEL, MARSH, PLACES, STREAM } from "./places.ts";

const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Nearly two seconds of sound worked out in code, as a WAV that loops without a seam. */
function loop(at: (t: number, noise: number) => number): ArrayBuffer {
  const rate = 16000, n = 30000, fade = 3000, raw = new Float32Array(n + fade);
  let seed = 7;
  for (let i = 0; i < raw.length; i++) {
    seed = (seed * 16807) % 2147483647;
    raw[i] = at(i / rate, (seed / 1073741823.5) - 1);
  }
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  word(0, "RIFF"), v.setUint32(4, 36 + n * 2, true), word(8, "WAVEfmt "), v.setUint32(16, 16, true), v.setUint16(20, 1, true), v.setUint16(22, 1, true);
  v.setUint32(24, rate, true), v.setUint32(28, rate * 2, true), v.setUint16(32, 2, true), v.setUint16(34, 16, true), word(36, "data"), v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    // The end runs on under the start, so the join is a crossfade.
    const k = i < fade ? i / fade : 1;
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, raw[i] * k + (i < fade ? raw[n + i] * (1 - k) : 0))) * 32000, true);
  }
  return v.buffer as ArrayBuffer;
}

export function defineAudio(audio: AudioEngine): void {
  audio.defineSfx("collect", { wave: "sine", freq: 880, freqEnd: 1320, duration: 0.1, release: 0.4, volume: 0.34, repeat: 2, repeatGap: 0.02 });
  audio.defineSfx("lamp", { wave: "triangle", freq: 1320, freqEnd: 990, duration: 0.05, release: 0.5, volume: 0.22 });
  audio.defineSfx("bless", { wave: "sine", freq: 440, freqEnd: 1760, duration: 0.5, attack: 0.05, release: 0.9, volume: 0.3, vibrato: 6, vibratoRate: 5 });
  audio.defineSfx("wake", { wave: "triangle", freq: 220, freqEnd: 222, duration: 0.3, attack: 0.01, release: 1.8, volume: 0.4, lowpass: 1800, repeat: 2, repeatGap: 0.35 });
  audio.defineSfx("hurt", { wave: "square", freq: 220, freqEnd: 70, duration: 0.18, release: 0.2, volume: 0.32, lowpass: 1200 });
  audio.defineSfx("hit", { wave: "noise", freq: 600, freqEnd: 120, duration: 0.12, release: 0.15, volume: 0.25, lowpass: 900 });
  audio.defineSfx("wisp", { wave: "triangle", freq: 520, freqEnd: 780, duration: 0.25, attack: 0.08, release: 0.3, volume: 0.18, vibrato: 12, vibratoRate: 7 });
  audio.defineSfx("wind", { wave: "sawtooth", freq: 150, freqEnd: 520, duration: 0.55, attack: 0.1, release: 0.1, volume: 0.2, lowpass: 1400, vibrato: 18, vibratoRate: 11 });
  audio.defineSfx("lunge", { wave: "noise", freq: 1800, freqEnd: 300, duration: 0.25, attack: 0.02, release: 0.2, volume: 0.24, lowpass: 2600 });
  audio.defineSfx("step", { wave: "noise", freq: 900, freqEnd: 300, duration: 0.025, release: 0.05, volume: 0.05, lowpass: 1100 });
  audio.defineSfx("splash", { wave: "noise", freq: 2600, freqEnd: 700, duration: 0.06, release: 0.16, volume: 0.09, lowpass: 3000 });
  audio.defineSfx("click", { wave: "square", freq: 660, duration: 0.03, release: 0.05, volume: 0.2 });
  audio.defineSfx("over", { wave: "sawtooth", freq: 330, freqEnd: 55, duration: 0.9, release: 0.9, volume: 0.28, lowpass: 700 });
  audio.defineSfx("start", { wave: "triangle", freq: 440, freqEnd: 880, duration: 0.12, release: 0.25, volume: 0.3, repeat: 2, repeatGap: 0.04 });
  audio.bus("air", { parent: "sfx", volume: 0.8 });
  audio.bus("bells", { parent: "sfx" });
  for (const name of ["bless", "wake"]) audio.setSound(name, { bus: "bells", priority: 4 });
  for (const name of ["wind", "lunge", "hurt"]) audio.setSound(name, { priority: 6, range: 900 });
  audio.setSound("step", { max: 3, priority: -1 });
  audio.duck("music", "bells", { level: 0.45, attack: 0.1, release: 0.9 });

  audio.defineMood("title", { tempo: 68, root: 220, scale: MINOR, wave: "sine", density: 0.28, pad: true, bass: true, volume: 0.3, lowpass: 1600, seed: 3 });
  // One tune in four stages: each place that wakes brings more of it in.
  const night = { tempo: 88, root: 220, scale: MINOR, wave: "triangle" as const, pad: true, seed: 9 };
  audio.defineMood("night0", { ...night, density: 0.24, bass: false, volume: 0.3, lowpass: 1300 });
  audio.defineMood("night1", { ...night, density: 0.4, bass: true, volume: 0.32, lowpass: 1900 });
  audio.defineMood("night2", { ...night, density: 0.42, bass: true, arp: true, volume: 0.32, lowpass: 2300 });
  audio.defineMood("night3", { ...night, density: 0.58, bass: true, arp: true, drive: 0.7, volume: 0.34, lowpass: 3200 });
  audio.defineMood("dawn", { tempo: 96, root: 261.6, scale: [0, 2, 4, 5, 7, 9, 11], progression: [0, 4, 5, 3], wave: "sine", density: 0.6, pad: true, bass: true, arp: true, volume: 0.36, lowpass: 3600, seed: 21 });

  let low = 0;
  void audio.loadSample("brook", loop((t, noise) => {
    low += (noise - low) * 0.16;
    return low * (0.5 + 0.22 * Math.sin(t * 23) + 0.2 * Math.sin(t * 37 + 2)) + Math.sin(t * 2600 + 9 * Math.sin(t * 41)) * 0.05 * Math.max(0, Math.sin(t * 17)) ** 4;
  }));
  void audio.loadSample("crickets", loop((t) => Math.sin(t * 26400) * 0.16 * Math.max(0, Math.sin(t * 190)) * Math.max(0, Math.sin(t * 6.7)) ** 3 + Math.sin(t * 23100) * 0.1 * Math.max(0, Math.sin(t * 160)) * Math.max(0, Math.sin(t * 10.05 + 1)) ** 4));
  void audio.loadSample("choir", loop((t) => [220, 330, 392].reduce((sum, f, i) => sum + Math.sin(t * f * 6.2832 + Math.sin(t * 20 + i)) * 0.09, 0)));
}

/** The brook, the crickets and the chapel's hum, each heard from where it is. */
export class Ambience {
  private voices: { name: string; handle: SoundHandle; volume: number }[] = [];
  private wait = 0;
  start(audio: AudioEngine): void {
    audio.setSound("brook", { bus: "air", range: 620, near: 40, priority: 3 });
    audio.setSound("crickets", { bus: "air", range: 900, near: 120, priority: 3 });
    audio.setSound("choir", { bus: "air", range: 520, near: 30, priority: 3 });
  }
  stop(): void {
    for (const v of this.voices) v.handle.stop(0.3);
    this.voices = [];
  }
  update(audio: AudioEngine, x: number, y: number, awake: number): void {
    // The audio wakes with the first press, so the loops start as soon as they can.
    if (this.wait-- > 0) return;
    this.wait = 12;
    const near = STREAM.reduce((b, p) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(b[0] - x, b[1] - y) ? p : b));
    const spots: Record<string, readonly [number, number, number]> = {
      brook: [near[0], near[1], 0.5],
      crickets: [PLACES[MARSH].x, PLACES[MARSH].y, 0.35 + awake * 0.3],
      choir: [PLACES[CHAPEL].x, PLACES[CHAPEL].y - 80, 0.3],
    };
    for (const [name, [sx, sy, volume]] of Object.entries(spots)) {
      const v = this.voices.find((q) => q.name === name);
      if (v?.handle.playing) {
        v.handle.setPosition(sx, sy);
        v.handle.volume = volume;
      } else if (audio.hasSample(name)) {
        this.voices = this.voices.filter((q) => q !== v);
        // Native hosts cannot end one voice, so there the sound plays through and is started again.
        const handle = audio.play(name, { loop: !!audio.backend?.mix, x: sx, y: sy, volume });
        if (handle.playing) this.voices.push({ name, handle, volume });
      }
    }
  }
}
