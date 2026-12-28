// Block compression for texture sheets: BC7 for desktop GPUs and ETC2 RGBA8 for phones. Both
// store a 4×4 block in 16 bytes, a quarter of raw RGBA, and the GPU samples them directly, so
// the saving holds in video memory and not only in the download. Builds encode once; the
// decoders cover exactly the block modes the encoders write, for GPUs that read neither.

export type TextureFormat = "bc7" | "etc2";
export const TEXTURE_FORMATS: readonly TextureFormat[] = ["bc7", "etc2"];

/** Bytes of one compressed image. */
export const encodedSize = (width: number, height: number): number => Math.ceil(width / 4) * Math.ceil(height / 4) * 16;

/** Compress an RGBA image. Transparent texels count for little, so edges keep their colour. */
export function encodeTexture(format: TextureFormat, rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(encodedSize(width, height));
  const block = new Uint8Array(64);
  const encode = format === "bc7" ? encodeBc7Block : encodeEtc2Block;
  let o = 0;
  for (let by = 0; by < height; by += 4) {
    for (let bx = 0; bx < width; bx += 4, o += 16) {
      for (let y = 0; y < 4; y++) {
        const row = Math.min(by + y, height - 1) * width;
        for (let x = 0; x < 4; x++) {
          const s = (row + Math.min(bx + x, width - 1)) * 4, d = (y * 4 + x) * 4;
          block[d] = rgba[s];
          block[d + 1] = rgba[s + 1];
          block[d + 2] = rgba[s + 2];
          block[d + 3] = rgba[s + 3];
        }
      }
      encode(block, out, o);
    }
  }
  return out;
}

/** Expand an image `encodeTexture` made back to RGBA. */
export function decodeTexture(format: TextureFormat, data: Uint8Array, width: number, height: number): Uint8ClampedArray {
  if (data.length < encodedSize(width, height)) throw new RangeError(`Compressed texture is ${data.length} bytes; ${width}×${height} needs ${encodedSize(width, height)}`);
  const out = new Uint8ClampedArray(width * height * 4);
  const block = new Uint8Array(64);
  const decode = format === "bc7" ? decodeBc7Block : decodeEtc2Block;
  let i = 0;
  for (let by = 0; by < height; by += 4) {
    for (let bx = 0; bx < width; bx += 4, i += 16) {
      decode(data, i, block);
      for (let y = 0; y < 4 && by + y < height; y++) {
        for (let x = 0; x < 4 && bx + x < width; x++) {
          const s = (y * 4 + x) * 4, d = ((by + y) * width + bx + x) * 4;
          out[d] = block[s];
          out[d + 1] = block[s + 1];
          out[d + 2] = block[s + 2];
          out[d + 3] = block[s + 3];
        }
      }
    }
  }
  return out;
}

const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
/** How much a texel's colour error counts, by its alpha. Clear texels still bleed into edges when filtered. */
const colorWeight = new Float64Array(256).map((_, a) => 0.04 + (0.96 * a) / 255);

// --- BC7 --------------------------------------------------------------------------------
// Two of its eight modes. Mode 6 fits one line through RGBA with sixteen steps: smooth shading
// and soft edges. Mode 5 gives alpha a line of its own: hard edges whose colour is unrelated.

const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const W2 = [0, 21, 43, 64];

/** The nearest step of a weight table for every 1/256 along the line. */
const nearestStep = (table: number[]): Uint8Array =>
  new Uint8Array(257).map((_, t) => {
    let best = 0;
    for (let i = 1; i < table.length; i++) if (Math.abs(table[i] * 4 - t) < Math.abs(table[best] * 4 - t)) best = i;
    return best;
  });
const N4 = nearestStep(W4);
const N2 = nearestStep(W2);

let bitsOut: Uint8Array = new Uint8Array(0);
let bitAt = 0;
function put(value: number, count: number): void {
  for (let i = 0; i < count; i++, bitAt++) if ((value >> i) & 1) bitsOut[bitAt >> 3] |= 1 << (bitAt & 7);
}
let bitsIn: Uint8Array = new Uint8Array(0);
function take(count: number): number {
  let v = 0;
  for (let i = 0; i < count; i++, bitAt++) v |= ((bitsIn[bitAt >> 3] >> (bitAt & 7)) & 1) << i;
  return v;
}

const lo = new Float64Array(4);
const hi = new Float64Array(4);
/** Ends of the line through the block's first `channels` channels that suits it best. */
function fitLine(px: Uint8Array, channels: number): void {
  let sum = 0;
  const mean = [0, 0, 0, 0];
  for (let i = 0; i < 16; i++) {
    const w = colorWeight[px[i * 4 + 3]];
    sum += w;
    for (let c = 0; c < channels; c++) mean[c] += px[i * 4 + c] * w;
  }
  for (let c = 0; c < channels; c++) mean[c] /= sum;
  const cov = new Float64Array(16);
  for (let i = 0; i < 16; i++) {
    const w = colorWeight[px[i * 4 + 3]];
    for (let a = 0; a < channels; a++) {
      const da = (px[i * 4 + a] - mean[a]) * w;
      for (let b = a; b < channels; b++) cov[a * 4 + b] += da * (px[i * 4 + b] - mean[b]);
    }
  }
  for (let a = 0; a < channels; a++) for (let b = 0; b < a; b++) cov[a * 4 + b] = cov[b * 4 + a];
  // Power iteration from the channel that varies most.
  let axis = [0, 0, 0, 0], most = 0;
  for (let c = 1; c < channels; c++) if (cov[c * 5] > cov[most * 5]) most = c;
  for (let c = 0; c < channels; c++) axis[c] = cov[most * 4 + c];
  for (let n = 0; n < 6; n++) {
    const next = [0, 0, 0, 0];
    let len = 0;
    for (let a = 0; a < channels; a++) {
      for (let b = 0; b < channels; b++) next[a] += cov[a * 4 + b] * axis[b];
      len = Math.max(len, Math.abs(next[a]));
    }
    if (len < 1e-9) break;
    for (let c = 0; c < channels; c++) next[c] /= len;
    axis = next;
  }
  let len2 = 0;
  for (let c = 0; c < channels; c++) len2 += axis[c] * axis[c];
  let tmin = 0, tmax = 0;
  if (len2 > 1e-12) {
    tmin = Infinity;
    tmax = -Infinity;
    for (let i = 0; i < 16; i++) {
      let t = 0;
      for (let c = 0; c < channels; c++) t += (px[i * 4 + c] - mean[c]) * axis[c];
      t /= len2;
      if (t < tmin) tmin = t;
      if (t > tmax) tmax = t;
    }
  }
  for (let c = 0; c < channels; c++) {
    lo[c] = clamp255(mean[c] + axis[c] * tmin);
    hi[c] = clamp255(mean[c] + axis[c] * tmax);
  }
}

/** Pick every texel's step on the line e0..e1; returns the weighted squared error. */
function assign(px: Uint8Array, channels: number, e0: number[], e1: number[], table: number[], nearest: Uint8Array, steps: Uint8Array): number {
  const d = [e1[0] - e0[0], e1[1] - e0[1], e1[2] - e0[2], channels > 3 ? e1[3] - e0[3] : 0];
  const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] + d[3] * d[3];
  let err = 0;
  for (let i = 0; i < 16; i++) {
    const o = i * 4;
    let t = 0;
    if (len2 > 0) {
      t = (px[o] - e0[0]) * d[0] + (px[o + 1] - e0[1]) * d[1] + (px[o + 2] - e0[2]) * d[2];
      if (channels > 3) t += (px[o + 3] - e0[3]) * d[3];
      t = (t / len2) * 256;
      t = t < 0 ? 0 : t > 256 ? 256 : Math.round(t);
    }
    const s = nearest[t], w = table[s], v = 64 - w;
    steps[i] = s;
    const r = ((v * e0[0] + w * e1[0] + 32) >> 6) - px[o];
    const g = ((v * e0[1] + w * e1[1] + 32) >> 6) - px[o + 1];
    const b = ((v * e0[2] + w * e1[2] + 32) >> 6) - px[o + 2];
    err += (r * r + g * g + b * b) * colorWeight[px[o + 3]];
    if (channels > 3) {
      const a = ((v * e0[3] + w * e1[3] + 32) >> 6) - px[o + 3];
      err += a * a;
    }
  }
  return err;
}

/** Move `lo` and `hi` to the least-squares ends for the steps chosen. */
function refit(px: Uint8Array, channels: number, table: number[], steps: Uint8Array): boolean {
  let aa = 0, ab = 0, bb = 0;
  const ax = [0, 0, 0, 0], bx = [0, 0, 0, 0];
  for (let i = 0; i < 16; i++) {
    const b = table[steps[i]] / 64, a = 1 - b, w = colorWeight[px[i * 4 + 3]];
    aa += a * a * w;
    ab += a * b * w;
    bb += b * b * w;
    for (let c = 0; c < channels; c++) {
      ax[c] += a * w * px[i * 4 + c];
      bx[c] += b * w * px[i * 4 + c];
    }
  }
  const det = aa * bb - ab * ab;
  if (Math.abs(det) < 1e-9) return false;
  for (let c = 0; c < channels; c++) {
    lo[c] = clamp255((ax[c] * bb - bx[c] * ab) / det);
    hi[c] = clamp255((bx[c] * aa - ax[c] * ab) / det);
  }
  return true;
}

const s6 = new Uint8Array(16), s6best = new Uint8Array(16), s5 = new Uint8Array(16), s5best = new Uint8Array(16), a5 = new Uint8Array(16), a5best = new Uint8Array(16);

function encodeBc7Block(px: Uint8Array, out: Uint8Array, at: number): void {
  let amin = 255, amax = 0;
  for (let i = 3; i < 64; i += 4) {
    if (px[i] < amin) amin = px[i];
    if (px[i] > amax) amax = px[i];
  }
  // Mode 6: seven bits a channel plus one shared low bit an end, which must be set for alpha 255.
  let best = Infinity, b0: number[] = [], b1: number[] = [], p0 = 0, p1 = 0;
  fitLine(px, 4);
  for (let round = 0; round < 3 && best > 0; round++) {
    const before = best;
    for (let p = amin === 255 ? 3 : 0; p < 4; p++) {
      const l = p & 1, h = p >> 1;
      const e0 = [0, 0, 0, 0], e1 = [0, 0, 0, 0];
      for (let c = 0; c < 4; c++) {
        e0[c] = (Math.max(0, Math.min(127, Math.round((lo[c] - l) / 2))) << 1) | l;
        e1[c] = (Math.max(0, Math.min(127, Math.round((hi[c] - h) / 2))) << 1) | h;
      }
      const err = assign(px, 4, e0, e1, W4, N4, s6);
      if (err < best) {
        best = err;
        b0 = e0;
        b1 = e1;
        p0 = l;
        p1 = h;
        s6best.set(s6);
      }
    }
    if (best >= before || !refit(px, 4, W4, s6best)) break;
  }

  // Mode 5, worth a try only where alpha changes.
  let best5 = Infinity, c0: number[] = [], c1: number[] = [], alo = amin, ahi = amax;
  if (amin !== amax && best > 0) {
    let alphaErr = 0;
    const mid1 = (43 * amin + 21 * amax + 32) >> 6, mid2 = (21 * amin + 43 * amax + 32) >> 6;
    for (let i = 0; i < 16; i++) {
      const a = px[i * 4 + 3];
      const d = [a - amin, a - mid1, a - mid2, a - amax];
      let k = 0;
      for (let j = 1; j < 4; j++) if (Math.abs(d[j]) < Math.abs(d[k])) k = j;
      a5[i] = k;
      alphaErr += d[k] * d[k];
    }
    a5best.set(a5);
    if (alphaErr < best) {
      fitLine(px, 3);
      for (let round = 0; round < 3; round++) {
        const e0 = [0, 0, 0], e1 = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          const x = Math.round((lo[c] * 127) / 255), y = Math.round((hi[c] * 127) / 255);
          e0[c] = (x << 1) | (x >> 6);
          e1[c] = (y << 1) | (y >> 6);
        }
        const err = alphaErr + assign(px, 3, e0, e1, W2, N2, s5);
        if (err >= best5) break;
        best5 = err;
        c0 = e0;
        c1 = e1;
        s5best.set(s5);
        if (!refit(px, 3, W2, s5best)) break;
      }
    }
  }

  bitsOut = out;
  bitAt = at * 8;
  if (best5 < best) {
    // The first index drops its top bit, which must then be zero: swap the ends when it is not.
    if (s5best[0] & 2) {
      [c0, c1] = [c1, c0];
      for (let i = 0; i < 16; i++) s5best[i] = 3 - s5best[i];
    }
    if (a5best[0] & 2) {
      [alo, ahi] = [ahi, alo];
      for (let i = 0; i < 16; i++) a5best[i] = 3 - a5best[i];
    }
    put(1 << 5, 6);
    put(0, 2);
    for (let c = 0; c < 3; c++) {
      put(c0[c] >> 1, 7);
      put(c1[c] >> 1, 7);
    }
    put(alo, 8);
    put(ahi, 8);
    for (let i = 0; i < 16; i++) put(s5best[i], i ? 2 : 1);
    for (let i = 0; i < 16; i++) put(a5best[i], i ? 2 : 1);
    return;
  }
  if (s6best[0] & 8) {
    [b0, b1] = [b1, b0];
    [p0, p1] = [p1, p0];
    for (let i = 0; i < 16; i++) s6best[i] = 15 - s6best[i];
  }
  put(1 << 6, 7);
  for (let c = 0; c < 4; c++) {
    put(b0[c] >> 1, 7);
    put(b1[c] >> 1, 7);
  }
  put(p0, 1);
  put(p1, 1);
  for (let i = 0; i < 16; i++) put(s6best[i], i ? 4 : 3);
}

function decodeBc7Block(data: Uint8Array, at: number, px: Uint8Array): void {
  bitsIn = data;
  bitAt = at * 8;
  const mode = data[at] & -data[at];
  if (mode === 64) {
    take(7);
    const e0 = [0, 0, 0, 0], e1 = [0, 0, 0, 0];
    for (let c = 0; c < 4; c++) {
      e0[c] = take(7) << 1;
      e1[c] = take(7) << 1;
    }
    const p0 = take(1), p1 = take(1);
    for (let i = 0; i < 16; i++) {
      const w = W4[take(i ? 4 : 3)];
      for (let c = 0; c < 4; c++) px[i * 4 + c] = ((64 - w) * (e0[c] | p0) + w * (e1[c] | p1) + 32) >> 6;
    }
    return;
  }
  if (mode !== 32) throw new Error("BC7 block mode not written by this encoder");
  take(8);
  const e0 = [0, 0, 0], e1 = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const x = take(7), y = take(7);
    e0[c] = (x << 1) | (x >> 6);
    e1[c] = (y << 1) | (y >> 6);
  }
  const a0 = take(8), a1 = take(8);
  for (let i = 0; i < 16; i++) {
    const w = W2[take(i ? 2 : 1)];
    for (let c = 0; c < 3; c++) px[i * 4 + c] = ((64 - w) * e0[c] + w * e1[c] + 32) >> 6;
  }
  for (let i = 0; i < 16; i++) {
    const w = W2[take(i ? 2 : 1)];
    px[i * 4 + 3] = ((64 - w) * a0 + w * a1 + 32) >> 6;
  }
}

// --- ETC2 RGBA8 ---------------------------------------------------------------------------
// Eight bytes of EAC alpha, then eight of colour: two halves, each one colour plus a table of
// brightness steps, or a plane of colour for smooth gradients. (The T and H modes are not used.)

const ETC_STEPS = [2, 8, 5, 17, 9, 29, 13, 42, 18, 60, 24, 80, 33, 106, 47, 183];
const EAC_STEPS = [
  [-3, -6, -9, -15, 2, 5, 8, 14], [-3, -7, -10, -13, 2, 6, 9, 12], [-2, -5, -8, -13, 1, 4, 7, 12], [-2, -4, -6, -13, 1, 3, 5, 12],
  [-3, -6, -8, -12, 2, 5, 7, 11], [-3, -7, -9, -11, 2, 6, 8, 10], [-4, -7, -8, -11, 3, 6, 7, 10], [-3, -5, -8, -11, 2, 4, 7, 10],
  [-2, -6, -8, -10, 1, 5, 7, 9], [-2, -5, -8, -10, 1, 4, 7, 9], [-2, -4, -8, -10, 1, 3, 7, 9], [-2, -5, -7, -10, 1, 4, 6, 9],
  [-3, -4, -7, -10, 2, 3, 6, 9], [-1, -2, -3, -10, 0, 1, 2, 9], [-4, -6, -8, -9, 3, 5, 7, 8], [-3, -5, -7, -9, 2, 4, 6, 8],
];

const eacPick = new Uint8Array(16), eacBest = new Uint8Array(16);
function encodeAlpha(px: Uint8Array, out: Uint8Array, at: number): void {
  let min = 255, max = 0;
  for (let i = 3; i < 64; i += 4) {
    if (px[i] < min) min = px[i];
    if (px[i] > max) max = px[i];
  }
  let base = min, mult = 1, table = 13;
  if (min === max) eacBest.fill(4);
  else {
    let best = Infinity;
    for (let t = 0; t < 16 && best > 0; t++) {
      const steps = EAC_STEPS[t], span = steps[7] - steps[3];
      const ideal = (max - min) / span;
      for (let m = Math.max(1, Math.floor(ideal)); m <= Math.min(15, Math.ceil(ideal) + 1); m++) {
        // Both ends of the range are worth hitting exactly: clear and opaque are the common values.
        for (let k = 0; k < 2; k++) {
          const b = clamp255(k === 0 ? min - steps[3] * m : max - steps[7] * m);
          let err = 0;
          for (let i = 0; i < 16 && err < best; i++) {
            const a = px[i * 4 + 3];
            let e = Infinity;
            for (let s = 0; s < 8; s++) {
              const d = clamp255(b + steps[s] * m) - a;
              if (d * d < e) {
                e = d * d;
                eacPick[i] = s;
              }
            }
            err += e;
          }
          if (err < best) {
            best = err;
            base = b;
            mult = m;
            table = t;
            eacBest.set(eacPick);
          }
        }
      }
    }
  }
  out[at] = base;
  out[at + 1] = (mult << 4) | table;
  // Indices run down the columns, first texel in the top bits.
  let bit = 47;
  for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
      const v = eacBest[y * 4 + x];
      for (let k = 2; k >= 0; k--, bit--) if ((v >> k) & 1) out[at + 7 - (bit >> 3)] |= 1 << (bit & 7);
    }
  }
}

/** Texel numbers (row order) of the half blocks: left, right, top, bottom. */
const HALVES = [
  [0, 1, 4, 5, 8, 9, 12, 13],
  [2, 3, 6, 7, 10, 11, 14, 15],
  [0, 1, 2, 3, 4, 5, 6, 7],
  [8, 9, 10, 11, 12, 13, 14, 15],
];
const x4 = (v: number): number => (v << 4) | v;
const x5 = (v: number): number => (v << 3) | (v >> 2);
const x6 = (v: number): number => (v << 2) | (v >> 4);
const x7 = (v: number): number => (v << 1) | (v >> 6);

const pickTry = new Uint8Array(16), pickBest = new Uint8Array(16), halfTry = new Uint8Array(8), halfBest = new Uint8Array(8);
let halfTable = 0;
/** The table and steps that suit one half around a base colour; steps go to `halfBest`. */
function fitHalf(px: Uint8Array, half: number[], r: number, g: number, b: number, limit: number): number {
  let best = Infinity;
  for (let t = 0; t < 8; t++) {
    const small = ETC_STEPS[t * 2], large = ETC_STEPS[t * 2 + 1];
    let err = 0;
    for (let i = 0; i < 8 && err < best; i++) {
      const o = half[i] * 4;
      const dr = px[o] - r, dg = px[o + 1] - g, db = px[o + 2] - b;
      // The best step is the one nearest the mean difference, clamping aside; its neighbour settles ties with clamping.
      const mean = (dr + dg + db) / 3;
      const mag = Math.abs(mean) > (small + large) / 2 ? large : small;
      const step = mean < 0 ? -mag : mag;
      const er = clamp255(r + step) - px[o], eg = clamp255(g + step) - px[o + 1], eb = clamp255(b + step) - px[o + 2];
      err += (er * er + eg * eg + eb * eb) * colorWeight[px[o + 3]];
      halfTry[i] = (mean < 0 ? 2 : 0) | (mag === large ? 1 : 0);
    }
    if (err < best) {
      best = err;
      halfTable = t;
      halfBest.set(halfTry);
      if (best === 0) break;
    }
  }
  return best > limit ? Infinity : best;
}

function encodeColor(px: Uint8Array, out: Uint8Array, at: number): void {
  let best = Infinity, hiWord = 0, planar = false;
  const plane = new Int32Array(9);
  for (let flip = 0; flip < 2; flip++) {
    const means: number[][] = [];
    for (let h = 0; h < 2; h++) {
      const half = HALVES[flip * 2 + h];
      let r = 0, g = 0, b = 0, w = 0;
      for (const i of half) {
        const k = colorWeight[px[i * 4 + 3]];
        r += px[i * 4] * k;
        g += px[i * 4 + 1] * k;
        b += px[i * 4 + 2] * k;
        w += k;
      }
      means.push([r / w, g / w, b / w]);
    }
    for (let diff = 1; diff >= 0; diff--) {
      const max = diff ? 31 : 15, widen = diff ? x5 : x4;
      const q = means.map((m) => m.map((v) => Math.round((v * max) / 255)));
      if (diff && q[1].some((v, c) => v - q[0][c] < -4 || v - q[0][c] > 3)) continue;
      let total = 0;
      const tables = [0, 0];
      for (let h = 0; h < 2; h++) {
        const half = HALVES[flip * 2 + h];
        const [r, g, b] = q[h];
        total += fitHalf(px, half, widen(r), widen(g), widen(b), best);
        if (total >= best) break;
        tables[h] = halfTable;
        for (let i = 0; i < 8; i++) pickTry[half[i]] = halfBest[i];
      }
      if (total >= best) continue;
      best = total;
      pickBest.set(pickTry);
      const [a, b] = q;
      hiWord = diff
        ? (a[0] << 27) | (((b[0] - a[0]) & 7) << 24) | (a[1] << 19) | (((b[1] - a[1]) & 7) << 16) | (a[2] << 11) | (((b[2] - a[2]) & 7) << 8)
        : (a[0] << 28) | (b[0] << 24) | (a[1] << 20) | (b[1] << 16) | (a[2] << 12) | (b[2] << 8);
      hiWord |= (tables[0] << 5) | (tables[1] << 2) | (diff << 1) | flip;
    }
  }
  if (best > 0) {
    // Planar: colour = O + x (H - O) / 4 + y (V - O) / 4, by least squares over the block.
    const o = [0, 0, 0], h = [0, 0, 0], v = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let mean = 0, gx = 0, gy = 0;
      for (let i = 0; i < 16; i++) {
        const p = px[i * 4 + c];
        mean += p / 16;
        gx += (p * ((i & 3) - 1.5)) / 20;
        gy += (p * ((i >> 2) - 1.5)) / 20;
      }
      const max = c === 1 ? 127 : 63, widen = c === 1 ? x7 : x6;
      const origin = mean - 1.5 * gx - 1.5 * gy;
      const q = [origin, origin + 4 * gx, origin + 4 * gy].map((x) => Math.max(0, Math.min(max, Math.round((x * max) / 255))));
      for (let k = 0; k < 3; k++) plane[k * 3 + c] = q[k];
      o[c] = widen(q[0]);
      h[c] = widen(q[1]);
      v[c] = widen(q[2]);
    }
    let err = 0;
    for (let i = 0; i < 16 && err < best; i++) {
      const x = i & 3, y = i >> 2;
      let e = 0;
      for (let c = 0; c < 3; c++) {
        const d = clamp255((x * (h[c] - o[c]) + y * (v[c] - o[c]) + 4 * o[c] + 2) >> 2) - px[i * 4 + c];
        e += d * d;
      }
      err += e * colorWeight[px[i * 4 + 3]];
    }
    planar = err < best;
  }
  let word: bigint;
  if (planar) {
    const [ro, go, bo, rh, gh, bh, rv, gv, bv] = plane;
    const s3 = (n: number) => (n > 3 ? n - 8 : n);
    // The filler bits make red and green valid and blue overflow, which is what marks the mode.
    const r63 = (ro >> 2) + s3(((ro & 3) << 1) | (go >> 6)) < 0 ? 1 : 0;
    const g55 = ((go >> 2) & 15) + s3(((go & 3) << 1) | (bo >> 5)) < 0 ? 1 : 0;
    const over = ((bo >> 3) & 3) + ((bo >> 1) & 3) >= 4;
    const high = (r63 << 31) | (ro << 25) | ((go >> 6) << 24) | (g55 << 23) | ((go & 63) << 17) | ((bo >> 5) << 16) |
      ((over ? 7 : 0) << 13) | (((bo >> 3) & 3) << 11) | ((over ? 0 : 1) << 10) | (((bo >> 1) & 3) << 8) | ((bo & 1) << 7) | ((rh >> 1) << 2) | 2 | (rh & 1);
    const low = (gh << 25) | (bh << 19) | (rv << 13) | (gv << 6) | bv;
    word = (BigInt(high >>> 0) << 32n) | BigInt(low >>> 0);
  } else {
    let low = 0;
    for (let i = 0; i < 16; i++) {
      const bit = (i & 3) * 4 + (i >> 2);
      low |= ((pickBest[i] >> 1) << (16 + bit)) | ((pickBest[i] & 1) << bit);
    }
    word = (BigInt(hiWord >>> 0) << 32n) | BigInt(low >>> 0);
  }
  for (let i = 0; i < 8; i++) out[at + i] = Number((word >> BigInt(56 - i * 8)) & 255n);
}

function encodeEtc2Block(px: Uint8Array, out: Uint8Array, at: number): void {
  encodeAlpha(px, out, at);
  encodeColor(px, out, at + 8);
}

function decodeEtc2Block(data: Uint8Array, at: number, px: Uint8Array): void {
  const base = data[at], mult = data[at + 1] >> 4, steps = EAC_STEPS[data[at + 1] & 15];
  let bit = 47;
  for (let x = 0; x < 4; x++) {
    for (let y = 0; y < 4; y++) {
      let v = 0;
      for (let k = 0; k < 3; k++, bit--) v = (v << 1) | ((data[at + 7 - (bit >> 3)] >> (bit & 7)) & 1);
      px[(y * 4 + x) * 4 + 3] = clamp255(base + steps[v] * mult);
    }
  }
  const c = at + 8;
  const high = ((data[c] << 24) | (data[c + 1] << 16) | (data[c + 2] << 8) | data[c + 3]) >>> 0;
  const low = ((data[c + 4] << 24) | (data[c + 5] << 16) | (data[c + 6] << 8) | data[c + 7]) >>> 0;
  const diff = (high >> 1) & 1, flip = high & 1;
  const ends: number[][] = [[], []];
  for (let ch = 0; ch < 3; ch++) {
    const byte = (high >>> (24 - ch * 8)) & 255;
    if (!diff) {
      ends[0].push(x4(byte >> 4));
      ends[1].push(x4(byte & 15));
      continue;
    }
    const a = byte >> 3, d = (byte & 7) > 3 ? (byte & 7) - 8 : byte & 7;
    if (a + d < 0 || a + d > 31) {
      if (ch !== 2) throw new Error("ETC2 block mode not written by this encoder");
      const o = [x6((high >>> 25) & 63), x7((((high >>> 24) & 1) << 6) | ((high >>> 17) & 63)), x6((((high >>> 16) & 1) << 5) | (((high >>> 11) & 3) << 3) | (((high >>> 8) & 3) << 1) | ((high >>> 7) & 1))];
      const h = [x6((((high >>> 2) & 31) << 1) | (high & 1)), x7(low >>> 25), x6((low >>> 19) & 63)];
      const v = [x6((low >>> 13) & 63), x7((low >>> 6) & 127), x6(low & 63)];
      for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) px[i * 4 + k] = clamp255(((i & 3) * (h[k] - o[k]) + (i >> 2) * (v[k] - o[k]) + 4 * o[k] + 2) >> 2);
      return;
    }
    ends[0].push(x5(a));
    ends[1].push(x5(a + d));
  }
  const tables = [(high >> 5) & 7, (high >> 2) & 7];
  for (let i = 0; i < 16; i++) {
    const x = i & 3, y = i >> 2, half = flip ? y >> 1 : x >> 1, b = x * 4 + y;
    const mag = ETC_STEPS[tables[half] * 2 + ((low >>> b) & 1)];
    const step = (low >>> (16 + b)) & 1 ? -mag : mag;
    for (let k = 0; k < 3; k++) px[i * 4 + k] = clamp255(ends[half][k] + step);
  }
}
