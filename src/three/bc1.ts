/** Encode opaque RGB in independent 4 × 4 BC1 blocks. Keep RGBA for native and unsupported GPUs. */
export function compressBC1(width: number, height: number, rgba: Uint8Array, mips = true) {
  if (width < 4 || height < 4 || width & (width - 1) || height & (height - 1) || rgba.length !== width * height * 4) return null;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] !== 255) return null;
  const levels: Uint8Array[] = [];
  const palette = new Int32Array(12),
    block = new Uint32Array(16);
  const pack = (i: number) => ((rgba[i] >> 3) << 11) | ((rgba[i + 1] >> 2) << 5) | (rgba[i + 2] >> 3);
  while (true) {
    const data = new Uint8Array(Math.ceil(width / 4) * Math.ceil(height / 4) * 8);
    const view = new DataView(data.buffer);
    let offset = 0;
    for (let y = 0; y < height; y += 4)
      for (let x = 0; x < width; x += 4) {
        let low = Infinity,
          high = -1,
          lo = 0,
          hi = 0;
        for (let j = 0; j < 16; j++) {
          const i = (block[j] = (Math.min(height - 1, y + (j >> 2)) * width + Math.min(width - 1, x + (j & 3))) * 4);
          const l = rgba[i] * 3 + rgba[i + 1] * 6 + rgba[i + 2];
          if (l < low) {
            low = l;
            lo = pack(i);
          }
          if (l > high) {
            high = l;
            hi = pack(i);
          }
        }
        if (lo > hi) {
          const t = hi;
          hi = lo;
          lo = t;
        }
        if (lo === hi) {
          if (hi === 65535) lo--;
          else hi++;
        }
        view.setUint16(offset, hi, true);
        view.setUint16(offset + 2, lo, true);
        for (let e = 0; e < 2; e++) {
          const c = e ? lo : hi;
          palette[e * 3] = ((c >> 11) * 255) / 31;
          palette[e * 3 + 1] = (((c >> 5) & 63) * 255) / 63;
          palette[e * 3 + 2] = ((c & 31) * 255) / 31;
        }
        for (let i = 0; i < 3; i++) {
          palette[i + 6] = (2 * palette[i] + palette[i + 3]) / 3;
          palette[i + 9] = (palette[i] + 2 * palette[i + 3]) / 3;
        }
        let indices = 0;
        for (let j = 0; j < 16; j++) {
          let best = Infinity,
            idx = 0;
          for (let k = 0; k < 4; k++) {
            const i = block[j];
            const error =
              (palette[3 * k] - rgba[i]) ** 2 + (palette[3 * k + 1] - rgba[i + 1]) ** 2 + (palette[3 * k + 2] - rgba[i + 2]) ** 2;
            if (error < best) {
              best = error;
              idx = k;
            }
          }
          indices |= idx << (j * 2);
        }
        view.setUint32(offset + 4, indices, true);
        offset += 8;
      }
    levels.push(data);
    if (!mips || (width === 1 && height === 1)) break;
    const w = Math.max(1, width >> 1),
      h = Math.max(1, height >> 1),
      small = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (y * w + x),
          a = 4 * (2 * y * width + 2 * x),
          dx = width > 1 ? 4 : 0,
          dy = height > 1 ? width * 4 : 0;
        for (let c = 0; c < 4; c++)
          small[i + c] = (rgba[a + c] + rgba[a + dx + c] + rgba[a + dy + c] + rgba[a + dy + dx + c] + 2) >> 2;
      }
    width = w;
    height = h;
    rgba = small;
  }
  return levels;
}
