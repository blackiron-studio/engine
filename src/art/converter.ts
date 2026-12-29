// Turns art downloaded as pictures into the blocks a desktop GPU samples, fast enough to do while
// the player waits. `texture-codec.ts` does the same job at build time with more care.
//
// `textureConverter` runs in a worker made from its own source text, so it must not use any name
// from outside its body; what it needs is handed to it.

type Pixels = Uint8ClampedArray<ArrayBuffer>;
type Halve = (src: Pixels, w: number, h: number) => { data: Uint8ClampedArray; width: number; height: number };

export interface Converter {
  /** Compress RGBA to BC7, 16 bytes a 4×4 block. */
  bc7(rgba: Pixels, width: number, height: number): Uint8Array<ArrayBuffer>;
  /** Put a sheet's alpha back beside its colour, both read from opaque pictures, in place. */
  joinColor(color: Pixels, mask: Pixels): void;
  /** Rebuild normals from a picture holding x above y. */
  joinNormals(planes: Pixels, mask: Pixels, width: number, height: number): Pixels;
  /** The image and its smaller copies, `levels` in all, each compressed. */
  chain(rgba: Pixels, width: number, height: number, levels: number, normals: boolean): Uint8Array<ArrayBuffer>[];
}

export function textureConverter(halveColor: Halve, halveNormals: Halve): Converter {
  // How much a texel's colour error counts, by its alpha: clear texels still show at a filtered edge.
  const weight = new Float64Array(256);
  for (let a = 0; a < 256; a++) weight[a] = 0.04 + (0.96 * a) / 255;
  const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], W2 = [0, 21, 43, 64];
  // The nearest step of each table for every 1/256 along the line between two ends.
  const nearest = (table: number[]): Uint8Array => {
    const out = new Uint8Array(257);
    for (let t = 0; t < 257; t++) for (let i = 1; i < table.length; i++) if (Math.abs(table[i] * 4 - t) < Math.abs(table[out[t]] * 4 - t)) out[t] = i;
    return out;
  };
  const N4 = nearest(W4), N2 = nearest(W2);
  const px = new Float64Array(64), w = new Float64Array(16);
  const lo = new Float64Array(4), hi = new Float64Array(4), mean = new Float64Array(4), cov = new Float64Array(16), axis = new Float64Array(4), next = new Float64Array(4);
  const e0 = new Int32Array(4), e1 = new Int32Array(4), b0 = new Int32Array(4), b1 = new Int32Array(4), c0 = new Int32Array(4), c1 = new Int32Array(4);
  const steps = new Uint8Array(16), best6 = new Uint8Array(16), best5 = new Uint8Array(16), alpha5 = new Uint8Array(16);
  const clamp = (v: number, top: number): number => (v < 0 ? 0 : v > top ? top : v);

  /** Ends of the line through the block's first `n` channels that suits it best. */
  function fit(n: number): void {
    let sum = 0;
    for (let c = 0; c < n; c++) mean[c] = 0;
    for (let i = 0; i < 16; i++) {
      sum += w[i];
      for (let c = 0; c < n; c++) mean[c] += px[i * 4 + c] * w[i];
    }
    for (let c = 0; c < n; c++) mean[c] /= sum;
    cov.fill(0);
    for (let i = 0; i < 16; i++) {
      for (let a = 0; a < n; a++) {
        const d = (px[i * 4 + a] - mean[a]) * w[i];
        for (let b = a; b < n; b++) cov[a * 4 + b] += d * (px[i * 4 + b] - mean[b]);
      }
    }
    let most = 0;
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < a; b++) cov[a * 4 + b] = cov[b * 4 + a];
      if (cov[a * 5] > cov[most * 5]) most = a;
    }
    for (let c = 0; c < n; c++) axis[c] = cov[most * 4 + c];
    for (let round = 0; round < 4; round++) {
      let len = 0;
      for (let a = 0; a < n; a++) {
        let v = 0;
        for (let b = 0; b < n; b++) v += cov[a * 4 + b] * axis[b];
        next[a] = v;
        if (v > len) len = v;
        else if (-v > len) len = -v;
      }
      if (len < 1e-9) break;
      for (let c = 0; c < n; c++) axis[c] = next[c] / len;
    }
    let len2 = 0, tmin = 0, tmax = 0;
    for (let c = 0; c < n; c++) len2 += axis[c] * axis[c];
    if (len2 > 1e-12) {
      tmin = Infinity;
      tmax = -Infinity;
      for (let i = 0; i < 16; i++) {
        let t = 0;
        for (let c = 0; c < n; c++) t += (px[i * 4 + c] - mean[c]) * axis[c];
        if (t < tmin) tmin = t;
        if (t > tmax) tmax = t;
      }
      tmin /= len2;
      tmax /= len2;
    }
    for (let c = 0; c < n; c++) {
      lo[c] = clamp(mean[c] + axis[c] * tmin, 255);
      hi[c] = clamp(mean[c] + axis[c] * tmax, 255);
    }
  }

  /** Pick every texel's step on the line e0..e1; returns the weighted squared error. */
  function assign(n: number, table: number[], near: Uint8Array): number {
    const r0 = e0[0], g0 = e0[1], l0 = e0[2], a0 = e0[3];
    const dr = e1[0] - r0, dg = e1[1] - g0, dl = e1[2] - l0, da = n > 3 ? e1[3] - a0 : 0;
    const len2 = dr * dr + dg * dg + dl * dl + da * da, scale = len2 ? 256 / len2 : 0;
    let err = 0;
    for (let i = 0, o = 0; i < 16; i++, o += 4) {
      const r = px[o] - r0, g = px[o + 1] - g0, l = px[o + 2] - l0, a = n > 3 ? px[o + 3] - a0 : 0;
      let t = (r * dr + g * dg + l * dl + a * da) * scale;
      t = t < 0 ? 0 : t > 256 ? 256 : (t + 0.5) | 0;
      const s = near[t], f = table[s] / 64;
      steps[i] = s;
      const x = r - dr * f, y = g - dg * f, z = l - dl * f, v = a - da * f;
      err += (x * x + y * y + z * z) * w[i] + v * v;
    }
    return err;
  }

  /** Move the ends to where they serve the chosen steps best. */
  function refit(n: number, table: number[], chosen: Uint8Array): boolean {
    let aa = 0, ab = 0, bb = 0;
    for (let i = 0; i < 16; i++) {
      const b = table[chosen[i]] / 64, a = 1 - b;
      aa += a * a * w[i];
      ab += a * b * w[i];
      bb += b * b * w[i];
    }
    const det = aa * bb - ab * ab;
    if (det < 1e-9) return false;
    for (let c = 0; c < n; c++) {
      let x = 0, y = 0;
      for (let i = 0; i < 16; i++) {
        const b = table[chosen[i]] / 64, v = px[i * 4 + c] * w[i];
        x += (1 - b) * v;
        y += b * v;
      }
      lo[c] = clamp((x * bb - y * ab) / det, 255);
      hi[c] = clamp((y * aa - x * ab) / det, 255);
    }
    return true;
  }

  /** Round one end to seven bits a channel plus the low bit they share. */
  function round6(from: Float64Array, to: Int32Array, opaque: boolean): void {
    let bit = 1;
    if (!opaque) {
      let odd = 0, even = 0;
      for (let c = 0; c < 4; c++) {
        const v = from[c], o = v - (Math.round(clamp((v - 1) / 2, 127)) * 2 + 1), e = v - Math.round(clamp(v / 2, 127)) * 2;
        odd += o * o;
        even += e * e;
      }
      bit = odd <= even ? 1 : 0;
    }
    for (let c = 0; c < 4; c++) to[c] = (Math.round(clamp((from[c] - bit) / 2, 127)) << 1) | bit;
  }

  function bc7(rgba: Pixels, width: number, height: number): Uint8Array<ArrayBuffer> {
    const bw = Math.ceil(width / 4), bh = Math.ceil(height / 4);
    const out = new Uint8Array(bw * bh * 16);
    let bits = 0, room = 0, at = 0;
    const put = (value: number, count: number): void => {
      bits |= value << room;
      room += count;
      while (room >= 8) {
        out[at++] = bits;
        bits >>>= 8;
        room -= 8;
      }
    };
    for (let by = 0, o = 0; by < bh; by++) {
      for (let bx = 0; bx < bw; bx++, o += 16) {
        let amin = 255, amax = 0;
        for (let y = 0, k = 0; y < 4; y++) {
          const row = Math.min(by * 4 + y, height - 1) * width;
          for (let x = 0; x < 4; x++, k += 4) {
            const s = (row + Math.min(bx * 4 + x, width - 1)) * 4, a = rgba[s + 3];
            px[k] = rgba[s];
            px[k + 1] = rgba[s + 1];
            px[k + 2] = rgba[s + 2];
            px[k + 3] = a;
            if (a < amin) amin = a;
            if (a > amax) amax = a;
          }
        }
        at = o;
        bits = room = 0;
        if (amax === 0) {
          // Nothing to see: one colour will do, for the edges that filter reads across.
          let r = 0, g = 0, b = 0;
          for (let k = 0; k < 64; k += 4) {
            r += px[k];
            g += px[k + 1];
            b += px[k + 2];
          }
          put(64, 7);
          for (const v of [r >> 5, g >> 5, b >> 5, 0]) {
            put(v, 7);
            put(v, 7);
          }
          continue;
        }
        for (let i = 0; i < 16; i++) w[i] = weight[px[i * 4 + 3]];

        // Mode 6: one line through RGBA with sixteen steps.
        const opaque = amin === 255;
        let err6 = Infinity;
        fit(4);
        for (let turn = 0; turn < 2; turn++) {
          round6(lo, e0, opaque);
          round6(hi, e1, opaque);
          const err = assign(4, W4, N4);
          if (err >= err6) break;
          err6 = err;
          b0.set(e0);
          b1.set(e1);
          best6.set(steps);
          if (err < 16 || turn || !refit(4, W4, best6)) break;
        }

        // Mode 5 gives alpha a line of its own, for hard edges whose colour is unrelated.
        let err5 = Infinity;
        if (amin !== amax && err6 >= 16) {
          let alphaErr = 0;
          const m1 = (43 * amin + 21 * amax + 32) >> 6, m2 = (21 * amin + 43 * amax + 32) >> 6;
          for (let i = 0; i < 16; i++) {
            const a = px[i * 4 + 3];
            let s = 0, d = a - amin;
            if (Math.abs(a - m1) < Math.abs(d)) { s = 1; d = a - m1; }
            if (Math.abs(a - m2) < Math.abs(d)) { s = 2; d = a - m2; }
            if (Math.abs(a - amax) < Math.abs(d)) { s = 3; d = a - amax; }
            alpha5[i] = s;
            alphaErr += d * d;
          }
          if (alphaErr < err6) {
            fit(3);
            for (let turn = 0; turn < 2; turn++) {
              for (let c = 0; c < 3; c++) {
                const x = Math.round((lo[c] * 127) / 255), y = Math.round((hi[c] * 127) / 255);
                e0[c] = (x << 1) | (x >> 6);
                e1[c] = (y << 1) | (y >> 6);
              }
              const err = alphaErr + assign(3, W2, N2);
              if (err >= err5) break;
              err5 = err;
              c0.set(e0);
              c1.set(e1);
              best5.set(steps);
              if (turn || !refit(3, W2, best5)) break;
            }
          }
        }

        if (err5 < err6) {
          // The first step drops its top bit, which must then be zero: swap the ends when it is not.
          let p = c0, q = c1, a = amin, z = amax;
          const flip = best5[0] & 2 ? 3 : 0, turnA = alpha5[0] & 2 ? 3 : 0;
          if (flip) { p = c1; q = c0; }
          if (turnA) { a = amax; z = amin; }
          put(32, 6);
          put(0, 2);
          for (let c = 0; c < 3; c++) {
            put(p[c] >> 1, 7);
            put(q[c] >> 1, 7);
          }
          put(a, 8);
          put(z, 8);
          for (let i = 0; i < 16; i++) put(best5[i] ^ flip, i ? 2 : 1);
          for (let i = 0; i < 16; i++) put(alpha5[i] ^ turnA, i ? 2 : 1);
        } else {
          const flip = best6[0] & 8 ? 15 : 0, p = flip ? b1 : b0, q = flip ? b0 : b1;
          put(64, 7);
          for (let c = 0; c < 4; c++) {
            put(p[c] >> 1, 7);
            put(q[c] >> 1, 7);
          }
          put(p[0] & 1, 1);
          put(q[0] & 1, 1);
          for (let i = 0; i < 16; i++) put(best6[i] ^ flip, i ? 4 : 3);
        }
      }
    }
    return out;
  }

  function joinColor(color: Pixels, mask: Pixels): void {
    for (let i = 0; i < color.length; i += 4) color[i + 3] = mask[i + 1];
  }

  function joinNormals(planes: Pixels, mask: Pixels, width: number, height: number): Pixels {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let i = 0, j = out.length; i < out.length; i += 4, j += 4) {
      if (!mask[i]) continue;
      const x = planes[i + 1] / 127.5 - 1, y = planes[j + 1] / 127.5 - 1;
      out[i] = planes[i + 1];
      out[i + 1] = planes[j + 1];
      out[i + 2] = (Math.sqrt(Math.max(0, 1 - x * x - y * y)) + 1) * 127.5;
      out[i + 3] = mask[i];
    }
    return out;
  }

  function chain(rgba: Pixels, width: number, height: number, levels: number, normals: boolean): Uint8Array<ArrayBuffer>[] {
    const out = [bc7(rgba, width, height)];
    let cur = { data: rgba, width, height };
    while (out.length < levels) {
      cur = (normals ? halveNormals : halveColor)(cur.data, cur.width, cur.height) as typeof cur;
      out.push(bc7(cur.data, cur.width, cur.height));
    }
    return out;
  }

  return { bc7, joinColor, joinNormals, chain };
}
