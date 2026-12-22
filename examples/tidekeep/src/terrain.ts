import { Geometry3D as G, Material3D, Texture3D, Mesh3D, type Scene3D } from "@blackiron-studio/engine/three";
import { dice, tau } from "./craft.ts";
import { bridges, clamp, river, thickets } from "./realm.ts";

export const land = { width: 54, depth: 36 };
export function road(x: number, z: number) {
  const u = Math.abs(x);
  const a = Math.abs(z + 5 - 2.69 * Math.exp(-((u - 9) ** 2) / 11) - 1.51 * Math.sin(u * 0.63) * Math.min(u / 13, 1));
  const b = Math.abs(z - 4 + 0.46 * Math.sin(u * 0.59));
  const c = Math.abs(u - 10.14 + 0.52 * Math.sin(z * 1.22));
  const d = Math.abs(u - 6.57 - 1.11 * Math.sin(z * 0.78));
  return Math.min(Math.max(a, u - 16), Math.max(b, u - 16), Math.max(c, Math.abs(z) - 3), Math.max(d, Math.abs(z) - 4));
}
// Paved courts in front of both keeps and at the bridge heads: x, z, radius.
const courts = [
  [-9.9, 0.2, 2.5],
  [12.9, 1.75, 2.5],
  [-3.7, -5, 1.25],
  [3.7, -5, 1.25],
  [-3.7, 4, 1.3],
  [3.7, 4, 1.3],
];
const step = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export function lattice(seed: number) {
  const rand = dice(seed),
    grid = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
  return (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let u = x - i,
      v = y - j;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    const k = (i + j * 256) & 65535;
    const a = grid[k],
      b = grid[(k + 1) & 65535],
      c = grid[(k + 256) & 65535],
      d = grid[(k + 257) & 65535];
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
}
/** Fine gravel, twigs and frost, repeated over the painted map. */
function grit() {
  const W = 384,
    H = 256,
    rand = dice(77),
    h = new Float32Array(W * H).fill(0.5);
  const at = (x: number, y: number) => ((x + W) % W) + ((y + H) % H) * W;
  for (let i = 0; i < W * H; i++) h[i] += (rand() - 0.5) * 0.14;
  for (let n = 0; n < 950; n++) {
    const cx = Math.floor(rand() * W),
      cy = Math.floor(rand() * H),
      r = 1.2 + rand() ** 3 * 5,
      tone = (rand() - 0.42) * 0.34;
    for (let y = -Math.ceil(r); y <= r; y++)
      for (let x = -Math.ceil(r); x <= r; x++) {
        const d = Math.hypot(x, y * 1.2) / r;
        if (d < 1) h[at(cx + x, cy + y)] += tone * (1 - d * d) + (y < 0 ? 0.05 : -0.09) * (1 - d);
      }
  }
  for (let n = 0; n < 420; n++) {
    let x = rand() * W,
      y = rand() * H;
    const a = rand() * tau,
      len = 5 + rand() * 13,
      tone = rand() < 0.5 ? -0.13 : 0.1;
    for (let k = 0; k < len; k++) h[at(Math.floor((x += Math.cos(a))), Math.floor((y += Math.sin(a))))] += tone;
  }
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const c = 255 * clamp(h[i], 0.2, 0.86);
    px.set([c, c, c, 255], i * 4);
  }
  return new Texture3D(W, H, px, "linear", "repeat", "repeat", "linear-mipmap-linear");
}
/**
 * The painted ground and the relief under it. Broad masks are sampled on a coarse
 * grid and interpolated. Grain, ruts and paving are resolved per texel.
 */
export function ground() {
  const W = 1920,
    H = 1280,
    Q = 5,
    GW = W / Q + 2,
    GH = H / Q + 2;
  const noise = lattice(722);
  const masks = 6,
    coarse = new Float32Array(GW * GH * masks);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const x = ((i * Q) / W - 0.5) * land.width,
        z = ((j * Q) / H - 0.5) * land.depth,
        k = (i + j * GW) * masks;
      const broad = noise(x * 0.23 + 40, z * 0.23 + 9) + 0.5 * noise(x * 0.61, z * 0.61 + 31);
      coarse[k] = road(x, z) + broad * 0.32;
      coarse[k + 1] = Math.abs(x - river(z)) + broad * 0.16;
      let wood = 9,
        red = 9;
      for (const [a, b, r] of thickets) {
        const d = Math.hypot(x - a, z - b) - r;
        wood = Math.min(wood, d);
        red = Math.min(red, Math.hypot(x - a, z - b - r * 0.7) - r * 0.95);
      }
      coarse[k + 2] = Math.min(wood, 11.6 - Math.abs(z), 21 - Math.abs(x)) + broad * 0.5;
      coarse[k + 3] = red + broad * 0.6;
      let court = 9;
      for (const [a, b, r] of courts) court = Math.min(court, Math.hypot(x - a, z - b) - r);
      coarse[k + 4] = court + broad * 0.7;
      coarse[k + 5] = broad;
    }
  const rgb = new Uint8Array(W * H * 4),
    height = new Float32Array(W * H),
    m = new Float32Array(masks);
  const rand = dice(91);
  const stones = 2.9,
    hash = (a: number, b: number) => {
      const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
  for (let j = 0; j < H; j++) {
    const z = (j / H - 0.5) * land.depth,
      gj = Math.floor(j / Q),
      v = (j % Q) / Q;
    for (let i = 0; i < W; i++) {
      const x = (i / W - 0.5) * land.width,
        gi = Math.floor(i / Q),
        u = (i % Q) / Q,
        c = (gi + gj * GW) * masks,
        o = i + j * W;
      for (let n = 0; n < masks; n++) {
        const a = coarse[c + n],
          b = coarse[c + masks + n],
          p = coarse[c + GW * masks + n],
          q = coarse[c + GW * masks + masks + n];
        m[n] = (a + (b - a) * u) * (1 - v) + (p + (q - p) * u) * v;
      }
      const grain = rand() - 0.5,
        fine = noise(x * 5.1, z * 5.1),
        mid = noise(x * 1.7 + 9, z * 1.7),
        edge = fine * 0.34 + mid * 0.4;
      const path = 1 - step(0.55, 1.12, m[0] + edge * 0.7),
        bank = 1 - step(1.75, 2.75, m[1] + edge * 0.5),
        wood = 1 - step(-0.5, 1.5, m[2] + edge),
        leaves = (1 - step(-0.2, 1.3, m[3] + edge * 1.4)) * (1 - path),
        court = 1 - step(-0.35, 0.25, m[4] + edge * 0.6);
      // Cool moor grass, with rime on the open rises and moss in the hollows.
      const rime = step(0.02, 0.5, m[5] + fine * 0.35 + mid * 0.3) * (1 - wood);
      let r = 88 + mid * 26 + fine * 16 + rime * 30,
        g = 95 + mid * 26 + fine * 17 + rime * 31,
        b = 93 + mid * 22 + fine * 14 + rime * 35,
        h = fine * 0.35 + mid * 0.3 + grain * 0.08;
      // Trodden earth. Two ruts darken and hold water along the middle.
      const rut = Math.exp(-(((m[0] - 0.3) / 0.13) ** 2));
      const er = 134 + mid * 34 + fine * 26 - rut * 38,
        eg = 116 + mid * 30 + fine * 22 - rut * 34,
        eb = 108 + mid * 24 + fine * 18 - rut * 24;
      r += (er - r) * path;
      g += (eg - g) * path;
      b += (eb - b) * path;
      h += path * (-0.25 - rut * 0.55 + fine * 0.3);
      if (court > 0.01) {
        // Irregular setts. The nearest two centres give the joint and a domed top.
        const px = x * stones,
          pz = z * stones * 1.18,
          ci = Math.floor(px),
          cj = Math.floor(pz);
        let d1 = 9,
          d2 = 9,
          tone = 0;
        for (let q = -1; q <= 1; q++)
          for (let p = -1; p <= 1; p++) {
            const a = ci + p,
              e = cj + q,
              t = hash(a, e),
              dx = a + 0.5 + (t - 0.5) * 0.56 + (e & 1) * 0.12 - px,
              dz = e + 0.5 + (hash(e, a) - 0.5) * 0.46 - pz,
              d = Math.max(Math.abs(dx) * 0.92, Math.abs(dz)) * 0.55 + Math.hypot(dx, dz) * 0.45;
            if (d < d1) {
              d2 = d1;
              d1 = d;
              tone = t;
            } else if (d < d2) d2 = d;
          }
        const joint = step(0.03, 0.14, d2 - d1),
          keep = court * (tone > 0.12 ? 1 : 0.35);
        const s = 104 + tone * 44 + fine * 20;
        r += ((joint ? s : 46) * (0.42 + 0.58 * joint) - r) * keep;
        g += ((joint ? s * 0.99 : 44) * (0.42 + 0.58 * joint) - g) * keep;
        b += ((joint ? s * 1.05 : 48) * (0.42 + 0.58 * joint) - b) * keep;
        h += keep * (joint * 1.15 * (1 - d1 * 0.5) + tone * 0.25 - 0.4 - h * 0.6);
      }
      r += (74 + mid * 20 - r) * wood * 0.62;
      g += (74 + mid * 22 - g) * wood * 0.62;
      b += (84 + mid * 18 - b) * wood * 0.62;
      const litter = leaves * step(-0.12, 0.22, fine + mid * 0.6);
      r += (86 - r) * litter * 0.5;
      g += (42 - g) * litter * 0.5;
      b += (46 - b) * litter * 0.5;
      // Wet silt under the bank, with a pale tide line of gravel above it.
      const gravel = bank * (1 - step(0.2, 0.75, Math.abs(m[1] - 2.25)));
      r += (52 + gravel * 78 + fine * 40 - r) * bank * (1 - court * 0.7);
      g += (54 + gravel * 74 + fine * 38 - g) * bank * (1 - court * 0.7);
      b += (62 + gravel * 74 + fine * 34 - b) * bank * (1 - court * 0.7);
      h += bank * (fine * 0.5 - 0.3);
      const far = clamp((Math.abs(z) - 9.5) * 0.09, 0, 0.42) + clamp((Math.abs(x) - 19) * 0.08, 0, 0.36);
      const shade = (1 - Math.min(0.62, far)) * (1 + grain * 0.09);
      const k = o * 4;
      rgb[k] = clamp(r * shade, 0, 255);
      rgb[k + 1] = clamp(g * shade, 0, 255);
      rgb[k + 2] = clamp(b * shade, 0, 255);
      rgb[k + 3] = 255;
      height[o] = h;
    }
  }
  const slopes = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const o = i + j * W,
        x = (height[o - (i ? 1 : 0)] - height[o + (i < W - 1 ? 1 : 0)]) * 1.5,
        y = (height[o - (j ? W : 0)] - height[o + (j < H - 1 ? W : 0)]) * 1.5,
        l = 127.5 / Math.hypot(x, y, 1);
      slopes[o * 4] = 127.5 + x * l;
      slopes[o * 4 + 1] = 127.5 + y * l;
      slopes[o * 4 + 2] = 127.5 + l;
      slopes[o * 4 + 3] = 255;
    }
  const map = new Texture3D(W, H, rgb, "linear", "clamp", "clamp", "linear-mipmap-linear"),
    normalMap = new Texture3D(W, H, slopes, "linear", "clamp", "clamp", "linear-mipmap-linear");
  const mesh = new Mesh3D(
    G.plane(land.width, land.depth),
    new Material3D({ map, normalMap, detailMap: grit(), detailScale: 15, roughness: 0.94, wettable: 1 }),
  );
  mesh.castShadow = false;
  return mesh;
}

/** A small copy of the painted land for the minimap. */
export function chart(source: Texture3D, width: number, height: number) {
  const out = new Uint8ClampedArray(width * height * 4);
  // Crop to the playable field, 46 by 28 units.
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = ((i + 0.5) / width - 0.5) * 46,
        z = ((j + 0.5) / height - 0.5) * 28;
      const u = clamp(Math.floor((x / land.width + 0.5) * source.width), 0, source.width - 1),
        v = clamp(Math.floor((z / land.depth + 0.5) * source.height), 0, source.height - 1);
      const s = (u + v * source.width) * 4,
        k = (i + j * width) * 4;
      const wet = Math.abs(x - river(z)) < 1.6;
      const span = bridges.some((b) => Math.abs(z - b) < 1.1) && Math.abs(x) < 3.1;
      for (let c = 0; c < 3; c++)
        out[k + c] = span ? [212, 196, 176][c] : wet ? [44, 88, 122][c] : source.data[s + c] * [1.12, 1.02, 1.02][c];
      out[k + 3] = 255;
    }
  return out;
}

const speed = 0.055;
/** The river, its foam and the wakes behind the bridge piers. */
export function waterway(scene: Scene3D) {
  const w = scene.world3D,
    rand = dice(8123),
    noise = lattice(33);
  const pos: number[] = [],
    ns: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const cols = 10;
  for (let j = 0; j <= 216; j++) {
    const z = j / 6 - 18;
    for (let k = 0; k <= cols; k++) {
      pos.push(river(z) + (k / cols - 0.5) * (3.55 + 0.16 * Math.cos(z * 2.7)), 0.045, z);
      ns.push(0, 1, 0);
      uv.push(k / cols, j / 72);
      const i = j * (cols + 1) + k;
      if (j && k) idx.push(i - cols - 2, i - 1, i, i - cols - 2, i, i - cols - 1);
    }
  }
  const W = 128,
    H = 512,
    pixels = new Uint8ClampedArray(W * H * 4),
    froth = new Uint8ClampedArray(W * H * 4);
  // Both maps repeat along the current. Blend the last rows into the first.
  const flow = (x: number, y: number, kx: number, ky: number) => {
    const t = y / H,
      s = step(0.78, 1, t);
    return noise(x * kx, y * ky) * (1 - s) + noise(x * kx, (y - H) * ky) * s;
  };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (x + y * W) * 4,
        e = Math.abs((x / W) * 2 - 1);
      const long = flow(x, y, 0.13, 0.021) + 0.6 * flow(x + 300, y, 0.31, 0.047),
        streak = Math.max(0, long - 0.2) * 1.6;
      const shallow = e ** 5;
      pixels[i] = 20 + long * 12 + streak * 44 + shallow * 30;
      pixels[i + 1] = 36 + long * 16 + streak * 54 + shallow * 30;
      pixels[i + 2] = 44 + long * 18 + streak * 58 + shallow * 26;
      pixels[i + 3] = 255;
      const lace = flow(x, y, 0.2, 0.085) + 0.7 * flow(x + 90, y, 0.44, 0.21) + 0.12;
      froth[i] = froth[i + 1] = froth[i + 2] = 255;
      froth[i + 3] = 255 * step(0.06, 0.42, lace) * Math.min(1, (1 - x / W) * 1.6);
    }
  const material = new Material3D({
    map: new Texture3D(W, H, pixels, "linear", "clamp", "repeat", "linear-mipmap-linear"),
    water: 0.03,
    roughness: 0.17,
    doubleSided: true,
  });
  const water = w.add(new Mesh3D(new G(pos, ns, idx, uv), material));
  water.castShadow = false;
  const foamMap = new Texture3D(W, H, froth, "linear", "clamp", "repeat", "linear-mipmap-linear");
  const feather = froth.slice();
  for (let i = 0; i < W * H; i++) {
    const u = (i % W) / (W - 1);
    feather[i * 4 + 3] = 255 * Math.min(1, (froth[i * 4 + 3] / 255) * 1.3 + 0.1) * Math.sin(Math.PI * u) ** 1.6;
  }
  const lace = (opacity: number, map = foamMap) =>
    new Material3D({ map, alphaMode: "BLEND", color: 0xa9c4d8, opacity, roughness: 0.9, doubleSided: true });
  // Lapping foam along both banks. U runs from the bank out to the channel.
  const strip = { p: [] as number[], n: [] as number[], uv: [] as number[], i: [] as number[] };
  for (const side of [-1, 1])
    for (let j = 0; j <= 216; j++) {
      const z = j / 6 - 18,
        base = river(z) + side * (1.74 + 0.08 * Math.cos(z * 2.7)),
        reach = 0.42 + 0.2 * noise(z * 1.3 + side * 7, 4);
      strip.p.push(base, 0.078, z, base - side * reach, 0.076, z);
      strip.n.push(0, 1, 0, 0, 1, 0);
      strip.uv.push(0, j / 24, 1, j / 24);
      const o = strip.p.length / 3 - 4;
      if (j) strip.i.push(o, o + 2, o + 3, o, o + 3, o + 1);
    }
  const shore = w.add(new Mesh3D(new G(strip.p, strip.n, strip.i, strip.uv), lace(0.62)));
  // A bow wave at each pier, then two feathers trailing downstream.
  const wake = { p: [] as number[], n: [] as number[], uv: [] as number[], i: [] as number[] };
  const quad = (a: number[], b: number[], c: number[], d: number[], v0: number, v1: number) => {
    const o = wake.p.length / 3;
    wake.p.push(a[0], 0.084, a[1], b[0], 0.084, b[1], c[0], 0.084, c[1], d[0], 0.084, d[1]);
    for (let k = 0; k < 4; k++) wake.n.push(0, 1, 0);
    wake.uv.push(0.02, v0, 0.98, v0, 0.98, v1, 0.02, v1);
    wake.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (const bz of bridges)
    for (const px of [-1.445, 0, 1.445])
      for (const dz of [-1.14, 1.14]) {
        const z = bz + dz;
        if (Math.abs(px - river(z)) > 1.62) continue;
        const v0 = rand();
        for (const s of [-1, 1]) {
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * 2.1,
              b = ((k + 1) / 5) * 2.1,
              ring = (t: number, r: number) => [px + s * Math.sin(t) * r, z - Math.cos(t) * r];
            quad(ring(a, 0.22), ring(a, 0.44), ring(b, 0.44), ring(b, 0.22), v0 + k * 0.06, v0 + k * 0.06 + 0.06);
          }
          const len = 1.25 + rand() * 0.5;
          // Widest at the shoulder of the pier and drawn out to a thread.
          for (let k = 0; k < 6; k++) {
            const spread = (t: number, w: number) => {
              const mid = 0.33 + 0.2 * Math.sqrt(t),
                half = 0.15 * (1 - t) ** 0.8 * (t < 0.1 ? 0.7 + 3 * t : 1);
              return [px + s * (mid + w * half) + 0.05 * Math.sin(t * 7 + px * 3) * t, z + 0.05 + len * t];
            };
            const a = k / 6,
              b = (k + 1) / 6;
            quad(spread(a, -1), spread(a, 1), spread(b, 1), spread(b, -1), v0 + a * 0.3, v0 + b * 0.3);
          }
        }
      }
  const wakes = w.add(new Mesh3D(new G(wake.p, wake.n, wake.i, wake.uv), lace(0.62, new Texture3D(W, H, feather, "linear", "clamp", "repeat", "linear-mipmap-linear"))));
  for (const m of [shore, wakes]) m.castShadow = false;
  return (time: number) => {
    water.uvRect[1] = -((time * speed * 2) % 1);
    shore.uvRect[1] = -((time * speed * 3.1) % 1);
    wakes.uvRect[1] = -((time * speed * 6) % 1);
  };
}
