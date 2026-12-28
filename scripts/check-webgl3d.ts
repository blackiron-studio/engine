/** Run the actual WebGL2 pipeline in Chrome and check pixels, not just recorded calls.
 * bun scripts/check-webgl3d.ts [path-to-Chrome]
 */
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";

const candidates = [
  process.argv[2],
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((p): p is string => !!p);
let chrome: string | undefined;
for (const candidate of candidates)
  if (await Bun.file(candidate).exists()) {
    chrome = candidate;
    break;
  }
if (!chrome) throw new Error("Chrome/Chromium is required. Set CHROME_PATH or pass the executable path.");
const output = resolve(import.meta.dir, "../.blackiron/verification/three");
await mkdir(output, { recursive: true });
await rm(join(output, "frame.png"), { force: true });
const profile = await mkdtemp(join(tmpdir(), "blackiron-webgl3d-"));
const bundle = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "../tests/browser/three-smoke.ts")],
  target: "browser",
  outdir: output,
  naming: "smoke.js",
});
if (!bundle.success) throw new Error(bundle.logs.join("\n"));
// Loading WebAssembly can outlast Chrome's virtual-time budget. Wait for the
// smoke page's explicit PASS/FAIL signal before reading its pixels and report.
const report = Promise.withResolvers<{ status: string; content: string; html: string; frame: string }>();
const path = "/" + crypto.randomUUID();
const html = `<!doctype html><html><body style="margin:0;background:#10171d;color:white"><canvas></canvas><pre></pre>
<script>
  const observer = new MutationObserver(() => {
    const status = document.body.dataset.status;
    if (!status) return;
    observer.disconnect();
    const content = document.querySelector("pre").textContent;
    const frame = status === "PASS" ? document.querySelector("canvas").toDataURL() : "";
    fetch("${path}", { method: "POST", body: JSON.stringify({status, content, frame, html:document.documentElement.outerHTML}) });
  });
  observer.observe(document.body, { attributes:true, attributeFilter:["data-status"] });
</script><script src="smoke.js"></script></body></html>`;
await writeFile(join(output, "index.html"), html);
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  maxRequestBodySize: 4 * 1024 * 1024,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/") return new Response(html, { headers: { "Content-Type": "text/html" } });
    if (url.pathname === "/smoke.js") return new Response(Bun.file(join(output, "smoke.js")));
    if (url.pathname === path && req.method === "POST") {
      report.resolve(await req.json());
      return new Response("ok");
    }
    return new Response(null, { status: 404 });
  },
});
const proc = Bun.spawn(
  [
    chrome,
    "--headless",
    // Software WebGL where there is no GPU, as on CI; Chrome no longer falls back to it unasked.
    "--enable-unsafe-swiftshader",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    `--user-data-dir=${profile}`,
    "--window-size=1000,1050",
    `http://127.0.0.1:${server.port}/`,
  ],
  { stdout: "ignore", stderr: "ignore" },
);
const timeoutMs = process.env.GITHUB_ACTIONS ? 360000 : 25000;
const timer = setTimeout(
  () => report.reject(new Error(`Chrome WebGL check timed out after ${timeoutMs / 1000} seconds`)),
  timeoutMs,
);
void proc.exited.then((code) => report.reject(new Error("Chrome exited before the WebGL report, code " + code)));
try {
  const page = await report.promise;
  await writeFile(join(output, "result.html"), page.html);
  if (page.status !== "PASS" || !page.content) throw new Error("WebGL3D smoke failed: " + page.content);
  const result = JSON.parse(page.content);
  if (result.status !== "PASS" || result.errors.length) throw new Error("Invalid WebGL report: " + page.content);
  await writeFile(join(output, "frame.png"), Buffer.from(page.frame.split(",")[1], "base64"));
  await writeFile(join(output, "result.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  console.log(`WebGL3D evidence: ${output}`);
} finally {
  clearTimeout(timer);
  proc.kill();
  await proc.exited;
  server.stop(true);
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
