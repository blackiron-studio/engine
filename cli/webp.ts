// Art as WebP pictures, for a small download. A sheet becomes up to three opaque pictures, so that
// no browser gets to multiply colour by alpha on the way: its colour, with the clear parts filled
// in from what surrounds them; a mask holding alpha exactly; and its normals as x above y in grey,
// which keeps them at full resolution where WebP would halve colour. `converter.ts` undoes it.

import type { AtlasSheet } from "../src/art/sheets.ts";

export const WEBP_QUALITY = 82;

type Encode = (image: { data: Uint8ClampedArray; width: number; height: number }, options: Record<string, number>) => Promise<ArrayBuffer>;
let encoder: Promise<Encode> | null = null;

async function loadEncoder(): Promise<Encode> {
  try {
    const { default: encode, init } = (await import("@jsquash/webp/encode.js")) as unknown as { default: Encode; init(m: WebAssembly.Module): Promise<unknown> };
    const wasm = Bun.resolveSync("@jsquash/webp/codec/enc/webp_enc_simd.wasm", import.meta.dir);
    await init(new WebAssembly.Module(await Bun.file(wasm).arrayBuffer()));
    return encode;
  } catch (err) {
    throw new Error(`"webp" needs the engine's WebP encoder. Run "bun install" in the engine folder. (${String(err)})`);
  }
}

/** The quality a project asks for, or null when it ships no pictures. */
export function webpQuality(setting: boolean | number | undefined): number | null {
  if (setting === undefined || setting === false || setting === 0) return null;
  if (setting === true) return WEBP_QUALITY;
  if (!Number.isFinite(setting) || setting < 1 || setting > 100) throw new RangeError(`render.webp must be true or a quality from 1 to 100, not ${setting}`);
  return setting;
}

/** Colour with every clear texel filled from the nearest visible ones, and alpha dropped. */
export function fillClear(px: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  // Averages over ever larger squares, weighted by alpha.
  const levels: { data: Float32Array; w: number; h: number }[] = [];
  let w = (width + 1) >> 1, h = (height + 1) >> 1, data = new Float32Array(w * h * 4);
  for (let y = 0, s = 0; y < height; y++) {
    for (let x = 0; x < width; x++, s += 4) {
      const a = px[s + 3];
      if (!a) continue;
      const d = ((y >> 1) * w + (x >> 1)) * 4;
      data[d] += px[s] * a;
      data[d + 1] += px[s + 1] * a;
      data[d + 2] += px[s + 2] * a;
      data[d + 3] += a;
    }
  }
  for (;;) {
    levels.push({ data, w, h });
    if (w === 1 && h === 1) break;
    const W = (w + 1) >> 1, H = (h + 1) >> 1, next = new Float32Array(W * H * 4);
    for (let y = 0, s = 0; y < h; y++) for (let x = 0; x < w; x++, s += 4) {
      const d = ((y >> 1) * W + (x >> 1)) * 4;
      for (let c = 0; c < 4; c++) next[d + c] += data[s + c];
    }
    data = next;
    w = W;
    h = H;
  }
  // Down again: a square with nothing visible in it takes the colour of the one around it.
  const top = levels[levels.length - 1].data;
  if (!top[3]) top.set([0, 0, 0, 1]);
  for (let l = levels.length - 2; l >= 0; l--) {
    const { data: own, w: ow, h: oh } = levels[l], { data: up, w: uw } = levels[l + 1];
    for (let y = 0, d = 0; y < oh; y++) for (let x = 0; x < ow; x++, d += 4) {
      if (own[d + 3]) continue;
      const s = ((y >> 1) * uw + (x >> 1)) * 4;
      for (let c = 0; c < 4; c++) own[d + c] = up[s + c];
    }
  }
  const { data: near, w: nw } = levels[0], out = new Uint8ClampedArray(px.length);
  for (let y = 0, d = 0; y < height; y++) for (let x = 0; x < width; x++, d += 4) {
    out[d + 3] = 255;
    if (px[d + 3]) {
      out[d] = px[d];
      out[d + 1] = px[d + 1];
      out[d + 2] = px[d + 2];
      continue;
    }
    const s = ((y >> 1) * nw + (x >> 1)) * 4, a = near[s + 3];
    for (let c = 0; c < 3; c++) out[d + c] = near[s + c] / a;
  }
  return out;
}

/** Alpha in green and the normals' own in red. */
export function maskPicture(px: Uint8ClampedArray, normals: Uint8ClampedArray | null): Uint8ClampedArray {
  const out = new Uint8ClampedArray(px.length);
  for (let i = 0; i < px.length; i += 4) {
    out[i] = normals ? normals[i + 3] : 0;
    out[i + 1] = px[i + 3];
    out[i + 3] = 255;
  }
  return out;
}

/** Unit normals as two grey pictures in one twice as tall: x, then y. */
export function normalPicture(normals: Uint8ClampedArray): Uint8ClampedArray {
  const n = normals.length, out = new Uint8ClampedArray(n * 2);
  for (let i = 0; i < n; i += 4) {
    let x = 0, y = 0;
    if (normals[i + 3]) {
      x = normals[i] / 127.5 - 1;
      y = normals[i + 1] / 127.5 - 1;
      const len = Math.hypot(x, y, normals[i + 2] / 127.5 - 1) || 1;
      x /= len;
      y /= len;
    }
    const gx = (x + 1) * 127.5, gy = (y + 1) * 127.5;
    out[i] = out[i + 1] = out[i + 2] = gx;
    out[n + i] = out[n + i + 1] = out[n + i + 2] = gy;
    out[i + 3] = out[n + i + 3] = 255;
  }
  return out;
}

/** One of a sheet's pictures as a WebP file. */
export async function encodePicture(sheet: AtlasSheet, part: "color" | "mask" | "normal", quality: number): Promise<Uint8Array> {
  const { width, height } = sheet, color = sheet.data as Uint8ClampedArray;
  const encode = await (encoder ??= loadEncoder());
  const run = async (data: Uint8ClampedArray, h: number, options: Record<string, number>) => new Uint8Array(await encode({ data, width, height: h }, options));
  if (part === "mask") return run(maskPicture(color, sheet.normals), height, { lossless: 1, quality: 60 });
  if (part === "normal") return run(normalPicture(sheet.normals as Uint8ClampedArray), height * 2, { quality });
  return run(fillClear(color, width, height), height, { quality, use_sharp_yuv: 1 });
}
