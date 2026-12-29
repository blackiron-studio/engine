/** Exercise the files in dist, including split imports and prebaked metadata, under a path prefix. */
import { join, resolve } from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

const engine = resolve(import.meta.dir, "..");
const targets = process.argv.slice(2);
const profile3D = targets[0] === "--profile";
if (profile3D) {
  targets.shift();
  if (!targets.length) targets.push("examples/lumen", "examples/breach");
}
const frames = profile3D ? Number(process.env.PROFILE_FRAMES ?? 300) : 0;
const width = profile3D ? Number(process.env.PROFILE_WIDTH ?? 1280) : 1280;
const quality = process.env.PROFILE_QUALITY ?? "cinematic";
if (
  profile3D &&
  (!Number.isInteger(frames) ||
    frames < 60 ||
    frames > 3600 ||
    ![1280, 1920, 2560].includes(width) ||
    !["portable", "high", "cinematic", "ultra"].includes(quality))
)
  throw Error("Invalid 3D profile options");
const query = profile3D ? (quality === "ultra" ? "?quality=cinematic&detail=ultra" : "?quality=" + quality) : "";
if (!targets.length)
  targets.push(
    ...["demo", "knight", "lumen", "lowline", "breach", "tidekeep", "sentry-yard", "bench"].map((name) => "examples/" + name),
    ...["isometric", "blank", "physics", "tactics", "topdown", "platformer"].map((name) => "templates/" + name),
  );
// Keep the full-resolution playthrough on software-rendered CI workers.
const shard = process.env.GALLERY_SHARD;
if (shard && !profile3D) {
  const [index, count] = shard.split("/").map(Number);
  if (!/^\d+\/\d+$/.test(shard) || index < 1 || index > count || count > targets.length)
    throw Error("Invalid GALLERY_SHARD, expected index/count");
  const selected = targets.filter((_, i) => i % count === index - 1);
  targets.splice(0, targets.length, ...selected);
  console.log("Gallery shard", shard, targets);
}
const chrome =
  process.env.CHROME_PATH ??
  (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const probe = `<script>
  window.BLACKIRON_CONFIG.fonts = [];
  window.BLACKIRON_CONFIG.fps = false;
  const sampleCount=${frames};
  if(sampleCount){
    const c=window.BLACKIRON_CONFIG;
    c.render={...c.render,scale:${width}/1280};
    c.seed=7;
  }
  const intervals=[],cpu=[],calls=[];
  let previous=0,drops=0;
  const p95=a=>a.length?a.sort((x,y)=>x-y)[Math.ceil(.95*a.length)-1]:null;
  const errors = [];
  onerror = m => errors.push(String(m));
  onunhandledrejection = e => errors.push(String(e.reason));
  const key = (code,type) => window.dispatchEvent(new KeyboardEvent(type,{code,key:code,bubbles:true}));
  let ticks = 0;
  function wait(now) {
    const app = window.blackiron;
    if (app?.scene && app.frames > 2) {
      if (ticks === 0) key("Enter","keydown");
      if (ticks === 1) key("Enter","keyup");
      if (app.config.name === "Tidekeep") {
        if (ticks === 4) document.querySelector('[data-action="guard"]')?.click();
        if (ticks === 18 && !(app.scene.state.time > 0 && app.scene.state.used === 9))
          errors.push("Warden training did not start");
      }
      if (app.config.name === "Wisp Hollow") {
        if ([50, 60, 70, 80].includes(ticks)) key("KeyK","keydown");
        if ([51, 61, 71, 81].includes(ticks)) key("KeyK","keyup");
      }
      if(sampleCount){
        if(ticks===0)app.renderer.profiling=true;
        if(ticks>=40){
          const d=app.renderer.diagnostics;
          intervals.push(now-previous);cpu.push(d.stats.frameMs);calls.push(d.stats.drawCalls);
          drops=Math.max(drops,d.dropped);
        }
        previous=now;
      }
      ticks++;
    }
    if (errors.length || ticks >= (sampleCount?40+sampleCount:91)) {
      fetch("/finish",{method:"POST",body:JSON.stringify({
        profile:sampleCount&&app?{samples:intervals.length,intervalP95Ms:p95(intervals),renderCpuP95Ms:p95(cpu),drawCallsP95:p95(calls),drops,diagnostics:app.renderer.diagnostics}:undefined,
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
  const result = Promise.withResolvers<{
    errors: string[];
    frames: number;
    scene: string;
    gl: number;
    profile?: { samples: number; drops: number; diagnostics: { stats: { targetWidth: number } } };
  }>();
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
      // Software WebGL where there is no GPU, as on CI; Chrome no longer falls back to it unasked.
      "--enable-unsafe-swiftshader",
      "--disable-background-networking",
      "--no-default-browser-check",
      "--no-first-run",
      "--mute-audio",
      "--user-data-dir=" + profile,
      "--window-size=1280,807",
      "http://127.0.0.1:" + server.port + "/preview/" + query,
    ],
    { stdout: "ignore", stderr: "ignore" },
  );
  // Tidekeep and Lumen can exceed 15 minutes on a two-core software rasterizer.
  // Keep the full resolution, simulation checks and frame count on CI.
  const ciTimeout = target === "examples/tidekeep" || target === "examples/lumen" ? 1_800_000 : 900_000;
  const timeoutMs = (process.env.GITHUB_ACTIONS ? ciTimeout : 45_000) + frames * 125;
  const timer = setTimeout(() => result.reject(Error("Timeout in " + target)), timeoutMs);
  try {
    const check = await result.promise;
    let gzip = 0;
    for (const script of scripts) gzip += Bun.gzipSync(await Bun.file(script).bytes()).length;
    console.log(JSON.stringify({ target, check, baked, gzip, scripts: [...scripts].map((s) => s.slice(dist.length)) }));
    const light = ["examples/demo", "examples/lumen", "examples/lowline", "templates/isometric"].includes(target);
    if (
      (profile3D &&
        (check.profile?.samples !== frames ||
          check.profile.drops ||
          check.profile.diagnostics.stats.targetWidth !== width)) ||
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
    // Chrome may remove its own temporary files during shutdown on Linux.
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
  }
}
