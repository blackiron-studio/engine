import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { sheetBytes } from "../../src/art/sheets.ts";
import { encodedSize } from "../../src/art/texture-codec.ts";
import type { Args } from "../args.ts";
import { bakeProjectArt, describeAtlas } from "../art.ts";
import { encodePNG } from "../png.ts";
import { loadProject } from "../project.ts";

/**
 * Bake the project's sprites without a browser. Requires `"art"` in blackiron.json to name a
 * module that only defines sprites (importing the game entry would try to start it).
 */
export async function atlas(args: Args): Promise<void> {
  const project = await loadProject();
  if (!project.artPath) throw new Error(`blackiron.json needs an "art" module path for "blackiron atlas"`);
  const t0 = performance.now();
  const built = await bakeProjectArt(project);
  const outDir = resolve(project.root, args.str("out", "atlas"));
  await mkdir(outDir, { recursive: true });
  let count = 0, sheets = 0, bytes = 0;
  for (const { group, atlas, manifest } of built) {
    // atlas.png, then atlas.1.png for a second sheet and atlas-<group>.png for a loading group.
    const stem = group ? `atlas-${group}` : "atlas";
    for (const sheet of atlas.sheets) {
      if (!sheet?.data) continue;
      await Bun.write(resolve(outDir, `${stem}${sheet.index ? `.${sheet.index}` : ""}.png`), encodePNG(sheet.width, sheet.height, sheet.data));
      const area = atlas.all().filter((r) => (r.sheet ?? 0) === sheet.index).reduce((sum, r) => sum + Math.round(r.w * (r.density ?? 1)) * Math.round(r.h * (r.density ?? 1)), 0);
      const size = sheet.compressible ? encodedSize(sheet.width, sheet.height) * (sheet.mips ? 1.33 : 1) * (sheet.hasNormals ? 2 : 1) : sheetBytes(sheet);
      console.log(`  ${stem}${sheet.index ? `.${sheet.index}` : ""}: ${sheet.width}x${sheet.height}, ${((area * 100) / (sheet.width * sheet.height)).toFixed(1)}% used, ${(size / 1048576).toFixed(2)} MiB on the GPU${sheet.compressible ? " compressed" : ""}`);
      bytes += size;
      sheets++;
    }
    const sizes = atlas.sheets.map((s) => ({ width: s?.width ?? 0, height: s?.height ?? 0 }));
    await Bun.write(resolve(outDir, `${stem}.json`), JSON.stringify(sizes.length > 1 ? { ...manifest, sheetSizes: sizes } : manifest, null, 2));
    if (!args.bool("split")) continue;
    const dir = resolve(outDir, "sprites");
    await mkdir(dir, { recursive: true });
    for (const r of atlas.all()) {
      if (r.name.startsWith("__")) continue;
      const p = atlas.extract(r.name);
      await Bun.write(resolve(dir, `${r.name.replace(/[^a-z0-9_.-]/gi, "_")}.png`), encodePNG(p.width, p.height, p.data));
      count++;
    }
  }
  for (const b of built) console.log(`  baked ${describeAtlas(b)}`);
  console.log(`  ${sheets} sheet${sheets === 1 ? "" : "s"}, ${(bytes / 1048576).toFixed(2)} MiB on the GPU with everything loaded, in ${(performance.now() - t0).toFixed(0)} ms`);
  console.log(`  wrote ${outDir.replace(project.root + "/", "")}/atlas.png and atlas.json${count ? ` and ${count} sprite PNGs` : ""}`);
}
