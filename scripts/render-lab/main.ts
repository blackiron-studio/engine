import { WebGL2Renderer } from "../../src/render/webgl2.ts";
import { defaultPost } from "../../src/render/types.ts";
import { bakeAtlas } from "../../src/art/atlas.ts";
import {
  Geometry3D,
  Texture3D,
  Material3D,
  Scene3D,
  Vec3,
  Mesh3D,
  PointLight3D,
  Radiosity3D,
  displaceGeometry,
  buildMeshlets3D,
  requestComputeDevice3D,
  GPUParticles3D,
  GPUPage3D,
  Camera3D,
} from "../../src/three/index.ts";
const el = (id: string) => document.getElementById(id)!;
const checked = (id: string) => (el(id) as HTMLInputElement).checked;
const canvas = el("gl") as HTMLCanvasElement,
  gpu = el("gpu") as HTMLCanvasElement;
const W = canvas.width,
  H = canvas.height,
  TAU = Math.PI * 2;
const renderer = new WebGL2Renderer(canvas, W, H, { scale: 1 });
renderer.resize(W, H, 1);
renderer.uploadAtlas(bakeAtlas());
const scene = new Scene3D(W, H),
  camera = scene.camera3D,
  env = scene.environment;
camera.position.set(0, 2.38, 6.45);
camera.lookAt(0, 1.62, 0);
camera.fov = 38;
Object.assign(env, {
  quality: "high",
  ambient: 0x9ab5d0,
  ambientIntensity: 0.46,
  groundColor: 0x62465d,
  sunColor: 0xffe6ce,
  sunIntensity: 1.55,
  shadowExtent: 4,
  shadowMapSize: 1024,
  fogDensity: 0,
  temporalWeight: 0.45,
  contactOcclusion: 0.85,
});
const w = scene.world3D;
function knot() {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const path = (t: number) =>
    new Vec3(Math.sin(t) + 2 * Math.sin(2 * t), Math.cos(t) - 2 * Math.cos(2 * t), -Math.sin(t * 3)).multiplyScalar(
      0.458,
    );
  for (let i = 0; i <= 480; i++) {
    const t = (i / 480) * TAU,
      a = path(t),
      v = path(t + 0.0001)
        .sub(path(t - 0.0001))
        .normalize();
    const x = v
        .clone()
        .cross(new Vec3(0, 0, 1))
        .normalize(),
      y = v.clone().cross(x);
    for (let j = 0; j <= 96; j++) {
      const s = (j / 96) * TAU,
        b = x
          .clone()
          .multiplyScalar(Math.cos(s))
          .add(y.clone().multiplyScalar(Math.sin(s)));
      const k = p.length / 3;
      n.push(b.x, b.y, b.z);
      uv.push(j / 96, i / 480);
      const o = a.clone().add(b.multiplyScalar(0.296));
      p.push(o.x, o.y, o.z);
      if (i && j) idx.push(k - 98, k - 97, k, k - 98, k, k - 1);
    }
  }
  return new Geometry3D(p, n, idx, uv);
}
const base = knot(),
  height = new Uint8Array(512 * 512 * 4);
for (let y = 0; y < 512; y++)
  for (let x = 0; x < 512; x++) {
    const a = (x / 512) * TAU,
      b = (y / 512) * TAU;
    height[4 * (y * 512 + x)] = 128 + 82 * Math.cos(16 * a + 22 * b) + 28 * Math.sin(b * 76 + 3 * a);
  }
const ridged = displaceGeometry(base, new Texture3D(512, 512, height), 0.029);
const mat = new Material3D({ surfaceStrength: 0.95, thickness: 0.26 });
const artifact = w.add(new Mesh3D(ridged, mat));
artifact.y = 1.74;
// A softly lit cyclorama behind the knot.
const backdrop = new Uint8Array(256 * 256 * 4);
for (let y = 0; y < 256; y++)
  for (let x = 0; x < 256; x++) {
    const glow = Math.exp(-((x - 128) ** 2 + (y - 130) ** 2) * 0.00062);
    backdrop.set([10 + 18 * glow, 17 + 43 * glow, 27 + 58 * glow, 255], 4 * (x + y * 256));
  }
const wall = w.add(
  new Mesh3D(
    Geometry3D.plane(15, 15),
    new Material3D({ map: new Texture3D(256, 256, backdrop, "linear", "clamp"), unlit: true }),
  ),
);
wall.rotation.x = Math.PI / 2;
wall.z = -3.2;
wall.y = 1.5;
wall.castShadow = false;
const floor = w.add(
  new Mesh3D(Geometry3D.plane(50, 50), new Material3D({ color: 0x394857, roughness: 0.27, metallic: 0.5 })),
);
floor.y = -0.14;
const plinth = w.add(
  new Mesh3D(
    Geometry3D.cylinder(1.86, 0.16, 192),
    new Material3D({ color: 0x283a4c, roughness: 0.19, metallic: 0.42 }),
  ),
);
plinth.y = -0.065;
const gold = new Material3D({
  color: 0xffc073,
  roughness: 0.28,
  metallic: 0.76,
  emissive: 0xff993a,
  emissiveIntensity: 0.3,
});
for (const r of [1.71, 1.78]) w.add(new Mesh3D(Geometry3D.ring(r, r - 0.009, 192), gold)).y = 0.019;
const lamp = w.add(new PointLight3D(0xffcca2, 14, 10)).setPosition(-2, 2, 2);
w.add(new PointLight3D(0x51cfff, 23, 10)).setPosition(2.4, 1.6, -1.2);
w.add(new PointLight3D(0xff5836, 12, 10)).setPosition(-1.7, 1, -1.5);
const field = new Radiosity3D(
  [-1, 1].map((side) => ({
    position: new Vec3(side * 2.7, 1.15, 0),
    normal: new Vec3(-side, 0, 0),
    area: 5,
    albedo: side > 0 ? 0x4abaff : 0xff9063,
  })),
  5,
  24,
);
const post = defaultPost();
let t = 0,
  last = 0,
  turn = 0,
  paused = false,
  compute = false;
for (const model of ["standard", "skin", "hair", "fabric"] as const) {
  const b = document.createElement("button");
  b.textContent = model[0].toUpperCase() + model.slice(1);
  b.onclick = () => {
    for (const c of el("choices").children) c.setAttribute("aria-pressed", String(c === b));
    mat.surfaceModel = model;
    mat.color = 0xb04839;
  };
  el("choices").append(b);
  if (model === "fabric") b.click();
}
let runGPU: ((dt: number) => void) | undefined;
async function setupGPU() {
  const device = await requestComputeDevice3D();
  if (!device) throw Error("WebGPU unavailable. Try a current desktop browser with GPU acceleration.");
  const ctx = gpu.getContext("webgpu")!,
    format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format });
  const depth = device.createTexture({ size: [W, H], format: "depth24plus", usage: GPUTextureUsage.RENDER_ATTACHMENT });
  const set = buildMeshlets3D(ridged),
    page = new GPUPage3D(device, set, { format }),
    particles = new GPUParticles3D(device, 16384, { format });
  const view = new Camera3D();
  view.fov = 38;
  page.tint.set(0.96, 0.44, 0.28);
  particles.origin.set(0, -1.5, 0);
  particles.size = 0.009;
  particles.velocity.set(0, 1.9, 0);
  particles.spread = 1.19;
  particles.color.set(0.66, 0.27, 0.11);
  const box = { min: new Vec3(-4, -4, 1.1), max: new Vec3(0, 4, 1.3) };
  el("stats").textContent =
    set.clusters.length + " meshlets · 16,384 particles. Visibility and draw count are computed on the GPU.";
  return (dt: number) => {
    const a = checked("occlude") ? 0 : turn + 0.52 * Math.sin(t * 0.64);
    view.position.set(5.8 * Math.sin(a), 0.34, 5.8 * Math.cos(a));
    view.updateMatrices(W / H);
    const encoder = device.createCommandEncoder();
    page.cull(encoder, view, checked("occlude") ? [box] : []);
    if (checked("sparks")) particles.simulate(encoder, view, dt);
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: ctx.getCurrentTexture().createView(),
          loadOp: "clear",
          storeOp: "store",
          clearValue: [0.035, 0.061, 0.1, 1],
        },
      ],
      depthStencilAttachment: {
        view: depth.createView(),
        depthLoadOp: "clear",
        depthClearValue: 1,
        depthStoreOp: "discard",
      },
    });
    page.draw(pass);
    if (checked("sparks")) particles.draw(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
  };
}
function mode(on: boolean) {
  compute = on;
  canvas.hidden = on;
  gpu.hidden = !on;
  el("controls").hidden = on;
  el("gpuControls").hidden = !on;
  el("title").textContent = on ? "Visibility" : "Light & form";
  el("surface").setAttribute("aria-pressed", String(!on));
  el("compute").setAttribute("aria-pressed", String(on));
}
el("compute").onclick = async () => {
  const button = el("compute") as HTMLButtonElement;
  button.disabled = true;
  try {
    runGPU ??= await setupGPU();
    mode(true);
  } catch (e) {
    el("error").textContent = String(e);
  } finally {
    button.disabled = false;
  }
};
el("surface").onclick = () => mode(false);
el("pause").onclick = () => {
  paused = !paused;
  el("pause").textContent = paused ? "Resume motion" : "Pause motion";
};
for (const c of [canvas, gpu]) {
  c.onpointerdown = (e) => c.setPointerCapture(e.pointerId);
  c.onpointermove = (e) => {
    if (c.hasPointerCapture(e.pointerId)) turn += e.movementX * 0.01;
  };
}
function draw(ms: number) {
  const dt = paused ? 0 : Math.min(0.05, (ms - last) / 1000);
  last = ms;
  t += dt;
  if (compute) {
    runGPU!(dt);
    el("mode").textContent = "WebGPU · Indirect drawing";
  } else {
    const gi = checked("gi");
    mat.roughness = Number((el("rough") as HTMLInputElement).value) / 100;
    el("roughness").textContent = mat.roughness.toFixed(2);
    artifact.geometry = checked("displace") ? ridged : base;
    artifact.rotation.set(0.08, turn + 0.44 * Math.sin(t * 0.7), 0.15 * t);
    lamp.x = -1.85 + 1.05 * Math.sin(t);
    env.screenReflections = checked("ssr") ? 1 : 0;
    env.screenBounce = gi ? 1.15 : 0;
    const frame = scene.collectFrame3D(true);
    env.irradiance = gi ? field.update(frame, 3) : undefined;
    renderer.begin(0x08121e);
    renderer.render3D(frame);
    renderer.end(post);
    const info = renderer.diagnostics.mesh;
    el("mode").textContent = info && "hdr" in info && info.hdr ? "WebGL2 · HDR" : "WebGL2 · Portable";
  }
  el("status").textContent = (base.positions.length / 3).toLocaleString("en-US") + " vertices · 92,160 triangles";
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
