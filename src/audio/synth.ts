// Sound effects from oscillator envelopes, samples, and a generative music sequencer
// driven by "moods". The sound itself is rendered by the kernel synthesiser behind an
// AudioBackend, so a game sounds the same in a browser and in a native host. Without a
// backend everything is a no-op.

import { Rng } from "../core/rng.ts";
import { AUDIO_CMD, type AudioBackend, type AudioBus, WAVE_ID, type Wave, voiceWords } from "./backend.ts";
import { encodedSeconds } from "./duration.ts";
import { type BusOptions, type DuckOptions, type MixBus, Mixer, SILENT, type SoundHandle, type SoundOptions } from "./mixer.ts";

export type { Wave } from "./backend.ts";

export interface SfxSpec {
  wave?: Wave;
  /** Start frequency in Hz. */
  freq: number;
  /** End frequency; sweeps exponentially when set. */
  freqEnd?: number;
  duration?: number;
  attack?: number;
  /** Release tail after the sustain portion. */
  release?: number;
  volume?: number;
  /** Low-pass cutoff in Hz. */
  lowpass?: number;
  /** Vibrato depth in Hz and rate in Hz. */
  vibrato?: number;
  vibratoRate?: number;
  /** Play the note this many times in a row. */
  repeat?: number;
  repeatGap?: number;
}

export interface MoodSpec {
  tempo: number;
  /** Root frequency in Hz. */
  root: number;
  /** Scale as semitone offsets from the root, e.g. [0, 2, 3, 5, 7, 8, 10] for minor. */
  scale: number[];
  wave?: Wave;
  bassWave?: Wave;
  /** Chance per eighth-note step that the melody plays. */
  density?: number;
  bass?: boolean;
  /** Sustained chord under each bar. */
  pad?: boolean;
  volume?: number;
  lowpass?: number;
  seed?: number;
  /** Kick on the downbeats, snare on the backbeats, a soft hat on every step. */
  drums?: boolean;
  /** Chord roots as scale degrees, one per bar; default [0, 5, 3, 4]. */
  progression?: number[];
  /** Chord tones on the off steps, rising. */
  arp?: boolean;
  /** Extra weight on the kick and bass, 0 to 1. */
  drive?: number;
}

export interface PlayOptions {
  volume?: number;
  /** Frequency multiplier. */
  pitch?: number;
  /** -1 left to 1 right; overrides the position. */
  pan?: number;
  /** World position: panned and attenuated relative to `audio.listener`. */
  x?: number;
  y?: number;
  z?: number;
  /** Loop a sample until `stop`. */
  loop?: boolean;
  /** The bus to play on; the sound's own (`setSound`), else "sfx". */
  bus?: string;
  /** Who gives way at a voice limit; the sound's own, else 0. */
  priority?: number;
}

export interface MoodOptions {
  /** Seconds to crossfade from the mood or music that is playing. */
  crossfade?: number;
}

export interface MusicOptions extends MoodOptions {
  volume?: number;
  loop?: boolean;
}

/** Effects on a bus, applied after its voices are mixed. */
export interface BusEffects {
  /** Low-pass cutoff in Hz; muffles a bus (a pause menu, being underwater). */
  lowpass?: number;
  /** Schroeder reverb: `mix` 0 to 1, `size` 0 (a room) to 1 (a hall). */
  reverb?: { mix: number; size?: number };
  /** A delay line: `time` in seconds, `feedback` 0 to 0.95, `mix` 0 to 1. */
  echo?: { time: number; feedback?: number; mix?: number };
}

/** Where sounds are heard from, for positional playback. */
export interface Listener {
  x: number;
  y: number;
  z?: number;
  /**
   * The unit vector to the listener's right, for a 3D camera: pan then follows the direction
   * to the sound. Without it, pan follows the distance along x, as suits a 2D view.
   */
  right?: { x: number; y: number; z: number };
  /** Distance at which a sound is inaudible; panning reaches full left or right at half of it. */
  range: number;
}

// `play` is an ordinary property at run time, so games can wrap it and tests can spy on it. It is
// declared as an accessor only so that a replacement which returns nothing still typechecks.
export interface AudioEngine {
  /**
   * Play an effect or a sample. The handle stops, moves and changes it while it plays; a
   * caller with no use for that ignores it.
   *
   * A game may replace it with its own function, to layer sounds or pick a take. Return the
   * handle from it if the game uses handles: callers get whatever the replacement returns.
   */
  get play(): (name: string, opts?: PlayOptions) => SoundHandle;
  set play(fn: (name: string, opts?: PlayOptions) => SoundHandle | void);
}

export class AudioEngine {
  private readonly sfx = new Map<string, SfxSpec>();
  private readonly moods = new Map<string, MoodSpec>();
  private readonly sampleIds = new Map<string, number>();
  private nextSampleId = 0;
  /** Streamed tracks by name; they share the id space with samples but live in the kernel's stream table. */
  private readonly streamIds = new Map<string, number>();
  private moodName: string | null = null;
  private mood: MoodSpec | null = null;
  private moodRng = new Rng(1);
  private schedulerId: ReturnType<typeof setInterval> | null = null;
  private nextStep = 0;
  private stepIndex = 0;
  private _muted = false;
  private musicBus: 1 | 2 = 1;
  private musicSample: number | null = null;
  private readonly effects: { sfx: BusEffects | null; music: BusEffects | null } = { sfx: null, music: null };
  /** Set this from the scene (the camera's centre, usually) for positional sounds. */
  listener: Listener = { x: 0, y: 0, range: 1200 };

  private readonly mixer = new Mixer(
    () => this.backend,
    (at, range, near) => this.spatial(at, range, near),
    { levels: (ramp) => this.pushLevels(ramp), filters: () => this.pushFilters(), musicPlaying: () => this.mood !== null || this.musicSample !== null },
  );
  private readonly sampleSeconds = new Map<number, number>();
  /** Clock time the running music crossfade ends. */
  private crossfadeEnds = 0;

  constructor(readonly backend: AudioBackend | null = null) {
    this.play = this.playSound;
  }

  // --- Mixing -------------------------------------------------------------------

  /**
   * A named bus, created on first use. "sfx", "music" and "ui" exist from the start: `sfx`
   * and `music` carry `sfxVolume` and `musicVolume`; `ui` plays through `sfx` and keeps
   * sounding while paused. "master" is above them all.
   */
  bus(name: string, opts?: BusOptions): MixBus {
    return this.mixer.bus(name, opts);
  }

  /** Set a sound's bus, limit, priority and reach. Works for effects and samples, before or after they are defined. */
  setSound(name: string, opts: SoundOptions): void {
    this.mixer.setSound(name, opts);
  }

  /** Lower bus `target` while anything sounds on bus `by` ("music" under "voice"). Returns the undo. */
  duck(target: string, by: string, opts?: DuckOptions): () => void {
    return this.mixer.duck(target, by, opts);
  }

  /** Most sound effects playing at once, 1 to 128; 64 by default. */
  get maxVoices(): number {
    return this.mixer.maxVoices;
  }

  set maxVoices(n: number) {
    this.mixer.maxVoices = n;
  }

  /** Which of the sounds with the lowest priority gives way at a limit; "oldest" by default. */
  get stealing(): "oldest" | "quietest" {
    return this.mixer.steal;
  }

  set stealing(how: "oldest" | "quietest") {
    this.mixer.steal = how;
  }

  /** Sound effects playing now. */
  get voices(): number {
    return this.mixer.count;
  }

  /** Once a frame, called by the App: moves sounds with the listener and releases ducks. */
  update(): void {
    this.mixer.update();
  }

  get available(): boolean {
    return this.backend !== null;
  }

  get unlocked(): boolean {
    return this.backend?.unlocked ?? false;
  }

  get muted(): boolean {
    return this._muted;
  }

  get sfxVolume(): number {
    return this.mixer.bus("sfx").volume;
  }

  set sfxVolume(v: number) {
    this.mixer.bus("sfx").volume = v;
  }

  get musicVolume(): number {
    return this.mixer.bus("music").volume;
  }

  set musicVolume(v: number) {
    this.mixer.bus("music").volume = v;
  }

  private _paused = false;

  /** Scales both buses; the settings shell drives it. */
  get masterVolume(): number {
    return this.mixer.bus("master").volume;
  }

  set masterVolume(v: number) {
    this.mixer.bus("master").volume = v;
  }

  get paused(): boolean {
    return this._paused;
  }

  /** A pause menu's sound: effects silent but for the `ui` bus, music ducked; `resume` restores both. */
  pause(): void {
    this._paused = true;
    this.mixer.setPaused(true);
  }

  resume(): void {
    this._paused = false;
    this.mixer.setPaused(false);
  }

  /** Start output. On the web this must come from a user gesture; the App calls it on the first input. */
  unlock(): void {
    if (!this.backend) return;
    const was = this.backend.unlocked;
    this.backend.unlock();
    if (!was) {
      this.pushLevels(null);
      this.mixer.sync(0);
      this.backend.command([AUDIO_CMD.MUTE, this._muted ? 1 : 0]);
      this.backend.mix?.({ op: "mute", on: this._muted });
      for (const bus of ["sfx", "music"] as const) if (this.effects[bus] || this.mixer.cutoff(bus)) this.pushEffects(bus);
    }
    if (this.mood && this.schedulerId === null) this.startScheduler();
  }

  /**
   * Set (or clear with null) the effects on the sound-effect bus or the music buses. Applied at
   * once when the backend runs, and again when it unlocks.
   */
  setEffects(bus: "sfx" | "music", fx: BusEffects | null): void {
    this.effects[bus] = fx;
    if (this.backend?.unlocked) this.pushEffects(bus);
  }

  getEffects(bus: "sfx" | "music"): BusEffects | null {
    return this.effects[bus];
  }

  private pushEffects(bus: "sfx" | "music"): void {
    const fx = this.effects[bus];
    const own = fx?.lowpass ?? 0;
    // The kernel has one filter per bus: the lowest cutoff on the way to the output.
    const through = this.mixer.cutoff(bus);
    const lowpass = own > 0 && through > 0 ? Math.min(own, through) : own || through;
    const words = (b: number) => [AUDIO_CMD.BUS_FX, b, lowpass, fx?.reverb?.mix ?? 0, fx?.reverb?.size ?? 0.5, fx?.echo?.time ?? 0, fx?.echo?.feedback ?? 0.35, fx?.echo?.mix ?? 0.5];
    if (bus === "sfx") this.backend?.command(words(0));
    else {
      this.backend?.command(words(1));
      this.backend?.command(words(2));
    }
    // The voice mixer filters each bus itself, so it gets only the effects.
    this.backend?.mix?.({ op: "fx", name: bus, lowpass: own, reverbMix: fx?.reverb?.mix ?? 0, reverbSize: fx?.reverb?.size ?? 0.5, echoTime: fx?.echo?.time ?? 0, echoFeedback: fx?.echo?.feedback ?? 0.35, echoMix: fx?.echo?.mix ?? 0.5 });
  }

  /** A bus's own filter changed: the kernel's copy follows. */
  private pushFilters(): void {
    if (!this.backend?.unlocked) return;
    this.pushEffects("music");
    if (!this.backend.mix) this.pushEffects("sfx");
  }

  /** What the music buses play at: the music volume under every bus above it and a pause. */
  private get musicLevel(): number {
    return this.mixer.level("music");
  }

  /** Tell the kernel its levels: at once, or over `ramp` seconds without cutting a crossfade short. */
  private pushLevels(ramp: number | null): void {
    const b = this.backend;
    if (!b) return;
    if (ramp === null) return b.command([AUDIO_CMD.BUS, this.mixer.level("sfx"), this.musicLevel]);
    b.command([AUDIO_CMD.FADE, 0, this.mixer.level("sfx"), ramp]);
    b.command([AUDIO_CMD.FADE, this.musicBus, this.musicLevel, Math.max(ramp, this.crossfadeEnds - b.time())]);
  }

  /** @internal The App hides and shows audio with the page: no frames run, so nothing should sound. */
  setHidden(hidden: boolean): void {
    if (hidden) this.backend?.suspend?.();
    else this.backend?.resume?.();
  }

  setMuted(m: boolean): void {
    this._muted = m;
    this.backend?.command([AUDIO_CMD.MUTE, m ? 1 : 0]);
    this.backend?.mix?.({ op: "mute", on: m });
  }

  toggleMuted(): boolean {
    this.setMuted(!this._muted);
    return this._muted;
  }

  // --- Sound effects ------------------------------------------------------------

  defineSfx(name: string, spec: SfxSpec): void {
    this.sfx.set(name, spec);
  }

  /** Decode an encoded audio file into a playable sample. */
  async loadSample(name: string, bytes: ArrayBuffer): Promise<boolean> {
    if (!this.backend) return false;
    const id = this.sampleIds.get(name) ?? this.nextSampleId++;
    const ok = await this.decode(this.backend, id, bytes, false);
    if (ok) this.sampleIds.set(name, id);
    return ok;
  }

  private async decode(b: AudioBackend, id: number, bytes: ArrayBuffer, music: boolean): Promise<boolean> {
    if (!(await b.loadSample(id, bytes, music))) return false;
    this.sampleSeconds.set(id, b.sampleSeconds?.(id) ?? encodedSeconds(new Uint8Array(bytes)) ?? 1);
    return true;
  }

  hasSample(name: string): boolean {
    return this.sampleIds.has(name);
  }

  /**
   * Load a music track for streaming: the kernel keeps the encoded file and decodes it while
   * it plays, so a track costs its compressed size, not its decoded length. Backends without
   * codecs decode it whole instead, so `playMusic(name)` works either way; `isStreamed(name)`
   * says which happened.
   */
  async loadMusic(name: string, bytes: ArrayBuffer): Promise<boolean> {
    const b = this.backend;
    if (!b) return false;
    const id = this.streamIds.get(name) ?? this.sampleIds.get(name) ?? this.nextSampleId++;
    if (b.loadStream && (await b.loadStream(id, bytes))) {
      this.streamIds.set(name, id);
      this.sampleIds.delete(name);
      return true;
    }
    const ok = await this.decode(b, id, bytes, true);
    if (ok) this.sampleIds.set(name, id);
    return ok;
  }

  isStreamed(name: string): boolean {
    return this.streamIds.has(name);
  }

  /** Drop a streamed track's file from the kernel. */
  unloadMusic(name: string): void {
    const id = this.streamIds.get(name);
    if (id === undefined) return;
    this.backend?.closeStream?.(id);
    this.streamIds.delete(name);
    if (this.musicSample === id) this.musicSample = null;
  }

  /** Pan and attenuation for a position relative to the listener. */
  private spatial(at: { x: number; y: number; z: number }, range: number | undefined, near: number): { pan: number; gain: number } {
    const l = this.listener;
    const reach = Math.max(1, range ?? l.range);
    const dx = at.x - l.x;
    const dy = at.y - l.y;
    const dz = at.z - (l.z ?? 0);
    const dist = Math.hypot(dx, dy, dz);
    const gain = near > 0 ? 1 - Math.max(0, dist - near) / Math.max(1e-6, reach - near) : 1 - dist / reach;
    const side = l.right ? (dist > 0 ? (dx * l.right.x + dy * l.right.y + dz * l.right.z) / dist : 0) : dx / Math.max(1, l.range / 2);
    return { pan: Math.max(-1, Math.min(1, side)), gain: Math.max(0, gain) ** 2 };
  }

  /** `play`, unless the game replaced it. */
  private playSound(name: string, opts: PlayOptions = {}): SoundHandle {
    const b = this.backend;
    if (!b || !b.unlocked) return SILENT;
    const sample = this.sampleIds.get(name);
    const spec = sample === undefined ? this.sfx.get(name) : undefined;
    if (sample === undefined && !spec) {
      console.warn(`[blackiron] sfx "${name}" is not defined`);
      return SILENT;
    }
    const pitch = opts.pitch !== undefined && opts.pitch > 0 ? opts.pitch : 1;
    const loop = opts.loop === true;
    const pan = opts.pan !== undefined ? Math.max(-1, Math.min(1, opts.pan)) : 0;
    const at = opts.pan === undefined && opts.x !== undefined && opts.y !== undefined ? { x: opts.x, y: opts.y, z: opts.z ?? 0 } : null;
    const repeat = Math.max(1, spec?.repeat ?? 1);
    const every = (spec?.duration ?? 0.1) + (spec?.repeatGap ?? 0.05);
    const seconds = sample !== undefined ? (this.sampleSeconds.get(sample) ?? 1) : (repeat - 1) * every + (spec!.attack ?? 0.005) + (spec!.duration ?? 0.1) + (spec!.release ?? 0.08);
    const peak = spec ? (spec.volume ?? 0.5) : 1;
    return this.mixer.play({ name, bus: opts.bus, priority: opts.priority, volume: opts.volume ?? 1, pitch, pan, at, loop, sample: sample ?? null, seconds, peak }, (v) => {
      if (!b.mix) {
        const volume = v.gain * v.share;
        if (sample !== undefined) return b.command([AUDIO_CMD.SAMPLE, 0, 0, sample, volume, pitch, v.pan, loop ? 1 : 0]);
        const now = b.time();
        const cut = v.cutoff > 0 ? { ...spec!, lowpass: spec!.lowpass ? Math.min(spec!.lowpass, v.cutoff) : v.cutoff } : spec!;
        for (let i = 0; i < repeat; i++) this.voice(cut, 0, i === 0 ? 0 : now + i * every, { pitch, pan: v.pan, volume });
        return;
      }
      // The start level shapes the envelope, as in the kernel; from silence, the sound's own does.
      const start = v.gain > 0 ? v.gain : 1;
      const now = b.time();
      for (let i = 0; i < repeat; i++)
        b.mix({
          op: "play", id: v.id, bus: v.bus, at: i === 0 ? 0 : now + i * every, volume: peak * start, base: start, gain: v.gain / start, pan: v.pan, pitch, loop,
          sample: sample ?? null, wave: WAVE_ID[spec?.wave ?? "square"], freq: spec?.freq ?? 0, freqEnd: spec?.freqEnd ?? 0,
          duration: spec?.duration ?? 0.1, attack: spec?.attack ?? 0.005, release: spec?.release ?? 0.08,
          lowpass: spec?.lowpass ?? 0, vibrato: spec?.vibrato ?? 0, vibratoRate: spec?.vibratoRate ?? 6,
        });
    });
  }

  /** Stop every sound on the effect bus, or on the music buses, with an optional fade. */
  stop(what: "sfx" | "music" | "all" = "all", fade = 0.05): void {
    const b = this.backend;
    if (!b) return;
    if (what !== "music") {
      b.command([AUDIO_CMD.STOP_BUS, 0, fade]);
      this.mixer.stopAll(fade);
    }
    if (what !== "sfx") {
      b.command([AUDIO_CMD.STOP_BUS, 1, fade]);
      b.command([AUDIO_CMD.STOP_BUS, 2, fade]);
    }
  }

  /** Queue one note. `at` is on the backend clock; 0 means now. */
  private voice(spec: SfxSpec, bus: AudioBus, at: number, opts: PlayOptions): void {
    this.backend?.command(
      voiceWords(
        {
          wave: spec.wave ?? "square",
          freq: spec.freq,
          freqEnd: spec.freqEnd,
          duration: spec.duration ?? 0.1,
          attack: spec.attack ?? 0.005,
          release: spec.release ?? 0.08,
          volume: (spec.volume ?? 0.5) * (opts.volume ?? 1),
          lowpass: spec.lowpass,
          vibrato: spec.vibrato,
          vibratoRate: spec.vibratoRate ?? 6,
          pitch: opts.pitch ?? 1,
          pan: opts.pan ?? 0,
        },
        at,
        bus,
      ),
    );
  }

  /** Move music to the other bus, fading the old one out and the new one in. */
  private crossfadeMusic(seconds: number): AudioBus {
    const b = this.backend;
    const from = this.musicBus;
    const to: 1 | 2 = from === 1 ? 2 : 1;
    if (b && seconds > 0) {
      b.command([AUDIO_CMD.FADE, from, 0, seconds]);
      b.command([AUDIO_CMD.STOP_BUS, from, seconds]);
      // From silence: the bus may still be at full level from before.
      b.command([AUDIO_CMD.FADE, to, 0, 0]);
      b.command([AUDIO_CMD.FADE, to, this.musicLevel, seconds]);
    } else if (b) {
      b.command([AUDIO_CMD.STOP_BUS, from, 0.05]);
      b.command([AUDIO_CMD.FADE, to, this.musicLevel, 0]);
    }
    this.musicBus = to;
    this.crossfadeEnds = (b?.time() ?? 0) + Math.max(0, seconds);
    return to;
  }

  /** Play a loaded track (streamed or a sample) as music, looping, replacing whatever music plays. */
  playMusic(name: string, opts: MusicOptions = {}): void {
    const b = this.backend;
    const stream = this.streamIds.get(name);
    const sample = stream ?? this.sampleIds.get(name);
    if (!b || sample === undefined) return;
    this.setMood(null);
    const bus = this.crossfadeMusic(opts.crossfade ?? 0);
    this.musicSample = sample;
    b.command([stream !== undefined ? AUDIO_CMD.STREAM : AUDIO_CMD.SAMPLE, 0, bus, sample, opts.volume ?? 1, 1, 0, opts.loop === false ? 0 : 1]);
  }

  stopMusic(fade = 0.5): void {
    this.setMood(null);
    this.musicSample = null;
    this.backend?.command([AUDIO_CMD.STOP_BUS, 1, fade]);
    this.backend?.command([AUDIO_CMD.STOP_BUS, 2, fade]);
  }

  // --- Music -----------------------------------------------------------------------

  defineMood(name: string, spec: MoodSpec): void {
    this.moods.set(name, spec);
  }

  /** Switch the generative music to a mood, or stop it with null. */
  setMood(name: string | null, opts: MoodOptions = {}): void {
    if (name === this.moodName) return;
    const hadMusic = this.mood !== null || this.musicSample !== null;
    this.moodName = name;
    this.mood = name ? (this.moods.get(name) ?? null) : null;
    if (name && !this.mood) console.warn(`[blackiron] mood "${name}" is not defined`);
    this.moodRng = new Rng(this.mood?.seed ?? 5);
    this.stepIndex = 0;
    if (hadMusic && this.backend) {
      if (this.mood) this.crossfadeMusic(opts.crossfade ?? 0);
      else {
        this.backend.command([AUDIO_CMD.STOP_BUS, this.musicBus, opts.crossfade ?? 0.3]);
        this.musicSample = null;
      }
    }
    if (this.mood) {
      this.musicSample = null;
      if (this.backend?.unlocked && this.schedulerId === null) this.startScheduler();
      else if (this.backend?.unlocked) this.nextStep = this.backend.time() + 0.05;
    } else this.stopScheduler();
  }

  get currentMood(): string | null {
    return this.moodName;
  }

  private startScheduler(): void {
    if (!this.backend) return;
    this.nextStep = this.backend.time() + 0.05;
    this.schedulerId = setInterval(() => this.schedule(), 25);
  }

  private stopScheduler(): void {
    if (this.schedulerId !== null) clearInterval(this.schedulerId);
    this.schedulerId = null;
  }

  private schedule(): void {
    const b = this.backend;
    const mood = this.mood;
    if (!b || !mood || !b.unlocked) return;
    const stepDur = 60 / mood.tempo / 2;
    const now = b.time();
    if (this.nextStep < now - 1) this.nextStep = now + 0.05;
    while (this.nextStep < now + 0.15) {
      this.playStep(this.stepIndex, this.nextStep, stepDur);
      this.nextStep += stepDur;
      this.stepIndex++;
    }
  }

  private playStep(step: number, at: number, stepDur: number): void {
    const mood = this.mood as MoodSpec;
    const r = this.moodRng;
    const vol = mood.volume ?? 0.35;
    const bar = Math.floor(step / 8);
    const inBar = step % 8;
    const semis = mood.scale;
    const freqOf = (degree: number, octave = 0) => mood.root * 2 ** ((semis[((degree % semis.length) + semis.length) % semis.length] + 12 * (octave + Math.floor(degree / semis.length))) / 12);
    const prog = mood.progression ?? [0, 5, 3, 4];
    const chordRoot = prog[bar % prog.length];
    const drive = mood.drive ?? 0.5;
    if (mood.drums) {
      if (inBar === 0 || inBar === 4 || (inBar === 7 && r.chance(0.25))) this.voice({ wave: "sine", freq: 130, freqEnd: 38, duration: 0.09, attack: 0.002, release: 0.08, volume: vol * (0.55 + drive * 0.4), lowpass: 400 }, this.musicBus, at, {});
      if (inBar === 2 || inBar === 6) this.voice({ wave: "noise", freq: 1800, freqEnd: 500, duration: 0.06, attack: 0.002, release: 0.09, volume: vol * 0.28, lowpass: 3200 }, this.musicBus, at, {});
      this.voice({ wave: "noise", freq: 7000, freqEnd: 5000, duration: 0.015, attack: 0.001, release: 0.02, volume: vol * (inBar % 2 ? 0.05 : 0.09), lowpass: 9000 }, this.musicBus, at, {});
    }
    if (mood.arp && inBar % 2 === 1) {
      const tone = [0, 2, 4, 7][Math.floor(inBar / 2) % 4];
      this.voice({ wave: mood.wave ?? "triangle", freq: freqOf(chordRoot + tone, 1), duration: stepDur * 0.9, attack: 0.01, release: 0.12, volume: vol * 0.22, lowpass: mood.lowpass ?? 2400 }, this.musicBus, at, {});
    }
    if ((mood.pad ?? true) && inBar === 0) {
      for (const d of [chordRoot, chordRoot + 2, chordRoot + 4]) {
        this.voice({ wave: "triangle", freq: freqOf(d, 0), duration: stepDur * 7.5, attack: 0.4, release: 0.6, volume: vol * 0.18, lowpass: mood.lowpass ?? 900 }, this.musicBus, at, {});
      }
    }
    if ((mood.bass ?? true) && (inBar === 0 || inBar === 4 || (inBar === 6 && r.chance(0.3)))) {
      this.voice({ wave: mood.bassWave ?? "triangle", freq: freqOf(chordRoot, -1), duration: stepDur * 1.5, attack: 0.01, release: 0.2, volume: vol * 0.5, lowpass: 600 }, this.musicBus, at, {});
    }
    if (r.chance(mood.density ?? 0.45)) {
      const degree = chordRoot + r.pick([0, 2, 4, 1, 3, 7, 9]);
      const octave = r.chance(0.25) ? 2 : 1;
      this.voice(
        { wave: mood.wave ?? "sine", freq: freqOf(degree, octave), duration: stepDur * r.pick([0.5, 0.9, 1.8]), attack: 0.02, release: 0.35, volume: vol * 0.4, lowpass: mood.lowpass ?? 2400, vibrato: 3, vibratoRate: 5 },
        this.musicBus,
        at + (r.chance(0.2) ? stepDur * 0.5 : 0),
        {},
      );
    }
  }

  destroy(): void {
    this.stopScheduler();
    this.backend?.command([AUDIO_CMD.STOP]);
    this.backend?.destroy();
  }
}
