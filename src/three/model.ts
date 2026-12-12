import { loadGltf, type GltfLoadOptions } from "./gltf.ts";
import { bindBVH3D, type CaptureBinding3D } from "./capture.ts";
import { loadScan3D, type ScanMaps3D } from "./scans.ts";
import type { Material3DOptions } from "./material.ts";
import type { Platform } from "../platform/types.ts";

export interface ModelRecipe3D {
  url: string;
  options?: Omit<GltfLoadOptions, "materialFor">;
  /** Keys are exact material names in the GLB or glTF. */
  materials?: Record<string, { maps?: ScanMaps3D; options?: Material3DOptions }>;
  captures?: readonly (CaptureBinding3D & { url: string })[];
}

/** Load one asset with shared images and per-instance animation channels.
 * Dispose instances before the returned asset. */
export async function loadModel3D(platform: Platform, recipe: ModelRecipe3D) {
  const scans = new Map<string, Awaited<ReturnType<typeof loadScan3D>>>();
  const captures: { spec: CaptureBinding3D; text: string }[] = [];
  const slots = new Set<string>();
  const release = () => {
    for (const t of scans.values()) t.dispose();
    scans.clear();
  };
  try {
    for (const [name, entry] of Object.entries(recipe.materials ?? {})) {
      if (entry.maps) scans.set(name, await loadScan3D(platform, entry.maps, entry.options));
    }
    for (const spec of recipe.captures ?? []) captures.push({ spec, text: await platform.loadText(spec.url) });
    const asset = await loadGltf(platform, recipe.url, {
      ...recipe.options,
      materialFor(name, _, original) {
        if (!recipe.materials || !Object.hasOwn(recipe.materials, name)) return;
        slots.add(name);
        const entry = recipe.materials[name];
        return scans.get(name)?.material ?? Object.assign(original, entry.options);
      },
    });
    const warnings = [...asset.warnings];
    for (const key of Object.keys(recipe.materials ?? {}))
      if (!slots.has(key)) warnings.push("Missing material slot " + key);
    return {
      warnings,
      scans: scans as ReadonlyMap<string, Awaited<ReturnType<typeof loadScan3D>>>,
      instantiate() {
        const instance = asset.instantiate();
        try {
          for (const { text, spec } of captures) {
            const binding = bindBVH3D(text, instance, spec);
            instance.clips.push(binding.clip);
            for (const name of binding.missing) {
              const msg = "Unmapped joint " + name;
              if (!warnings.includes(msg)) warnings.push(msg);
            }
          }
          return instance;
        } catch (e) {
          instance.dispose();
          throw e;
        }
      },
      dispose() {
        asset.dispose();
        release();
      },
    };
  } catch (e) {
    release();
    throw e;
  }
}
