/** Build an offline scene editor. No project server, credentials or absolute paths are embedded. */
import { join, resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { createSceneRegistry, parseSceneDocument } from "../src/content/scene.ts";
const [src, dest] = process.argv.slice(2);
if (!src || !dest?.endsWith(".html")) throw Error("Expected input.blackiron.json output.html");
const doc = parseSceneDocument(await Bun.file(src).json());
createSceneRegistry().instantiate(doc).dispose();
const result = await Bun.build({
  entrypoints: [join(import.meta.dir, "../cli/editor.ts")],
  target: "browser",
  minify: true,
});
if (!result.success) throw new Error(result.logs.join("\n"));
const data = JSON.stringify(doc).replaceAll("<", "\\u003c");
const js = (await result.outputs[0].text()).replace(/<\/script/gi, "<\\/script");
await writeFile(
  resolve(dest),
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Blackiron · Scene editor</title><script type="application/json" id="blackiron-scene">${data}</script></head><body><script type="module">${js}</script></body></html>`,
  { flag: "wx" },
);
