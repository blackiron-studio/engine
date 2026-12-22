import type { Texture3D } from "./texture.ts";
let nextMaterial = 1;
export type Shading3D = "standard" | "lambert" | "unlit";

export type SurfaceModel3D = "standard" | "skin" | "hair" | "fabric";
export function surfaceCode(model: SurfaceModel3D) {
  return model === "skin" ? 1 : model === "hair" ? 2 : model === "fabric" ? 3 : 0;
}
export interface Material3DOptions {
  lighting?: import("./art.ts").Lighting3D | false;
  /** Direct light response of a standard (PBR) material. Hair follows texture V. */
  surfaceModel?: SurfaceModel3D;
  /** Strength of the specialised response, from 0 to 1. */
  surfaceStrength?: number;
  /** Optical thickness in relative units. Increasing this attenuates transmitted light. */
  thickness?: number;
  color?: number;
  occlusionMap?: Texture3D | null;
  occlusionUV?: 0 | 1;
  occlusionStrength?: number;
  detailMap?: Texture3D | null;
  detailScale?: number;
  /** Blend a secondary terrain layer over slopes and exposed banks. */
  terrainLayer?: Texture3D | null;
  shoreline?: number;
  wind?: number;
  water?: number;
  /** Batched blades generated with grassGeometry. */
  grass?: boolean;
  particle?: "rain"|"snow"|"blossom";
  /** Surface response to rain. Keep indoor surfaces dry by leaving it zero. */
  wettable?: number;
  /** R channel encodes water depth, or terrain layer coverage for land, in world XZ. */
  surfaceField?: Texture3D | null;
  fieldSize?: number;
  map?: Texture3D | null;
  normalMap?: Texture3D | null;
  metallicRoughnessMap?: Texture3D | null;
  emissiveMap?: Texture3D | null;
  alphaMode?: "OPAQUE" | "MASK" | "BLEND";
  alphaCutoff?: number;
  roughness?: number;
  metallic?: number;
  emissive?: number;
  emissiveIntensity?: number;
  opacity?: number;
  doubleSided?: boolean;
  /** Standard uses the metallic/roughness BRDF; Lambert shades a display-space palette. */
  shading?: Shading3D;
  /** Apply environment exposure and ACES tone mapping. False preserves authored unlit colors. */
  toneMapped?: boolean;
  /** Constant palette multiplier in Lambert mode, independent of environment ambient. */
  lambertAmbient?: number;
  /** Directional and point-light multiplier in Lambert mode. */
  lambertDiffuse?: number;
  /** Legacy alias for shading: "unlit". An explicit shading option takes precedence. */
  unlit?: boolean;
  /** Apply the environment's distance fog; false for skies and far backdrops. */
  fog?: boolean;
}
/** Lit material; base and emissive maps are sRGB, normal and metallic/roughness maps are linear. */
export class Material3D {
  lighting?: import("./art.ts").Lighting3D | false;
  readonly id = nextMaterial++;
  surfaceModel: SurfaceModel3D = "standard";
  surfaceStrength = 0.75;
  thickness = 0.55;
  color = 0xffffff;
  occlusionMap: Texture3D | null = null;
  occlusionUV: 0 | 1 = 0;
  occlusionStrength = 1;
  detailMap: Texture3D | null = null;
  detailScale = 1;
  terrainLayer: Texture3D | null = null;
  shoreline = -10000;
  wind = 0;
  water = 0;
  grass = false;
  particle?: "rain"|"snow"|"blossom";
  wettable = 0;
  surfaceField: Texture3D | null = null;
  fieldSize = 1;
  map: Texture3D | null = null;
  normalMap: Texture3D | null = null;
  metallicRoughnessMap: Texture3D | null = null;
  emissiveMap: Texture3D | null = null;
  alphaMode: "OPAQUE" | "MASK" | "BLEND" = "OPAQUE";
  alphaCutoff = 0.5;
  roughness = 0.65;
  metallic = 0;
  emissive = 0x000000;
  emissiveIntensity = 0;
  opacity = 1;
  doubleSided = false;
  shading: Shading3D = "standard";
  toneMapped = true;
  lambertAmbient = 0.48;
  lambertDiffuse = 0.52;
  fog = true;

  get unlit(): boolean {
    return this.shading === "unlit";
  }
  set unlit(value: boolean) {
    if (value) this.shading = "unlit";
    else if (this.shading === "unlit") this.shading = "standard";
  }

  constructor(options: Material3DOptions = {}) {
    const { shading, unlit, ...properties } = options;
    // Loaders pass optional fields through: an explicit undefined keeps the default.
    for (const [key, value] of Object.entries(properties)) if (value !== undefined) Object.assign(this, { [key]: value });
    if (unlit !== undefined) this.unlit = unlit;
    if (shading !== undefined) this.shading = shading;
  }
}
