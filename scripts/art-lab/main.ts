import { WebGL2Renderer } from "../../src/render/webgl2.ts";
import { defaultPost } from "../../src/render/types.ts";
import { bakeAtlas } from "../../src/art/atlas.ts";
import {
  Scene3D,
  PointLight3D,
  DriftField3D,
  Vec3,
  mountArtPanel3D,
  type ProfileName3D,
} from "../../src/three/index.ts";
import { hull } from "../../examples/tidekeep/src/ship.ts";
import { Batch, dice, tau } from "../../examples/tidekeep/src/craft.ts";
const el = (id: string) => document.getElementById(id)!;
const canvas = el("gl") as HTMLCanvasElement,
  W = canvas.width,
  H = canvas.height;
const renderer = new WebGL2Renderer(canvas, W, H, { scale: 1 });
renderer.resize(W, H, 1);
renderer.uploadAtlas(bakeAtlas());
const gl = canvas.getContext("webgl2")!;
const scene = new Scene3D(W, H),
  e = scene.environment,
  camera = scene.camera3D,
  w = scene.world3D,
  post = defaultPost();
camera.projection = "orthographic";
camera.orthoHeight = 2.58;
Object.assign(e, {
  quality: "high",
  shadowExtent: 3.3,
  shadowMapSize: 1536,
  shadowBias: 0.0006,
  ambient: 0x9dbacf,
  ambientIntensity: 0.67,
  groundColor: 0x405270,
  sunColor: 0xffe6c6,
  sunIntensity: 3.25,
  fogDensity: 0.042,
  fogColor: 0x547884,
  temporalWeight: 0,
  colorGrade: 0,
});
e.sunDirection.set(-0.42, 0.77, 0.62);
const ship = w.add(hull(2));
ship.rotation.y = 0.96;
ship.outlineGroup = "ship";
const rng = dice(173);
const waves = new Batch();
function point(i: number, j: number) {
  const x = i * 0.135 + 0.021 * Math.sin(j * 21 + i * 37),
    z = j * 0.091 + 0.026 * Math.cos(i * 13 + j * 3);
  return new Vec3(x, 0.015 * Math.cos(x * 7 + z * 13) + 0.008 * Math.sin(x * 11 - z * 21), z);
}
for (let i = -38; i < 38; i++)
  for (let j = -55; j < 55; j++) {
    const a = point(i, j),
      b = point(i + 1, j),
      c = point(i + 1, j + 1),
      d = point(i, j + 1);
    const col = 0x104157 + (rng() < 0.4 ? 0x020807 : 0);
    waves.face(col, a, d, b);
    waves.face(col, b, d, c);
  }
const sea = w.add(waves.build());
sea.material.roughness = 0.32;
sea.material.metallic = 0.23;
sea.material.water = 0.045;
sea.castShadow = false;
sea.outline = false;
const island = new Batch();
for (const [x, z, r] of [
  [-1.6, -0.94, 0.86],
  [2.25, -2, 1.1],
  [2, 1.3, 0.43],
  [-2, 1.45, 0.62],
]) {
  for (let i = 0; i < 55; i++) {
    const a = rng() * tau,
      l = Math.sqrt(rng()),
      s = 0.08 + rng() * 0.16;
    island.crag(
      [0x263542, 0x405561, 0x52595d, 0x202c38][i % 4],
      x + Math.sin(a) * r * l,
      0.26 * (1 - l) - 0.04,
      z + Math.cos(a) * r * l,
      s,
      s * (1 + rng()),
      s,
      rng() * tau,
    );
  }
}
for (let i = 0; i < 15; i++) {
  const x = 1.6 + rng() * 1.34,
    z = -2.4 + rng() * 0.63,
    h = 0.24 + rng() * 0.84;
  island.round(0x413b32, x, 0.26, z, 0.022, h);
  for (let k = 0; k < 4; k++)
    island.round(
      [0x112f33, 0x1b3d3f, 0x204443, 0x335850][k],
      x,
      0.27 + h * (0.25 + 0.185 * k),
      z,
      h * (0.21 - 0.03 * k),
      h * 0.44,
      0.03,
      8,
    );
}
const iron = 0x283237,
  brass = 0xc38743;
function tower() {
  const b = new Batch();
  for (let i = 0; i < 11; i++)
    b.round(i === 3 || i === 4 ? 0x973021 : 0xd9c5a5, 0, 0.24 + i * 0.073, 0, 0.22 - i * 0.009, 0.072, 0.96, 20);
  for (const [y, r] of [
    [0.28, 0.24],
    [0.34, 0.234],
    [0.95, 0.166],
    [1.02, 0.198],
    [1.24, 0.17],
  ])
    b.round(iron, 0, y, 0, r, 0.048, 1, 24);
  b.round(0x782d26, 0, 1.32, 0, 0.19, 0.16, 0.06, 16);
  b.round(brass, 0, 1.42, 0, 0.022, 0.12, 0.25, 12);
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12;
    b.round(iron, Math.sin(a) * 0.139, 1.14, Math.cos(a) * 0.139, 0.009, 0.23);
    b.round(brass, Math.sin(a) * 0.19, 1.075, Math.cos(a) * 0.19, 0.006, 0.12);
    b.beam(
      iron,
      new Vec3(Math.sin(a) * 0.19, 1.13, Math.cos(a) * 0.19),
      new Vec3(Math.sin(a + tau / 12) * 0.19, 1.13, Math.cos(a + tau / 12) * 0.19),
      0.006,
    );
  }
  for (let i = 0; i < 3; i++) b.block(iron, 0, 0.46 + 0.2 * i, 0.191 - i * 0.026, 0.057, 0.086, 0.02);
  w.add(b.build()).setPosition(-1.6, 0, -0.94);
  const lamp = new Batch();
  lamp.round(0xffc054, -1.6, 1.14, -0.94, 0.12, 0.18, 1, 20);
  const glow = w.add(lamp.build());
  glow.material.emissive = 0xff952f;
  glow.material.emissiveIntensity = 5;
  glow.outline = false;
  w.add(new PointLight3D(0xff6a16, 1.15, 1.7)).setPosition(-1.6, 1.12, -0.71);
}
tower();
w.add(island.build());
const foam = new Batch();
for (let i = 0; i < 650; i++) {
  const x = rng() * 6 - 3,
    z = rng() * 6 - 3;
  const near = Math.abs(Math.hypot((x * 0.55 - z * 0.84) * 2.5, (x * 0.84 + z * 0.55) * 1.13) - 1) < 0.27;
  if (!near && rng() < 0.62) continue;
  foam.block(near ? 0x9fc8bf : 0x397384, x, 0.019, z, 0.018 + rng() * 0.11, 0.003, 0.006 + rng() * 0.012, rng() * 0.26);
}
const flecks = w.add(foam.build());
flecks.castShadow = false;
flecks.outline = false;
const drift = w.add(
  new DriftField3D({
    count: 84,
    size: 0.006,
    color: 0xffcf79,
    extent: { x: 4, y: 2, z: 3 },
    velocity: { x: 0.08, y: 0.066, z: 0.02 },
    turbulence: 0.04,
  }),
);
drift.y = 0.9;
let angle = 0,
  tilt = 0.43,
  t = 0,
  last = 0,
  motion = true,
  busy = false,
  original = false,
  marked = false,
  dirty = true;
let choice: ProfileName3D = "illustrated";
const panel = mountArtPanel3D(el("panel"), e, () => {
  dirty = true;
});
const looks = ["neutral", "illustrated", "industrial", "nocturne", "limited"] as const;
function compare(value: boolean) {
  original = value;
  panel.compare(value);
  el("compare").setAttribute("aria-pressed", String(value));
  el("compare").textContent = value ? "Back to edit" : "Original";
  el("panel").inert = value;
}
function choose(name: ProfileName3D) {
  choice = name;
  compare(false);
  for (const b of el("looks").children) b.setAttribute("aria-pressed", String(b.id === name));
  panel.load(name);
}
for (const name of looks) {
  const b = document.createElement("button");
  b.id = name;
  b.textContent = name[0].toUpperCase() + name.slice(1);
  b.onclick = () => choose(name);
  el("looks").append(b);
}
choose(choice);
el("compare").onclick = () => compare(!original);
el("reset").onclick = () => choose(choice);
el("motion").onclick = () => {
  motion = !motion;
  el("motion").textContent = motion ? "Pause" : "Play";
};
el("orbit").onclick = () => {
  angle = 0;
  tilt = 0.43;
  dirty = true;
};
el("focus").onclick = () => {
  marked = !marked;
  el("focus").setAttribute("aria-pressed", String(marked));
  dirty = true;
};
el("save").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(panel.profile, null, 2)], { type: "application/json" }));
  link.download = "blackiron-" + choice + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
canvas.onpointerdown = (ev) => canvas.setPointerCapture(ev.pointerId);
canvas.onpointermove = (ev) => {
  if (!canvas.hasPointerCapture(ev.pointerId)) return;
  angle -= ev.movementX * 0.009;
  tilt = Math.min(1.25, Math.max(0.32, tilt + ev.movementY * 0.006));
  dirty = true;
};
function draw() {
  camera
    .setPosition(5 * Math.sin(angle) * Math.cos(tilt), 0.61 + 5 * Math.sin(tilt), 5 * Math.cos(angle) * Math.cos(tilt))
    .lookAt(0, 0.61, 0);
  ship.y = 0.016 + 0.017 * Math.sin(t * 1.6);
  ship.rotation.z = 0.026 * Math.sin(t);
  ship.outline =
    marked && !original
      ? { color: 0xffab44, thickness: 2, strength: 0.94, highlight: 0.075, occluded: 0.66 }
      : undefined;
  e.windTime = t;
  drift.sample(t);
  renderer.begin(0x597c86);
  renderer.render3D(scene.collectFrame3D());
  renderer.end(post);
}
let start = 0,
  frames = 0;
function tick(now: number) {
  if (!busy && (motion || dirty)) {
    if (motion) t += Math.min(0.06, (now - last) / 1000);
    draw();
    dirty = false;
    frames++;
    if (!start || now - start > 650 || !motion) {
      const fps = start && motion ? Math.round((frames * 1000) / (now - start)) + " fps" : motion ? "Live" : "Paused";
      el("status").textContent =
        renderer.stats3D.triangles.toLocaleString("en-US") +
        " tris  ·  " +
        renderer.stats3D.drawCalls +
        " draws  ·  " +
        fps;
      frames = 0;
      start = now;
    }
  }
  last = now;
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
const next = () => new Promise(requestAnimationFrame);
el("run").onclick = async () => {
  if (busy) return;
  busy = true;
  document.querySelector("main")!.inert = true;
  const state = original;
  try {
    const pixel = new Uint8Array(4);
    const measure = async (base: boolean) => {
      compare(base);
      const results: number[] = [];
      for (let i = -5; i < 24; i++) {
        el("result").textContent =
          "Measuring " + (base ? "original" : "edited") + " · " + (i < 0 ? "warm-up" : i + 1 + " / 24");
        await next();
        const then = performance.now();
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        results.push(performance.now() - then);
      }
      const sorted = results.slice(5).sort((a, b) => a - b);
      return ((sorted[11] + sorted[12]) / 2).toFixed(2) + " ms";
    };
    const a = await measure(true),
      b = await measure(false);
    el("result").textContent =
      "Median of 24 frames with readback · " + W + " × " + H + " · Original " + a + " · Edited " + b;
  } finally {
    compare(state);
    start = 0;
    busy = false;
    document.querySelector("main")!.inert = false;
  }
};
