/** bun scripts/cook-model.ts input.glb output.glb.gz */
import { gzipSync } from "node:zlib";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { HeadlessPlatform } from "../src/platform/headless.ts";
import { loadGltf } from "../src/three/gltf.ts";

const [src, dest] = process.argv.slice(2);
if (!src?.endsWith(".glb") || !dest?.endsWith(".glb.gz")) throw Error("Expected input.glb output.glb.gz");
const input = await Bun.file(src).bytes();
const packed = gzipSync(input, { level: 9 });
const platform = new HeadlessPlatform({ root: null });
const path = resolve(dest);
platform.files.set(path, Uint8Array.from(packed).buffer);
const model = await loadGltf(platform, path);
try {
  const node = model.instantiate();
  try {
    for (const clip of node.clips) clip.sample(clip.duration * 0.5);
    node.updateSkins();
    console.log({ original: input.length, compressed: packed.length, clips: node.clips.length, warnings: model.warnings });
    await writeFile(path, packed, { flag: "wx" });
  } finally {
    node.dispose();
  }
} finally {
  model.dispose();
}
