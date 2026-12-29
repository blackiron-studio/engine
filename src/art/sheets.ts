// Texture sheets. An atlas is one or more sheets; a region says which one it is on, and its
// texture coordinates carry the sheet number in the integer part of u (u = sheet + 0..1), so
// everything between the scene and the renderer passes sheets along without knowing of them.

import { type TextureFormat, decodeTexture } from "./texture-codec.ts";

/** Sheets an atlas can hold at once: beyond this, u has too few bits left for exact texels. */
export const MAX_SHEETS = 64;
/** Mip levels a smooth sheet carries, level 0 included: down to an eighth of the size. */
export const MIP_LEVELS = 4;

export interface AtlasSheet {
  /** Its number, the integer part of its regions' u. */
  index: number;
  width: number;
  height: number;
  /** RGBA, or null when only compressed data is held or the renderer has it and it was let go. */
  data: Uint8ClampedArray | null;
  normals: Uint8ClampedArray | null;
  /** Whether the sheet has normal maps, whatever form they are held in. */
  hasNormals: boolean;
  /** The loading group it came with; "" for the main atlas. */
  group: string;
  /** Holds smooth art and is drawn with mipmaps when it shrinks. */
  mips: boolean;
  /** Holds only smooth art, so a build may compress it. */
  compressible: boolean;
  /** Block-compressed pixels, one array per mip level. */
  encoded: { format: TextureFormat; color: Uint8Array[]; normals: Uint8Array[] | null } | null;
  /** Fetch the pixels again after `release`, when the graphics context was lost. */
  reload: (() => Promise<void>) | null;
}

export function makeSheet(index: number, width: number, height: number, data: Uint8ClampedArray | null, normals: Uint8ClampedArray | null, extra: Partial<AtlasSheet> = {}): AtlasSheet {
  return { index, width, height, data, normals, hasNormals: !!normals, group: "", mips: false, compressible: false, encoded: null, reload: null, ...extra };
}

/** A sheet's RGBA pixels, decompressed when that is all it holds; null once released. */
export function sheetPixels(sheet: AtlasSheet, kind: "color" | "normals" = "color"): Uint8ClampedArray | null {
  const raw = kind === "color" ? sheet.data : sheet.normals;
  if (raw) return raw;
  const level = kind === "color" ? sheet.encoded?.color[0] : sheet.encoded?.normals?.[0];
  return sheet.encoded && level ? decodeTexture(sheet.encoded.format, level, sheet.width, sheet.height) : null;
}

/** Bytes a sheet takes on the GPU. */
export function sheetBytes(sheet: AtlasSheet): number {
  const maps = sheet.hasNormals ? 2 : 1;
  if (sheet.encoded) return sheet.encoded.color.reduce((n, l) => n + l.byteLength, 0) * (sheet.encoded.normals ? 2 : 1);
  let n = 0;
  for (let l = 0; l < (sheet.mips ? MIP_LEVELS : 1); l++) n += Math.max(1, sheet.width >> l) * Math.max(1, sheet.height >> l) * 4;
  return n * maps;
}

/**
 * Halve an RGBA image. Colours are weighted by their alpha, so the clear texels around a sprite
 * do not darken its edge the way a plain average (or the GPU's own mip generator) would.
 */
export function halveImage(src: Uint8ClampedArray | Uint8Array, w: number, h: number): { data: Uint8ClampedArray; width: number; height: number } {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1);
  const out = new Uint8ClampedArray(W * H * 4);
  const dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0; y < H; y++) {
    let a = Math.min(y * 2, h - 1) * w * 4, o = y * W * 4;
    for (let x = 0; x < W; x++, a += 8, o += 4) {
      const b = a + dx, c = a + dy, d = b + dy;
      const wa = src[a + 3], wb = src[b + 3], wc = src[c + 3], wd = src[d + 3];
      const sum = wa + wb + wc + wd;
      if (sum === 0) {
        // Keep the colour of clear texels too: linear filtering at an edge reads them.
        out[o] = (src[a] + src[b] + src[c] + src[d]) >> 2;
        out[o + 1] = (src[a + 1] + src[b + 1] + src[c + 1] + src[d + 1]) >> 2;
        out[o + 2] = (src[a + 2] + src[b + 2] + src[c + 2] + src[d + 2]) >> 2;
        continue;
      }
      out[o] = (src[a] * wa + src[b] * wb + src[c] * wc + src[d] * wd) / sum;
      out[o + 1] = (src[a + 1] * wa + src[b + 1] * wb + src[c + 1] * wc + src[d + 1] * wd) / sum;
      out[o + 2] = (src[a + 2] * wa + src[b + 2] * wb + src[c + 2] * wc + src[d + 2] * wd) / sum;
      out[o + 3] = sum / 4;
    }
  }
  return { data: out, width: W, height: H };
}

/** Halve a normal map: a plain average, as clear texels hold zeros and the shader divides by alpha. */
export function halveNormals(src: Uint8ClampedArray, w: number, h: number): { data: Uint8ClampedArray; width: number; height: number } {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1);
  const out = new Uint8ClampedArray(W * H * 4);
  const dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0; y < H; y++) {
    let a = Math.min(y * 2, h - 1) * w * 4, o = y * W * 4;
    for (let x = 0; x < W; x++, a += 4) for (let c = 0; c < 4; c++, a++, o++) out[o] = (src[a] + src[a + dx] + src[a + dy] + src[a + dx + dy]) / 4;
  }
  return { data: out, width: W, height: H };
}

/** `data` followed by its mip levels, `MIP_LEVELS` in all. */
export function mipChain(data: Uint8ClampedArray, width: number, height: number, kind: "color" | "normals" = "color", levels = MIP_LEVELS): Uint8ClampedArray[] {
  const out = [data];
  let cur = { data, width, height };
  while (out.length < levels) {
    cur = (kind === "color" ? halveImage : halveNormals)(cur.data, cur.width, cur.height);
    out.push(cur.data);
  }
  return out;
}

/**
 * Split draws by sheet. Walks the atlas quads of one draw (`first` and `count` in vertices),
 * takes the sheet number out of their u in place, and calls `run` for each stretch on one
 * sheet. Quads that sample no atlas (text, lights) join whichever stretch they are in.
 */
export function splitBySheet(vertices: Float32Array, first: number, count: number, run: (sheet: number, first: number, count: number) => void): void {
  const F = 12;
  let start = first, sheet = -1;
  for (let v = first; v + 3 < first + count; v += 4) {
    const o = v * F;
    if (vertices[o + 9] > 1.5) continue;
    // Opposite corners: their middle is inside the quad's region even when an outline reaches past its edge.
    const s = Math.max(0, Math.floor((vertices[o + 2] + vertices[o + 2 * F + 2]) / 2));
    if (s !== 0) for (let k = 0; k < 4; k++) vertices[o + k * F + 2] -= s;
    if (s === sheet) continue;
    if (sheet >= 0) {
      run(sheet, start, v - start);
      start = v;
    }
    sheet = s;
  }
  if (first + count > start) run(Math.max(0, sheet), start, first + count - start);
}
