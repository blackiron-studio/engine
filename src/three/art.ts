import type { Environment3D, Mesh3D, RenderFrame3D } from "./scene.ts";
import type { Material3D } from "./material.ts";
import { Texture3D } from "./texture.ts";
import { cinematicPreset3D } from "./cinematic.ts";
import { blueNoise } from "./noise-tile.ts";

/** All colours are packed sRGB. Ramps multiply diffuse light, leaving specular and emission independent. */
export interface Lighting3D {
  diffuseBands?: number;
  bandSoftness?: number;
  diffuseRamp?: readonly number[];
  shadowTint?: number;
  specularStrength?: number;
  contrast?: number;
  rimStrength?: number;
  rimColor?: number;
  fresnelPower?: number;
}
export interface FogVolume3D {
  center: { x: number; y: number; z: number };
  radius: number;
  density: number;
  color: number;
}
export interface Outline3D {
  color?: number;
  strength?: number;
  /** Pixel width at output resolution. */
  thickness?: number;
  depthThreshold?: number;
  normalThreshold?: number;
  /** Additional tint across the whole visible surface. */
  highlight?: number;
  /** Tint behind opaque obstructions. Zero disables the extra silhouette draw. */
  occluded?: number;
}
export interface Outlines3D extends Outline3D {
  groups?: Record<string, Outline3D | false>;
  /** Only affect tagged groups or explicit per-mesh overrides. */
  taggedOnly?: boolean;
}
export interface ContactShadows3D {
  strength?: number;
  /** World-space reach of directional rays and ambient occlusion. */
  radius?: number;
  falloff?: number;
  bias?: number;
  occlusion?: number;
  color?: number;
}
export interface ColorGrading3D {
  contrast?: number;
  saturation?: number;
  shadows?: number;
  midtones?: number;
  highlights?: number;
  /** Horizontal slices, size² by size, blue slice, green row, red column. */
  lut?: Texture3D;
  lutStrength?: number;
  palette?: readonly number[];
  colorDepth?: "rgb555" | "rgb565" | readonly [number, number, number];
  dithering?: {
    pattern: "bayer4" | "bayer8" | "blueNoise";
    strength?: number;
    shadows?: number;
    midtones?: number;
    highlights?: number;
  };
  grain?: number;
  /** Display simulation is evaluated before matching the final palette. */
  scanlines?: number;
  phosphor?: number;
  curvature?: number;
}
export interface ArtDirection3D {
  lighting?: Lighting3D;
  colorGrading?: ColorGrading3D;
  contactShadows?: ContactShadows3D;
  outlines?: Outlines3D;
  fogVolumes?: readonly FogVolume3D[];
}
export type RenderingProfile3D = ArtDirection3D &
  Pick<Environment3D, "cinematic" | "resolutionScale" | "contactOcclusion">;
export type ProfileName3D = "neutral" | "illustrated" | "industrial" | "nocturne" | "limited";
export function renderingProfile3D(name: ProfileName3D): RenderingProfile3D {
  const base: RenderingProfile3D = {
    lighting: undefined,
    colorGrading: undefined,
    outlines: undefined,
    contactShadows: undefined,
    fogVolumes: undefined,
    cinematic: undefined,
    resolutionScale: 1,
    contactOcclusion: 0.86,
  };
  switch (name) {
    case "neutral":
      return base;
    case "illustrated":
      return {
        ...base,
        cinematic: { antiAliasing: "fxaa", bloom: 0.14 },
        lighting: { diffuseBands: 10, bandSoftness: 0.28, shadowTint: 0x9a8eb0, rimStrength: 0.11, rimColor: 0xffdea6 },
        colorGrading: { contrast: 1.07, saturation: 0.92, shadows: 0xe6e1fa, highlights: 0xfff4e3 },
        outlines: { color: 0x23151b, strength: 0.6, thickness: 1.2 },
        contactShadows: { strength: 0.64, color: 0x261822, occlusion: 0.46 },
      };
    case "industrial":
      return {
        ...base,
        cinematic: { antiAliasing: "fxaa", bloom: 0.2 },
        lighting: { contrast: 1.18, specularStrength: 1.45, rimStrength: 0.16, rimColor: 0x77ddff },
        colorGrading: { contrast: 1.12, saturation: 0.75, shadows: 0xb6cedf, highlights: 0xfff0d7, grain: 0.013 },
        contactShadows: { strength: 0.8, occlusion: 0.55 },
      };
    case "nocturne":
      return {
        ...base,
        cinematic: cinematicPreset3D("landscape"),
        lighting: { shadowTint: 0x735973, rimColor: 0xff6144, rimStrength: 0.23, fresnelPower: 3.5 },
        colorGrading: { contrast: 1.12, shadows: 0xbfb1db, midtones: 0xefe3f0, highlights: 0xffe6ce },
        contactShadows: { strength: 0.8, occlusion: 0.6, color: 0x160d21 },
      };
    case "limited":
      return {
        ...base,
        lighting: { diffuseBands: 5, bandSoftness: 0.12, specularStrength: 0.7 },
        colorGrading: { colorDepth: "rgb565", dithering: { pattern: "bayer4", strength: 0.75 }, contrast: 1.12 },
        outlines: { thickness: 1, strength: 0.72, color: 0x181420 },
      };
    default:
      throw RangeError("Unknown render profile");
  }
}
/** Only the fields owned by a profile are replaced. Reapplying clears stale effects. */
export function applyRenderingProfile3D(env: Environment3D, profile: RenderingProfile3D) {
  Object.assign(env, renderingProfile3D("neutral"), profile);
}
function range(x: number, min: number, max: number, name: string, integer = false) {
  if (!Number.isFinite(x) || x < min || x > max || (integer && !Number.isInteger(x)))
    throw RangeError("Invalid " + name);
  return x;
}
function color(c: number) {
  range(c, 0, 0xffffff, "RGB colour", true);
  return [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
}
function put(p: Float32Array, i: number, ...v: number[]) {
  p.set(v, 4 * i);
}
export function createColorLut3D(
  size: number,
  transform: (r: number, g: number, b: number) => readonly [number, number, number],
) {
  range(size, 2, 64, "LUT size", true);
  const data = new Uint8Array(size ** 3 * 4);
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        const rgb = transform(r / (size - 1), g / (size - 1), b / (size - 1));
        const off = (g * size * size + b * size + r) * 4;
        for (let k = 0; k < 3; k++) data[off + k] = Math.round(255 * range(rgb[k], 0, 1, "LUT channel"));
        data[off + 3] = 255;
      }
  return new Texture3D(size * size, size, data, "nearest", "clamp");
}

// Shared packet for the display pass. Slots 20..83 hold the palette,
// 84..179 hold 32 line styles, 180..243 hold the blue-noise ranks.
function display(frame: RenderFrame3D) {
  const { environment: e, camera: c } = frame,
    p = new Float32Array(244 * 4);
  const g = e.colorGrading ?? {},
    d = g.dithering,
    l = g.lut;
  if (l && (l.disposed || l.height < 2 || l.height > 64 || l.width !== l.height ** 2))
    throw RangeError("Invalid color LUT");
  put(
    p,
    0,
    range(g.contrast ?? 1, 0, 4, "contrast"),
    range(g.saturation ?? 1, 0, 4, "saturation"),
    range(g.grain ?? 0, 0, 1, "grain"),
    l?.height ?? 0,
  );
  const bits = g.colorDepth === "rgb555" ? [5, 5, 5] : g.colorDepth === "rgb565" ? [5, 6, 5] : g.colorDepth;
  if (bits && bits.length !== 3) throw RangeError("Invalid color depth");
  const pattern = d ? ["bayer4", "bayer8", "blueNoise"].indexOf(d.pattern) + 1 : 0;
  if (d && !pattern) throw RangeError("Invalid dither pattern");
  const levels = (k: number) => (bits ? 2 ** range(bits[k], 1, 8, "channel bits", true) - 1 : 0);
  put(p, 1, levels(0), levels(1), levels(2), pattern);
  put(
    p,
    2,
    range(d?.strength ?? 1, 0, 2, "dither"),
    ...[d?.shadows, d?.midtones, d?.highlights].map((x) => range(x ?? 1, 0, 4, "dither tone")),
  );
  [g.shadows, g.midtones, g.highlights].forEach((x, i) => put(p, 3 + i, ...color(x ?? 0xffffff)));
  const a = e.contactShadows;
  put(
    p,
    6,
    a ? range(a.strength ?? 0.75, 0, 1, "contact strength") : 0,
    range(a?.radius ?? 0.7, 0.001, 1000, "radius"),
    range(a?.falloff ?? 2, 0.1, 16, "falloff"),
    range(a?.bias ?? 0.012, 0, 10, "bias"),
  );
  put(p, 7, ...color(a?.color ?? 0), range(a?.occlusion ?? 0, 0, 2, "ambient occlusion"));
  put(p, 8, c.near, c.far, c.projection === "orthographic" ? 1 : 0, a ? 1 : 0);
  const sun = e.sunDirection.clone().normalize();
  if (!sun.length) sun.set(0, 1, 0);
  put(p, 9, sun.x, sun.y, sun.z);
  p.set(c.inverseViewProjection, 40);
  p.set(c.viewProjection, 56);
  const palette = g.palette ?? [];
  if (palette.length > 64) throw RangeError("Palette supports up to 64 colors");
  put(p, 18, palette.length, range(g.lutStrength ?? 1, 0, 1, "LUT strength"));
  palette.forEach((v, i) => put(p, 20 + i, ...color(v)));
  put(
    p,
    19,
    0,
    range(g.scanlines ?? 0, 0, 1, "scanlines"),
    range(g.phosphor ?? 0, 0, 1, "phosphor"),
    range(g.curvature ?? 0, 0, 1, "curvature"),
  );
  if (pattern === 3) p.set(blueNoise, 720);
  return p;
}
const noLight = new Float32Array(64);
export class ArtFrame3D {
  readonly post?: Float32Array;
  readonly geometry: boolean;
  readonly lut?: Texture3D;
  private styles = new Map<string, number>();
  private groups = new Map<Mesh3D, number>();
  private light = new Map<Material3D, Float32Array>();
  private volumes?: Float32Array;
  private shared = new Map<string | undefined, number>();
  private e: Environment3D;
  constructor(frame: RenderFrame3D, resolveScale = false) {
    const e = (this.e = frame.environment);
    this.geometry = !!(e.outlines || e.contactShadows || frame.meshes.some((m) => m.outline));
    this.lut = e.colorGrading?.lut;
    const scale =
      resolveScale && Number.isFinite(e.resolutionScale) ? Math.max(0.5, Math.min(1, e.resolutionScale!)) : 1;
    if (this.geometry || e.colorGrading || scale < 1) {
      this.post = display(frame);
      this.post[74] = scale;
      this.post[76] = Number(this.geometry);
    }
    const fog = e.fogVolumes ?? [];
    if (fog.length > 4) throw RangeError("At most four local fog volumes");
    if (fog.length) this.volumes = new Float32Array(32);
    fog.forEach((v, i) => {
      put(
        this.volumes!,
        2 * i,
        ...[v.center.x, v.center.y, v.center.z].map((x) => range(x, -1e8, 1e8, "fog center")),
        range(v.radius, 0.001, 1e8, "fog radius"),
      );
      put(this.volumes!, 2 * i + 1, ...color(v.color), range(v.density, 0, 100, "fog density"));
    });
  }
  group(m: Mesh3D) {
    if (!this.geometry || m.renderLayer === "viewmodel" || m.outline === false) return 0;
    const known = m.outline ? this.groups.get(m) : this.shared.get(m.outlineGroup);
    if (known !== undefined) return known;
    const base = this.e.outlines;
    const named =
      m.outlineGroup && Object.hasOwn(base?.groups ?? {}, m.outlineGroup) ? base!.groups![m.outlineGroup] : undefined;
    if (!m.outline && (named === false || (!named && (!base || base.taggedOnly)))) return 0;
    const o = { ...base, ...(named || {}), ...m.outline };
    const v = [
      ...color(o.color ?? 0x15131b),
      range(o.strength ?? 0.7, 0, 1, "outline strength"),
      range(o.thickness ?? 1, 0.25, 8, "width"),
      range(o.depthThreshold ?? 0.012, 0, 1, "depth threshold"),
      range(o.normalThreshold ?? 0.35, 0, 2, "normal threshold"),
      range(o.highlight ?? 0, 0, 1, "highlight"),
      range(o.occluded ?? 0, 0, 1, "occlusion tint"),
    ];
    const key = JSON.stringify([m.outlineGroup, v]);
    let id = this.styles.get(key);
    if (!id) {
      id = this.styles.size + 1;
      if (id > 32) throw RangeError("Too many distinct outline styles");
      this.styles.set(key, id);
      this.post!.set(v, (84 + 3 * (id - 1)) * 4);
    }
    if (m.outline) this.groups.set(m, id);
    else this.shared.set(m.outlineGroup, id);
    return id;
  }
  hidden(id: number) {
    return id > 0 && this.post![(86 + 3 * (id - 1)) * 4] > 0;
  }
  // Eight vec4 lighting slots followed by four pairs of local fog parameters.
  material(m: Material3D, viewmodel = false) {
    const e = this.e;
    if (!e.lighting && !m.lighting && !this.volumes) return noLight;
    const cached = this.light.get(m);
    if (!viewmodel && cached) return cached;
    const p = new Float32Array(64);
    const l =
      m.lighting === false ? undefined : m.lighting || e.lighting ? { ...e.lighting, ...m.lighting } : undefined;
    if (l) {
      const bands = range(l.diffuseBands ?? 0, 0, 64, "diffuse bands", true);
      if (bands === 1) throw RangeError("Use zero or at least two bands");
      const ramp = l.diffuseRamp ?? [];
      if (ramp.length > 4 || ramp.length === 1) throw RangeError("A diffuse ramp needs two to four stops");
      put(
        p,
        0,
        bands,
        range(l.bandSoftness ?? 0.25, 0, 1, "softness"),
        range(l.specularStrength ?? 1, 0, 8, "specular"),
        range(l.contrast ?? 1, 0, 4, "material contrast"),
      );
      put(p, 1, ...color(l.rimColor ?? 0xffffff), range(l.rimStrength ?? 0, 0, 8, "rim strength"));
      put(p, 2, ...color(l.shadowTint ?? 0xffffff), range(l.fresnelPower ?? 4, 0.05, 64, "Fresnel power"));
      put(p, 3, 1, ramp.length);
      ramp.forEach((x, i) => put(p, 4 + i, ...color(x)));
    }
    if (m.fog !== false && !viewmodel && e.fogVolumes?.length) {
      p[14] = e.fogVolumes.length;
      p.set(this.volumes!, 32);
    }
    if (!viewmodel) this.light.set(m, p);
    return p;
  }
}
