// Bakes every registered sprite, the font, and a few engine built-ins into RGBA texture
// sheets with shelf packing: one when they fit, more when they do not. Runs anywhere:
// browser, tests, CLI.

import { animationDefs, defineAnimation, getSpriteDef } from "./sprites.ts";
import { type AtlasSheet, MAX_SHEETS, makeSheet, sheetPixels } from "./sheets.ts";
import type { TextureFormat } from "./texture-codec.ts";
import { defineRigManifest, rigEntries } from "./rigs.ts";
import { defineAnimationSet, defineHitbox, definePoints, spriteSetMetadata } from "./spritesets.ts";
import { Painter } from "./painter.ts";
import { Pen } from "./vector.ts";
import { FONT_CHARS, FONT_H, FONT_W, glyphKey, glyphRows } from "./font.ts";
import { type SpriteDef, paintContextFor, spriteDefs } from "./sprites.ts";
import { type SpriteStyle, applyStyle } from "./style.ts";

// Source loaders register more than pixels. Preserve this state even when the
// runtime does not decode a single source sheet (web packs and native builds).
function atlasRuntime() {
  return { version: 1 as const, rigs: rigEntries(), animations: animationDefs(), ...spriteSetMetadata() };
}
export type AtlasRuntime = ReturnType<typeof atlasRuntime>;

/** What is registered now, for `atlasManifest` to leave out of a group's own file. */
export const atlasRuntimeSnapshot = (): AtlasRuntime => atlasRuntime();

/** The entries of `now` that `before` did not have. */
function runtimeSince(before: AtlasRuntime, now: AtlasRuntime): AtlasRuntime {
  const names = (list: readonly (readonly [string, unknown])[]) => new Set(list.map(([name]) => name));
  const rigs = names(before.rigs), hitboxes = names(before.hitboxes), points = names(before.points);
  const animations = new Set(before.animations.map((a) => a.name)), sets = new Set(before.sets.map((s) => s.name));
  return {
    ...now,
    rigs: now.rigs.filter(([name]) => !rigs.has(name)),
    animations: now.animations.filter((a) => !animations.has(a.name)),
    sets: now.sets.filter((s) => !sets.has(s.name)),
    hitboxes: now.hitboxes.filter(([name]) => !hitboxes.has(name)),
    points: now.points.filter(([name]) => !points.has(name)),
  };
}

function installRuntime(data: AtlasRuntime): void {
  if (data.version !== 1) throw Error("Unsupported atlas runtime metadata");
  const sets = data.sets.map(set => ({ ...set, events: new Map(set.events) }));
  for (const [name, rig] of data.rigs) defineRigManifest(name, rig);
  for (const [name, rect] of data.hitboxes) defineHitbox(name, rect);
  for (const [name, points] of data.points) definePoints(name, points);
  for (const set of sets) defineAnimationSet(set);
  // A set also defines plain clips. Restore precise frame durations last.
  for (const a of data.animations) defineAnimation(a.name, a.frames, a.fps, a.loop, a.durations);
}

export interface Region {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Texture coordinates. The integer part of `u0` and `u1` is the sheet, so they pass 1 on later sheets. */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Origin offset in pixels from the top-left of the region. */
  ox: number;
  oy: number;
  /**
   * Texels per logical unit. `w`, `h`, `ox` and `oy` are logical; `x` and `y` are atlas texels,
   * and the texel size is w * density. 1 (pixel art) when absent.
   */
  density?: number;
  /** Sample with linear filtering by default: smooth, high-resolution art. */
  smooth?: boolean;
  /** The texture sheet it is on; 0 when absent. */
  sheet?: number;
}

/** Texel width and height of a region. */
export const texelSize = (r: Region): [number, number] => [Math.round(r.w * (r.density ?? 1)), Math.round(r.h * (r.density ?? 1))];

/**
 * Nine regions slicing `r` with a border of `inset` logical units, in reading order. They keep
 * the region's density and smoothness, so a high-resolution panel stays crisp when stretched.
 * (The atlas size, once needed here, now follows from the region and is ignored.)
 */
export function sliceNine(r: Region, inset: number, _atlasW?: number, _atlasH?: number): Region[] {
  const d = r.density ?? 1;
  const [tw, th] = texelSize(r);
  const i = Math.max(0, Math.min(Math.round(inset * d), Math.floor(tw / 2), Math.floor(th / 2)));
  const xs = [r.x, r.x + i, r.x + tw - i, r.x + tw];
  const ys = [r.y, r.y + i, r.y + th - i, r.y + th];
  const du = (r.u1 - r.u0) / tw, dv = (r.v1 - r.v0) / th;
  const us = [r.u0, r.u0 + i * du, r.u1 - i * du, r.u1];
  const vs = [r.v0, r.v0 + i * dv, r.v1 - i * dv, r.v1];
  const parts: Region[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const x0 = xs[col];
      const x1 = xs[col + 1];
      const y0 = ys[row];
      const y1 = ys[row + 1];
      parts.push({ name: `${r.name}#${row}${col}`, x: x0, y: y0, w: (x1 - x0) / d, h: (y1 - y0) / d, u0: us[col], v0: vs[row], u1: us[col + 1], v1: vs[row + 1], ox: 0, oy: 0, density: r.density, smooth: r.smooth, ...(r.sheet ? { sheet: r.sheet } : {}) });
    }
  }
  return parts;
}

export interface BakeOptions {
  /** Explicit packing width cap; omitted means automatic growth. */
  maxWidth?: number;
  /** Maximum texture width and height supported by the target. Default 4096. */
  maxTextureSize?: number;
  /** Sheets the art may spread over when it does not fit one; default 64, and 1 makes that an error. */
  maxSheets?: number;
  /** Texels between sprites: 2 by default, 8 on sheets with mipmaps and 4 on ones to be compressed. */
  padding?: number;
  /** Which loading group to bake; the main atlas by default. Only picks from the registry, not from `defs`. */
  group?: string;
  /** Put smooth art on sheets of its own, spaced and aligned for mipmaps, so it shrinks cleanly. */
  mipmaps?: boolean;
  /** Put smooth art on sheets of its own that a build can compress. */
  compress?: boolean;
  /** Explicit sprite list; defaults to the registry. */
  defs?: SpriteDef[];
  /** Include the built-in font glyphs. Default true. */
  font?: boolean;
  /** Include `__white`, `__blob`, `__missing`. Default true. */
  builtins?: boolean;
  /** Imported images to pack next to the painted sprites. */
  images?: { name: string; w: number; h: number; data: Uint8ClampedArray; origin: [number, number]; style?: SpriteStyle; normal?: Uint8ClampedArray | "bevel"; edge?: SpriteEdge; density?: number; smooth?: boolean }[];
}

/**
 * What the padding around a sprite holds. "extrude" repeats the sprite's edge texels one
 * texel outward, so a tile drawn at any scale never blends with the clear gap at its edge (the
 * seams between tiles). "clear" keeps the gap transparent, which an outline material needs to
 * find a sprite's silhouette. "auto", the default, extrudes sprites whose whole border is
 * opaque (tiles, panels) and clears the rest (characters, props).
 */
export type SpriteEdge = "auto" | "extrude" | "clear";

/** Whether every border texel of a painter is fully opaque: a tile, not a prop. */
export function opaqueEdged(p: Painter): boolean {
  const { width: w, height: h, data: d } = p;
  if (w < 2 || h < 2) return false;
  for (let x = 0; x < w; x++) if (d[x * 4 + 3] !== 255 || d[((h - 1) * w + x) * 4 + 3] !== 255) return false;
  for (let y = 0; y < h; y++) if (d[y * w * 4 + 3] !== 255 || d[(y * w + w - 1) * 4 + 3] !== 255) return false;
  return true;
}

/** Repeat the edge texels of the `w` by `h` block at (x, y) `n` texels outward, corners included. */
function extrudeEdges(dst: Uint8ClampedArray, W: number, x: number, y: number, w: number, h: number, n: number): void {
  for (let i = 0; i < n; i++) extrudeOnce(dst, W, x - i, y - i, w + i * 2, h + i * 2);
}

function extrudeOnce(dst: Uint8ClampedArray, W: number, x: number, y: number, w: number, h: number): void {
  const at = (xx: number, yy: number) => (yy * W + xx) * 4;
  dst.copyWithin(at(x, y - 1), at(x, y), at(x + w, y));
  dst.copyWithin(at(x, y + h), at(x, y + h - 1), at(x + w, y + h - 1));
  for (let yy = y - 1; yy <= y + h; yy++) {
    dst.copyWithin(at(x - 1, yy), at(x, yy), at(x + 1, yy));
    dst.copyWithin(at(x + w, yy), at(x + w - 1, yy), at(x + w, yy));
  }
}

export class Atlas {
  private regions = new Map<string, Region>();
  private warned = new Set<string>();
  /** The texture sheets by number; null where a loading group was let go. The first is the main one. */
  readonly sheets: (AtlasSheet | null)[];
  /** Goes up whenever art is added or removed, for code that keeps regions. */
  version = 0;
  /** Reads groups a build painted ahead of time; without it they are painted when asked for. */
  prebaked: PrebakedGroups | null = null;
  private readonly groups = new Map<string, { names: string[]; sheets: number[] }>();
  /** The sheet numbers each group had last, so that art still on screen fits when it returns. */
  private readonly lastSheets = new Map<string, number[]>();
  readonly missing: Region;
  /** Texture coordinate of a guaranteed-white texel, used for untextured rects. */
  readonly whiteU: number;
  readonly whiteV: number;

  constructor(
    /** Size of the first sheet. */
    readonly width: number,
    readonly height: number,
    data: Uint8ClampedArray,
    regions: Region[],
    /** Normal maps laid out like `data`; transparent where a sprite has none. Null when no sprite has one. */
    normals: Uint8ClampedArray | null = null,
    /** Every sheet, the first included, when there is more to say than its pixels. */
    sheets?: AtlasSheet[],
  ) {
    this.sheets = sheets ?? [makeSheet(0, width, height, data, normals)];
    for (const r of regions) this.regions.set(r.name, r);
    this.missing = this.regions.get("__missing") ?? regions[0];
    const white = this.regions.get("__white");
    this.whiteU = white ? (white.u0 + white.u1) / 2 : 0;
    this.whiteV = white ? (white.v0 + white.v1) / 2 : 0;
  }

  /** Pixels of the first sheet; the others are in `sheets`. */
  get data(): Uint8ClampedArray {
    return sheetPixels(this.sheets[0] as AtlasSheet) ?? new Uint8ClampedArray(this.width * this.height * 4);
  }

  get normals(): Uint8ClampedArray | null {
    return sheetPixels(this.sheets[0] as AtlasSheet, "normals");
  }

  /** The sheet a region is on, or null once its group was let go. */
  sheetOf(r: Region): AtlasSheet | null {
    return this.sheets[r.sheet ?? 0] ?? null;
  }

  /** Loading groups present, in the order they were added. */
  loadedGroups(): string[] {
    return [...this.groups.keys()];
  }

  hasGroup(name: string): boolean {
    return this.groups.has(name);
  }

  /**
   * Take in a group baked on its own; returns the sheets to upload. Its sprites are found by
   * name from now on. The App's `loadArt` does this and the upload.
   */
  addGroup(name: string, group: Atlas): AtlasSheet[] {
    if (this.groups.has(name)) throw new Error(`Art group "${name}" is already loaded`);
    const regions = group.all();
    const taken = regions.find((r) => this.regions.has(r.name));
    if (taken) throw new Error(`Art group "${name}" defines "${taken.name}", which is already loaded`);
    const from = group.sheets.filter((s): s is AtlasSheet => !!s);
    const to = this.freeSheets(name, from.length);
    const moved = new Map<number, AtlasSheet>();
    from.forEach((s, i) => {
      moved.set(s.index, s);
      s.index = to[i];
      s.group = name;
      this.sheets[to[i]] = s;
    });
    for (const r of regions) {
      const s = moved.get(r.sheet ?? 0) as AtlasSheet;
      this.regions.set(r.name, placeRegion({ ...r }, s.index, s.width, s.height));
      this.warned.delete(r.name);
    }
    this.groups.set(name, { names: regions.map((r) => r.name), sheets: to });
    this.lastSheets.set(name, to);
    this.version++;
    return from;
  }

  /** Forget a group's sprites and sheets; returns the sheet numbers to free on the GPU. */
  removeGroup(name: string): number[] {
    const g = this.groups.get(name);
    if (!g) return [];
    this.groups.delete(name);
    for (const n of g.names) this.regions.delete(n);
    for (const s of g.sheets) this.sheets[s] = null;
    this.version++;
    return g.sheets;
  }

  /** Numbers for `count` new sheets: the ones the group had before, else never used ones, else free ones. */
  private freeSheets(name: string, count: number): number[] {
    const last = this.lastSheets.get(name);
    if (last && last.length === count && last.every((i) => !this.sheets[i])) return last;
    const out: number[] = [];
    for (let i = this.sheets.length; i < MAX_SHEETS && out.length < count; i++) out.push(i);
    for (let i = 1; i < this.sheets.length && out.length < count; i++) if (!this.sheets[i]) out.push(i);
    if (out.length < count) throw new RangeError(`Art group "${name}" needs ${count} texture sheets, and ${MAX_SHEETS - this.sheets.filter(Boolean).length} of ${MAX_SHEETS} are free; unload another group first`);
    // Holes would read as undefined.
    while (this.sheets.length <= Math.max(...out)) this.sheets.push(null);
    return out;
  }

  has(name: string): boolean {
    return this.regions.has(name);
  }

  /** Look up a region by sprite name. Unknown names return a magenta placeholder once-warned. */
  region(name: string): Region {
    const r = this.regions.get(name);
    if (r) return r;
    if (!this.warned.has(name)) {
      this.warned.add(name);
      const group = getSpriteDef(name)?.group;
      console.warn(`[blackiron] sprite "${name}" is not in the atlas${group && !this.groups.has(group) ? `: its art group "${group}" is not loaded` : ""}`);
    }
    return this.missing;
  }

  glyph(ch: string): Region {
    return this.regions.get(`__g:${glyphKey(ch)}`) ?? this.missing;
  }

  names(): string[] {
    return [...this.regions.keys()];
  }

  all(): Region[] {
    return [...this.regions.values()];
  }

  /** Rebuild an atlas from a manifest plus raw RGBA, for prebaked art shipped with a native build. */
  static fromManifest(manifest: { width: number; height: number; sprites: Record<string, { x: number; y: number; w: number; h: number; ox: number; oy: number; density?: number; smooth?: boolean; sheet?: number }>; normals?: boolean; runtime?: AtlasRuntime }, data: Uint8ClampedArray, normals: Uint8ClampedArray | null = null, sheets?: AtlasSheet[]): Atlas {
    const regions: Region[] = [];
    for (const [name, s] of Object.entries(manifest.sprites)) {
      const region: Region = { name, x: s.x, y: s.y, w: s.w, h: s.h, u0: 0, v0: 0, u1: 0, v1: 0, ox: s.ox, oy: s.oy };
      if (s.density && s.density !== 1) region.density = s.density;
      if (s.smooth) region.smooth = true;
      const sheet = s.sheet ? sheets?.[s.sheet] : manifest;
      if (!sheet) throw new Error(`Atlas manifest puts "${name}" on sheet ${s.sheet}, which it does not have`);
      regions.push(placeRegion(region, s.sheet ?? 0, sheet.width, sheet.height));
    }
    if (manifest.runtime) installRuntime(manifest.runtime);
    return new Atlas(manifest.width, manifest.height, data, regions, normals, sheets);
  }

  /** Copy one region back out as a painter; used by the CLI's per-sprite export. */
  extract(name: string): Painter {
    const r = this.region(name);
    const [tw, th] = texelSize(r);
    const p = new Painter(tw, th);
    p.density = r.density ?? 1;
    const sheet = this.sheetOf(r), data = sheet && sheetPixels(sheet);
    if (!sheet || !data) throw new Error(`The pixels of "${r.name}" are no longer in memory`);
    for (let y = 0; y < th; y++) {
      const src = ((r.y + y) * sheet.width + r.x) * 4;
      p.data.set(data.subarray(src, src + tw * 4), y * tw * 4);
    }
    return p;
  }
}

/** Set a region's texture coordinates from its texel rectangle on a sheet. */
function placeRegion(r: Region, sheet: number, W: number, H: number): Region {
  const [tw, th] = texelSize(r);
  r.u0 = sheet + r.x / W;
  r.v0 = r.y / H;
  r.u1 = sheet + (r.x + tw) / W;
  r.v1 = (r.y + th) / H;
  if (sheet) r.sheet = sheet;
  else delete r.sheet;
  return r;
}

interface Item {
  name: string;
  painter: Painter;
  ox: number;
  oy: number;
  /** The sprite's normal map, when it has one. */
  normal?: Painter | null;
  edge?: SpriteEdge;
  /** Texels per logical unit; ox and oy are logical. */
  density?: number;
  smooth?: boolean;
}

/** Run one sprite's painter and return the finished surface. */
export function paintSprite(def: SpriteDef): Painter {
  const d = def.density ?? 1;
  const p = new Painter(Math.round(def.w * d), Math.round(def.h * d));
  p.density = d;
  def.paint(p, paintContextFor(def));
  applyStyle(p, def.style);
  // Linear filtering reads neighbouring texels: give transparent ones the edge colour.
  if (def.smooth) p.bleed(2);
  return p;
}

/**
 * A normal map derived from a sprite's shape and shading: the silhouette is a plateau whose
 * edges slope down, and brighter pixels sit a little higher, so lights catch outlines and folds.
 * Encoded the usual way, +y up in green, with alpha 255 where the sprite has pixels.
 */
export function bevelNormals(p: Painter, strength = 1): Painter {
  const w = p.width;
  const h = p.height;
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = p.data[i * 4 + 3];
    if (a < 8) continue;
    const lum = (p.data[i * 4] * 0.299 + p.data[i * 4 + 1] * 0.587 + p.data[i * 4 + 2] * 0.114) / 255;
    height[i] = 0.6 + 0.4 * lum;
  }
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : height[y * w + x]);
  const out = new Painter(w, h);
  const k = 1.5 * strength;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (p.data[i * 4 + 3] < 8) continue;
      const dx = (at(x + 1, y) - at(x - 1, y)) * k;
      const dy = (at(x, y + 1) - at(x, y - 1)) * k;
      const len = Math.hypot(dx, dy, 1);
      const nx = -dx / len;
      const ny = dy / len;
      const nz = 1 / len;
      out.data[i * 4] = Math.round((nx * 0.5 + 0.5) * 255);
      out.data[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out.data[i * 4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out.data[i * 4 + 3] = 255;
    }
  }
  return out;
}

/** The normal painter for a sprite definition, if it declares one. */
function paintNormal(def: SpriteDef, painted: Painter): Painter | null {
  if (!def.normal) return null;
  if (def.normal === "bevel") return bevelNormals(painted);
  const p = new Painter(painted.width, painted.height);
  p.density = painted.density;
  def.normal(p, paintContextFor(def));
  return p;
}

function builtinItems(): Item[] {
  const white = new Painter(4, 4);
  white.clear("#ffffff");
  const missing = new Painter(8, 8);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) missing.px(x, y, ((x >> 2) + (y >> 2)) & 1 ? "#ff00ff" : "#1a001a");
  const blob = new Painter(64, 64);
  blob.glow(32, 32, 32, "#ffffff", 2);
  // Rings and discs are drawn at four texels per unit with exact coverage and sampled
  // smoothly, so on-screen controls and markers stay round at any size.
  const ring = new Painter(128, 128);
  ring.density = 4;
  new Pen(ring).ring(16, 16, 13.5, 2, "#ffffff");
  ring.bleed(2);
  const disc = new Painter(128, 128);
  disc.density = 4;
  new Pen(disc).circle(16, 16, 15.5, "#ffffff");
  disc.bleed(2);
  // A soft wedge pointing +x, for cone lights: glow falloff times an angular falloff.
  const cone = new Painter(64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = x + 0.5 - 8;
      const dy = y + 0.5 - 32;
      const d = Math.hypot(dx, dy) / 56;
      if (d >= 1 || dx <= 0) continue;
      const ang = Math.abs(Math.atan2(dy, dx)) / (Math.PI / 4);
      if (ang >= 1) continue;
      const a = (1 - d) ** 2 * (1 - ang) ** 1.5;
      cone.px(x, y, `#ffffff${Math.round(a * 255).toString(16).padStart(2, "0")}`);
    }
  }
  return [
    { name: "__white", painter: white, ox: 2, oy: 2 },
    { name: "__missing", painter: missing, ox: 4, oy: 4 },
    { name: "__blob", painter: blob, ox: 32, oy: 32, smooth: true },
    { name: "__ring", painter: ring, ox: 16, oy: 16, density: 4, smooth: true },
    { name: "__disc", painter: disc, ox: 16, oy: 16, density: 4, smooth: true },
    { name: "__cone", painter: cone, ox: 8, oy: 32, smooth: true },
  ];
}

function fontItems(): Item[] {
  return FONT_CHARS.map((ch) => {
    const p = new Painter(FONT_W, FONT_H);
    const rows = glyphRows(ch);
    for (let y = 0; y < FONT_H; y++) for (let x = 0; x < FONT_W; x++) if (rows[y][x] === "#") p.px(x, y, "#ffffff");
    return { name: `__g:${ch}`, painter: p, ox: 0, oy: 0 };
  });
}

interface Placed {
  item: Item;
  x: number;
  y: number;
}

interface PackedSheet {
  placed: Placed[];
  width: number;
  height: number;
}

interface PackRules {
  /** Widest a sheet may get, and whether the caller fixed it. */
  maxWidth?: number;
  limit: number;
  pad: number;
  /** Sprites start on multiples of this. */
  align: number;
  /** Sheet sizes are multiples of this. */
  round: number;
  maxSheets: number;
}

/** Tallest first, then widest, so shelves waste little. */
function packOrder(items: Item[]): Item[] {
  return items.map((it, i) => i).sort((a, b) => {
    const dh = items[b].painter.height - items[a].painter.height;
    return dh !== 0 ? dh : items[b].painter.width - items[a].painter.width;
  }).map((i) => items[i]);
}

function packItems(items: Item[], rules: PackRules): PackedSheet[] {
  const { limit, pad, align, round } = rules;
  const up = (v: number, to: number) => Math.ceil(v / to) * to;
  const edge = up(pad, align);
  let maxWidth = rules.maxWidth ?? Math.min(1024, limit);
  for (const it of items) {
    const w = edge + it.painter.width + pad;
    const h = edge + it.painter.height + pad;
    if (w > limit || h > limit) throw new RangeError(`Sprite "${it.name}" (${w}×${h} with padding) exceeds maximum texture size ${limit}`);
    if (rules.maxWidth === undefined) while (maxWidth < w) maxWidth = Math.min(limit, maxWidth * 2);
    else if (w > maxWidth) throw new RangeError(`Sprite "${it.name}" is wider than the atlas (${w} > ${maxWidth})`);
  }
  const order = packOrder(items);
  const sized = (placed: Placed[]): PackedSheet => {
    let w = 0, h = 0;
    for (const p of placed) {
      w = Math.max(w, p.x + p.item.painter.width + pad);
      h = Math.max(h, p.y + p.item.painter.height + pad);
    }
    return { placed, width: Math.max(4, Math.min(maxWidth, up(w, round))), height: Math.max(4, up(h, round)) };
  };
  // One sheet, as narrow as it can be: grow the width until the height fits.
  for (;;) {
    const placed: Placed[] = [];
    let cx = edge, cy = edge, shelf = 0;
    for (const it of order) {
      const w = it.painter.width, h = it.painter.height;
      if (cx + w + pad > maxWidth) {
        cx = edge;
        cy = up(cy + shelf + pad, align);
        shelf = 0;
      }
      placed.push({ item: it, x: cx, y: cy });
      cx = up(cx + w + pad, align);
      shelf = Math.max(shelf, h);
    }
    const sheet = sized(placed);
    if (sheet.height <= limit) return [sheet];
    if (rules.maxWidth === undefined && maxWidth < limit) {
      maxWidth = Math.min(limit, maxWidth * 2);
      continue;
    }
    if (rules.maxSheets <= 1) throw new RangeError(`Atlas packing needs ${sheet.width}×${sheet.height}, exceeding maximum texture size ${limit}; split the asset set into loading groups`);
    break;
  }
  // Several sheets. The engine's own sprites come first, so the first sheet holds the white
  // texel and the font; the rest go to the first shelf with room, on any sheet.
  const sheets: { placed: Placed[]; bottom: number }[] = [];
  const shelves: { sheet: number; x: number; y: number; h: number }[] = [];
  const own = (it: Item) => it.name.startsWith("__");
  for (const it of [...order.filter(own), ...order.filter((i) => !own(i))]) {
    const w = it.painter.width, h = it.painter.height;
    let shelf = shelves.find((s) => h <= s.h && s.x + w + pad <= maxWidth);
    if (!shelf) {
      let at = sheets.findIndex((s) => s.bottom + h + pad <= limit);
      if (at < 0) {
        at = sheets.length;
        sheets.push({ placed: [], bottom: edge });
      }
      shelf = { sheet: at, x: edge, y: sheets[at].bottom, h };
      shelves.push(shelf);
      sheets[at].bottom = up(shelf.y + h + pad, align);
    }
    sheets[shelf.sheet].placed.push({ item: it, x: shelf.x, y: shelf.y });
    shelf.x = up(shelf.x + w + pad, align);
  }
  return sheets.map((s) => sized(s.placed));
}

export function bakeAtlas(opts: BakeOptions = {}): Atlas {
  const limit = opts.maxTextureSize ?? 4096;
  if (!Number.isInteger(limit) || limit < 4) throw new RangeError("Atlas maxTextureSize must be an integer of at least 4");
  if (opts.maxWidth !== undefined && (!Number.isInteger(opts.maxWidth) || opts.maxWidth < 4 || opts.maxWidth > limit)) {
    throw new RangeError(`Atlas maxWidth must be between 4 and maxTextureSize (${limit})`);
  }
  if (opts.padding !== undefined && (!Number.isInteger(opts.padding) || opts.padding < 0)) throw new RangeError("Atlas padding must be a nonnegative integer");
  const maxSheets = opts.maxSheets ?? MAX_SHEETS;
  if (!Number.isInteger(maxSheets) || maxSheets < 1 || maxSheets > MAX_SHEETS) throw new RangeError(`Atlas maxSheets must be between 1 and ${MAX_SHEETS}`);
  const items: Item[] = [];
  if (opts.builtins ?? true) items.push(...builtinItems());
  if (opts.font ?? true) items.push(...fontItems());
  for (const def of opts.defs ?? spriteDefs().filter((d) => (d.group ?? "") === (opts.group ?? ""))) {
    const painter = paintSprite(def);
    items.push({
      name: def.name,
      painter,
      ox: (def.density ?? 1) === 1 ? Math.round(def.w * def.origin[0]) : def.w * def.origin[0],
      oy: (def.density ?? 1) === 1 ? Math.round(def.h * def.origin[1]) : def.h * def.origin[1],
      normal: paintNormal(def, painter),
      edge: def.edge,
      density: def.density,
      smooth: def.smooth,
    });
  }
  for (const img of opts.images ?? []) {
    const painter = new Painter(img.w, img.h, new Uint8ClampedArray(img.data));
    applyStyle(painter, img.style ?? "palette");
    const normal = img.normal === "bevel" ? bevelNormals(painter) : img.normal ? new Painter(img.w, img.h, new Uint8ClampedArray(img.normal)) : null;
    const d = img.density ?? 1;
    painter.density = d;
    items.push({ name: img.name, painter, ox: (img.w / d) * img.origin[0], oy: (img.h / d) * img.origin[1], normal, edge: img.edge, density: d === 1 ? undefined : d, smooth: img.smooth });
    if (d === 1) {
      const last = items[items.length - 1];
      last.ox = Math.round(last.ox);
      last.oy = Math.round(last.oy);
    }
  }
  // Smooth art goes to sheets of its own when they get mipmaps or compression: pixel art must
  // stay exact, and only smooth art needs the wide spacing.
  const apart = (opts.mipmaps || opts.compress) ?? false;
  const smooth = (it: Item) => apart && !!it.smooth && !it.name.startsWith("__");
  // Two texels of padding, so an outline material can sample one texel outside a sprite. At an
  // eighth of the size a texel spans eight, so mipmaps need eight between sprites and sprites
  // that start on multiples of eight; a compressed block is four wide.
  const plain = { maxWidth: opts.maxWidth, limit, pad: opts.padding ?? 2, align: 1, round: 4 };
  const spaced = { ...plain, pad: Math.max(opts.padding ?? 0, opts.mipmaps ? 8 : 4), align: opts.mipmaps ? 8 : 4, round: opts.mipmaps ? 32 : 4 };
  const packed: { sheet: PackedSheet; smooth: boolean; pad: number }[] = [];
  for (const kind of [false, true]) {
    const some = items.filter((it) => smooth(it) === kind);
    // A group may hold nothing but smooth art; the main atlas always has a first sheet.
    if (some.length === 0 && (kind || items.length > 0)) continue;
    const rules = kind ? spaced : plain;
    for (const sheet of packItems(some, { ...rules, maxSheets })) packed.push({ sheet, smooth: kind, pad: rules.pad });
  }
  if (packed.length > maxSheets) throw new RangeError(`Atlas packing needs ${packed.length} sheets of up to ${limit}×${limit} (maximum texture size), and ${maxSheets} are allowed; split the asset set into loading groups`);

  const regions: Region[] = [];
  const sheets = packed.map(({ sheet, smooth: kind, pad }, index) => {
    const { width: W, height: H, placed } = sheet;
    const data = new Uint8ClampedArray(W * H * 4);
    const normals = placed.some((pl) => pl.item.normal) ? new Uint8ClampedArray(W * H * 4) : null;
    for (const { item, x, y } of placed) {
      const p = item.painter;
      for (let row = 0; row < p.height; row++) {
        data.set(p.data.subarray(row * p.width * 4, (row + 1) * p.width * 4), ((y + row) * W + x) * 4);
        if (normals && item.normal) normals.set(item.normal.data.subarray(row * p.width * 4, (row + 1) * p.width * 4), ((y + row) * W + x) * 4);
      }
      const edge = item.edge ?? "auto";
      if (pad >= 1 && (edge === "extrude" || (edge === "auto" && opaqueEdged(p)))) {
        // Smaller mip levels reach further past the edge, but never into the next sprite's half.
        const n = kind ? pad >> 1 : 1;
        extrudeEdges(data, W, x, y, p.width, p.height, n);
        if (normals && item.normal) extrudeEdges(normals, W, x, y, p.width, p.height, n);
      }
      const d = item.density ?? 1;
      const region: Region = { name: item.name, x, y, w: p.width / d, h: p.height / d, u0: 0, v0: 0, u1: 0, v1: 0, ox: item.ox, oy: item.oy };
      if (d !== 1) region.density = d;
      if (item.smooth) region.smooth = true;
      regions.push(placeRegion(region, index, W, H));
    }
    return makeSheet(index, W, H, data, normals, { mips: kind && !!opts.mipmaps, compressible: kind && !!opts.compress, group: opts.group ?? "" });
  });
  const first = sheets[0];
  return new Atlas(first.width, first.height, first.data as Uint8ClampedArray, regions, first.normals, sheets);
}

/** One sheet as a build describes it. `color` and `normal` name files next to the manifest, by form. */
export interface SheetManifest {
  width: number;
  height: number;
  mips?: boolean;
  color: SheetFiles;
  normal?: SheetFiles;
  /** The same art as WebP pictures, for browsers that turn them into what the GPU reads. */
  webp?: { color: string; mask: string; normal?: string };
}
export type SheetFiles = Partial<Record<"raw" | TextureFormat, string>>;

export interface PrebakedGroups {
  has(group: string): boolean;
  /** Bytes to download for a group in the form this device takes, where the build says. */
  size(group: string): number | null;
  /** `onBytes` hears how much has arrived; the number drops when a failed file starts again. */
  load(group: string, onBytes?: (received: number) => void): Promise<Atlas>;
}

export interface AtlasManifest {
  width: number;
  height: number;
  sprites: Record<string, Omit<Region, "name" | "u0" | "v0" | "u1" | "v1">>;
  normals: boolean;
  runtime: AtlasRuntime;
  /** Present when there is more than one plain sheet; written by a build. */
  sheets?: SheetManifest[];
  /** Loading groups a build wrote next to this atlas: name to manifest file. */
  groups?: Record<string, string>;
  /** Bytes to download for each group, by the form a GPU prefers; "raw" when it reads no compressed one. */
  groupSizes?: Record<string, Partial<Record<"raw" | "webp" | TextureFormat, number>>>;
}

/**
 * Serialisable description of an atlas layout, written next to the PNG by the CLI. Give a
 * group's `since`, taken before its art was loaded, to keep only what the group brought.
 */
export function atlasManifest(atlas: Atlas, since?: AtlasRuntime): AtlasManifest {
  const sprites: AtlasManifest["sprites"] = {};
  for (const r of atlas.all()) {
    const s: Omit<Region, "name" | "u0" | "v0" | "u1" | "v1"> = { x: r.x, y: r.y, w: r.w, h: r.h, ox: r.ox, oy: r.oy };
    if (r.density && r.density !== 1) s.density = r.density;
    if (r.smooth) s.smooth = true;
    if (r.sheet) s.sheet = r.sheet;
    sprites[r.name] = s;
  }
  const runtime = atlasRuntime();
  return { width: atlas.width, height: atlas.height, sprites, normals: !!atlas.sheets[0]?.hasNormals, runtime: since ? runtimeSince(since, runtime) : runtime };
}
