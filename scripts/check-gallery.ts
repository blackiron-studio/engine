/** Exercise the files in dist, including split imports and prebaked metadata, under a path prefix. */
import { join, resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const engine = resolve(import.meta.dir, "..");
const targets = process.argv.slice(2);
if (!targets.length)
  targets.push(
    ...["demo", "knight", "lumen", "lowline", "breach", "sentry-yard", "bench"].map((name) => "examples/" + name),
    ...["isometric", "blank", "physics", "tactics", "topdown", "platformer"].map((name) => "templates/" + name),
  );
const chrome =
  process.env.CHROME_PATH ??
  (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const probe = `<script>
  window.BLACKIRON_CONFIG.fonts = [];
  window.BLACKIRON_CONFIG.fps = false;
  const errors = [];
  onerror = m => errors.push(String(m));
  onunhandledrejection = e => errors.push(String(e.reason));
  const key = (code,type) => window.dispatchEvent(new KeyboardEvent(type,{code,key:code,bubbles:true}));
  let ticks = 0;
  function wait() {
    const app = window.blackiron;
    if (app?.scene && app.frames > 2) {
      if (ticks === 0) key("Enter","keydown");
      if (ticks === 1) key("Enter","keyup");
      if (app.config.name === "Wisp Hollow") {
        if ([50, 60, 70, 80].includes(ticks)) key("KeyK","keydown");
        if ([51, 61, 71, 81].includes(ticks)) key("KeyK","keyup");
      }
      ticks++;
    }
    if (errors.length || ticks > 90) {
      fetch("/finish",{method:"POST",body:JSON.stringify({
        errors, frames:app?.frames, scene:app?.scene?.name, gl:app?.canvas.getContext("webgl2")?.getError(),
      })});
      return;
    }
    requestAnimationFrame(wait);
  }
  wait();
</script>`;

for (const target of targets) {
  const root = resolve(engine, target),
    dist = join(root, "dist");
  if (!process.env.USE_DIST) {
    const build = Bun.spawn([process.execPath, join(engine, "cli/blackiron.ts"), "build"], {
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    });
    if (await build.exited) throw Error("Build failed for " + target);
  }
  const html = (await Bun.file(join(dist, "index.html")).text()).replace("</body>", probe + "</body>");
  const profile = await mkdtemp(join(tmpdir(), "blackiron-gallery-"));
  const scripts = new Set<string>();
  let baked = false;
  const result = Promise.withResolvers<{ errors: string[]; frames: number; scene: string; gl: number }>();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/finish" && req.method === "POST") {
        result.resolve(await req.json());
        return new Response("ok");
      }
      if (path === "/preview/")
        return new Response(html, {
          headers: {
            "Content-Type": "text/html",
            "Content-Security-Policy": "default-src 'self' blob: data: 'unsafe-inline' 'wasm-unsafe-eval'",
          },
        });
      const file = resolve(dist, path.slice(9));
      if (!path.startsWith("/preview/") || !file.startsWith(dist + "/")) return new Response(null, { status: 404 });
      if (process.env.SKIP_ATLAS && /\/atlas-[a-f0-9]+\.json$/.test(path)) return new Response(null, { status: 404 });
      if (/\/atlas-[a-f0-9]+\.pack$/.test(path)) baked = true;
      if (file.endsWith(".js")) scripts.add(file);
      return new Response(Bun.file(file));
    },
  });
  const proc = Bun.spawn(
    [
      chrome,
      "--headless",
      "--disable-background-networking",
      "--no-default-browser-check",
      "--no-first-run",
      "--mute-audio",
      "--user-data-dir=" + profile,
      "--window-size=1280,807",
      "http://127.0.0.1:" + server.port + "/preview/",
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  const timer = setTimeout(() => result.reject(Error("Timeout in " + target)), 45000);
  try {
    const check = await result.promise;
    let gzip = 0;
    for (const script of scripts) gzip += Bun.gzipSync(await Bun.file(script).bytes()).length;
    console.log(JSON.stringify({ target, check, baked, gzip, scripts: [...scripts].map((s) => s.slice(dist.length)) }));
    const light = ["examples/demo", "examples/lumen", "examples/lowline", "templates/isometric"].includes(target);
    if (
      check.errors.length ||
      !(check.frames >= 90) ||
      check.gl !== 0 ||
      (target === "examples/demo" && check.scene !== "play") ||
      (!process.env.SKIP_ATLAS && !baked) ||
      (light && gzip > 300000)
    )
      throw Error("Export failed for " + target);
  } finally {
    clearTimeout(timer);
    proc.kill();
    await proc.exited;
    server.stop(true);
    await rm(profile, { recursive: true, maxRetries: 4, retryDelay: 200 });
  }
}
