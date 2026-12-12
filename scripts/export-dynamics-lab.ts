import { resolve } from "node:path";
const out = process.argv[2];
if (!out?.endsWith(".html")) throw Error("Expected output.html");
const build = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "dynamics-lab/main.ts")],
  target: "browser",
  minify: true,
});
if (!build.success) throw Error(build.logs.join("\n"));
const page = await Bun.file(resolve(import.meta.dir, "dynamics-lab/index.html")).text();
const js = (await build.outputs[0].text()).replace(/<\/script/gi, "<\\/script");
await Bun.write(
  out,
  page.replace("/*ENTRY*/", () => js),
);
