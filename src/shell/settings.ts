// Settings: what every game lets a player change, stored once and applied to the engine.
// Volumes reach the audio buses, screen shake and reduced motion reach cameras and scene
// transitions, text size scales the theme's font, bindings reach the action map, and the
// set of tutorial hints already seen lives here too. Games add their own fields through
// `extra` and read them back with `get`.

import type { App } from "../app/app.ts";
import type { FontSpec } from "../render/types.ts";
import { type Store, type StoreBackend, createStore } from "../save/store.ts";

export interface SettingsData {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  /** 0 disables camera shake, 1 leaves it as the game asks. */
  screenShake: number;
  /** Shorter scene transitions and a hint to games to calm their effects. */
  reducedMotion: boolean;
  /** The player set `reducedMotion` here; until then it follows the system's setting. */
  motionChosen?: boolean;
  /** Multiplies the theme font size; 1 is the game's own size. */
  textScale: number;
  /** Per-action bindings that replace the game's defaults. */
  bindings: Record<string, string[]>;
  seenHints: string[];
  /** Game-defined settings. */
  extra: Record<string, number | string | boolean>;
}

export interface SettingsOptions {
  /** Store key; one per game by default. */
  key?: string;
  defaults?: Partial<SettingsData>;
  backend?: StoreBackend;
}

const VERSION = 1;

export function defaultSettings(): SettingsData {
  return { masterVolume: 1, musicVolume: 0.8, sfxVolume: 1, muted: false, screenShake: 1, reducedMotion: false, textScale: 1, bindings: {}, seenHints: [], extra: {} };
}

/** What the game itself chose, per App, so that any number of Settings scale and reset from it rather than from each other. */
interface Usual {
  /** The game's font, and the one shown after scaling it. */
  font: FontSpec | "pixel";
  shown: FontSpec | "pixel" | null;
  /** The game's codes for each action, and the codes last put in their place. */
  keys: Map<string, { codes: string[]; bound: string }>;
}

const usualOf = new WeakMap<App, Usual>();

export class Settings {
  readonly store: Store<SettingsData>;
  data: SettingsData;
  private readonly usual: Usual;
  private readonly initial: () => SettingsData;
  private readonly listeners = new Set<(data: SettingsData) => void>();

  constructor(
    readonly app: App,
    opts: SettingsOptions = {},
  ) {
    const defaults = { ...defaultSettings(), ...opts.defaults };
    this.initial = () => ({ ...defaults, bindings: { ...defaults.bindings }, seenHints: [...defaults.seenHints], extra: { ...defaults.extra } });
    this.store = createStore<SettingsData>({
      key: opts.key ?? "settings",
      version: VERSION,
      initial: this.initial,
      validate: (d) => typeof d === "object" && d !== null,
      backend: opts.backend,
    });
    this.data = this.repaired(this.store.load());
    // Saved on before this field existed: it can only have been the player's choice.
    if (this.data.reducedMotion && !this.initial().reducedMotion) this.data.motionChosen = true;
    this.usual = usualOf.get(app) ?? { font: app.theme.font, shown: null, keys: new Map() };
    usualOf.set(app, this.usual);
    for (const action of app.input.actions()) this.usualKeys(action);
    this.apply();
  }

  /** Saved settings with every missing or damaged field at its default, so one bad value costs only itself. */
  private repaired(saved: SettingsData): SettingsData {
    const out = this.initial() as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(saved)) {
      const usual = out[key];
      if (value === null || value === undefined) continue;
      if (usual !== undefined && (typeof value !== typeof usual || Array.isArray(value) !== Array.isArray(usual))) continue;
      out[key] = value;
    }
    const data = out as unknown as SettingsData;
    data.bindings = Object.fromEntries(Object.entries(data.bindings).filter(([, codes]) => Array.isArray(codes)));
    return data;
  }

  /** Change fields, apply them to the engine and save. */
  set(patch: Partial<SettingsData>): void {
    Object.assign(this.data, patch);
    if (patch.reducedMotion !== undefined) this.data.motionChosen = true;
    this.apply();
    // What the system asked for is not the player's choice, so it is not saved as one.
    this.store.save(this.data.motionChosen ? this.data : { ...this.data, reducedMotion: false });
    for (const l of this.listeners) l(this.data);
  }

  /** A game-defined setting. */
  get<T extends number | string | boolean>(name: string, fallback: T): T {
    const v = this.data.extra[name];
    return (v === undefined ? fallback : v) as T;
  }

  setExtra(name: string, value: number | string | boolean): void {
    this.set({ extra: { ...this.data.extra, [name]: value } });
  }

  onChange(cb: (data: SettingsData) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** The game's own codes for an action; what is bound now, unless a Settings bound it. */
  private usualKeys(action: string): string[] {
    const now = this.app.input.bindingsOf(action);
    const known = this.usual.keys.get(action);
    if (known && known.bound === now.join()) return known.codes;
    this.usual.keys.set(action, { codes: now, bound: now.join() });
    return now;
  }

  private bindKeys(action: string, codes: string[]): void {
    const usual = this.usualKeys(action);
    this.app.input.bind(action, codes);
    this.usual.keys.set(action, { codes: usual, bound: this.app.input.bindingsOf(action).join() });
  }

  private bindUsualKeys(): void {
    for (const action of [...this.usual.keys.keys()]) this.bindKeys(action, this.usualKeys(action));
  }

  /** Push every field into the engine: audio, accessibility, theme font, bindings. */
  apply(): void {
    const d = this.data;
    const audio = this.app.audio;
    audio.masterVolume = d.masterVolume;
    audio.musicVolume = d.musicVolume;
    audio.sfxVolume = d.sfxVolume;
    audio.setMuted(d.muted);
    const a = this.app.accessibility;
    a.shakeScale = d.screenShake;
    if (!d.motionChosen) d.reducedMotion = this.app.systemReducedMotion || this.initial().reducedMotion;
    a.reducedMotion = d.reducedMotion;
    this.app.onSystemReducedMotion = () => this.apply();
    // The player's own choice on top of the system's text size (Dynamic Type, browser font size).
    const textScale = d.textScale * this.app.screen.systemTextScale;
    a.textScale = textScale;
    this.app.onSystemTextScale = () => this.apply();
    const u = this.usual;
    // The game may have set another font since; scale that one from here on.
    if (this.app.theme.font !== u.shown) u.font = this.app.theme.font;
    const base = u.font;
    if (base !== "pixel") this.app.setTheme({ font: { ...base, size: Math.max(6, Math.round(base.size * textScale)) } });
    u.shown = this.app.theme.font;
    for (const [action, codes] of Object.entries(d.bindings)) this.bindKeys(action, codes);
  }

  /** The codes an action answers to right now. */
  bindingsOf(action: string): string[] {
    return this.app.input.bindingsOf(action);
  }

  /** Replace an action's bindings. Pass the game's default to clear the override. */
  rebind(action: string, codes: string[]): void {
    const bindings = { ...this.data.bindings, [action]: codes };
    this.set({ bindings });
  }

  /** Every action back to the game's defaults. */
  resetBindings(): void {
    this.bindUsualKeys();
    this.set({ bindings: {} });
  }

  defaultBindingsOf(action: string): string[] {
    return [...(this.usual.keys.get(action)?.codes ?? [])];
  }

  hintSeen(id: string): boolean {
    return this.data.seenHints.includes(id);
  }

  markHintSeen(id: string): void {
    if (this.hintSeen(id)) return;
    this.set({ seenHints: [...this.data.seenHints, id] });
  }

  resetHints(): void {
    this.set({ seenHints: [] });
  }

  /** Everything back to defaults (bindings included). */
  reset(): void {
    this.bindUsualKeys();
    this.data = this.initial();
    this.set({});
  }
}

export function createSettings(app: App, opts: SettingsOptions = {}): Settings {
  return new Settings(app, opts);
}
