// Runtime audit: music levels, and the web backend against a stand-in AudioContext.

import { afterEach, describe, expect, test } from "bun:test";
import { AUDIO_CMD, type AudioBackend, AudioEngine } from "../src/audio/index.ts";
import { WorkletBackend } from "../src/audio/worklet.ts";

class Recorder implements AudioBackend {
  readonly kind = "native" as const;
  unlocked = true;
  commands: number[][] = [];
  unlock() {}
  time() { return 0; }
  command(w: ArrayLike<number>) { this.commands.push(Array.from(w)); }
  async loadSample() { return true; }
  destroy() {}
}

/** Bus levels after the commands, as the kernel applies them once every fade has run. */
function levels(commands: number[][]): number[] {
  const bus = [0.8, 0.5, 0.5];
  for (const c of commands) {
    if (c[0] === AUDIO_CMD.BUS) [bus[0], bus[1], bus[2]] = [c[1]!, c[2]!, c[2]!];
    if (c[0] === AUDIO_CMD.FADE) bus[c[1]!] = c[2]!;
  }
  return bus;
}

describe("music level", () => {
  for (const crossfade of [0, 1.5])
    test(`starting a track keeps the master volume and the pause (crossfade ${crossfade})`, async () => {
      const b = new Recorder();
      const a = new AudioEngine(b);
      await a.loadSample("theme", new ArrayBuffer(8));
      a.musicVolume = 0.6;
      a.masterVolume = 0;
      a.playMusic("theme", { crossfade });
      const bus = b.commands.at(-1)![2]!;
      expect(levels(b.commands)[bus]).toBe(0);
      a.masterVolume = 0.5;
      a.pause();
      a.playMusic("theme", { crossfade });
      expect(levels(b.commands)[b.commands.at(-1)![2]!]).toBeCloseTo(0.6 * 0.5 * 0.35);
    });

  test("a crossfade brings the new track up from silence", async () => {
    const b = new Recorder();
    const a = new AudioEngine(b);
    await a.loadSample("theme", new ArrayBuffer(8));
    a.playMusic("theme", { crossfade: 2 });
    const bus = b.commands.at(-1)![2]!;
    const fades = b.commands.filter((c) => c[0] === AUDIO_CMD.FADE && c[1] === bus);
    expect(fades).toEqual([[AUDIO_CMD.FADE, bus, 0, 0], [AUDIO_CMD.FADE, bus, 0.5, 2]]);
  });
});

describe("web backend", () => {
  const g = globalThis as { AudioContext?: unknown };
  const before = g.AudioContext;
  const warn = console.warn;
  afterEach(() => {
    g.AudioContext = before;
    console.warn = warn;
  });

  class Context {
    static last: Context;
    state = "running";
    resumes = 0;
    currentTime = 0;
    audioWorklet: unknown = undefined;
    constructor() { Context.last = this; }
    async resume() { this.resumes++; this.state = "running"; }
    async suspend() { this.state = "suspended"; }
    async close() { this.state = "closed"; }
  }

  test("without AudioWorklet (a plain-http page) sounds are dropped, not hoarded", async () => {
    g.AudioContext = Context;
    console.warn = () => {};
    const backend = new WorkletBackend();
    const audio = new AudioEngine(backend);
    audio.defineSfx("shot", { freq: 200 });
    audio.unlock();
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 5000; i++) audio.play("shot");
    expect((backend as unknown as { queue: unknown[] }).queue.length).toBe(0);
    audio.destroy();
  });

  test("a gesture revives a context iOS interrupted (a call, another app's sound)", () => {
    g.AudioContext = Context;
    console.warn = () => {};
    const backend = new WorkletBackend();
    backend.unlock();
    Context.last.state = "interrupted";
    backend.unlock();
    expect(Context.last.resumes).toBe(1);
    expect(backend.unlocked).toBe(true);
    backend.destroy();
  });

  test("suspend stops the clock and resume restores it, without starting audio by itself", async () => {
    g.AudioContext = Context;
    console.warn = () => {};
    const backend = new WorkletBackend() as WorkletBackend & { suspend(): void; resume(): void };
    backend.suspend();
    backend.resume();
    expect(backend.ctx).toBeNull();
    backend.unlock();
    backend.suspend();
    expect(backend.unlocked).toBe(false);
    backend.resume();
    expect(backend.unlocked).toBe(true);
    // Never unlocked by a gesture: coming back must not try to start it.
    Context.last.state = "suspended";
    const n = Context.last.resumes;
    backend.resume();
    expect(Context.last.resumes).toBe(n);
    backend.destroy();
  });
});
