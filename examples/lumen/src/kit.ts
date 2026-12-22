// Shared tools for Lumen's code-built art: a deterministic sequence, baked textures that survive a
// restart, and a builder that merges many small parts into one geometry coloured by a palette.
import { noise } from "@blackiron-studio/engine/art";
import { Geometry3D, Texture3D, computeNormals, heightToNormal } from "@blackiron-studio/engine/three";

export const TAU = Math.PI * 2;
export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Rises past 1 and settles: things that grow, pop. */
export const overshoot = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);
export const rgb = (hex: number): RGB => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
export const hex = (c: RGB) =>
  (Math.round(clamp01(c[0]) * 255) << 16) | (Math.round(clamp01(c[1]) * 255) << 8) | Math.round(clamp01(c[2]) * 255);
export const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const mixHex = (a: number, b: number, t: number) => hex(mix(rgb(a), rgb(b), clamp01(t)));
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function sequence(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Baked textures are shared by every run of the game, so "Play again" does not bake them twice. */
const baked = new Map<string, unknown>();
export function once<T>(key: string, make: () => T): T {
  let value = baked.get(key) as T | undefined;
  if (value === undefined) baked.set(key, (value = make()));
  return value;
}

export interface Surface {
  map: Texture3D;
  normalMap: Texture3D;
}
/** Colour and height per texel to a repeating colour map and normal map. */
function bake(size: number, bump: number, sample: (u: number, v: number) => { c: RGB; h: number }): Surface {
  const colour = new Uint8Array(size * size * 4),
    height = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        { c, h } = sample((x + 0.5) / size, (y + 0.5) / size);
      height[i] = h;
      colour[i * 4] = clamp01(c[0]) * 255;
      colour[i * 4 + 1] = clamp01(c[1]) * 255;
      colour[i * 4 + 2] = clamp01(c[2]) * 255;
      colour[i * 4 + 3] = 255;
    }
  const make = (data: Uint8Array) => new Texture3D(size, size, data, "linear", "repeat", "repeat", "linear-mipmap-linear");
  return { map: make(colour), normalMap: make(heightToNormal(height, size, size, bump)) };
}
const fbm = (u: number, v: number, f: number, seed: number, octaves = 4) => noise.fbm(u * f, v * f, { seed, octaves, period: f });

/**
 * Flagstone faces: a 4 x 4 sheet where each cell is one weathered stone of its own tone, so a floor
 * cut from it never repeats as a chequer.
 */
export const flagSheet = () =>
  once("flag", () =>
    bake(512, 2.2, (u, v) => {
      const cx = Math.floor(u * 4),
        cy = Math.floor(v * 4),
        id = noise.hash01(cx, cy, 91),
        id2 = noise.hash01(cx, cy, 17);
      const grain = fbm(u, v, 48, 3, 2),
        blot = fbm(u, v, 9, 5, 3),
        pit = noise.smoothstep(0.35, 0.6, fbm(u, v, 30, 8, 2));
      const w = noise.worley(u * 8 + blot * 0.7, v * 8 + grain * 0.35, 24, 8),
        crack = noise.smoothstep(0.03, 0, w.f2 - w.f1) * noise.smoothstep(0.02, 0.22, fbm(u, v, 6, 77, 2)) * (id2 > 0.55 ? 1 : 0);
      const lichen = noise.smoothstep(0.12, 0.42, fbm(u, v, 14, 31, 3)) * (0.25 + 0.75 * id2);
      let c = mix(mix(rgb(0xc4b08c), rgb(0xf3e2c0), id), rgb(0xb6b2ac), id2 * 0.5);
      c = scale(c, 0.97 + blot * 0.2 + grain * 0.14);
      c = mix(c, rgb(0x9c9c6c), lichen * 0.34);
      c = scale(c, 1 - pit * 0.1 - crack * 0.42);
      return { c, h: 0.5 + blot * 0.22 + grain * 0.16 - pit * 0.18 - crack * 0.5 };
    }),
  );
/** Carved limestone with rain streaks: the sides of every built thing. */
export const limestone = () =>
  once("limestone", () =>
    bake(256, 1.7, (u, v) => {
      const blot = fbm(u, v, 4, 2),
        grain = fbm(u, v, 40, 7, 3),
        streak = noise.smoothstep(0.02, 0.5, noise.fbm(u * 14, v * 2, { seed: 12, octaves: 3, period: 2 }) + blot * 0.4),
        w = noise.worley(u * 5 + 0.3 * blot, v * 5 + 0.3 * grain, 9, 5),
        crack = noise.smoothstep(0.035, 0, w.f2 - w.f1) * noise.smoothstep(0.02, 0.2, blot);
      let c = scale(rgb(0xf0e0c2), 0.97 + blot * 0.24 + grain * 0.12);
      c = mix(c, rgb(0xb3a88c), streak * 0.34);
      c = scale(c, 1 - crack * 0.55);
      return { c, h: 0.5 + blot * 0.15 + grain * 0.14 - crack * 0.45 };
    }),
  );
/** Moss and small leaves: the tops of stones and the joints of the floor. */
export const moss = () =>
  once("moss", () =>
    bake(256, 2.6, (u, v) => {
      const tuft = noise.turbulence(u * 26, v * 26, { seed: 5, period: 26, octaves: 3 }),
        patch = fbm(u, v, 5, 6),
        bare = noise.smoothstep(-0.34, -0.06, fbm(u, v, 7, 19, 4));
      let c = mix(rgb(0x5a6638), rgb(0xa9a75c), clamp01(tuft * 0.95 + patch * 0.5));
      c = mix(c, scale(rgb(0xeadab8), 0.86 + tuft * 0.2), bare);
      return { c, h: 0.35 + tuft * 0.55 * (1 - bare) + patch * 0.1 };
    }),
  );
export const cliffRock = () =>
  once("cliff", () =>
    bake(256, 2.4, (u, v) => {
      const ridge = noise.ridged(u * 4, v * 4, { seed: 8, period: 4, octaves: 6 }),
        strata = noise.fbm(u * 2, v * 16, { seed: 15, octaves: 3, period: 2 }),
        damp = noise.smoothstep(0.05, 0.4, fbm(u, v, 3, 44));
      let c = mix(rgb(0x6d6257), rgb(0xb8a488), clamp01(ridge * 0.8 + strata * 0.5));
      c = mix(c, rgb(0x5b6440), damp * 0.45);
      return { c, h: ridge * 0.75 + strata * 0.3 };
    }),
  );
export const meadowGround = () =>
  once("ground", () =>
    bake(256, 1.6, (u, v) => {
      const blades = noise.turbulence(u * 40, v * 40, { seed: 3, period: 40, octaves: 3 }),
        patch = fbm(u, v, 3, 2),
        dry = noise.smoothstep(0, 0.45, fbm(u, v, 4, 21));
      let c = mix(rgb(0x3d5427), rgb(0x7f8f3c), clamp01(blades * 0.9 + patch * 0.45));
      c = mix(c, rgb(0xa9914e), dry * 0.45);
      return { c, h: blades * 0.6 };
    }),
  );
export const bark = () =>
  once("bark", () =>
    bake(128, 2.4, (u, v) => {
      const ridge = noise.fbm(u * 10, v * 3, { seed: 4, octaves: 4, period: 1 }),
        knot = fbm(u, v, 6, 9);
      return { c: scale(mix(rgb(0x4a372b), rgb(0x9a7a5c), clamp01(0.45 + ridge)), 0.95 + knot * 0.3), h: 0.5 + ridge * 0.7 };
    }),
  );
/** Small tiles set in rings, for the beds of the pools and the channels. */
export const mosaic = () =>
  once("mosaic", () =>
    bake(256, 1.2, (u, v) => {
      const n = 16,
        x = u * n,
        y = v * n,
        ix = Math.floor(x),
        iy = Math.floor(y),
        edge = Math.min(x - ix, y - iy, 1 - x + ix, 1 - y + iy),
        id = noise.hash01(ix, iy, 6),
        tile = noise.smoothstep(0.04, 0.13, edge);
      const gold = id > 0.93;
      let c = gold ? rgb(0xe0ae52) : mix(rgb(0x135d6c), rgb(0x53b0a5), id * 0.8 + fbm(u, v, 5, 2) * 0.3);
      c = mix(rgb(0x3f4c46), c, tile);
      return { c, h: tile };
    }),
  );
/** A bright web of light, as water throws on a bed or a wall. Alpha carries it. */
export const caustics = () =>
  once("caustics", () => {
    const size = 256,
      data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = x / size,
          v = y / size,
          wx = u + 0.035 * Math.sin(v * TAU * 2 + 1) + 0.02 * Math.sin(u * TAU * 3),
          wy = v + 0.035 * Math.sin(u * TAU * 2) + 0.02 * Math.sin(v * TAU * 3 + 2);
        const w = noise.worley(wx * 7, wy * 7, 3, 7),
          line = Math.exp(-(w.f2 - w.f1) * 11);
        const i = (y * size + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = 255 * clamp01(line * line * 0.9 + line * 0.16);
      }
    return new Texture3D(size, size, data, "linear", "repeat", "repeat", "linear-mipmap-linear");
  });
/** Falling water: long strands that tile downwards. Alpha thins between them. */
export const strands = () =>
  once("strands", () => {
    const w = 128,
      h = 256,
      data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = x / w,
          v = y / h;
        const a = noise.fbm(u * 14 + 0.25 * Math.sin(v * TAU), v * 3, { seed: 6, octaves: 3, period: 1 }) * 0.5 + 0.5,
          b = noise.perlin(u * 30, v * 6, 11, 6) * 0.5 + 0.5,
          foam = noise.smoothstep(0.46, 0.78, a * 0.65 + b * 0.42),
          side = noise.smoothstep(0, 0.1, u) * noise.smoothstep(1, 0.9, u);
        const i = (y * w + x) * 4;
        data[i] = 168 + 87 * foam;
        data[i + 1] = 214 + 41 * foam;
        data[i + 2] = 220 + 35 * foam;
        data[i + 3] = 255 * side * (0.38 + 0.6 * foam);
      }
    return new Texture3D(w, h, data, "linear", "clamp", "repeat", "linear-mipmap-linear");
  });

/** A painted gradient per foliage: u picks a leaf's own hue, v runs from deep shade to the sunlit rim. */
export function gradient(key: string, columns: readonly (readonly number[])[]) {
  return once("gradient:" + key, () => {
    const n = columns.length,
      w = 32,
      h = 64,
      data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const stops = columns[Math.min(n - 1, Math.floor((x / w) * n))],
          t = (y / (h - 1)) * (stops.length - 1),
          i = Math.min(stops.length - 2, Math.floor(t)),
          c = mix(rgb(stops[i]), rgb(stops[i + 1]), t - i);
        data.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], (y * w + x) * 4);
      }
    return new Texture3D(w, h, data, "linear", "clamp");
  });
}

/**
 * Merges parts into one geometry. Every part takes a flat colour cell of a palette texture, so a
 * lantern of brass, glass and stone is one mesh and one draw.
 */
export class Clay {
  readonly p: number[] = [];
  readonly n: number[] = [];
  readonly i: number[] = [];
  readonly uv: number[] = [];
  /** @param colours How many colours the palette holds. */
  constructor(private readonly colours = 1) {}
  /** Add a geometry, scaled, turned (X, then Y, then Z) and moved. Colour is an index in the palette. */
  add(g: Geometry3D, colour: number, at: V3 = [0, 0, 0], size: V3 | number = 1, rot: V3 = [0, 0, 0]): this {
    const base = this.p.length / 3,
      [sx, sy, sz] = typeof size === "number" ? [size, size, size] : size,
      [cx, cy, cz] = rot.map(Math.cos),
      [kx, ky, kz] = rot.map(Math.sin);
    const turn = (x: number, y: number, z: number): V3 => {
      const y1 = y * cx - z * kx,
        z1 = y * kx + z * cx,
        x2 = x * cy + z1 * ky,
        z2 = -x * ky + z1 * cy;
      return [x2 * cz - y1 * kz, x2 * kz + y1 * cz, z2];
    };
    for (let k = 0; k < g.positions.length; k += 3) {
      const a = turn(g.positions[k] * sx, g.positions[k + 1] * sy, g.positions[k + 2] * sz),
        b = turn(g.normals[k] / sx, g.normals[k + 1] / sy, g.normals[k + 2] / sz),
        l = Math.hypot(b[0], b[1], b[2]) || 1;
      this.p.push(a[0] + at[0], a[1] + at[1], a[2] + at[2]);
      this.n.push(b[0] / l, b[1] / l, b[2] / l);
      this.uv.push((colour + 0.5) / this.colours, 0.5);
    }
    const flip = sx * sy * sz < 0;
    for (let k = 0; k < g.indices.length; k += 3)
      this.i.push(base + g.indices[k], base + g.indices[k + (flip ? 2 : 1)], base + g.indices[k + (flip ? 1 : 2)]);
    return this;
  }
  /** A free quad or triangle fan with its own normal. */
  face(points: readonly V3[], normal: V3, uv: readonly (readonly [number, number])[]): this {
    const base = this.p.length / 3;
    points.forEach((q, k) => {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(normal[0], normal[1], normal[2]);
      this.uv.push(uv[k][0], uv[k][1]);
    });
    for (let k = 2; k < points.length; k++) {
      const [a, b, c] = [points[0], points[k - 1], points[k]];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const facing = (uy * vz - uz * vy) * normal[0] + (uz * vx - ux * vz) * normal[1] + (ux * vy - uy * vx) * normal[2];
      if (facing >= 0) this.i.push(base, base + k - 1, base + k);
      else this.i.push(base, base + k, base + k - 1);
    }
    return this;
  }
  get empty() {
    return !this.i.length;
  }
  build(): Geometry3D {
    return new Geometry3D(this.p, this.n, this.i, this.uv);
  }
}
/** The palette texture a `Clay` of the same colours samples. */
export function palette(key: string, colours: readonly number[]) {
  return once("palette:" + key, () => {
    const data = new Uint8Array(colours.length * 4);
    colours.forEach((c, i) => data.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4));
    return new Texture3D(colours.length, 1, data, "nearest", "clamp");
  });
}

/** A tapering tube through points: trunks, branches, vines and pipes. */
export function tube(points: readonly V3[], radii: readonly number[], sides = 7, uvScale = 1): Geometry3D {
  const p: number[] = [],
    idx: number[] = [],
    uv: number[] = [];
  let run = 0;
  let rx = 1,
    ry = 0,
    rz = 0;
  points.forEach((q, j) => {
    const a = points[Math.max(0, j - 1)],
      b = points[Math.min(points.length - 1, j + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / l, ty = dy / l, tz = dz / l;
    // Carry the last frame along, so the tube does not twist.
    let d = rx * tx + ry * ty + rz * tz;
    rx -= d * tx; ry -= d * ty; rz -= d * tz;
    let m = Math.hypot(rx, ry, rz);
    if (m < 1e-3) {
      rx = 0; ry = 0; rz = 1;
      d = tz;
      rx -= d * tx; ry -= d * ty; rz -= d * tz;
      m = Math.hypot(rx, ry, rz);
    }
    rx /= m; ry /= m; rz /= m;
    const sx = ty * rz - tz * ry, sy = tz * rx - tx * rz, sz = tx * ry - ty * rx;
    if (j) run += Math.hypot(q[0] - points[j - 1][0], q[1] - points[j - 1][1], q[2] - points[j - 1][2]);
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * TAU, c = Math.cos(t) * radii[j], s = Math.sin(t) * radii[j];
      p.push(q[0] + rx * c + sx * s, q[1] + ry * c + sy * s, q[2] + rz * c + sz * s);
      uv.push(i / sides, run * uvScale);
      const k = p.length / 3 - 1;
      if (i && j) idx.push(k - sides - 2, k - sides - 1, k, k - sides - 2, k, k - 1);
    }
  });
  return new Geometry3D(p, computeNormals(p, idx), idx, uv);
}
/** Rounds a hand-placed line: a smooth curve through the same points, with the radii eased along it. */
export function curve(points: readonly V3[], radii: readonly number[], steps = 4): [V3[], number[]] {
  const out: V3[] = [], r: number[] = [], n = points.length;
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(n - 1, i + 2)]];
    for (let k = 0; k < steps; k++) {
      const t = k / steps, u = t * t, v = u * t;
      const at = (j: 0 | 1 | 2) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * v);
      out.push([at(0), at(1), at(2)]);
      r.push(lerp(radii[i], radii[i + 1], t));
    }
  }
  return [[...out, points[n - 1]], [...r, radii[n - 1]]];
}
/** Joins geometries that already sit in place, keeping their texture coordinates. */
export function merge(parts: readonly Geometry3D[]): Geometry3D {
  const p: number[] = [], n: number[] = [], i: number[] = [], uv: number[] = [];
  for (const g of parts) {
    const base = p.length / 3;
    for (const v of g.positions) p.push(v);
    for (const v of g.normals) n.push(v);
    for (const v of g.uvs) uv.push(v);
    for (const v of g.indices) i.push(v + base);
  }
  return new Geometry3D(p, n, i, uv);
}
