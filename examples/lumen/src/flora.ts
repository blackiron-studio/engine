// Every plant in the garden, grown in code: leaf clumps whose shade is painted into a gradient,
// branching trees, meadow flowers, lotus pads and hanging vines. Leaves are real geometry, without
// alpha testing, so a tile GPU rejects the hidden ones.
import { Geometry3D, Material3D } from "@blackiron-studio/engine/three";
import { Clay, TAU, type V3, bark, clamp01, curve, gradient, lerp, merge, once, sequence, tube } from "./kit.ts";

export interface ClumpOptions {
  leaves: number;
  radius?: number;
  squash?: number;
  /** Leaf length. */
  leaf?: number;
  /** Width over length. */
  broad?: number;
  /** How far leaves hang rather than stand out. */
  droop?: number;
  seed?: number;
  /** Inner radius, as a share of the clump, where the deepest leaves start. */
  hollow?: number;
}
/**
 * A cloud of folded leaves. Normals lean outwards from the middle, so the clump lights as one soft
 * volume. The v coordinate stores depth and height, which the gradient turns into shade.
 */
export function clump(o: ClumpOptions): Geometry3D {
  const { leaves, radius = 1, squash = 0.8, leaf = 0.2, broad = 0.5, droop = 0.25, seed = 1, hollow = 0.55 } = o;
  const r = sequence(seed * 7919 + 13),
    p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const lumps = Array.from({ length: 7 }, () => {
    const y = r() * 1.7 - 0.7,
      a = r() * TAU,
      k = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)));
    return [Math.cos(a) * k, y, Math.sin(a) * k] as const;
  });
  for (let i = 0; i < leaves; i++) {
    const y = 1 - (2 * (i + 0.5)) / leaves,
      a = i * 2.39996 + r() * 0.8,
      k = Math.sqrt(1 - y * y);
    let dx = Math.cos(a) * k + (r() - 0.5) * 0.3,
      dy = y + (r() - 0.5) * 0.3,
      dz = Math.sin(a) * k + (r() - 0.5) * 0.3;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l; dy /= l; dz /= l;
    if (dy < -0.62) continue;
    let bulge = 0;
    for (const q of lumps) bulge = Math.max(bulge, dx * q[0] + dy * q[1] + dz * q[2]);
    const depth = Math.pow(r(), 0.45),
      reach = radius * lerp(hollow, 1, depth) * (0.76 + 0.3 * clamp01((bulge - 0.45) * 2));
    const px = dx * reach, py = dy * reach * squash, pz = dz * reach;
    // The leaf's own direction: outwards, sideways and down.
    let tx = dx * 0.55 + (r() - 0.5) * 1.5,
      ty = dy * 0.4 + (r() - 0.5) * 0.8 - droop,
      tz = dz * 0.55 + (r() - 0.5) * 1.5;
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    let sx = dy * tz - dz * ty, sy = dz * tx - dx * tz, sz = dx * ty - dy * tx;
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx /= sl; sy /= sl; sz /= sl;
    const len = leaf * (0.65 + r() * 0.7), w = len * broad * 0.5;
    const nx = dx + tx * 0.12, ny = dy / squash + 0.22, nz = dz + tz * 0.12, nl = Math.hypot(nx, ny, nz) || 1;
    const shade = clamp01(0.12 + 0.5 * depth * depth + 0.42 * (dy * 0.5 + 0.5) - 0.1 * r()), hue = r();
    const b = p.length / 3, lift = len * 0.16;
    const put = (x: number, yy: number, z: number, tilt: number, v: number) => {
      p.push(x, yy, z);
      const ax = nx / nl + sx * tilt, ay = ny / nl + sy * tilt, az = nz / nl + sz * tilt, m = Math.hypot(ax, ay, az);
      n.push(ax / m, ay / m, az / m);
      uv.push(hue, clamp01(v));
    };
    put(px, py, pz, 0, shade - 0.12);
    put(px + tx * len * 0.46 - sx * w + dx * lift, py + ty * len * 0.46 - sy * w + dy * lift, pz + tz * len * 0.46 - sz * w + dz * lift, -0.28, shade);
    put(px + tx * len * 0.46 + sx * w + dx * lift, py + ty * len * 0.46 + sy * w + dy * lift, pz + tz * len * 0.46 + sz * w + dz * lift, 0.28, shade);
    put(px + tx * len, py + ty * len, pz + tz * len, 0, shade + 0.14);
    // Wind outwards: s = d x t, so (base, right, left) faces away from the middle.
    idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
  }
  return new Geometry3D(p, n, idx, uv);
}

/**
 * The shadow a tree throws. The leaves face the sun, so from anywhere on the garden's side they are
 * back faces and never drawn; the scene parks them towards the sun, where they cast the same shadow.
 */
export function shadowLeaves(count: number, radius: number, squash: number, sun: V3, seed: number): Geometry3D {
  const r = sequence(seed * 101 + 5),
    l = Math.hypot(...sun),
    s: V3 = [sun[0] / l, sun[1] / l, sun[2] / l],
    a: V3 = [s[2] / Math.hypot(s[0], s[2]), 0, -s[0] / Math.hypot(s[0], s[2])],
    b: V3 = [s[1] * a[2] - s[2] * a[1], s[2] * a[0] - s[0] * a[2], s[0] * a[1] - s[1] * a[0]];
  const clay = new Clay();
  for (let i = 0; i < count; i++) {
    const d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1],
      m = Math.hypot(d[0], d[1], d[2]) || 1,
      k = (radius * Math.pow(r(), 0.4)) / m;
    const c: V3 = [d[0] * k, d[1] * k * squash, d[2] * k],
      t = r() * TAU,
      h = 0.1 + r() * 0.13;
    const at = (x: number, y: number): V3 => {
      const u = Math.cos(t) * x - Math.sin(t) * y,
        v = Math.sin(t) * x + Math.cos(t) * y;
      return [c[0] + a[0] * u + b[0] * v, c[1] + a[1] * u + b[1] * v, c[2] + a[2] * u + b[2] * v];
    };
    clay.face([at(-h, 0), at(0, -h * 0.62), at(h, 0), at(0, h * 0.62)], s, [[0, 0], [0, 0], [0, 0], [0, 0]]);
  }
  return clay.build();
}

export interface Tree {
  wood: Geometry3D;
  /** Where the foliage clumps sit, and how big they are. */
  crowns: { at: V3; r: number }[];
}
/** A spreading garden tree: a leaning trunk that forks into limbs, each carrying a cloud of leaves. */
export function tree(seed: number, height = 3.1, spread = 1.75, limbs = 6): Tree {
  const r = sequence(seed * 577 + 3),
    parts: Geometry3D[] = [],
    crowns: Tree["crowns"] = [];
  const lean = r() * TAU,
    fork: V3 = [Math.cos(lean) * 0.26, height * 0.46, Math.sin(lean) * 0.26];
  parts.push(
    tube(...curve([[0, -0.1, 0], [fork[0] * 0.05, 0.22, fork[2] * 0.05], [-fork[0] * 0.4, fork[1] * 0.5, -fork[2] * 0.4], fork], [0.31, 0.2, 0.155, 0.15], 3), 9, 0.8),
  );
  // Roots that grip the soil.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + r();
    parts.push(tube([[0, 0.26, 0], [Math.cos(a) * 0.24, 0.09, Math.sin(a) * 0.24], [Math.cos(a) * 0.52, -0.04, Math.sin(a) * 0.52]], [0.12, 0.085, 0.02], 6));
  }
  for (let i = 0; i < limbs; i++) {
    const top = i === limbs - 1,
      a = lean + (i / (limbs - 1)) * TAU + (r() - 0.5) * 0.5,
      reach = top ? 0.18 : spread * (0.62 + 0.36 * r()),
      h = top ? height * 1.12 : height * (0.76 + r() * 0.24);
    const end: V3 = [fork[0] + Math.cos(a) * reach, h, fork[2] + Math.sin(a) * reach],
      mid: V3 = [fork[0] + Math.cos(a + 0.4) * reach * 0.45, lerp(fork[1], h, 0.42), fork[2] + Math.sin(a + 0.4) * reach * 0.45];
    parts.push(tube(...curve([fork, mid, end], [0.115, 0.075, 0.035], 3), 6));
    for (let j = 0; j < 3; j++) {
      const b = a + (j - 1) * 0.9 + r() * 0.4,
        q: V3 = [end[0] + Math.cos(b) * 0.42, end[1] + 0.2 + r() * 0.3, end[2] + Math.sin(b) * 0.42];
      parts.push(tube([[lerp(mid[0], end[0], 0.7), lerp(mid[1], end[1], 0.7), lerp(mid[2], end[2], 0.7)], q], [0.035, 0.012], 4));
    }
    crowns.push({ at: [end[0], end[1] + 0.16, end[2]], r: top ? 0.98 : 0.78 + r() * 0.24 });
  }
  return { wood: merge(parts), crowns };
}
export const barkMaterial = () => {
  const s = bark();
  return new Material3D({ map: s.map, normalMap: s.normalMap, roughness: 0.92 });
};

/** Foliage gradients, from deep shade to the sunlit rim. */
export const hues = {
  blossom: [
    [0x7c2f52, 0xc8567c, 0xf48aa0, 0xffc4bd, 0xffe9da],
    [0x8b3553, 0xd96683, 0xfa9fa6, 0xffd3c4, 0xfff1e0],
    [0x6f2b55, 0xb84d80, 0xee82a6, 0xffb7c0, 0xffe2dc],
    [0x8a3f4b, 0xdb7374, 0xffab98, 0xffd9ba, 0xfff4dc],
  ],
  leaf: [
    [0x17301f, 0x31562f, 0x5f8a39, 0xa4b84a, 0xe2d873],
    [0x1a3526, 0x3b6539, 0x6f9440, 0xb5c052, 0xecdf82],
    [0x142a22, 0x2b4f34, 0x527c3b, 0x8fab46, 0xd0cf67],
  ],
  gold: [
    [0x4b3018, 0x8c5a22, 0xc98a2f, 0xf0bd55, 0xffe59a],
    [0x54341b, 0x9d6526, 0xd99c39, 0xf7cc68, 0xffecad],
    [0x47331a, 0x7d6127, 0xb39236, 0xdcbd55, 0xf6e294],
  ],
  cypress: [
    [0x10251f, 0x1f4030, 0x38613a, 0x67863f, 0xaead58],
    [0x122a22, 0x244a35, 0x446c3f, 0x779446, 0xbdb962],
  ],
  wisteria: [
    [0x463370, 0x7a5cb4, 0xa888dc, 0xd2bcf4, 0xf3e8ff],
    [0x3f3a78, 0x6c66ba, 0x9a96e2, 0xc8c6f8, 0xeef0ff],
  ],
  dry: [
    [0x5a4f42, 0x857a5c, 0xb0a070, 0xd2bd86, 0xeedaa4],
    [0x5e4c40, 0x8e7354, 0xb8986a, 0xd8b67e, 0xf0d6a4],
  ],
} as const;
export function foliage(kind: keyof typeof hues, wind = 0.03) {
  return new Material3D({ map: gradient(kind, hues[kind]), roughness: 0.86, wind, doubleSided: true });
}

/** Shapes shared by every copy. */
export const shapes = {
  /** Blossom clouds for the four garden trees. */
  bloom: (i: number, rich: boolean) =>
    once(`bloom${i}${rich}`, () => clump({ leaves: rich ? 880 : 300, leaf: rich ? 0.165 : 0.27, broad: 0.86, squash: 0.76, droop: 0.12, seed: 3 + i })),
  crown: (i: number, detail: 0 | 1 | 2) =>
    once(`crown${i}${detail}`, () =>
      clump({ leaves: [620, 210, 80][detail], leaf: [0.24, 0.4, 0.62][detail], broad: 0.56, squash: 0.8, droop: 0.3, seed: 20 + i }),
    ),
  spire: (i: number, detail: 0 | 1) =>
    once(`spire${i}${detail}`, () => {
      // A cypress: leaf tufts stacked up a narrow flame.
      const r = sequence(300 + i),
        clay: Geometry3D[] = [];
      // A dark heart, so the sky never shows through.
      const core = Geometry3D.sphere(1, 10, 10);
      const heart = new Clay().add(core, 0, [0, 1.85, 0], [0.3, 1.62, 0.3]);
      clay.push(new Geometry3D(heart.p, heart.n, heart.i, heart.uv.map((v, k) => (k % 2 ? 0.16 : v))));
      const rows = detail ? 5 : 8;
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1),
          w = 0.62 * Math.sin(Math.PI * Math.pow(0.16 + 0.8 * (1 - t), 0.8)) + 0.05,
          g = clump({ leaves: detail ? 44 : 130, radius: 1, leaf: detail ? 0.74 : 0.44, broad: 0.42, squash: 1, droop: -0.55, seed: 60 + j + i * 9, hollow: 0.72 });
        const c = new Clay();
        c.add(g, 0, [(r() - 0.5) * 0.07, 0.35 + t * 3.6, (r() - 0.5) * 0.07], [w, 0.55, w], [0, r() * TAU, 0]);
        clay.push(new Geometry3D(c.p, c.n, c.i, Array.from(g.uvs, (v, k) => (k % 2 ? clamp01(v * 0.72 + t * 0.3) : v))));
      }
      return merge(clay);
    }),
  /** Hanging wisteria: tapering racemes from a leafy top. */
  raceme: () =>
    once("raceme", () => {
      const parts: Geometry3D[] = [];
      const r = sequence(41);
      for (let i = 0; i < 7; i++) {
        const c = new Clay(),
          len = 0.5 + r() * 0.55,
          g = clump({ leaves: 54, leaf: 0.3, broad: 0.9, squash: 1, droop: 0.2, seed: 80 + i, hollow: 0.5 });
        c.add(g, 0, [(r() - 0.5) * 0.9, -len * 0.62, (r() - 0.5) * 0.3], [0.13, len * 0.62, 0.13]);
        parts.push(new Geometry3D(c.p, c.n, c.i, g.uvs));
      }
      return merge(parts);
    }),
  /** A knot of meadow flowers: heads only, so a tint colours the petals. */
  flowers: () =>
    once("flowers", () => {
      const c = new Clay(),
        r = sequence(11);
      for (let i = 0; i < 11; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.42, x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.2 + r() * 0.24, s = 0.06 + r() * 0.035, turn = r() * TAU;
        for (let k = 0; k < 5; k++) {
          const b = turn + (k / 5) * TAU, cx = Math.cos(b), cz = Math.sin(b);
          c.face(
            [[x, y, z], [x + cx * s * 0.6 - cz * s * 0.42, y + s * 0.3, z + cz * s * 0.6 + cx * s * 0.42], [x + cx * s * 1.15, y + s * 0.22, z + cz * s * 1.15], [x + cx * s * 0.6 + cz * s * 0.42, y + s * 0.3, z + cz * s * 0.6 - cx * s * 0.42]],
            [cx * 0.3, 0.95, cz * 0.3],
            [[0.1, 0.2], [0.1, 0.8], [0.1, 1], [0.1, 0.8]],
          );
        }
        c.add(Geometry3D.sphere(s * 0.34, 6, 4), 0, [x, y + s * 0.2, z]);
      }
      // The hearts take the gold end of the ramp.
      const uv = c.uv.map((v, k) => (k % 2 === 0 && v === 0.5 ? 0.9 : v));
      return new Geometry3D(c.p, c.n, c.i, uv);
    }),
  /** Stems and basal leaves under the flowers. */
  stems: () =>
    once("stems", () => {
      const c = new Clay(),
        r = sequence(12);
      for (let i = 0; i < 26; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * 0.4, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.13 + r() * 0.24, b = r() * TAU, w = 0.022 + r() * 0.03;
        const sx = Math.cos(b) * w, sz = Math.sin(b) * w, ox = -Math.sin(b) * h * 0.35, oz = Math.cos(b) * h * 0.35, u = r();
        c.face([[x, 0, z], [x + sx + ox * 0.5, h * 0.6, z + sz + oz * 0.5], [x + ox, h, z + oz], [x - sx + ox * 0.5, h * 0.6, z - sz + oz * 0.5]], [ox, 0.8, oz], [[u, 0.1], [u, 0.6], [u, 0.95], [u, 0.6]]);
      }
      return c.build();
    }),
  /** Floating pads, notched and slightly dished. */
  pads: () =>
    once("pads", () => {
      const c = new Clay(),
        r = sequence(61);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + r(), d = i ? 0.35 + 0.95 * Math.sqrt(i / 9) : 0, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.2 + r() * 0.2, turn = r() * TAU, u = r();
        const rim: V3[] = [[x, 0.004 * i, z]], uv: [number, number][] = [[u, 0.35]];
        for (let k = 0; k <= 14; k++) {
          const b = turn + 0.22 + (k / 14) * (TAU - 0.44);
          rim.push([x + Math.cos(b) * s, 0.018 + 0.004 * i + 0.012 * Math.sin(b * 3), z + Math.sin(b) * s]);
          uv.push([u, 0.62 + 0.12 * (k % 2)]);
        }
        c.face(rim, [0, 1, 0], uv);
      }
      return c.build();
    }),
  /** A lotus: three whorls of pointed petals around a gold heart. */
  lotus: () =>
    once("lotus", () => {
      const c = new Clay();
      for (const [n, reach, h, open, v] of [[9, 0.34, 0.12, 0.95, 0.55], [8, 0.27, 0.24, 0.6, 0.78], [6, 0.17, 0.3, 0.32, 0.98]] as const)
        for (let k = 0; k < n; k++) {
          const b = (k / n) * TAU + reach * 9, cx = Math.cos(b), cz = Math.sin(b), w = reach * 0.38;
          c.face(
            [[cx * 0.03, 0.03, cz * 0.03], [cx * reach * 0.6 - cz * w, h * 0.5, cz * reach * 0.6 + cx * w], [cx * reach, h, cz * reach], [cx * reach * 0.6 + cz * w, h * 0.5, cz * reach * 0.6 - cx * w]],
            [cx * (1 - open) - cx * open * 0.3, 0.8, cz * (1 - open) - cz * open * 0.3],
            [[0.1, v - 0.35], [0.1, v - 0.08], [0.1, v], [0.1, v - 0.08]],
          );
        }
      c.add(Geometry3D.sphere(0.055, 8, 6), 0, [0, 0.1, 0], [1, 1.3, 1]);
      return new Geometry3D(c.p, c.n, c.i, c.uv.map((v, k) => (k % 2 === 0 && v === 0.5 ? 0.9 : v)));
    }),
  /** Moss cushions that swell in corners and joints. */
  cushion: (i: number) => once(`cushion${i}`, () => clump({ leaves: 150, leaf: 0.3, broad: 0.7, squash: 0.42, droop: 0, seed: 130 + i, hollow: 0.8 })),
};
/** Petals take their colour from the tint; the heart stays gold. */
export const petalMaterial = () =>
  new Material3D({
    map: gradient("petal", [
      [0xb0909c, 0xd9c2c8, 0xf2e6e4, 0xffffff],
      [0xb0909c, 0xd9c2c8, 0xf2e6e4, 0xffffff],
      [0xb0909c, 0xd9c2c8, 0xf2e6e4, 0xffffff],
      [0xd98a1e, 0xf6b63c, 0xffd35c, 0xffe48a],
    ]),
    roughness: 0.78,
    wind: 0.06,
    doubleSided: true,
    emissive: 0xffc9a0,
    emissiveIntensity: 0.05,
  });
