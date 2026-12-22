// The voice mixer that runs on the web's audio thread beside the kernel. The kernel plays a
// voice and forgets it; this one keeps every voice addressable, so a sound can be stopped,
// moved and stolen while it plays, on any number of named buses. A voice left alone renders
// what the kernel would: tests compare the two sample by sample.

/** Messages from the engine to the mixer, over the worklet port. */
export type MixMessage =
  | { op: "bus"; name: string; parent: string | null; gain: number; input: number; lowpass: number; ramp: number }
  | { op: "fx"; name: string; lowpass: number; reverbMix: number; reverbSize: number; echoTime: number; echoFeedback: number; echoMix: number }
  | { op: "mute"; on: boolean }
  | {
      op: "play";
      id: number;
      bus: string;
      /** Seconds on the audio clock; 0 for now. */
      at: number;
      /** Peak of the envelope. */
      volume: number;
      /** Multiplies the voice after its envelope. */
      gain: number;
      /** The level already inside `volume`: `set` gives levels to divide by it. */
      base: number;
      pan: number;
      pitch: number;
      loop: boolean;
      /** A sample id, or null for a synthesised voice. */
      sample: number | null;
      wave: number;
      freq: number;
      freqEnd: number;
      duration: number;
      attack: number;
      release: number;
      lowpass: number;
      vibrato: number;
      vibratoRate: number;
    }
  | { op: "set"; id: number; gain?: number; pan?: number; pitch?: number; loop?: boolean }
  | { op: "stop"; /** Null for every voice. */ id: number | null; fade: number };

export interface MixerCore {
  sample(id: number, pcm: Float32Array): void;
  pcm(id: number): Float32Array | undefined;
  handle(m: MixMessage): void;
  /** Add `n` frames starting at the absolute frame `position` to the two channels, limited to -1..1. */
  render(position: number, left: Float32Array, right: Float32Array, n: number): void;
  /** Voices sounding, those fading out after a stop included. */
  readonly active: number;
}

/**
 * Builds a mixer. The whole implementation lives inside this one function: its source text is
 * what the AudioWorklet runs, so it must not refer to anything outside itself.
 */
export function createMixerCore(sr: number): MixerCore {
  type Play = Extract<MixMessage, { op: "play" }>;
  interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number; z1: number; z2: number }
  interface Voice {
    id: number; bus: Bus; pcm: Float32Array | null; wave: number; start: number;
    f0: number; f1: number; sweep: number; attack: number; duration: number; release: number; volume: number;
    /** Pitch at the start (already in f0 and f1) and the change since. */
    pitch: number; bend: number; base: number; vibrato: number; vibRate: number;
    phase: number; pos: number; loop: boolean; lp: Biquad | null;
    level: number; levelTo: number; step: number;
    left: number; right: number; leftTo: number; rightTo: number; dying: boolean;
  }
  interface Comb { buf: Float32Array; idx: number; store: number }
  interface Fx {
    lp: Biquad[] | null;
    echo: { buf: Float32Array; write: number; delay: number; feedback: number; mix: number } | null;
    reverb: { combs: Comb[]; allpasses: Comb[]; feedback: number; mix: number } | null;
  }
  interface Bus {
    name: string; parent: string | null; gain: number; gainTo: number; input: number; inputTo: number; frames: number;
    cutoff: number; lp: Biquad[] | null; fx: Fx | null;
    /** Its own voices, and what its child buses put out. */
    voices: [Float32Array, Float32Array]; children: [Float32Array, Float32Array];
  }

  const f32 = Math.fround;
  const MIN = 0.0001;
  const NOISE = 48000;
  const CHUNK = 8;
  const MAX_VOICES = 256;
  const GLIDE = 0.015 * sr;
  const samples = new Map<number, Float32Array>();
  const buses = new Map<string, Bus>();
  let voices: Voice[] = [];
  let order: Bus[] = [];
  let noise: Float32Array | null = null;
  let master = 1;
  let masterTo = 1;
  let room = 0;
  /** One frame of the master bus, and how fast mute and unmute close in per frame. */
  const mixed = [0, 0];
  const MUTE = 1 - Math.exp(-1 / (0.02 * sr));

  const buffers = (n: number): [Float32Array, Float32Array] => [new Float32Array(n), new Float32Array(n)];
  const bus = (name: string): Bus => {
    let b = buses.get(name);
    if (!b) {
      b = { name, parent: name === "master" ? null : "master", gain: 1, gainTo: 1, input: 1, inputTo: 1, frames: 0, cutoff: 0, lp: null, fx: null, voices: buffers(room), children: buffers(room) };
      buses.set(name, b);
      sort();
    }
    return b;
  };
  const through = (from: Bus, to: Bus): boolean => {
    let at: Bus | undefined = from;
    for (let d = 0; at && d < 64; d++) {
      if (at === to) return true;
      at = at.parent === null ? undefined : buses.get(at.parent);
    }
    return false;
  };
  /** Children before their parents. */
  const sort = (): void => {
    const depth = (b: Bus): number => {
      let d = 0;
      for (let p = b.parent; p !== null && d < 64; p = buses.get(p)?.parent ?? null) d++;
      return d;
    };
    order = [...buses.values()].sort((a, b) => depth(b) - depth(a));
  };

  const lowpass = (hz: number, q: number): Biquad => {
    const w = (2 * Math.PI * Math.min(hz, sr * 0.45)) / sr;
    const alpha = Math.sin(w) / (2 * q);
    const cos = Math.cos(w);
    const a0 = 1 + alpha;
    return { b0: (1 - cos) / 2 / a0, b1: (1 - cos) / a0, b2: (1 - cos) / 2 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0, z1: 0, z2: 0 };
  };
  const filter = (f: Biquad, x: number): number => {
    const y = f.b0 * x + f.z1;
    f.z1 = f.b1 * x - f.a1 * y + f.z2;
    f.z2 = f.b2 * x - f.a2 * y;
    return y;
  };
  const audible = (hz: number): boolean => hz > 0 && hz < sr * 0.45;

  const blep = (t: number, dt: number): number => {
    if (t < dt) {
      const x = t / dt;
      return x + x - x * x - 1;
    }
    if (t > 1 - dt) {
      const x = (t - 1) / dt;
      return x * x + x + x + 1;
    }
    return 0;
  };
  const oscillator = (wave: number, phase: number, inc: number): number => {
    if (wave === 0) return Math.sin(2 * Math.PI * phase);
    if (wave === 1) return (phase < 0.5 ? 1 : -1) + blep(phase, inc) - blep((phase + 0.5) % 1, inc);
    if (wave === 2) return 2 * phase - 1 - blep(phase, inc);
    return 2 * Math.abs(2 * phase - 1) - 1;
  };

  /** The kernel's noise table: its generator, seeded with 99. */
  const noiseTable = (): Float32Array => {
    if (noise) return noise;
    noise = new Float32Array(NOISE);
    let s = 99;
    for (let i = 0; i < NOISE; i++) {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      noise[i] = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
    }
    return noise;
  };

  const setPan = (v: Voice, pan: number): void => {
    const angle = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
    v.leftTo = Math.cos(angle);
    v.rightTo = Math.sin(angle);
  };

  const start = (m: Play, position: number): void => {
    const pcm = m.sample === null ? null : samples.get(m.sample);
    if (pcm === undefined || voices.length >= MAX_VOICES) return;
    // Numbers reach the kernel as 32-bit floats; rounding the same way keeps the two alike.
    const pitch = m.pitch > 0 ? f32(m.pitch) : 1;
    const f0 = Math.max(0, f32(m.freq)) * pitch;
    const freqEnd = f32(m.freqEnd);
    const attack = pcm ? 0 : Math.max(0.0005, f32(m.attack));
    const duration = Math.max(0, f32(m.duration));
    const v: Voice = {
      id: m.id, bus: bus(m.bus), pcm, wave: m.wave, start: m.at * sr > position ? m.at * sr : -1,
      f0, f1: freqEnd > 0 ? Math.max(1, freqEnd * pitch) : f0, sweep: attack + duration, attack, duration,
      release: Math.max(0.001, f32(m.release)), volume: Math.max(0, f32(m.volume)),
      pitch, bend: 1, base: m.base, vibrato: f32(m.vibrato), vibRate: m.vibratoRate > 0 ? f32(m.vibratoRate) : 6,
      phase: 0, pos: 0, loop: m.loop, lp: !pcm && audible(m.lowpass) ? lowpass(f32(m.lowpass), 1) : null,
      level: m.gain, levelTo: m.gain, step: 0, left: 0, right: 0, leftTo: 0, rightTo: 0, dying: false,
    };
    setPan(v, f32(m.pan));
    v.left = v.leftTo;
    v.right = v.rightTo;
    voices.push(v);
  };

  const makeFx = (m: Extract<MixMessage, { op: "fx" }>): Fx | null => {
    const lp = audible(m.lowpass) ? [lowpass(m.lowpass, 1), lowpass(m.lowpass, 1)] : null;
    let echo: Fx["echo"] = null;
    if (m.echoTime > 0 && m.echoMix > 0) {
      const frames = Math.floor(sr * 2);
      echo = { buf: new Float32Array(frames * 2), write: 0, delay: Math.min(frames - 1, Math.max(1, Math.floor(Math.min(2, Math.max(0.001, m.echoTime)) * sr))), feedback: f32(Math.min(0.95, Math.max(0, m.echoFeedback))), mix: f32(Math.min(1, m.echoMix)) };
    }
    let reverb: Fx["reverb"] = null;
    if (m.reverbMix > 0) {
      const k = sr / 44100;
      const size = Math.min(1, Math.max(0, m.reverbSize));
      const line = (n: number): Comb => ({ buf: new Float32Array(Math.max(8, Math.floor(n))), idx: 0, store: 0 });
      const combs: Comb[] = [];
      const allpasses: Comb[] = [];
      for (let ch = 0; ch < 2; ch++) {
        for (const len of [1116, 1188, 1277, 1356]) combs.push(line((len + ch * 23) * k * (0.6 + 0.6 * size)));
        for (const len of [556, 441]) allpasses.push(line((len + ch * 23) * k));
      }
      reverb = { combs, allpasses, feedback: f32(0.72 + 0.26 * size), mix: f32(Math.min(1, m.reverbMix)) };
    }
    return lp || echo || reverb ? { lp, echo, reverb } : null;
  };
  const effect = (fx: Fx, ch: number, x: number): number => {
    if (fx.lp) x = filter(fx.lp[ch], x);
    const e = fx.echo;
    if (e) {
      const frames = e.buf.length / 2;
      const d = e.buf[((e.write + frames - e.delay) % frames) * 2 + ch];
      e.buf[e.write * 2 + ch] = x + d * e.feedback;
      if (ch === 1) e.write = (e.write + 1) % frames;
      x += d * e.mix;
    }
    const r = fx.reverb;
    if (r) {
      let wet = 0;
      for (let i = ch * 4; i < ch * 4 + 4; i++) {
        const c = r.combs[i];
        const out = c.buf[c.idx];
        c.store = out * 0.8 + c.store * 0.2;
        c.buf[c.idx] = x * 0.25 + c.store * r.feedback;
        c.idx = (c.idx + 1) % c.buf.length;
        wet += out;
      }
      for (let i = ch * 2; i < ch * 2 + 2; i++) {
        const a = r.allpasses[i];
        const b = a.buf[a.idx];
        a.buf[a.idx] = wet + b * 0.5;
        a.idx = (a.idx + 1) % a.buf.length;
        wet = b - wet;
      }
      x = x * (1 - r.mix * 0.5) + wet * r.mix * 0.7;
    }
    return x;
  };

  /** Mix one voice into its bus; false once it has ended. */
  const mix = (v: Voice, position: number, n: number): boolean => {
    const [outL, outR] = v.bus.voices;
    if (v.start < 0) v.start = position;
    let i = 0;
    while (i < n) {
      const t = (position + i - v.start) / sr;
      if (t < 0) {
        i += Math.max(1, Math.ceil(-t * sr));
        continue;
      }
      // The envelope and the sweep move once per chunk, as in the kernel.
      const peak = Math.max(MIN, v.volume);
      let gain = v.volume > 0 ? peak : 0;
      let freq = 0;
      if (!v.pcm) {
        const { attack, duration, release } = v;
        if (t < attack) gain = MIN * (peak / MIN) ** (t / attack);
        else if (t >= attack + duration + release) return false;
        else if (t >= attack + duration) gain = peak * (MIN / peak) ** ((t - attack - duration) / release);
        if (v.volume <= 0) gain = 0;
        freq = v.f1 !== v.f0 && v.sweep > 0 && v.f0 > 0 ? v.f0 * (v.f1 / v.f0) ** Math.min(1, t / v.sweep) : v.f0;
        freq *= v.bend;
        if (v.vibrato !== 0) freq += v.vibrato * Math.sin(2 * Math.PI * v.vibRate * t);
        freq = Math.max(0, freq);
      }
      const end = Math.min(n, i + CHUNK);
      const len = end - i;
      // Level and pan glide across the chunk, so changing them never clicks.
      const l0 = v.level * v.left;
      const r0 = v.level * v.right;
      if (v.level !== v.levelTo) {
        const move = v.step * len;
        v.level = Math.abs(v.levelTo - v.level) <= move ? v.levelTo : v.level + Math.sign(v.levelTo - v.level) * move;
      }
      const near = Math.min(1, len / GLIDE * 3);
      v.left = Math.abs(v.leftTo - v.left) < 1e-4 ? v.leftTo : v.left + (v.leftTo - v.left) * near;
      v.right = Math.abs(v.rightTo - v.right) < 1e-4 ? v.rightTo : v.right + (v.rightTo - v.right) * near;
      const dl = (v.level * v.left - l0) / len;
      const dr = (v.level * v.right - r0) / len;
      for (let k = 0; k < len; k++) {
        let s: number;
        if (v.pcm) {
          const last = v.pcm.length - 1;
          if (Math.floor(v.pos) >= last) {
            if (!v.loop || last < 1) return false;
            v.pos %= last;
          }
          const idx = Math.floor(v.pos);
          const a = v.pcm[idx];
          s = a + (v.pcm[idx + 1] - a) * (v.pos - idx);
          v.pos += v.pitch * v.bend;
        } else if (v.wave === 4) {
          const table = noiseTable();
          const idx = Math.floor(v.pos);
          const a = table[idx % NOISE];
          s = a + (table[(idx + 1) % NOISE] - a) * (v.pos - idx);
          v.pos += Math.max(0.05, freq / 1000);
          if (v.pos >= NOISE) v.pos -= NOISE;
        } else {
          const inc = freq / sr;
          s = oscillator(v.wave, v.phase, inc);
          v.phase += inc;
          if (v.phase >= 1) v.phase -= 1;
        }
        if (v.lp) s = filter(v.lp, s);
        s *= gain;
        outL[i + k] += s * (l0 + dl * k);
        outR[i + k] += s * (r0 + dr * k);
      }
      if (v.dying && v.level === 0) return false;
      i = end;
    }
    return true;
  };

  bus("master");
  let clock = 0;
  /** Not heard yet: -1 starts with the next block. */
  const waiting = (v: Voice): boolean => v.start < 0 || v.start >= clock;
  return {
    sample: (id, pcm) => void samples.set(id, pcm),
    pcm: (id) => samples.get(id),
    get active() {
      return voices.length;
    },
    handle(m) {
      if (m.op === "play") start(m, clock);
      else if (m.op === "mute") masterTo = m.on ? 0 : 1;
      else if (m.op === "fx") bus(m.name).fx = makeFx(m);
      else if (m.op === "bus") {
        const b = bus(m.name);
        b.gainTo = m.gain;
        b.inputTo = m.input;
        // Nothing sounding through it: there is nothing to glide.
        b.frames = voices.some((v) => through(v.bus, b)) ? Math.floor(m.ramp * sr) : 0;
        if (b.frames <= 0) {
          b.gain = m.gain;
          b.input = m.input;
        }
        if (b.cutoff !== m.lowpass) {
          b.cutoff = m.lowpass;
          const old = b.lp;
          b.lp = audible(m.lowpass) ? [0, 1].map((ch) => ({ ...lowpass(m.lowpass, Math.SQRT1_2), z1: old?.[ch].z1 ?? 0, z2: old?.[ch].z2 ?? 0 })) : null;
        }
        if (b.parent !== m.parent) {
          b.parent = m.parent;
          if (m.parent !== null) bus(m.parent);
          sort();
        }
      } else {
        for (const v of voices) {
          if (m.id !== null && v.id !== m.id) continue;
          if (m.op === "stop") {
            v.levelTo = 0;
            v.dying = true;
            // A voice that has not begun, or is silent anyway, has nothing to fade.
            if (waiting(v) || v.level === 0) v.level = 0;
            v.step = Math.max(v.level, 1e-6) / Math.max(1, m.fade * sr);
          } else if (!v.dying) {
            if (m.gain !== undefined) {
              v.levelTo = m.gain / v.base;
              v.step = Math.abs(v.levelTo - v.level) / GLIDE;
              if (waiting(v)) v.level = v.levelTo;
            }
            if (m.pan !== undefined) setPan(v, m.pan);
            if (m.pitch !== undefined && m.pitch > 0) v.bend = m.pitch / v.pitch;
            if (m.loop !== undefined) v.loop = m.loop;
          }
        }
        if (m.op === "stop") voices = voices.filter((v) => !(v.dying && v.level === 0));
      }
    },
    render(position, left, right, n) {
      clock = position + n;
      if (n > room) {
        room = n;
        for (const b of order) {
          b.voices = buffers(n);
          b.children = buffers(n);
        }
      }
      let alive = 0;
      for (const v of voices) if (mix(v, position, n)) voices[alive++] = v;
      const sounded = voices.length > 0;
      voices.length = alive;
      // With nothing sounding only effects can still ring.
      if (!sounded && !order.some((b) => b.fx || b.lp)) {
        master = masterTo;
        for (const b of order) {
          b.gain = b.gainTo;
          b.input = b.inputTo;
          b.frames = 0;
        }
        return;
      }
      for (const b of order) {
        const up = b.parent === null ? null : (buses.get(b.parent) as Bus).children;
        const dg = b.frames > 0 ? (b.gainTo - b.gain) / b.frames : 0;
        const di = b.frames > 0 ? (b.inputTo - b.input) / b.frames : 0;
        for (let i = 0; i < n; i++) {
          if (b.frames > 0) {
            b.gain += dg;
            b.input += di;
            if (--b.frames === 0) {
              b.gain = b.gainTo;
              b.input = b.inputTo;
            }
          }
          for (let ch = 0; ch < 2; ch++) {
            let x = (b.voices[ch][i] * b.input + b.children[ch][i]) * b.gain;
            if (b.lp) x = filter(b.lp[ch], x);
            if (b.fx) x = effect(b.fx, ch, x);
            b.voices[ch][i] = b.children[ch][i] = 0;
            if (up) up[ch][i] += x;
            else if (ch === 0) mixed[0] = x;
            else mixed[1] = x;
          }
          if (up) continue;
          master += (masterTo - master) * MUTE;
          left[i] = Math.max(-1, Math.min(1, left[i] + mixed[0] * master));
          right[i] = Math.max(-1, Math.min(1, right[i] + mixed[1] * master));
        }
      }
    },
  };
}
