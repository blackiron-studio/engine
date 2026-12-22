// The engine's side of mixing: named buses, a handle for every playing sound, limits on how
// many sound at once, and ducking. A backend with a voice mixer (the web) carries all of it
// out. One without (the native hosts today) gets the closest it can do; docs/AUDIO.md lists
// the differences.

import type { AudioBackend } from "./backend.ts";
import type { MixMessage } from "./mixer-dsp.ts";

export interface BusOptions {
  /** The bus this one plays into; "master" by default. */
  parent?: string;
  /** 1 by default. */
  volume?: number;
  muted?: boolean;
  /** Low-pass cutoff in Hz; 0 for none. */
  lowpass?: number;
  /** Level while `audio.pause()` is on. By default the parent's: silent, except `music` (0.35) and `ui` (1). */
  whenPaused?: number;
}

export interface SoundOptions {
  /** The bus it plays on; "sfx" by default. */
  bus?: string;
  /** Most copies playing at once; no limit of its own by default. */
  max?: number;
  /** At a limit, a sound only takes the place of one with the same or a lower priority. 0 by default. */
  priority?: number;
  /** Distance at which it is inaudible; the listener's range by default. */
  range?: number;
  /** Distance up to which it plays at full volume; 0 by default. */
  near?: number;
}

export interface DuckOptions {
  /** Level the ducked bus drops to, as a share of its own; 0.35 by default. */
  level?: number;
  /** Seconds down, and back up. */
  attack?: number;
  release?: number;
}

/** A named volume that sounds and other buses play through. Get one from `audio.bus(name)`. */
export class MixBus {
  /** @internal Level from ducking, and the one used while paused (null: the parent's). */
  duck = 1;
  /** @internal */
  pausedLevel: number | null = null;
  private _parent: string | null;
  private _volume = 1;
  private _muted = false;
  private _lowpass = 0;

  /** @internal */
  constructor(
    private readonly mixer: Mixer,
    readonly name: string,
    parent: string | null,
    readonly maxVolume = Infinity,
  ) {
    this._parent = parent;
  }

  /** The bus this one plays into; null only for "master". */
  get parent(): string | null {
    return this._parent;
  }

  set parent(name: string | null) {
    if (this.name === "master" || name === null) throw new RangeError(`Bus "${this.name}" ${name === null ? "needs a parent" : "has no parent"}`);
    for (let b: MixBus | undefined = this.mixer.bus(name); b; b = b._parent === null ? undefined : this.mixer.bus(b._parent)) if (b === this) throw new RangeError(`Bus "${this.name}" cannot play into itself through "${name}"`);
    this._parent = name;
    this.mixer.changed(this);
  }

  get volume(): number {
    return this._volume;
  }

  set volume(v: number) {
    if (!Number.isFinite(v)) return;
    this._volume = Math.max(0, Math.min(this.maxVolume, v));
    this.mixer.changed(this);
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(m: boolean) {
    this._muted = m;
    this.mixer.changed(this);
  }

  /** Low-pass cutoff in Hz; 0 for none. */
  get lowpass(): number {
    return this._lowpass;
  }

  set lowpass(hz: number) {
    if (!Number.isFinite(hz)) return;
    this._lowpass = Math.max(0, hz);
    this.mixer.changed(this, true);
  }

  /** @internal Its own level, without its parents or a pause. */
  get gain(): number {
    return this._muted ? 0 : this._volume * this.duck;
  }
}

interface Voice {
  id: number;
  name: string;
  bus: MixBus;
  priority: number;
  /** Peak of the sound itself, before the play options. */
  peak: number;
  volume: number;
  pitch: number;
  pan: number;
  at: { x: number; y: number; z: number } | null;
  /** Follows the listener: a loop, or a sound that has been moved. */
  follow: boolean;
  range: number | undefined;
  near: number;
  loop: boolean;
  sample: boolean;
  /** What the backend was last told. */
  gain: number;
  sentPan: number;
  /** Clock time it ends; Infinity for a loop. */
  ends: number;
  /** Seconds one pass of a sample lasts at pitch 1, for a loop that is let run out. */
  seconds: number;
  started: number;
  alive: boolean;
}

/**
 * One playing sound. Safe to keep and use after the sound has ended, when it does nothing.
 * On a host that cannot reach a voice once it plays (`controllable` is false) changes are
 * remembered but not heard.
 */
export class SoundHandle {
  /** @internal */
  constructor(
    private readonly mixer: Mixer | null = null,
    private readonly voice: Voice | null = null,
  ) {}

  /** Whether it still sounds. False from the start when it was not played (locked audio, a limit, out of range). */
  get playing(): boolean {
    return !!this.voice && this.mixer!.isPlaying(this.voice);
  }

  /** Whether this host can change the sound while it plays. */
  get controllable(): boolean {
    return !!this.voice && this.mixer!.controls;
  }

  get volume(): number {
    return this.voice?.volume ?? 0;
  }

  set volume(v: number) {
    if (this.voice && Number.isFinite(v)) this.mixer!.adjust(this.voice, { volume: Math.max(0, v) });
  }

  /** Frequency or speed multiplier. */
  get pitch(): number {
    return this.voice?.pitch ?? 1;
  }

  set pitch(v: number) {
    if (this.voice && Number.isFinite(v) && v > 0) this.mixer!.adjust(this.voice, { pitch: v });
  }

  /** -1 left to 1 right. Setting it drops the position. */
  get pan(): number {
    return this.voice?.pan ?? 0;
  }

  set pan(v: number) {
    if (this.voice && Number.isFinite(v)) this.mixer!.adjust(this.voice, { pan: Math.max(-1, Math.min(1, v)) });
  }

  get loop(): boolean {
    return this.voice?.loop ?? false;
  }

  /** Samples only: false lets the current pass run out, true keeps it going. */
  set loop(on: boolean) {
    if (this.voice) this.mixer!.adjust(this.voice, { loop: on });
  }

  /** Move it in the world; from then on it follows `audio.listener` too. */
  setPosition(x: number, y: number, z = 0): void {
    if (this.voice && [x, y, z].every(Number.isFinite)) this.mixer!.adjust(this.voice, { at: { x, y, z } });
  }

  /** Fade out over `fade` seconds and end. */
  stop(fade = 0.03): void {
    if (this.voice) this.mixer!.stop(this.voice, Number.isFinite(fade) ? Math.max(0.002, fade) : 0.03);
  }
}

/** Returned for a sound that was not played: every call on it does nothing. */
export const SILENT = new SoundHandle();

export interface PlayRequest {
  name: string;
  bus?: string;
  priority?: number;
  volume: number;
  pitch: number;
  pan: number;
  /** World position, and whether to pan and attenuate by it. */
  at: { x: number; y: number; z: number } | null;
  loop: boolean;
  /** A sample, with its length when known, or a synthesised sound. */
  sample: number | null;
  seconds: number;
  peak: number;
}

/** Where the engine tells a voice's level and pan from. */
export type Spatialise = (at: { x: number; y: number; z: number }, range: number | undefined, near: number) => { pan: number; gain: number };

interface Duck {
  target: string;
  by: string;
  level: number;
  attack: number;
  release: number;
  on: boolean;
}

/** @internal The AudioEngine owns one; games use `audio.bus`, `audio.duck` and the handles. */
export class Mixer {
  private readonly buses = new Map<string, MixBus>();
  private readonly sounds = new Map<string, SoundOptions>();
  private voices: Voice[] = [];
  private ducks: Duck[] = [];
  private nextId = 1;
  private paused = false;
  private readonly warned = new Set<string>();
  /** Set once a game chooses a cap: hosts that cannot steal then refuse sounds over it. */
  private cap: number | null = null;
  steal: "oldest" | "quietest" = "oldest";

  constructor(
    private readonly backend: () => AudioBackend | null,
    private readonly spatial: Spatialise,
    /** Tell the kernel its bus levels (over `ramp` seconds when given) and its filters. */
    private readonly kernel: { levels(ramp: number | null): void; filters(): void; musicPlaying(): boolean },
  ) {
    const master = new MixBus(this, "master", null, 1);
    master.pausedLevel = 0;
    this.buses.set("master", master);
    for (const [name, parent, volume, paused] of [["sfx", "master", 0.8, null], ["music", "master", 0.5, 0.35], ["ui", "sfx", 1, 1]] as const) {
      const b = new MixBus(this, name, parent);
      (b as unknown as { _volume: number })._volume = volume;
      b.pausedLevel = paused;
      this.buses.set(name, b);
    }
  }

  get controls(): boolean {
    return !!this.backend()?.mix;
  }

  get maxVoices(): number {
    return this.cap ?? 64;
  }

  set maxVoices(n: number) {
    if (Number.isFinite(n)) this.cap = Math.max(1, Math.min(128, Math.floor(n)));
  }

  // --- Buses ------------------------------------------------------------------------

  /** The bus of this name, created under `master` (or `parent`) the first time. */
  bus(name: string, opts?: BusOptions): MixBus {
    let b = this.buses.get(name);
    if (!b) {
      b = new MixBus(this, name, "master");
      this.buses.set(name, b);
      if (!opts) this.changed(b);
    }
    if (opts) {
      if (opts.parent !== undefined) b.parent = opts.parent;
      if (opts.volume !== undefined) b.volume = opts.volume;
      if (opts.muted !== undefined) b.muted = opts.muted;
      if (opts.whenPaused !== undefined) b.pausedLevel = Math.max(0, opts.whenPaused);
      if (opts.lowpass !== undefined) b.lowpass = opts.lowpass;
      this.changed(b);
    }
    return b;
  }

  private chain(name: string): MixBus[] {
    const out: MixBus[] = [];
    for (let b = this.buses.get(name); b; b = b.parent === null ? undefined : this.buses.get(b.parent)) out.push(b);
    return out;
  }

  /** What a pause leaves of the sounds on a bus. */
  private input(name: string): number {
    if (!this.paused) return 1;
    return this.chain(name).find((b) => b.pausedLevel !== null)!.pausedLevel!;
  }

  /** A bus's level at the output: its own, every parent's, and the pause. */
  level(name: string): number {
    let v = 1;
    for (const b of this.chain(name)) v *= b.gain;
    return v * this.input(name);
  }

  /** The lowest cutoff a bus plays through; 0 for none. */
  cutoff(name: string, except: MixBus[] = []): number {
    let hz = 0;
    for (const b of this.chain(name)) if (b.lowpass > 0 && !except.includes(b)) hz = hz > 0 ? Math.min(hz, b.lowpass) : b.lowpass;
    return hz;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.sync();
    this.kernel.levels(null);
  }

  changed(b: MixBus, filter = false): void {
    if (!this.buses.has(b.name)) return;
    this.send(b, 0.01);
    // The kernel plays the music, and all effects on hosts without buses.
    if (!this.chain("music").includes(b) && !this.chain("sfx").includes(b)) return;
    this.kernel.levels(null);
    if (filter) this.kernel.filters();
  }

  private send(b: MixBus, ramp: number): void {
    this.backend()?.mix?.({ op: "bus", name: b.name, parent: b.parent, gain: b.gain, input: this.input(b.name), lowpass: b.lowpass, ramp });
  }

  /** Send every bus, as on unlock. */
  sync(ramp = 0.01): void {
    if (this.controls) for (const b of this.buses.values()) this.send(b, ramp);
  }

  // --- Sounds -----------------------------------------------------------------------

  setSound(name: string, opts: SoundOptions): void {
    this.sounds.set(name, { ...this.sounds.get(name), ...opts });
  }

  sound(name: string): SoundOptions {
    return this.sounds.get(name) ?? {};
  }

  private now(): number {
    return this.backend()?.time() ?? 0;
  }

  isPlaying(v: Voice): boolean {
    if (v.alive && this.now() >= v.ends) this.end(v);
    return v.alive;
  }

  private end(v: Voice): void {
    v.alive = false;
    const i = this.voices.indexOf(v);
    if (i >= 0) this.voices.splice(i, 1);
  }

  private prune(): void {
    const now = this.now();
    for (let i = this.voices.length - 1; i >= 0; i--) if (now >= this.voices[i]!.ends) this.end(this.voices[i]!);
  }

  get count(): number {
    this.prune();
    return this.voices.length;
  }

  /** The voice to give up for a new one, or null when every one matters more. */
  private victim(from: Voice[], priority: number): Voice | null {
    let pick: Voice | null = null;
    const loud = (v: Voice): number => v.peak * v.gain * this.level(v.bus.name);
    for (const v of from) {
      if (v.priority > priority) continue;
      // `voices` runs from oldest to newest, so the first of equals is the oldest.
      if (!pick || v.priority < pick.priority || (v.priority === pick.priority && this.steal === "quietest" && loud(v) < loud(pick))) pick = v;
    }
    return pick;
  }

  /** Make room for a sound; false when it has to give way. */
  private admit(name: string, priority: number): boolean {
    this.prune();
    const max = this.sound(name).max;
    const makeRoom = (from: Voice[], limit: number): boolean => {
      if (from.length < limit) return true;
      const v = this.controls ? this.victim(from, priority) : null;
      if (!v) return false;
      this.stop(v, 0.01);
      return true;
    };
    if (max !== undefined && !makeRoom(this.voices.filter((v) => v.name === name), max)) return false;
    // Without a cap of the game's own, a host that cannot steal leaves the kernel to replace its oldest voice.
    return (this.cap === null && !this.controls) || makeRoom(this.voices, this.maxVoices);
  }

  /**
   * Start a sound. `emit` hands it to the backend with the level it starts at, which on a
   * host without buses already holds what its bus adds to the kernel's effect bus.
   */
  play(r: PlayRequest, emit: (v: { id: number; bus: string; gain: number; share: number; pan: number; cutoff: number }) => void): SoundHandle {
    const cfg = this.sound(r.name);
    let bus = this.buses.get(r.bus ?? cfg.bus ?? "sfx");
    if (!bus) {
      const name = (r.bus ?? cfg.bus)!;
      if (!this.warned.has(name)) console.warn(`[blackiron] audio bus "${name}" does not exist; playing on "sfx"`);
      this.warned.add(name);
      bus = this.buses.get("sfx")!;
    }
    const s = r.at ? this.spatial(r.at, cfg.range, cfg.near ?? 0) : { pan: r.pan, gain: 1 };
    // Out of earshot: a one-shot is over before it matters, a loop may come closer.
    if (s.gain <= 0 && !(r.loop && this.controls)) return SILENT;
    const priority = r.priority ?? cfg.priority ?? 0;
    if (!this.admit(r.name, priority)) return SILENT;
    const started = this.now();
    const loop = r.loop && r.sample !== null;
    const v: Voice = {
      id: this.nextId++, name: r.name, bus, priority, peak: r.peak, volume: r.volume, pitch: r.pitch, pan: s.pan, at: r.at, follow: loop && r.at !== null,
      range: cfg.range, near: cfg.near ?? 0, loop, sample: r.sample !== null, gain: r.volume * s.gain, sentPan: s.pan,
      ends: loop ? Infinity : started + (r.sample === null ? r.seconds : r.seconds / r.pitch) + 0.02, seconds: r.seconds, started, alive: true,
    };
    this.voices.push(v);
    let share = 1;
    let cutoff = 0;
    if (!this.controls && bus.name !== "sfx") {
      const base = this.level("sfx");
      share = base > 0 ? this.level(bus.name) / base : 0;
      cutoff = this.cutoff(bus.name, this.chain("sfx"));
    }
    emit({ id: v.id, bus: bus.name, gain: v.gain, share, pan: v.pan, cutoff });
    this.runDucks();
    return new SoundHandle(this, v);
  }

  adjust(v: Voice, to: { volume?: number; pitch?: number; pan?: number; loop?: boolean; at?: { x: number; y: number; z: number } }): void {
    if (!this.isPlaying(v)) return;
    if (to.volume !== undefined) v.volume = to.volume;
    if (to.pan !== undefined) {
      v.pan = to.pan;
      v.at = null;
      v.follow = false;
    }
    if (to.at) {
      v.at = to.at;
      v.follow = true;
    }
    if (to.pitch !== undefined) {
      if (this.controls && v.sample && v.ends !== Infinity) v.ends = this.now() + ((v.ends - this.now()) * v.pitch) / to.pitch;
      v.pitch = to.pitch;
      this.message({ op: "set", id: v.id, pitch: to.pitch });
    }
    if (to.loop !== undefined && v.sample && to.loop !== v.loop) {
      v.loop = to.loop;
      // Where the current pass stands is only known to the mixer: allow for a whole one.
      if (this.controls) v.ends = to.loop ? Infinity : this.now() + v.seconds / v.pitch + 0.02;
      this.message({ op: "set", id: v.id, loop: to.loop });
    }
    this.place(v);
  }

  /** Send a voice's level and pan when they moved. */
  private place(v: Voice): void {
    let gain = v.volume;
    if (v.at) {
      const s = this.spatial(v.at, v.range, v.near);
      gain *= s.gain;
      v.pan = s.pan;
    }
    if (Math.abs(gain - v.gain) < 1e-4 && gain !== 0 && Math.abs(v.pan - v.sentPan) < 1e-3) return;
    if (gain === v.gain && v.pan === v.sentPan) return;
    v.gain = gain;
    v.sentPan = v.pan;
    this.message({ op: "set", id: v.id, gain, pan: v.pan });
  }

  stop(v: Voice, fade: number): void {
    // Without a mixer the voice plays on, and `playing` keeps saying so.
    if (!v.alive || !this.controls) return;
    this.message({ op: "stop", id: v.id, fade });
    this.end(v);
    this.runDucks();
  }

  stopAll(fade: number): void {
    this.message({ op: "stop", id: null, fade: Math.max(0.002, fade) });
    for (const v of this.voices) v.alive = false;
    this.voices = [];
    this.runDucks();
  }

  private message(m: MixMessage): void {
    this.backend()?.mix?.(m);
  }

  // --- Ducking ----------------------------------------------------------------------

  duck(target: string, by: string, opts: DuckOptions = {}): () => void {
    if (this.chain(by).includes(this.bus(target))) throw new RangeError(`Bus "${by}" plays through "${target}": ducking it would duck "${by}" too`);
    const level = opts.level ?? 0.35;
    const d: Duck = { target, by, level: Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0.35, attack: opts.attack ?? 0.08, release: opts.release ?? 0.5, on: false };
    this.ducks.push(d);
    this.runDucks();
    return () => {
      const i = this.ducks.indexOf(d);
      if (i < 0) return;
      this.ducks.splice(i, 1);
      if (d.on) this.applyDuck(d.target, d.release);
    };
  }

  private sounding(name: string): boolean {
    const under = (b: MixBus): boolean => this.chain(b.name).some((p) => p.name === name);
    return (under(this.buses.get("music")!) && this.kernel.musicPlaying()) || this.voices.some((v) => v.gain > 0 && under(v.bus));
  }

  private runDucks(): void {
    for (const d of this.ducks) {
      const on = this.sounding(d.by);
      if (on === d.on) continue;
      d.on = on;
      this.applyDuck(d.target, on ? d.attack : d.release);
    }
  }

  private applyDuck(target: string, ramp: number): void {
    const b = this.bus(target);
    let level = 1;
    for (const d of this.ducks) if (d.on && d.target === target) level = Math.min(level, d.level);
    if (b.duck === level) return;
    b.duck = level;
    this.send(b, ramp);
    this.kernel.levels(ramp);
  }

  /** Once a frame: forget sounds that ended, move the ones that follow the listener, release ducks. */
  update(): void {
    if (this.voices.length === 0 && this.ducks.length === 0) return;
    this.prune();
    for (const v of this.voices) if (v.follow) this.place(v);
    this.runDucks();
  }
}
