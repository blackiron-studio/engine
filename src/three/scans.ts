import { Texture3D } from "./texture.ts";
import { Material3D, type Material3DOptions } from "./material.ts";
import { Geometry3D } from "./geometry.ts";
import { computeNormals } from "./procedural.ts";
import type { Platform } from "../platform/types.ts";

export interface ScanMaps3D {
  baseColor: string;
  normal?: string;
  roughness?: string;
  metalness?: string;
  occlusion?: string;
  height?: string;
  /** Flip Y for tangent-space normals exported with the DirectX convention. */
  directX?: boolean;
}

export function displaceGeometry(base: Geometry3D, height: Texture3D, scale: number, mid = 0.5) {
  if (base.disposed || base.skin || height.disposed || !Number.isFinite(scale + mid))
    throw RangeError("Expected live static geometry and a height texture");
  const p = base.positions.slice(),
    w = height.width,
    h = height.height;
  const edge = (x: number, n: number, mode: string) => {
    if (mode === "clamp") return Math.min(n - 1, Math.max(0, x));
    const span = mode === "mirror" ? 2 * n : n,
      k = ((x % span) + span) % span;
    return k >= n ? span - 1 - k : k;
  };
  const sample = (x: number, y: number) =>
    height.data[4 * (edge(y, h, height.wrapT) * w + edge(x, w, height.wrap))] / 255;
  for (let i = 0; i < p.length / 3; i++) {
    const u = base.uvs[2 * i] * w - 0.5,
      v = base.uvs[2 * i + 1] * h - 0.5,
      x = Math.floor(u),
      y = Math.floor(v),
      fx = u - x,
      fy = v - y;
    const shift =
      scale *
      ((1 - fy) * ((1 - fx) * sample(x, y) + fx * sample(x + 1, y)) +
        fy * ((1 - fx) * sample(x, y + 1) + fx * sample(x + 1, y + 1)) -
        mid);
    for (let c = i * 3; c < i * 3 + 3; c++) p[c] += shift * base.normals[c];
  }
  const g = new Geometry3D(p, computeNormals(p, base.indices), base.indices, base.uvs);
  g.uv1 = base.uv1?.slice();
  return g;
}

/** Assemble a scanned PBR set. Scalar channels use red and share a packed linear ORM texture. */
export async function loadScan3D(platform: Platform, paths: ScanMaps3D, options: Material3DOptions = {}) {
  const load = (path?: string) => (path ? platform.loadImage(path) : undefined);
  const [base, normal, ao, rough, metal, height] = await Promise.all(
    [paths.baseColor, paths.normal, paths.occlusion, paths.roughness, paths.metalness, paths.height].map(load),
  );
  if (!base) throw Error("Missing scan base color");
  const textures: Texture3D[] = [];
  function make(image: NonNullable<typeof base>) {
    const t = new Texture3D(
      image.width,
      image.height,
      image.data,
      "linear",
      "repeat",
      "repeat",
      "linear-mipmap-linear",
    );
    textures.push(t);
    return t;
  }
  const scalar = rough ?? ao ?? metal;
  try {
    let orm: Texture3D | null = null;
    if (scalar) {
      const { width, height } = scalar;
      if ([ao, rough, metal].some((t) => t && (t.width !== width || t.height !== height)))
        throw Error("ORM dimensions must match");
      orm = make(scalar);
      for (let i = 0; i < orm.data.length; i += 4) {
        orm.data[i] = ao?.data[i] ?? 255;
        orm.data[i + 1] = rough?.data[i] ?? 255;
        orm.data[i + 2] = metal?.data[i] ?? 255;
        orm.data[i + 3] = 255;
      }
    }
    const normalMap = normal ? make(normal) : null;
    if (normalMap && paths.directX)
      for (let i = 1; i < normalMap.data.length; i += 4) normalMap.data[i] = 255 - normalMap.data[i];
    const material = new Material3D({
      roughness: rough ? 1 : 0.65,
      metallic: metal ? 1 : 0,
      ...options,
      map: make(base),
      normalMap,
      metallicRoughnessMap: orm,
      occlusionMap: ao ? orm : null,
    });
    return {
      material,
      height: height ? make(height) : null,
      dispose() {
        for (const t of textures) t.dispose();
      },
    };
  } catch (err) {
    for (const t of textures) t.dispose();
    throw err;
  }
}
