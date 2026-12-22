// The station's materials, painted in code: deck plate, riveted panels, grating, hazard paint, gun
// finishes, glove cloth, the storm sky and the light map that wet steel reflects. Every map is baked
// once per process and shared by every scene (restarts are instant), so it is never handed to
// `scene.resources`.

import { Texture3D, decalTexture, heightToNormal, surface, type SurfaceKind, type SurfaceOptions, type SurfaceTextures } from "@blackiron-studio/engine/three";
import { noise } from "@blackiron-studio/engine/art";

type RGB = [number, number, number];
interface Texel {
  h: number;
  c: RGB;
  r: number;
  m: number;
}
const baked = new Map<string, SurfaceTextures>();
const textures = new Map<string, Texture3D>();
const { fbm, perlin, smoothstep, hash01, worley } = noise;
const frac = (v: number) => v - Math.floor(v);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

function bake(key: string, size: number, bump: number, fn: (u: number, v: number) => Texel): SurfaceTextures {
  let s = baked.get(key);
  if (s) return s;
  const n = size * size,
    height = new Float32Array(n),
    albedo = new Uint8Array(n * 4),
    mr = new Uint8Array(n * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const t = fn((x + 0.5) / size, (y + 0.5) / size),
        i = y * size + x,
        k = i * 4;
      height[i] = t.h;
      albedo[k] = byte(t.c[0]);
      albedo[k + 1] = byte(t.c[1]);
      albedo[k + 2] = byte(t.c[2]);
      mr[k] = albedo[k + 3] = mr[k + 3] = 255;
      mr[k + 1] = byte(t.r);
      mr[k + 2] = byte(t.m);
    }
  const tex = (d: Uint8Array) => new Texture3D(size, size, d, "linear", "repeat", "repeat", "linear-mipmap-linear");
  s = {
    map: tex(albedo),
    normalMap: tex(heightToNormal(height, size, size, bump)),
    metallicRoughnessMap: tex(mr),
    material: { roughness: 1, metallic: 1 },
  };
  baked.set(key, s);
  return s;
}
function stock(key: string, kind: SurfaceKind, o: SurfaceOptions): SurfaceTextures {
  let s = baked.get(key);
  if (!s) baked.set(key, (s = surface(kind, o)));
  return s;
}
const once = (key: string, make: () => Texture3D): Texture3D => {
  let t = textures.get(key);
  if (!t || t.disposed) textures.set(key, (t = make()));
  return t;
};
const grey = (seed: number, period: number, octaves = 4) => (u: number, v: number) => fbm(u * period, v * period, { seed, octaves, period }) * 0.5 + 0.5;

const RUST: RGB = [0.24, 0.115, 0.055];

/** Two-metre deck plates with welded seams: half of them raised tread, half worn flat plate. Tiles over 4 m. */
export const deckSurface = () =>
  bake("deck", 512, 2.6, (u, v) => {
    const px = u * 2,
      py = v * 2,
      ix = Math.floor(px),
      iy = Math.floor(py),
      fx = px - ix,
      fy = py - iy,
      tread = (ix + iy) % 2 === 0;
    // Distance to the seam in metres (a plate is 2 m).
    const d = Math.min(fx, 1 - fx, fy, 1 - fy) * 2;
    const grime = fbm(u * 5, v * 5, { seed: 71, octaves: 5, period: 5 }) * 0.5 + 0.5,
      fine = perlin(u * 128, v * 128, 72, 128),
      wear = smoothstep(0.5, 0.72, fbm(u * 4, v * 4, { seed: 73, octaves: 5, period: 4 }) * 0.5 + 0.5);
    let h = 0.5 + fine * 0.03,
      bar = 0;
    if (tread && d > 0.09) {
      // Diamond tread: short bars at right angles, on a 7 cm grid.
      const gx = u * 56,
        gy = v * 56,
        cx = Math.floor(gx),
        cy = Math.floor(gy),
        lx = gx - cx - 0.5,
        ly = gy - cy - 0.5,
        s = (cx + cy) % 2 ? 1 : -1,
        a = (lx + s * ly) * 0.7071,
        b = (lx - s * ly) * 0.7071;
      bar = smoothstep(0.17, 0.07, Math.abs(b)) * smoothstep(0.46, 0.34, Math.abs(a));
      h += bar * 0.3 * (1 - wear * 0.6);
    }
    const seam = smoothstep(0.02, 0.006, d),
      weld = smoothstep(0.05, 0.026, d) * (1 - seam),
      bolt = Math.hypot((Math.abs(fx - 0.5) - 0.44) * 2, (Math.abs(fy - 0.5) - 0.44) * 2);
    h += weld * (0.12 + 0.1 * Math.sin((d === fx * 2 || d === (1 - fx) * 2 ? v : u) * 900)) - seam * 0.5;
    const head = smoothstep(0.034, 0.028, bolt);
    h += head * 0.3;
    const tone = [0.92, 1.08, 1.02, 0.88][ix + iy * 2];
    let c: RGB = shade([0.235, 0.25, 0.262], tone * (0.78 + 0.4 * grime) + fine * 0.05);
    c = mix(c, [0.4, 0.41, 0.42], wear * (tread ? 0.25 + bar * 0.6 : 0.34));
    // Rust creeps out of the seams.
    const rust = smoothstep(0.32, 0.0, d) * smoothstep(0.52, 0.72, grey(74, 9)(u, v));
    c = mix(c, RUST, rust * 0.75);
    c = mix(c, [0.03, 0.032, 0.035], seam * 0.9);
    const streak = smoothstep(0.62, 0.8, fbm(u * 3, v * 14, { seed: 75, octaves: 3, period: 14 }) * 0.5 + 0.5) * 0.25;
    return { h, c, r: Math.max(0.76, clamp01(0.62 + grime * 0.28 - wear * 0.1 + rust * 0.3)), m: clamp01(0.55 + wear * 0.3 - rust * 0.6) };
  });

/** Broad light and dark patches that break up the deck's repeat (a detail map: 0.5 leaves the colour alone). */
export const macroMap = () =>
  once("macro", () => {
    const n = 128,
      d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = 0.5 + fbm((x / n) * 4, (y / n) * 4, { seed: 91, octaves: 5, period: 4 }) * 0.42;
        d.set([byte(v), byte(v * 1.0), byte(v * 1.02), 255], (y * n + x) * 4);
      }
    return new Texture3D(n, n, d, "linear", "repeat", "repeat", "linear-mipmap-linear");
  });

/** Riveted, painted steel sheeting, near white so the material's colour paints it. Tiles over 2 m. */
export const panelSurface = () =>
  bake("sheet", 512, 3, (u, v) => {
    // Three rows of sheets, staggered. v runs down the wall in world space (larger is higher).
    const rows = 3,
      ry = v * rows,
      iy = Math.floor(ry),
      fy = ry - iy,
      ux = u * 2 + (iy % 2) * 0.5,
      ix = Math.floor(ux) % 2,
      fx = frac(ux);
    const dx = Math.min(fx, 1 - fx),
      dy = Math.min(fy, 1 - fy) * (2 / rows),
      d = Math.min(dx, dy);
    const seam = smoothstep(0.012, 0.004, d),
      lip = smoothstep(0.05, 0.018, d) * (1 - seam);
    // Rivets every 12 cm just inside the seams.
    const along = dy < dx ? frac(ux * 8) - 0.5 : frac((fy * 8 * 2) / rows) - 0.5,
      rv = Math.hypot(along / 8, d - 0.045),
      rivet = smoothstep(0.013, 0.009, rv);
    const grime = grey(21, 5, 5)(u, v),
      fine = perlin(u * 110, v * 110, 22, 110),
      scratch = smoothstep(0.74, 0.8, fbm(u * 40 + v * 7, v * 5, { seed: 24, octaves: 2 }) * 0.5 + 0.5),
      // Water runs down from the seams: streaks fade towards the bottom of each sheet.
      run = smoothstep(0.55, 0.8, fbm(u * 26, v * 2 + iy * 5.3, { seed: 23, octaves: 3 }) * 0.5 + 0.5) * smoothstep(0, 0.8, fy),
      chip = smoothstep(0.66, 0.7, fbm(u * 14, v * 14, { seed: 25, octaves: 4, period: 14 }) * 0.5 + 0.5) * smoothstep(0.16, 0.0, d);
    const tone = 0.9 + 0.13 * hash01(ix, iy, 5);
    let c: RGB = shade([0.71, 0.72, 0.72], tone * (0.74 + 0.36 * grime) + fine * 0.03);
    c = mix(c, shade(c, 0.42), run * 0.75);
    c = mix(c, [0.4, 0.2, 0.1], run * smoothstep(0.55, 0.75, grey(26, 7)(u, v)) * 0.6);
    c = mix(c, [0.5, 0.5, 0.5], scratch * 0.35);
    c = mix(c, [0.3, 0.17, 0.1], chip * 0.85);
    c = mix(c, [0.05, 0.05, 0.055], seam * 0.88);
    return { h: 0.5 + lip * 0.06 + rivet * 0.35 - seam * 0.5 - chip * 0.12 + fine * 0.012, c, r: Math.max(0.76, clamp01(0.62 + 0.3 * grime + run * 0.12 - scratch * 0.1 + chip * 0.2)), m: clamp01(0.12 + scratch * 0.4 + chip * 0.2) };
  });

/** Diagonal safety stripes: chipped yellow paint over dark steel. */
export const hazardSurface = () =>
  bake("hazard", 256, 3, (u, v) => {
    const stripe = frac((u + v) * 2) < 0.5 ? 1 : 0;
    const wearN = fbm(u * 6, v * 6, { seed: 41, octaves: 5, period: 6 }) * 0.5 + 0.5;
    const chip = smoothstep(0.6, 0.68, wearN);
    const grime = fbm(u * 3, v * 3, { seed: 43, octaves: 4, period: 3 }) * 0.5 + 0.5;
    const grain = perlin(u * 96, v * 96, 44, 96) * 0.04;
    let c: RGB = stripe > 0.5 ? [0.78, 0.5, 0.09] : [0.055, 0.058, 0.062];
    c = shade(c, 1 - grime * 0.5);
    c = mix(c, [0.27, 0.24, 0.22], chip);
    return { h: 0.6 - chip * 0.25 + grain, c: [c[0] + grain, c[1] + grain, c[2] + grain], r: 0.76 + grime * 0.2, m: chip * 0.8 };
  });

/** Open steel floor grating with dark voids below. */
export const grateSurface = () =>
  bake("grate", 256, 4, (u, v) => {
    const n = 10,
      fx = frac(u * n),
      fy = frac(v * n * 2),
      bar = Math.max(smoothstep(0.24, 0.16, Math.min(fx, 1 - fx) * 2), smoothstep(0.3, 0.2, Math.min(fy, 1 - fy) * 2));
    const grime = fbm(u * 4, v * 4, { seed: 51, octaves: 4, period: 4 }) * 0.5 + 0.5;
    const brush = perlin(u * 4, v * 128, 52, 4) * 0.05;
    const metal = mix([0.42, 0.44, 0.46], [0.24, 0.19, 0.16], grime * 0.8);
    const c = mix([0.012, 0.014, 0.017], [metal[0] + brush, metal[1] + brush, metal[2] + brush], bar);
    return { h: bar, c, r: bar > 0.5 ? 0.76 + grime * 0.2 : 0.95, m: bar * (0.9 - grime * 0.4) };
  });

/** Gun metal: a parkerised grain with handling marks, near white so the finish colours it. 16 cm tile. */
export const microSurface = () =>
  bake("micro", 256, 0.7, (u, v) => {
    const grain = perlin(u * 120, v * 120, 31, 120),
      smear = grey(32, 5, 4)(u, v);
    let mark = 0;
    // Hairline scratches at a few angles.
    for (let i = 0; i < 4; i++) {
      const a = 0.35 + i * 0.83,
        t = u * Math.cos(a) + v * Math.sin(a),
        s = -u * Math.sin(a) + v * Math.cos(a);
      mark = Math.max(mark, smoothstep(0.018, 0.0, Math.abs(frac(t * (5 + i * 3) + 0.05 * perlin(s * 3, i, 33)) - 0.5)) * smoothstep(0.58, 0.8, perlin(s * 7, Math.floor(t * (5 + i * 3)) * 7.7, 34) * 0.5 + 0.55));
    }
    const k = 0.8 + 0.22 * smear + grain * 0.05 + mark * 0.35;
    return { h: 0.5 + grain * 0.35 - mark * 0.5, c: [k * 0.86, k * 0.87, k * 0.88], r: clamp01(0.72 + smear * 0.35 + grain * 0.08 - mark * 0.35), m: 1 };
  });

/** Moulded polymer with a fine stipple. */
export const stippleSurface = () =>
  bake("stipple", 256, 1.3, (u, v) => {
    const w = worley(u * 44, v * 44, 6, 44),
      bump = smoothstep(0.42, 0.12, w.f1),
      smear = grey(36, 4)(u, v);
    const k = 0.72 + 0.2 * smear + bump * 0.1;
    return { h: bump * 0.5, c: [k, k, k], r: clamp01(0.8 + smear * 0.2 - bump * 0.12), m: 1 };
  });

/** Woven glove and sleeve cloth. */
export const clothSurface = () =>
  bake("cloth", 256, 1.6, (u, v) => {
    const n = 40,
      a = u * n,
      b = v * n,
      over = (Math.floor(a) + Math.floor(b)) % 2 === 0,
      t = over ? Math.sin(frac(a) * Math.PI) : Math.sin(frac(b) * Math.PI),
      fold = grey(38, 3, 5)(u, v);
    const k = 0.6 + 0.26 * t + (fold - 0.5) * 0.4;
    return { h: t * 0.5 + fold * 0.6, c: [k, k, k], r: 0.92, m: 0 };
  });

/** Bare chamfers: the finish shows through scuffed, brighter steel along every edge. u runs along the edge. */
export const edgeSurface = () =>
  bake("edge", 128, 1, (u, v) => {
    const n = fbm(u * 10, v * 3, { seed: 45, octaves: 4, period: 10 }) * 0.5 + 0.5,
      worn = smoothstep(0.4, 0.62, n + (0.5 - Math.abs(v - 0.5)) * 0.2);
    const k = lerp(0.62, 1, worn);
    return { h: 0.5 - worn * 0.2, c: [k, k, k], r: lerp(1, 0.62, worn), m: lerp(0.5, 1, worn) };
  });

/** Wind-driven sea: a dark swell with torn foam on the crests. */
export const seaSurface = () =>
  bake("sea", 256, 2.2, (u, v) => {
    const h = fbm(u * 6, v * 6, { seed: 61, octaves: 6, period: 6 }) * 0.6 + noise.ridged(u * 4, v * 8, { seed: 62, octaves: 4, period: 4 }) * 0.35;
    const crest = noise.ridged(u * 5, v * 10, { seed: 63, octaves: 5, period: 5 }),
      foam = smoothstep(0.63, 0.92, crest) * smoothstep(0.35, 0.65, grey(64, 8, 4)(u, v));
    return { h, c: mix([0.028, 0.05, 0.062], [0.9, 0.95, 0.96], foam), r: 0.12 + foam * 0.6, m: 0 };
  });

/** A sheet of `across` x `down` swatches, one per look, each a little uneven in tone and gloss. */
export function swatchSheet(looks: readonly { color: number; rough: number; metal: number }[], across: number, down: number): Omit<SurfaceTextures, "normalMap"> {
  const cell = 48,
    W = across * cell,
    H = down * cell,
    albedo = new Uint8Array(W * H * 4).fill(255),
    mr = new Uint8Array(W * H * 4).fill(255);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const l = looks[Math.floor(y / cell) * across + Math.floor(x / cell)] ?? looks[0],
        n = fbm(x / 7, y / 7, { seed: 46, octaves: 4 }) * 0.5 + 0.5,
        worn = smoothstep(0.36, 0.66, n),
        k = (y * W + x) * 4,
        tone = 0.68 + 0.34 * worn;
      albedo[k] = ((l.color >> 16) & 255) * tone;
      albedo[k + 1] = ((l.color >> 8) & 255) * tone;
      albedo[k + 2] = (l.color & 255) * tone;
      mr[k + 1] = byte(l.rough * (1 - worn * 0.18));
      mr[k + 2] = byte(l.metal);
    }
  const tex = (d: Uint8Array) => new Texture3D(W, H, d, "linear", "clamp");
  return { map: tex(albedo), metallicRoughnessMap: tex(mr), material: { roughness: 1, metallic: 1 } };
}

export const concreteSurface = () => stock("concrete", "concrete", { color: "#7b7c79", accent: "#403f3c", size: 256, wear: 0.6, seed: 5 });
export const bareSurface = () => stock("bare", "metal", { color: "#8b9198", accent: "#30353a", repeat: 1, size: 256, wear: 0.35, seed: 13 });

// ------------------------------------------------------------------ sky, reflections and light

/** Where the storm breaks: a cold band of light over the horizon to the north-west. */
export const BREAK = { x: -0.62, y: 0.2, z: -0.78 };

/** A sky of torn storm cloud, lit from under by the break on the horizon. Laid out as SkyDome3D expects. */
export const stormSky = () =>
  once("sky", () => {
    const W = 1024,
      H = 512,
      d = new Uint8Array(W * H * 4),
      bl = Math.hypot(BREAK.x, BREAK.y, BREAK.z);
    for (let y = 0; y < H; y++) {
      const th = ((y + 0.5) / H) * Math.PI,
        dy = Math.cos(th),
        sn = Math.sin(th);
      for (let x = 0; x < W; x++) {
        const phi = ((x + 0.5) / W) * Math.PI * 2,
          dx = sn * Math.sin(phi),
          dz = sn * Math.cos(phi),
          mu = Math.max(0, (dx * BREAK.x + dy * BREAK.y + dz * BREAK.z) / bl);
        const up = Math.max(0, dy);
        // The clear strip over the horizon, brighter towards the break.
        let c: RGB = mix([0.2, 0.27, 0.3], [0.024, 0.034, 0.05], up ** 0.36);
        const glow = mu ** 5 * Math.exp(-up * 5.5);
        c = [c[0] + glow * 0.95, c[1] + glow * 1.0, c[2] + glow * 0.86];
        if (dy > 0) {
          const k = 0.42 / Math.max(0.1, dy + 0.06),
            cx = dx * k,
            cz = dz * k,
            big = fbm(cx * 1.1 + 7, cz * 1.1, { seed: 81, octaves: 6 }),
            curl = fbm(cx * 2.6 + big * 1.6, cz * 2.6, { seed: 82, octaves: 5 }),
            dens = smoothstep(-0.28, 0.3, big + curl * 0.45) * smoothstep(0.015, 0.16, dy);
          // Bellies catch the break's light; the bodies stay near black.
          const belly = smoothstep(0.1, -0.35, curl) * (0.35 + mu * 1.1) * Math.exp(-up * 1.6);
          const cloud: RGB = [0.02 + belly * 0.26, 0.028 + belly * 0.31, 0.04 + belly * 0.32];
          c = mix(c, cloud, dens * 0.95);
        } else {
          // Below the horizon: the far sea, so its edge never shows.
          c = mix(c, [0.022, 0.034, 0.042], smoothstep(0, 0.05, -dy));
        }
        const i = (y * W + x) * 4,
          g = (v: number) => byte(Math.max(0, v) ** (1 / 2.2) * 0.98 + (hash01(x, y, 9) - 0.5) * 0.008);
        d[i] = g(c[0]);
        d[i + 1] = g(c[1]);
        d[i + 2] = g(c[2]);
        d[i + 3] = 255;
      }
    }
    return new Texture3D(W, H, d, "linear", "repeat", "clamp", "linear-mipmap-linear");
  });

/**
 * What metal and water reflect: the storm, the break, and the station's own lamps as soft boxes, laid
 * out for the renderer's probe lookup (u from atan2(z, x), v from the zenith down).
 */
export const stationProbe = () =>
  once("probe", () => {
    const W = 256,
      H = 128,
      d = new Uint8Array(W * H * 4);
    // azimuth, elevation, half width, half height (radians), colour.
    const boxes: [number, number, number, number, RGB][] = [
      [-1.57, 0.62, 0.5, 0.05, [1, 0.86, 0.66]],
      [-1.57, 1.02, 0.85, 0.07, [1, 0.9, 0.74]],
      [0.0, 0.85, 0.13, 0.07, [0.9, 0.95, 1]],
      [3.14, 0.85, 0.13, 0.07, [1, 0.8, 0.56]],
      [1.57, 0.75, 0.6, 0.06, [0.95, 0.86, 0.72]],
      [-1.57, 0.16, 0.07, 0.11, [0.3, 0.95, 0.88]],
    ];
    for (let y = 0; y < H; y++) {
      const el = Math.PI / 2 - ((y + 0.5) / H) * Math.PI;
      for (let x = 0; x < W; x++) {
        const az = ((x + 0.5) / W - 0.5) * Math.PI * 2;
        let c: RGB = el > 0 ? mix([0.115, 0.15, 0.17], [0.03, 0.038, 0.052], clamp01(el * 1.6)) : mix([0.1, 0.12, 0.13], [0.018, 0.022, 0.026], clamp01(-el * 2.4));
        const cloud = fbm(Math.cos(az) * 2 + el, Math.sin(az) * 2 + el * 2, { seed: 83, octaves: 3 });
        c = shade(c, 1 + cloud * 0.6);
        const br = Math.exp(-(((az + 2.24) / 0.7) ** 2)) * Math.exp(-(((el - 0.09) / 0.12) ** 2));
        c = [c[0] + br * 0.34, c[1] + br * 0.42, c[2] + br * 0.44];
        for (const [a, e, w, h, k] of boxes) {
          let da = Math.abs(az - a);
          if (da > Math.PI) da = Math.PI * 2 - da;
          const q = smoothstep(w * 2.2, w * 0.3, da * Math.cos(el)) * smoothstep(h * 2.2, h * 0.3, Math.abs(el - e));
          c = mix(c, k, q * 0.62);
        }
        const i = (y * W + x) * 4;
        for (let j = 0; j < 3; j++) d[i + j] = byte(Math.max(0, c[j]) ** (1 / 2.2));
        d[i + 3] = 255;
      }
    }
    return new Texture3D(W, H, d, "linear", "repeat", "clamp", "linear-mipmap-linear");
  });

/** The beam under a work lamp: v 0 at the lamp, spreading and fading towards the deck. White, shape in alpha. */
export const beamTexture = () =>
  once("beam", () =>
    decalTexture(128, (x, y) => {
      const v = (y + 1) / 2,
        half = 0.07 + v * 0.8,
        e = Math.abs(x) / half,
        body = Math.exp(-e * e * 2.6) * (1 - smoothstep(0.78, 1, Math.abs(x)));
      const haze = 0.75 + 0.5 * fbm(x * 1.6, v * 3.5, { seed: 85, octaves: 4 });
      return [0xffffff, clamp01(body * haze * smoothstep(0, 0.02, v) * (1 - v) ** 1.35)];
    }),
  );

/** A soft disc for lamp flares and far lights. */
export const flareTexture = () =>
  once("flare", () =>
    decalTexture(64, (x, y) => {
      const r = Math.hypot(x, y);
      return [0xffffff, r >= 1 ? 0 : (Math.exp(-r * r * 26) * 0.9 + Math.exp(-r * 5) * 0.3) * (1 - r)];
    }),
  );

/** Marks that weather and work leave on the deck and walls, one per cell of a 4 x 2 sheet. */
export type Mark = "arrow" | "oil" | "tyre" | "leak" | "rust" | "bars" | "ring" | "scuff";
export const MARKS: readonly Mark[] = ["arrow", "oil", "tyre", "leak", "rust", "bars", "ring", "scuff"];
export const markTexture = () =>
  once("marks", () => {
    const cell = 128,
      W = cell * 4,
      H = cell * 2,
      d = new Uint8Array(W * H * 4);
    const paint = (m: Mark, x: number, y: number): [RGB, number] => {
      const r = Math.hypot(x, y),
        n = fbm(x * 3 + 4, y * 3, { seed: 95 + MARKS.indexOf(m), octaves: 5 }) * 0.5 + 0.5,
        grit = hash01(Math.floor((x + 1) * 60), Math.floor((y + 1) * 60), 7),
        edge = smoothstep(1, 0.86, Math.max(Math.abs(x), Math.abs(y))),
        worn = smoothstep(0.62, 0.46, n + grit * 0.12);
      const yellow: RGB = [0.72, 0.5, 0.12];
      switch (m) {
        case "arrow": {
          const body = Math.abs(x) < 0.16 && y > -0.15 && y < 0.85,
            head = y <= -0.1 && y > -0.85 && Math.abs(x) < (y + 0.85) * 0.75;
          return [yellow, body || head ? 0.85 * worn : 0];
        }
        case "bars":
          return [yellow, frac((x + y) * 1.5) < 0.5 && Math.abs(y) < 0.72 ? 0.8 * worn * edge : 0];
        case "ring":
          return [yellow, (Math.abs(r - 0.78) < 0.055 || (Math.abs(r - 0.6) < 0.02 && n > 0.4) ? 0.85 : 0) * worn];
        case "oil":
          return [[0.012, 0.013, 0.015], smoothstep(0.85, 0.3, r + (n - 0.5) * 0.9) * 0.82];
        case "tyre":
          return [[0.02, 0.02, 0.022], Math.abs(Math.abs(x + 0.12 * y * y) - 0.5) < 0.13 && Math.sin(y * 60 + x * 26) > -0.2 ? edge * (0.2 + 0.5 * n) : 0];
        case "leak": {
          const w = 0.1 + 0.18 * fbm(x * 9, 0, { seed: 7, octaves: 3 });
          return [[0.05, 0.035, 0.026], smoothstep(-1, -0.86, y) * smoothstep(1, -0.4, y) * smoothstep(0.75, 0.2, Math.abs(x)) * smoothstep(0.36, 0.62, fbm(x * 9, y * 0.7, { seed: 8, octaves: 4 }) * 0.5 + 0.5 + w) * 0.85];
        }
        case "rust":
          return [mix(RUST, [0.16, 0.07, 0.035], n), smoothstep(0.75, 0.3, r + (n - 0.5) * 1.3) * 0.8];
        case "scuff":
          return [[0.45, 0.45, 0.44], smoothstep(0.66, 0.74, fbm(x * 2, y * 18, { seed: 9, octaves: 3 }) * 0.5 + 0.5) * smoothstep(0.95, 0.4, r) * 0.5];
      }
    };
    for (const [i, m] of MARKS.entries())
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++) {
          const u = ((x + 0.5) / cell) * 2 - 1,
            v = ((y + 0.5) / cell) * 2 - 1,
            [c, a] = paint(m, u, v),
            k = ((Math.floor(i / 4) * cell + y) * W + (i % 4) * cell + x) * 4;
          d[k] = byte(c[0]);
          d[k + 1] = byte(c[1]);
          d[k + 2] = byte(c[2]);
          d[k + 3] = byte(x < 2 || y < 2 || x > cell - 3 || y > cell - 3 ? 0 : a);
        }
    return new Texture3D(W, H, d, "linear", "clamp", "clamp", "linear-mipmap-linear");
  });

/** Every word painted or lit on the station: its cell on the sheet and its letter size, in pixels. */
const WORDS: Record<string, readonly [x: number, y: number, w: number, h: number, size: number]> = {
  "RELAY 07": [0, 0, 768, 112, 130],
  "07": [768, 0, 128, 112, 118],
  "01": [896, 0, 128, 112, 118],
  "02": [896, 112, 128, 112, 118],
  "RELAY 1  OFFLINE": [0, 112, 448, 128, 46],
  "RELAY 2  OFFLINE": [448, 112, 448, 128, 46],
  "RELAY 3  OFFLINE": [0, 240, 448, 128, 46],
  "RELAY 1  ONLINE": [448, 240, 448, 128, 46],
  "RELAY 2  ONLINE": [0, 368, 448, 128, 46],
  "RELAY 3  ONLINE": [448, 368, 448, 128, 46],
  "ARRAY ROOM  SEALED": [0, 496, 512, 40, 36],
  "KEEP CLEAR": [512, 496, 512, 72, 66],
  "WEST RELAY": [0, 568, 512, 72, 58],
  "EAST RELAY": [512, 568, 512, 72, 58],
  "DECK A": [0, 640, 256, 64, 56],
  "DECK B": [256, 640, 256, 64, 56],
  "GEN 1": [512, 640, 256, 64, 56],
  "GEN 2": [768, 640, 256, 64, 56],
  "DANGER  600 V": [0, 704, 512, 64, 56],
  "AIRLOCK": [512, 704, 512, 96, 90],
  "SBU 4471-0": [0, 800, 512, 80, 74],
  "SBU 2093-6": [512, 800, 512, 80, 74],
};
const SHEET = [1024, 880] as const;
/** The part of the lettering sheet a word is on, as [u, v, width, height]. */
export function letterCell(word: string): [number, number, number, number] {
  const c = WORDS[word];
  if (!c) throw new RangeError(`"${word}" is not on the lettering sheet`);
  return [c[0] / SHEET[0], c[1] / SHEET[1], c[2] / SHEET[0], c[3] / SHEET[1]];
}
/** Lettering cut out of paint: white, with the letters in alpha, chipped a little. */
export const letterTexture = () =>
  once("letters", () => {
    const [W, H] = SHEET,
      d = new Uint8Array(W * H * 4);
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
    for (const [word, [x0, y0, w, h, size]] of Object.entries(WORDS)) {
      const src = Texture3D.fromText(word, { width: w, height: h, size, weight: 800, color: 0xffffff, background: 0x000000 }).data;
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const a = src[(y * w + x) * 4];
          if (a) d[((y0 + y) * W + x0 + x) * 4 + 3] = a * lerp(0.4, 1, smoothstep(0.72, 0.6, fbm((x0 + x) / 22, (y0 + y) / 22, { seed: 12, octaves: 3 }) * 0.5 + 0.5));
        }
    }
    return new Texture3D(W, H, d, "linear", "clamp", "clamp", "linear-mipmap-linear");
  });
