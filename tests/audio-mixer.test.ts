// Handles, buses, voice limits and ducking through the AudioEngine: on a backend that mixes
// voices (the web's mixer, rendered here) and on one that only takes kernel commands.

import { describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { AUDIO_CMD, type AudioBackend, AudioEngine } from "../src/audio/index.ts";
import { encodedSeconds } from "../src/audio/duration.ts";
import { createMixerCore, type MixMessage } from "../src/audio/mixer-dsp.ts";

const RATE = 48000;

/** A backend like the native hosts': commands in, nothing back. */
class Commands implements AudioBackend {
  readonly kind = "native" as const;
  unlocked = true;
  t = 0;
  commands: number[][] = [];
  unlock() {}
  time() { return this.t; }
  command(w: ArrayLike<number>) { this.commands.push(Array.from(w)); }
  async loadSample() { return true; }
  destroy() {}
  of(op: number): number[][] { return this.commands.filter((c) => c[0] === op); }
}

/** A backend like the web's, with its real mixer run by `advance`. */
class Mixing extends Commands {
  core = createMixerCore(RATE);
  messages: MixMessage[] = [];
  private frame = 0;
  override time() { return this.frame / RATE; }
  mix(m: MixMessage) { this.messages.push(m); this.core.handle(m); }
  override async loadSample(id?: number) { this.core.sample(id!, Float32Array.from({ length: RATE }, (_, i) => Math.sin(i * 0.05) * 0.5)); return true; }
  sampleSeconds() { return 1; }
  /** Left and right peaks over `seconds`. */
  advance(seconds: number): [number, number] {
    const peak: [number, number] = [0, 0];
    for (const end = this.frame + seconds * RATE; this.frame < end; this.frame += 128) {
      const l = new Float32Array(128);
      const r = new Float32Array(128);
      this.core.render(this.frame, l, r, 128);
      for (let i = 0; i < 128; i++) {
        peak[0] = Math.max(peak[0], Math.abs(l[i]!));
        peak[1] = Math.max(peak[1], Math.abs(r[i]!));
      }
    }
    return peak;
  }
}

async function engine<B extends Commands>(b: B) {
  const a = new AudioEngine(b);
  a.unlock();
  // Backends start unlocked here, so the levels a first gesture sends are pushed by hand.
  if (b instanceof Mixing) (a as unknown as { mixer: { sync(r: number): void } }).mixer.sync(0);
  a.defineSfx("beep", { wave: "sine", freq: 440, duration: 0.4, attack: 0.001, release: 0.1, volume: 0.5 });
  a.defineSfx("long", { wave: "sine", freq: 440, duration: 30, attack: 0.001, release: 0.1, volume: 0.5 });
  await a.loadSample("engine", new ArrayBuffer(8));
  return { a, b, step: (s: number) => { const p = b instanceof Mixing ? b.advance(s) : [0, 0]; a.update(); return p as [number, number]; } };
}

describe("handles", () => {
  test("playing follows the sound, and a handle outlives it harmlessly", async () => {
    const { a, b, step } = await engine(new Mixing());
    const h = a.play("beep");
    expect([h.playing, h.controllable, a.voices]).toEqual([true, true, 1]);
    step(0.4);
    expect(h.playing).toBe(true);
    step(0.2);
    expect([h.playing, a.voices, b.core.active]).toEqual([false, 0, 0]);
    const next = a.play("long");
    const sent = b.messages.length;
    h.volume = 0;
    h.pitch = 3;
    h.pan = 1;
    h.loop = true;
    h.setPosition(5, 5);
    h.stop();
    expect(b.messages.length).toBe(sent);
    expect(next.playing).toBe(true);
    next.stop(0.01);
    expect(next.playing).toBe(false);
    step(0.03);
    expect(b.core.active).toBe(0);
  });

  test("a sound that could not play gives a silent handle", async () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const { a } = await engine(new Mixing());
      for (const h of [new AudioEngine(null).play("x"), a.play("missing"), a.play("beep", { x: 9999, y: 0 })]) {
        h.volume = 1;
        h.stop();
        expect([h.playing, h.controllable]).toEqual([false, false]);
      }
    } finally {
      console.warn = warn;
    }
  });

  test("volume, pan and pitch change what is heard", async () => {
    const { a, step } = await engine(new Mixing());
    const h = a.play("long", { volume: 0.8 });
    const [full] = step(0.1);
    h.volume = 0.2;
    step(0.05);
    expect(step(0.1)[0]).toBeCloseTo(full / 4, 2);
    h.volume = 0.8;
    h.pan = -1;
    step(0.1);
    const [l, r] = step(0.1);
    expect(l).toBeGreaterThan(full);
    expect(r).toBeLessThan(0.002);
    // A sample at twice the speed ends in half the time.
    const s = a.play("engine");
    s.pitch = 2;
    step(0.45);
    expect(s.playing).toBe(true);
    step(0.1);
    expect(s.playing).toBe(false);
  });

  test("a sound started silent can be brought up", async () => {
    const { a, step } = await engine(new Mixing());
    const h = a.play("engine", { loop: true, volume: 0 });
    expect(step(0.1)[0]).toBe(0);
    h.volume = 1;
    step(0.05);
    expect(step(0.1)[0]).toBeGreaterThan(0.2);
  });

  test("a loop runs until it is stopped or let go", async () => {
    const { a, step } = await engine(new Mixing());
    const h = a.play("engine", { loop: true });
    step(3.5);
    expect([h.playing, h.loop]).toEqual([true, true]);
    h.loop = false;
    step(1.1);
    expect(h.playing).toBe(false);
    const other = a.play("engine", { loop: true });
    a.stop("sfx");
    step(0.1);
    expect(other.playing).toBe(false);
  });
});

describe("position", () => {
  test("loops follow the listener, come into earshot, and pan; one-shots stay as they started", async () => {
    const { a, b, step } = await engine(new Mixing());
    a.listener = { x: 0, y: 0, range: 1000 };
    const loop = a.play("engine", { loop: true, x: 5000, y: 0 });
    expect(loop.playing).toBe(true);
    expect(step(0.1)).toEqual([0, 0]);
    a.listener.x = 4900;
    a.update();
    step(0.1);
    const [l, r] = step(0.1);
    expect(r).toBeGreaterThan(l);
    expect(loop.pan).toBeCloseTo(0.2);
    a.listener.x = 0;
    step(0.1);
    loop.setPosition(-250, 0);
    step(0.1);
    const [l2, r2] = step(0.1);
    expect(l2).toBeGreaterThan(r2);
    loop.stop();
    const shot = a.play("beep", { x: 100, y: 0 });
    const sent = b.messages.length;
    a.listener.x = 90;
    a.update();
    expect(b.messages.length).toBe(sent);
    expect(shot.pan).toBeCloseTo(0.2);
  });

  test("3D: height counts, pan follows the listener's right, and a sound may set its own reach", async () => {
    const { a, b } = await engine(new Mixing());
    const gain = () => (b.messages.at(-1) as Extract<MixMessage, { op: "play" }>).base;
    a.listener = { x: 0, y: 0, z: 0, range: 100, right: { x: 0, y: 0, z: 1 } };
    const h = a.play("beep", { x: 0, y: 30, z: 40 });
    expect(gain()).toBeCloseTo(0.25);
    expect(h.pan).toBeCloseTo(0.8);
    a.setSound("beep", { range: 20, near: 10 });
    a.play("beep", { x: 9, y: 0, z: 0 });
    expect(gain()).toBeCloseTo(1);
    a.play("beep", { x: 15, y: 0, z: 0 });
    expect(gain()).toBeCloseTo(0.25);
    expect(a.play("beep", { x: 25, y: 0, z: 0 }).playing).toBe(false);
  });
});

describe("buses", () => {
  test("sfx, music and ui start at today's levels and share the old volume settings", async () => {
    const { a, step } = await engine(new Mixing());
    expect([a.bus("sfx").volume, a.bus("music").volume, a.bus("master").volume, a.bus("ui").parent]).toEqual([0.8, 0.5, 1, "sfx"]);
    a.play("long");
    const [sfx] = step(0.2);
    a.stop("sfx");
    step(0.2);
    a.play("long", { bus: "ui" });
    expect(step(0.2)[0]).toBeCloseTo(sfx, 5);
    a.sfxVolume = 0.4;
    step(0.05);
    expect(step(0.1)[0]).toBeCloseTo(sfx / 2, 3);
    expect(a.bus("sfx").volume).toBe(0.4);
    a.bus("master").volume = 7;
    expect(a.masterVolume).toBe(1);
  });

  test("a pause silences effects but not the interface", async () => {
    const { a, step } = await engine(new Mixing());
    a.play("long");
    step(0.1);
    a.pause();
    step(0.05);
    expect(step(0.1)[0]).toBe(0);
    a.play("beep", { bus: "ui" });
    expect(step(0.1)[0]).toBeGreaterThan(0.1);
    a.resume();
    step(0.6);
    expect(step(0.1)[0]).toBeGreaterThan(0.1);
  });

  test("a bus of the game's own has a parent, a volume, a mute and a filter", async () => {
    const { a, step } = await engine(new Mixing());
    const voice = a.bus("voice", { parent: "sfx", volume: 0.5 });
    a.setSound("long", { bus: "voice" });
    a.play("long");
    const [half] = step(0.2);
    expect(half).toBeCloseTo((0.5 * 0.8 * 0.5) / Math.SQRT2, 2);
    voice.muted = true;
    step(0.05);
    expect(step(0.1)[0]).toBe(0);
    voice.muted = false;
    voice.lowpass = 60;
    step(0.2);
    expect(step(0.1)[0]).toBeLessThan(half * 0.05);
    expect(() => (a.bus("sfx").parent = "voice")).toThrow("into itself");
    expect(() => (a.bus("master").parent = "sfx")).toThrow("no parent");
  });

  test("an unknown bus warns once and plays on sfx", async () => {
    const { a, b } = await engine(new Mixing());
    const warn = console.warn;
    let warnings = 0;
    console.warn = () => void warnings++;
    a.play("beep", { bus: "typo" });
    a.play("beep", { bus: "typo" });
    console.warn = warn;
    expect(warnings).toBe(1);
    expect((b.messages.at(-1) as { bus: string }).bus).toBe("sfx");
  });

  test("changing a bus the music does not play through leaves a crossfade alone", async () => {
    const { a, b } = await engine(new Mixing());
    a.bus("master");
    a.bus("voice", { parent: "master" });
    await a.loadMusic("theme", new ArrayBuffer(8));
    a.playMusic("theme", { crossfade: 3 });
    b.commands.length = 0;
    a.bus("voice").volume = 0.2;
    expect(b.commands).toEqual([]);
    a.bus("music").lowpass = 700;
    expect(b.of(AUDIO_CMD.BUS_FX).map((c) => c.slice(0, 3))).toEqual([[8, 1, 700], [8, 2, 700]]);
  });
});

describe("voice limits", () => {
  test("the cap gives up the oldest of the least important, and never something more important", async () => {
    const { a, step } = await engine(new Mixing());
    a.maxVoices = 3;
    const boss = a.play("long", { priority: 5 });
    const first = a.play("long");
    const second = a.play("long");
    step(0.05);
    const third = a.play("long");
    expect([boss, first, second, third].map((h) => h.playing)).toEqual([true, false, true, true]);
    expect(a.play("beep", { priority: -1 }).playing).toBe(false);
    const alarm = a.play("beep", { priority: 9 });
    expect([boss, second, third, alarm].map((h) => h.playing)).toEqual([true, false, true, true]);
    expect(a.voices).toBe(3);
  });

  test("or the quietest", async () => {
    const { a } = await engine(new Mixing());
    a.maxVoices = 2;
    a.stealing = "quietest";
    const loud = a.play("long");
    const faint = a.play("long", { volume: 0.1 });
    a.play("long");
    expect([loud.playing, faint.playing]).toEqual([true, false]);
  });

  test("a sound's own limit counts only itself", async () => {
    const { a } = await engine(new Mixing());
    a.setSound("beep", { max: 2 });
    const other = a.play("long");
    const shots = [a.play("beep"), a.play("beep"), a.play("beep")];
    expect(shots.map((h) => h.playing)).toEqual([false, true, true]);
    expect(other.playing).toBe(true);
  });

  test("a stolen voice fades rather than cutting off", async () => {
    const { a, b } = await engine(new Mixing());
    a.maxVoices = 1;
    a.play("long");
    b.advance(0.05);
    a.play("beep");
    expect(b.messages.find((m) => m.op === "stop")).toEqual({ op: "stop", id: 1, fade: 0.01 });
    expect(b.core.active).toBe(2);
    b.advance(0.02);
    expect(b.core.active).toBe(1);
  });
});

describe("ducking", () => {
  test("music drops while a line plays and comes back after it", async () => {
    const { a, b, step } = await engine(new Mixing());
    a.bus("voice");
    const undo = a.duck("music", "voice", { level: 0.4, attack: 0.1, release: 0.6 });
    a.play("beep");
    expect(b.of(AUDIO_CMD.FADE)).toEqual([]);
    a.play("beep", { bus: "voice" });
    expect(b.of(AUDIO_CMD.FADE).at(-1)).toEqual([AUDIO_CMD.FADE, 1, 0.2, 0.1]);
    step(0.3);
    expect(b.of(AUDIO_CMD.FADE).at(-1)![2]).toBeCloseTo(0.2);
    step(0.3);
    expect(b.of(AUDIO_CMD.FADE).at(-1)).toEqual([AUDIO_CMD.FADE, 1, 0.5, 0.6]);
    a.play("beep", { bus: "voice" });
    undo();
    expect(b.of(AUDIO_CMD.FADE).at(-1)![2]).toBe(0.5);
    const n = b.commands.length;
    a.play("beep", { bus: "voice" });
    expect(b.commands.length).toBe(n);
  });

  test("effects can duck too, and a duck does not cut a crossfade short", async () => {
    const { a, b, step } = await engine(new Mixing());
    a.bus("voice");
    a.duck("sfx", "voice", { level: 0.1, attack: 0.02 });
    a.play("long");
    const [full] = step(0.2);
    a.play("beep", { bus: "voice", volume: 0.001 });
    step(0.05);
    expect(step(0.1)[0]).toBeCloseTo(full / 10, 2);
    a.duck("music", "voice");
    await a.loadMusic("theme", new ArrayBuffer(8));
    a.playMusic("theme", { crossfade: 4 });
    a.play("beep", { bus: "voice" });
    step(0.01);
    expect(b.of(AUDIO_CMD.FADE).at(-1)![3]).toBeGreaterThan(3.9);
    expect(() => a.duck("sfx", "ui")).toThrow("plays through");
  });
});

describe("a host that only takes kernel commands", () => {
  test("a plain play sends exactly what it always has", async () => {
    const { a, b } = await engine(new Commands());
    b.commands.length = 0;
    const h = a.play("beep", { volume: 0.5, pitch: 1.5, pan: 0.5 });
    a.play("engine", { loop: true });
    a.update();
    expect(b.commands).toEqual([
      [AUDIO_CMD.VOICE, 0, 0, 0, 440, 0, 0.4, 0.001, 0.1, 0.25, 0, 0, 6, 1.5, 0.5],
      [AUDIO_CMD.SAMPLE, 0, 0, 1 - 1, 1, 1, 0, 1],
    ]);
    // Nothing reaches the voice again, and the handle does not pretend otherwise.
    h.stop();
    h.volume = 0;
    expect(b.commands).toHaveLength(2);
    expect([h.playing, h.controllable]).toEqual([true, false]);
    b.t = 0.6;
    expect(h.playing).toBe(false);
  });

  test("a bus's level and filter are folded into the sound as it starts", async () => {
    const { a, b } = await engine(new Commands());
    a.bus("voice", { parent: "sfx", volume: 0.5, lowpass: 900 });
    b.commands.length = 0;
    a.play("beep", { bus: "voice" });
    expect([b.commands[0]![9], b.commands[0]![10]]).toEqual([0.25, 900]);
  });

  test("over a limit the new sound is refused; without one the kernel keeps its own rule", async () => {
    const { a, b } = await engine(new Commands());
    for (let i = 0; i < 80; i++) a.play("long");
    expect(b.of(AUDIO_CMD.VOICE)).toHaveLength(80);
    a.stop("sfx");
    a.maxVoices = 2;
    expect([a.play("long"), a.play("long"), a.play("long", { priority: 9 })].map((h) => h.playing)).toEqual([true, true, false]);
  });

  test("ducking works on whole buses", async () => {
    const { a, b } = await engine(new Commands());
    a.bus("voice");
    a.duck("music", "voice", { level: 0.4 });
    a.play("beep", { bus: "voice" });
    expect(b.of(AUDIO_CMD.FADE).at(-1)).toEqual([AUDIO_CMD.FADE, 1, 0.2, 0.08]);
    b.t = 1;
    a.update();
    expect(b.of(AUDIO_CMD.FADE).at(-1)![2]).toBe(0.5);
  });

  test("lengths come from the file: WAV, Ogg and MP3", () => {
    const wav = new Uint8Array(44 + 96000);
    const v = new DataView(wav.buffer);
    const put = (at: number, s: string, to = wav) => [...s].forEach((c, i) => (to[at + i] = c.charCodeAt(0)));
    put(0, "RIFF"); put(8, "WAVE"); put(12, "fmt "); v.setUint32(16, 16, true); v.setUint32(28, 96000, true); put(36, "data"); v.setUint32(40, 96000, true);
    expect(encodedSeconds(wav)).toBe(1);
    const ogg = new Uint8Array(400);
    put(0, "OggS", ogg); ogg[26] = 1; put(29, "vorbis", ogg);
    new DataView(ogg.buffer).setUint32(40, 44100, true);
    put(300, "OggS", ogg); new DataView(ogg.buffer).setUint32(306, 88200, true);
    expect(encodedSeconds(ogg)).toBe(2);
    const mp3 = new Uint8Array(16000);
    mp3.set([0xff, 0xfb, 0x90, 0]);
    expect(encodedSeconds(mp3)).toBe(1);
    for (const junk of [new Uint8Array(0), new Uint8Array(200), wav.slice(0, 20), ogg.slice(0, 30)]) expect(encodedSeconds(junk)).toBeNull();
  });
});

test("the App moves sounds and releases ducks every frame", async () => {
  const app = await App.create({ headless: true, config: { fps: false } });
  let updates = 0;
  app.audio.update = () => void updates++;
  app.frame(1 / 60);
  app.frame(1 / 60);
  expect(updates).toBe(2);
  app.destroy();
});
