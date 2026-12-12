import { Geometry3D } from "./geometry.ts";
import { Material3D } from "./material.ts";
import { Mesh3D, type Environment3D } from "./scene.ts";
import { Vec3 } from "./math.ts";

/** Wind in world units, plus the strongest nearby object displacing vegetation. */
export interface WindField3D {
  x: number;
  z: number;
  gust: number;
  travelX?: number;
  travelZ?: number;
  obstacle?: Readonly<Vec3>;
  radius?: number;
}
export type WeatherKind3D = "clear" | "mist" | "rain" | "storm" | "snow" | "blossom";
const climates = {
  clear: [0.7, 0.2, 0.3, 1, 1, 0, 0, 0],
  mist: [0.32, 0.1, 0.25, 3.8, 0.66, 0, 0, 0],
  rain: [1.9, 0.45, 1.15, 1.9, 0.52, 1, 0, 0],
  storm: [3.8, 1.35, 2.1, 2.75, 0.39, 1.6, 0, 0],
  snow: [0.55, 0.3, 0.62, 2.4, 0.74, 0, 1, 0],
  blossom: [1, 0.48, 0.72, 1, 1, 0, 0, 1],
} as const;
export function weatherPreset(fallback: WeatherKind3D): WeatherKind3D {
  const name = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("weather");
  return name && Object.hasOwn(climates, name) ? (name as WeatherKind3D) : fallback;
}

/** One draw per visible weather layer. Vertex shaders animate a repeating world-space volume. */
function flakes(count: number, kind: "rain" | "snow" | "blossom") {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  let seed = 35;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const x = random(),
      y = random(),
      z = random(),
      base = i * 4;
    for (let k = 0; k < 4; k++) {
      p.push(x, y, z);
      n.push(0, 1, 0);
      uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const mesh = new Mesh3D(
    new Geometry3D(p, n, idx, uv),
    new Material3D({
      color: kind === "blossom" ? 0xffaaa8 : kind === "snow" ? 0xf2fcff : 0xabcde6,
      unlit: true,
      alphaMode: "BLEND",
      doubleSided: true,
      particle: kind,
    }),
  );
  mesh.frustumCulled = mesh.castShadow = mesh.receiveShadow = mesh.visible = false;
  return mesh;
}

/** Advance explicitly with game time so pause, replay and fixed time steps remain deterministic. */
export class Weather3D {
  private baseFog: number;
  private backup: Pick<Environment3D, "wind" | "windTime" | "wetness" | "rain">;
  private sky?: Mesh3D;
  private tint = 0xffffff;
  private disposed = false;
  /** Tint an optional skydome with cloud cover, restoring its original tint on release. */
  setSky(sky: Mesh3D) {
    if (this.sky) this.sky.tint = this.tint;
    this.sky = sky;
    this.tint = sky.tint;
    this.advance(0);
  }
  private baseSun: number;
  private field: WindField3D = { x: 0, z: 0, gust: 0 };
  private source: number[] = [];
  private current: number[] = [];
  private duration = 0;
  private elapsed = 0;
  private target: WeatherKind3D;
  private layers: Mesh3D[];
  private time = 0;
  private wet = 0;
  constructor(
    private env: Environment3D,
    kind: WeatherKind3D = "clear",
    count = 1800,
  ) {
    if (!Number.isInteger(count) || count < 0 || count > 32768) throw RangeError("Invalid weather density");
    this.layers = count
      ? [flakes(count, "rain"), flakes(Math.ceil(count * 0.56), "snow"), flakes(Math.ceil(count * 0.33), "blossom")]
      : [];
    this.backup = { wind: env.wind, windTime: env.windTime, wetness: env.wetness, rain: env.rain };
    this.baseFog = env.fogDensity;
    this.baseSun = env.sunIntensity;
    this.target = kind;
    this.set(kind, 0);
  }
  get meshes(): readonly Mesh3D[] {
    return this.layers;
  }
  get kind() {
    return this.target;
  }
  cycle(seconds = 2) {
    const kinds: WeatherKind3D[] = ["clear", "blossom", "mist", "rain", "storm", "snow"];
    this.set(kinds[(kinds.indexOf(this.target) + 1) % kinds.length], seconds);
    return this.target;
  }
  get wind() {
    return this.field;
  }
  set(kind: WeatherKind3D, seconds = 3) {
    if (!Object.hasOwn(climates, kind) || !Number.isFinite(seconds) || seconds < 0)
      throw RangeError("Invalid weather transition");
    this.source = this.current.slice();
    this.elapsed = 0;
    this.target = kind;
    this.duration = seconds;
    if (!seconds) {
      this.wet = Math.min(1, climates[kind][5]);
      this.advance(0);
    }
  }
  advance(dt: number) {
    if (this.disposed) return;
    if (!Number.isFinite(dt) || dt < 0) throw RangeError("Invalid weather step");
    this.time += dt;
    this.elapsed += dt;
    const f = this.duration ? Math.min(1, this.elapsed / this.duration) : 1;
    const t = f * f * (3 - 2 * f);
    const a = this.current,
      goal = climates[this.target];
    for (let i = 0; i < goal.length; i++) a[i] = t === 1 ? goal[i] : this.source[i] + (goal[i] - this.source[i]) * t;
    this.field.x = a[0];
    this.field.z = a[1];
    this.field.gust = a[2];
    this.field.travelX = (this.field.travelX ?? 0) + dt * this.field.x;
    this.field.travelZ = (this.field.travelZ ?? 0) + dt * this.field.z;
    if (this.sky) {
      const cloud = 1 - a[4];
      const channel = (shift: number, dimming: number) =>
        Math.round(((this.tint >> shift) & 255) * (1 - cloud * dimming)) << shift;
      this.sky.tint = channel(16, 0.73) | channel(8, 0.58) | channel(0, 0.37);
    }
    this.env.wind = this.field;
    this.env.windTime = this.time;
    this.env.fogDensity = this.baseFog * a[3];
    this.env.sunIntensity = this.baseSun * a[4];
    const rain = Math.min(1, a[5]);
    this.wet += (rain - this.wet) * (1 - Math.exp(-dt * (rain > this.wet ? 0.8 : 0.055)));
    this.env.wetness = this.wet;
    this.env.rain = rain;
    for (let i = 0; i < this.layers.length; i++) {
      const mesh = this.layers[i];
      mesh.visible = a[5 + i] > 0.001;
      mesh.material.opacity = Math.min(0.94, a[5 + i] * (i === 0 ? 0.37 : 0.89));
    }
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.sky) this.sky.tint = this.tint;
    for (const mesh of this.layers) {
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose();
    }
    if (this.env.wind === this.field) {
      this.env.fogDensity = this.baseFog;
      this.env.sunIntensity = this.baseSun;
      Object.assign(this.env, this.backup);
    }
  }
}

/** One indexed tuft shared by instanced patches. Blade roots, heights and orientations are
 * varied again per patch on the GPU. Static blades also render on non-WebGL hosts. */
export function grassGeometry(count = 96, seed = 713) {
  if (!Number.isInteger(count) || count < 1 || count > 65536) throw RangeError("Invalid blade count");
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const a = rand() * 6.283185,
      s = Math.sin(a),
      c = Math.cos(a),
      r = Math.sqrt(rand()),
      h = 0.22 + rand() * 0.63,
      w = 0.011 + rand() * 0.02;
    const x = s * r,
      z = c * r,
      o = i * 5;
    for (const [t, b] of [
      [0, -1],
      [0, 1],
      [0.55, -0.67],
      [0.55, 0.67],
      [1, 0],
    ]) {
      const bend = t * t * h * 0.36;
      p.push(x + c * w * b + s * bend, t * h, z - s * w * b + c * bend);
      n.push(s * 0.68, 0.55 + t * 0.32, c * 0.68);
      uv.push(0.5 + 0.5 * b, t);
    }
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 2, o + 3, o + 4);
  }
  return new Geometry3D(p, n, idx, uv);
}
