import { resolve } from "node:path";
const out = process.argv[2];
if (!out?.endsWith(".html")) throw Error("Expected output.html");
const build = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "art-lab/main.ts")],
  target: "browser",
  // No physics world is created in this scene. Avoid embedding the optional WASM module.
  external: ["@dimforge/rapier3d-compat"],
  minify: true,
});
if (!build.success) throw Error(build.logs.join("\n"));
const page = await Bun.file(resolve(import.meta.dir, "art-lab/index.html")).text();
const js = (await build.outputs[0].text()).replace(/<\/script/gi, "<\\/script");
const license = await Bun.file(resolve(import.meta.dir, "../LICENSE")).text();
await Bun.write(
  out,
  page.replace("/*ENTRY*/", () => js) + "\n<!-- " + license + " -->\n",
);
