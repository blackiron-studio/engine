// The web's voice mixer against the kernel it stands in for, and the parts the kernel lacks.

import { describe, expect, test } from "bun:test";
import { AUDIO_CMD, voiceWords, WAVE_ID, type Wave } from "../src/audio/backend.ts";
import { createMixerCore, type MixerCore, type MixMessage } from "../src/audio/mixer-dsp.ts";
import { KERNEL_WASM_BASE64 } from "../src/kernel/kernel.wasm.ts";
import { decodeBase64 } from "../src/kernel/wasm.ts";

const RATE = 48000;
const module = await WebAssembly.compile(decodeBase64(KERNEL_WASM_BASE64) as Uint8Array<ArrayBuffer>);

type Exports = { memory: WebAssembly.Memory } & Record<string, (...a: number[]) => number>;
async function kernel() {
  const x = (await WebAssembly.instantiate(module, {})).exports as unknown as Exports;
  const a = x.blackiron_audio_new!(RATE, 64);
  const scratch = () => new Float32Array(x.memory.buffer, x.blackiron_audio_scratch!(a), x.blackiron_audio_scratch_words!(a));
  let at = 0;
  return {
    command(words: number[]) {
      scratch().set(words);
      x.blackiron_audio_command!(a, words.length);
    },
    sample(id: number, pcm: Float32Array) {
      x.blackiron_audio_sample_begin!(a, id, pcm.length);
      scratch().set(pcm);
      x.blackiron_audio_sample_write!(a, id, 0, pcm.length);
    },
    render(seconds: number): Float32Array {
      const out = new Float32Array(Math.ceil((seconds * RATE) / 128) * 256);
      for (let i = 0; i < out.length; i += 256, at += 128) {
        x.blackiron_audio_render!(a, at, 128);
        out.set(new Float32Array(x.memory.buffer, x.blackiron_audio_out!(a), 256), i);
      }
      return out;
    },
  };
}

function mixer(make: (sr: number) => MixerCore = createMixerCore) {
  const core = make(RATE);
  core.handle({ op: "bus", name: "sfx", parent: "master", gain: 0.8, input: 1, lowpass: 0, ramp: 0 });
  let at = 0;
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  return {
    core,
    render(seconds: number): Float32Array {
      const out = new Float32Array(Math.ceil((seconds * RATE) / 128) * 256);
      for (let i = 0; i < out.length; i += 256, at += 128) {
        l.fill(0);
        r.fill(0);
        core.render(at, l, r, 128);
        for (let k = 0; k < 128; k++) {
          out[i + k * 2] = l[k]!;
          out[i + k * 2 + 1] = r[k]!;
        }
      }
      return out;
    },
  };
}

type Play = Extract<MixMessage, { op: "play" }>;
const play = (o: Partial<Play> = {}): Play => ({ op: "play", id: 1, bus: "sfx", at: 0, volume: 0.5, base: 1, gain: 1, pan: 0, pitch: 1, loop: false, sample: null, wave: 0, freq: 440, freqEnd: 0, duration: 0.2, attack: 0.005, release: 0.08, lowpass: 0, vibrato: 0, vibratoRate: 6, ...o });
const words = (p: Play): number[] => [...voiceWords({ wave: (Object.keys(WAVE_ID) as Wave[])[p.wave]!, freq: p.freq, freqEnd: p.freqEnd, duration: p.duration, attack: p.attack, release: p.release, volume: p.volume, lowpass: p.lowpass, vibrato: p.vibrato, vibratoRate: p.vibratoRate, pitch: p.pitch, pan: p.pan }, p.at, 0)];
const worst = (a: Float32Array, b: Float32Array): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
const peak = (a: Float32Array): number => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const jump = (a: Float32Array): number => {
  let m = 0;
  for (let i = 2; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - a[i - 2]!));
  return m;
};
const tone = (n: number, hz = 440, amp = 0.5): Float32Array => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE) * amp);

describe("a voice left alone sounds as the kernel plays it", () => {
  const cases: [string, Partial<Play>][] = [
    ["sine", {}],
    ["square sweep with a low-pass", { wave: 1, freq: 880, freqEnd: 110, lowpass: 1800 }],
    ["sawtooth with vibrato, panned", { wave: 2, freq: 220, vibrato: 12, vibratoRate: 7, pan: -0.6 }],
    ["triangle, pitched, no sustain", { wave: 3, freq: 300, pitch: 1.37, duration: 0, attack: 0.05, release: 0.3 }],
    ["noise", { wave: 4, freq: 1800, freqEnd: 500, lowpass: 3200, duration: 0.3 }],
    ["silent", { volume: 0 }],
  ];
  for (const [name, o] of cases)
    test(name, async () => {
      const k = await kernel();
      const m = mixer();
      k.render(0.01);
      m.render(0.01);
      const p = play(o);
      k.command(words(p));
      m.core.handle(p);
      const a = k.render(0.6);
      const b = m.render(0.6);
      if (p.volume > 0) expect(peak(a)).toBeGreaterThan(0.05);
      expect(worst(a, b)).toBeLessThan(2e-6);
      expect(m.core.active).toBe(0);
    });

  test("samples: once, looped and pitched", async () => {
    for (const [pitch, loop] of [[1, false], [0.73, false], [1.9, true]] as const) {
      const k = await kernel();
      const m = mixer();
      const pcm = tone(5000);
      k.sample(3, pcm);
      m.core.sample(3, pcm);
      k.command([AUDIO_CMD.SAMPLE, 0, 0, 3, 0.7, pitch, 0.25, loop ? 1 : 0]);
      m.core.handle(play({ sample: 3, volume: 0.7, pitch, pan: 0.25, loop }));
      const a = k.render(0.5);
      expect(peak(a)).toBeGreaterThan(0.1);
      expect(worst(a, m.render(0.5))).toBeLessThan(2e-6);
    }
  });

  test("bus effects, mute and unmute", async () => {
    const k = await kernel();
    const m = mixer();
    k.command([AUDIO_CMD.BUS_FX, 0, 2500, 0.5, 0.7, 0.11, 0.4, 0.6]);
    m.core.handle({ op: "fx", name: "sfx", lowpass: 2500, reverbMix: 0.5, reverbSize: 0.7, echoTime: Math.fround(0.11), echoFeedback: 0.4, echoMix: 0.6 });
    const p = play({ wave: 2, duration: 0.05 });
    k.command(words(p));
    m.core.handle(p);
    expect(worst(k.render(0.6), m.render(0.6))).toBeLessThan(1e-5);
    k.command(words(p));
    m.core.handle(p);
    k.render(0.02);
    m.render(0.02);
    k.command([AUDIO_CMD.MUTE, 1]);
    m.core.handle({ op: "mute", on: true });
    expect(worst(k.render(0.1), m.render(0.1))).toBeLessThan(1e-5);
    k.command([AUDIO_CMD.MUTE, 0]);
    m.core.handle({ op: "mute", on: false });
    expect(worst(k.render(0.3), m.render(0.3))).toBeLessThan(1e-5);
  });

  test("the source text the AudioWorklet runs works on its own", () => {
    const make = new Function(`return (${createMixerCore.toString()})`)() as typeof createMixerCore;
    const a = mixer(make);
    const b = mixer();
    for (const m of [a, b]) m.core.handle(play({ wave: 1 }));
    expect(worst(a.render(0.3), b.render(0.3))).toBe(0);
  });
});

describe("changing a voice while it plays", () => {
  test("stop, volume and pan glide instead of clicking; the voice ends after its fade", () => {
    const steady = jump(play440(() => {}));
    expect(jump(play440((m) => m.core.handle({ op: "stop", id: 1, fade: 0.01 })))).toBeLessThan(steady * 1.6);
    expect(jump(play440((m) => m.core.handle({ op: "set", id: 1, gain: 0.1 })))).toBeLessThan(steady * 1.6);
    expect(jump(play440((m) => m.core.handle({ op: "set", id: 1, pan: 1 })))).toBeLessThan(steady * 1.6);
    const m = mixer();
    m.core.handle(play({ duration: 5 }));
    m.render(0.1003);
    m.core.handle({ op: "stop", id: 1, fade: 0.01 });
    m.render(0.015);
    expect(m.core.active).toBe(0);
    expect(peak(m.render(0.1))).toBe(0);
  });

  /** A tone, changed a tenth of a second in. */
  function play440(change: (m: ReturnType<typeof mixer>) => void): Float32Array {
    const m = mixer();
    m.core.handle(play({ duration: 5 }));
    m.render(0.1);
    const before = m.render(0.01);
    change(m);
    const after = m.render(0.1);
    const all = new Float32Array(before.length + after.length);
    all.set(before);
    all.set(after, before.length);
    return all;
  }

  test("pitch bends a tone; a loop let go ends with its pass", () => {
    const crossings = (a: Float32Array): number => {
      let n = 0;
      for (let i = 2; i < a.length; i += 2) if (a[i - 2]! < 0 && a[i]! >= 0) n++;
      return n;
    };
    const m = mixer();
    m.core.handle(play({ duration: 5 }));
    m.render(0.1);
    m.core.handle({ op: "set", id: 1, pitch: 2 });
    expect(crossings(m.render(0.5))).toBeCloseTo(440, -1);
    const s = mixer();
    s.core.sample(1, tone(4800));
    s.core.handle(play({ sample: 1, loop: true }));
    s.render(0.35);
    expect(s.core.active).toBe(1);
    s.core.handle({ op: "set", id: 1, loop: false });
    s.render(0.1);
    expect(s.core.active).toBe(0);
  });

  test("a voice stopped before it was heard is silent; an unknown id is ignored", () => {
    const m = mixer();
    m.core.handle(play());
    m.core.handle(play({ id: 2, at: 0.2 }));
    m.core.handle({ op: "stop", id: 1, fade: 0.05 });
    m.core.handle({ op: "stop", id: 2, fade: 0.05 });
    m.core.handle({ op: "stop", id: 99, fade: 0.05 });
    m.core.handle({ op: "set", id: 99, gain: 1 });
    expect(peak(m.render(0.4))).toBe(0);
  });
});

describe("buses", () => {
  const level = (setup: (c: MixerCore) => void, o: Partial<Play> = {}): number => {
    const m = mixer();
    setup(m.core);
    m.core.handle(play({ duration: 1, ...o }));
    m.render(0.1);
    return peak(m.render(0.1));
  };
  const plain = level(() => {});

  test("levels multiply up the tree, whatever order the buses were made in", () => {
    const tree = level((c) => {
      c.handle({ op: "bus", name: "radio", parent: "voice", gain: 0.5, input: 1, lowpass: 0, ramp: 0 });
      c.handle({ op: "bus", name: "voice", parent: "sfx", gain: 0.5, input: 1, lowpass: 0, ramp: 0 });
    }, { bus: "radio" });
    expect(tree).toBeCloseTo(plain / 4, 4);
    expect(level((c) => c.handle({ op: "bus", name: "sfx", parent: "master", gain: 0.8, input: 0, lowpass: 0, ramp: 0 }))).toBe(0);
    // A pause silences a bus's own sounds, not those of the buses under it.
    const ui = level((c) => {
      c.handle({ op: "bus", name: "ui", parent: "sfx", gain: 1, input: 1, lowpass: 0, ramp: 0 });
      c.handle({ op: "bus", name: "sfx", parent: "master", gain: 0.8, input: 0, lowpass: 0, ramp: 0 });
    }, { bus: "ui" });
    expect(ui).toBeCloseTo(plain, 5);
  });

  test("a bus low-pass takes the highs and leaves the lows", () => {
    const cut = (c: MixerCore) => c.handle({ op: "bus", name: "sfx", parent: "master", gain: 0.8, input: 1, lowpass: 500, ramp: 0 });
    expect(level(cut, { freq: 4000 })).toBeLessThan(level(() => {}, { freq: 4000 }) * 0.05);
    expect(level(cut, { freq: 60 })).toBeGreaterThan(level(() => {}, { freq: 60 }) * 0.95);
  });

  test("a bus level ramps over the time asked for", () => {
    const m = mixer();
    m.core.handle(play({ duration: 5 }));
    m.render(0.1);
    m.core.handle({ op: "bus", name: "sfx", parent: "master", gain: 0, input: 1, lowpass: 0, ramp: 0.2 });
    m.render(0.09);
    expect(peak(m.render(0.01))).toBeCloseTo(plain / 2, 1);
    m.render(0.11);
    expect(peak(m.render(0.05))).toBe(0);
  });
});
