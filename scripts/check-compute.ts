/** Hardware WebGPU integration test. Serve from loopback for a secure context. */
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
const chrome = [
  process.argv[2],
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter((p): p is string => !!p);
const browser = (
  await Promise.all(chrome.map(async (path) => ((await Bun.file(path).exists()) ? path : undefined)))
).find(Boolean);
if (!browser) throw Error("Set CHROME_PATH");
const build = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "../tests/browser/compute-smoke.ts")],
  target: "browser",
});
if (!build.success) throw Error(build.logs.join("\n"));
const code = await build.outputs[0].text();
const profile = await mkdtemp(join(tmpdir(), "blackiron-compute-"));
const result = Promise.withResolvers<{ error?: string }>();
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === "/result" && req.method === "POST") {
      result.resolve(await req.json());
      return new Response("ok");
    }
    if (path === "/compute.js") return new Response(code, { headers: { "Content-Type": "text/javascript" } });
    return new Response('<!doctype html><script type=module src="/compute.js"></script>', {
      headers: { "Content-Type": "text/html" },
    });
  },
});
const proc = Bun.spawn(
  [
    browser,
    "--headless",
    // Software WebGL where there is no GPU, as on CI; Chrome no longer falls back to it unasked.
    "--enable-unsafe-swiftshader",
    "--disable-background-networking",
    "--no-first-run",
    "--no-default-browser-check",
    "--user-data-dir=" + profile,
    "http://127.0.0.1:" + server.port + "/",
  ],
  { stdout: "ignore", stderr: "ignore" },
);
const timeout = setTimeout(() => result.reject(Error("WebGPU test timed out")), 35000);
try {
  const report = await result.promise;
  if (report.error) throw Error(report.error);
  console.log(JSON.stringify(report));
} finally {
  clearTimeout(timeout);
  proc.kill();
  await proc.exited;
  server.stop(true);
  await rm(profile, { recursive: true, maxRetries: 4, force: true });
}
