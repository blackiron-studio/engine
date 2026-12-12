import type { Camera3D } from "./camera.ts";
import type { Environment3D } from "./scene.ts";

export interface DepthOfField3D {
  /** Distance along the optical axis in world units. Defaults to the look-at target. */
  focus?: "cameraTarget" | number;
  /** Radius of the sharp band on either side of the focal plane, in world units. */
  focusRange?: number;
  /** Blur radius at infinity as a fraction of image height, before strength. */
  aperture?: number;
  strength?: number;
  /** Maximum disc radius in output pixels. */
  maxBlur?: number;
}
export interface Atmosphere3D {
  /** Uniform optical depth per 30 world units, in addition to legacy fog. */
  haze?: number;
  /** Exponential layer density at baseHeight, per world unit. */
  density?: number;
  baseHeight?: number;
  /** Reciprocal scale height. Zero gives a homogeneous layer. */
  heightFalloff?: number;
  /** Strength of forward scattering toward the scene sun. */
  scattering?: number;
}
export interface Cinematic3D {
  /** Optional WebGL2 HDR method. FXAA and none suppress temporal jitter and history. */
  antiAliasing?: "taa" | "fxaa" | "none";
  taa?: number;
  bloom?: number;
  toneMapping?: "aces" | "reinhard" | "linear";
  depthOfField?: DepthOfField3D | false;
  atmosphere?: Atmosphere3D | false;
}

/** Independent mutable settings for each scene. Explicit values can be overridden after creation. */
export function cinematicPreset3D(name: "strategy" | "portrait" | "landscape" | "action"): Cinematic3D {
  const base = { toneMapping: "aces" as const };
  switch (name) {
    case "strategy":
      return {
        ...base,
        taa: 0,
        bloom: 0.32,
        depthOfField: { focus: "cameraTarget", focusRange: 4, strength: 0.22, aperture: 0.04, maxBlur: 3 },
        atmosphere: { haze: 0.035, density: 0.013, baseHeight: 0, heightFalloff: 0.52, scattering: 0.24 },
      };
    case "portrait":
      return {
        ...base,
        taa: 0.74,
        bloom: 0.35,
        depthOfField: { focus: "cameraTarget", focusRange: 0.3, strength: 0.65, aperture: 0.055, maxBlur: 12 },
        atmosphere: { haze: 0.12, density: 0.012, baseHeight: 0, heightFalloff: 0.45, scattering: 0.38 },
      };
    case "landscape":
      return {
        ...base,
        taa: 0.74,
        bloom: 0.35,
        depthOfField: { focus: "cameraTarget", focusRange: 2, strength: 0.33, aperture: 0.04, maxBlur: 6 },
        atmosphere: { haze: 0.1, density: 0.019, baseHeight: 0, heightFalloff: 0.42, scattering: 0.34 },
      };
    case "action":
      return {
        ...base,
        depthOfField: false,
        atmosphere: { haze: 0.028, density: 0.005, baseHeight: 0, heightFalloff: 0.6, scattering: 0.18 },
      };
    default:
      throw RangeError("Unknown cinematic preset");
  }
}
function bounded(x: number, min: number, max: number, name: string) {
  if (!Number.isFinite(x) || x < min || x > max) throw RangeError("Invalid cinematic " + name);
  return x;
}
export function cinematicBloom3D(env: Environment3D | undefined, fallback: number) {
  const value = env?.cinematic?.bloom;
  return value === undefined ? fallback : bounded(value, 0, 10, "bloom");
}
export function resolveCinematic3D(env: Environment3D, camera: Camera3D) {
  const options = env.cinematic;
  const tone = options?.toneMapping ?? "aces";
  if (tone !== "aces" && tone !== "reinhard" && tone !== "linear") throw RangeError("Invalid tone mapping");
  const aa = options?.antiAliasing ?? "taa";
  if (aa !== "taa" && aa !== "fxaa" && aa !== "none") throw RangeError("Invalid anti-aliasing method");
  const taa =
    options?.taa === undefined
      ? Math.min(0.94, Math.max(0, env.temporalWeight ?? 0.74))
      : bounded(options.taa, 0, 0.94, "taa");
  const air = options?.atmosphere || undefined;
  const dof = options?.depthOfField || undefined;
  const focus = dof?.focus ?? "cameraTarget";
  // Camera3D.position and target share the camera parent's coordinate system.
  const distance =
    focus === "cameraTarget" ? camera.position.distanceTo(camera.target) : bounded(focus, Number.EPSILON, 1e9, "focus");
  const aperture = bounded(dof?.aperture ?? 0.04, 0, 1, "aperture");
  const strength = bounded(dof?.strength ?? 1, 0, 1, "strength");
  const limit = bounded(dof?.maxBlur ?? 10, 0, 32, "maxBlur");
  const lens =
    dof && distance > 0 && strength * aperture * limit > 0
      ? {
          distance,
          range: bounded(dof.focusRange ?? 0, 0, 1e9, "focusRange"),
          aperture: aperture * strength,
          limit,
        }
      : undefined;
  return {
    taa: aa === "taa" ? taa : 0,
    fxaa: aa === "fxaa",
    lens,
    curve: tone === "aces" ? 1 : tone === "reinhard" ? 2 : 3,
    air: air
      ? {
          haze: bounded(air.haze ?? 0, 0, 10, "haze") / 30 + (air.scattering ?? 0) * 0.002,
          density: bounded(air.density ?? 0, 0, 10, "density"),
          base: bounded(air.baseHeight ?? 0, -1e9, 1e9, "baseHeight"),
          falloff: bounded(air.heightFalloff ?? 0.3, 0, 100, "heightFalloff"),
          scattering: bounded(air.scattering ?? 0, 0, 5, "scattering"),
        }
      : undefined,
  };
}
export type CinematicFrame3D = ReturnType<typeof resolveCinematic3D>;
