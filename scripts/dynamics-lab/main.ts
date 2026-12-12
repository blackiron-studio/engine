import { WebGL2Renderer } from "../../src/render/webgl2.ts";
import { defaultPost } from "../../src/render/types.ts";
import { bakeAtlas } from "../../src/art/atlas.ts";
import {
  Scene3D,
  Node3D,
  Mesh3D,
  Material3D,
  Geometry3D as G,
  Vec3 as V,
  PointLight3D,
  Transform3D,
  Articulation3D,
  PhysicsLod3D,
  DeformableSurface3D,
  materialResponses3D as profiles,
  fractureGrid3D,
  Fracture3D,
  type RigPart3D,
  type RigJoint3D,
  type SurfaceState3D,
} from "../../src/three/index.ts";
const el = (id: string) => document.getElementById(id)!;
const action = el("action") as HTMLButtonElement,
  secondary = el("secondary") as HTMLButtonElement;
const canvas = el("gl") as HTMLCanvasElement,
  W = canvas.width,
  H = canvas.height;
const fail = (e: unknown) => (el("error").textContent = String(e));
window.addEventListener("error", (e) => fail(e.message));
window.addEventListener("unhandledrejection", (e) => fail(e.reason));
async function start() {
  const renderer = new WebGL2Renderer(canvas, W, H, { scale: 1 }),
    post = defaultPost();
  renderer.resize(W, H, 1);
  renderer.uploadAtlas(bakeAtlas());
  const scene = new Scene3D(W, H),
    root = scene.world3D,
    cam = scene.camera3D;
  await scene.enablePhysics3D();
  const world = scene.dynamics3D;
  Object.assign(scene.environment, {
    quality: "high",
    ambient: 0xb1c6e2,
    ambientIntensity: 0.67,
    groundColor: 0x78615d,
    sunColor: 0xffe6cd,
    sunIntensity: 2.55,
    sunDirection: new V(-0.5, 1, 0.65),
    shadowExtent: 5.5,
    shadowMapSize: 1024,
    shadowTarget: new V(0, 1.8, 0),
    fogDensity: 0,
    contactOcclusion: 0.65,
    temporalWeight: 0,
  });
  const navy = 0x253343,
    steel = 0x75889a,
    copper = 0xff7629,
    white = 0xe6e1d6,
    cyan = 0x55ebff;
  const mats = new Map<number, Material3D>(),
    shapes = new Map<string, G>();
  function mesh(parent: Node3D, g: G, color: number, x: number, y: number, z: number) {
    if (!mats.has(color))
      mats.set(color, new Material3D({ color, roughness: 0.43, metallic: color === steel ? 0.63 : 0.22 }));
    return parent.add(new Mesh3D(g, mats.get(color))).setPosition(x, y, z);
  }
  function box(parent: Node3D, color: number, w: number, h: number, d: number, x = 0, y = 0, z = 0) {
    const key = [w, h, d].join("/");
    if (!shapes.has(key)) shapes.set(key, G.beveledBox(w, h, d, Math.min(0.055, w * 0.14, h * 0.14, d * 0.14)));
    return mesh(parent, shapes.get(key)!, color, x, y, z);
  }
  const ball = G.sphere(1, 24, 16);
  function dot(parent: Node3D, color: number, r: number, x: number, y: number, z: number) {
    return mesh(parent, ball, color, x, y, z).setScale(r);
  }
  const deck = mesh(root, G.plane(36, 32), 0x212d3a, 0, -0.015, 0);
  deck.castShadow = false;
  world.createBody({
    type: "fixed",
    position: { x: 0, y: -0.25, z: 0 },
    shape: { kind: "box", halfExtents: [16, 0.25, 16] },
  });
  for (let x = -8; x <= 8; x++)
    for (let z = -5; z <= 3; z++) box(root, (x + z) % 2 ? 0x394857 : 0x354352, 0.993, 0.08, 0.993, x, -0.044, z);
  for (let i = 0; i < 2; i++)
    mesh(root, G.ring(3.19 + i * 0.09, 3.16 + i * 0.09, 128), i ? steel : copper, 0, 0.001, 0).castShadow = false;
  for (let i = 0; i < 64; i++) {
    const t = (2 * Math.PI * i) / 64;
    box(
      root,
      i % 4 ? steel : copper,
      0.033,
      0.01,
      i % 4 ? 0.09 : 0.21,
      3.43 * Math.sin(t),
      0,
      3.43 * Math.cos(t),
    ).rotation.y = t;
  }
  for (let i = -8; i <= 8; i++) {
    box(root, 0x24303c, 1.48, 10, 0.3, i * 1.5, 3, -4.75);
    box(root, 0x15222e, 1.34, 4.7, 0.1, i * 1.5, 3.4, -4.55);
    box(root, 0x445667, 0.12, 7, 0.28, i * 1.5 - 0.73, 3, -4.47);
    box(root, i % 3 === 0 ? copper : steel, 1.41, 0.054, 0.14, i * 1.5, 0.9, -4.5).glow = 0.55;
    for (let j = 0; j < 4; j++) box(root, 0x0e1925, 0.94, 0.068, 0.12, i * 1.5, 1.31 + j * 0.13, -4.5);
  }
  for (const s of [-1, 1]) {
    const x = s * 3.94;
    box(root, navy, 0.56, 6, 0.86, x, 2.95, -1.7);
    box(root, steel, 0.48, 0.84, 1, x, 0.46, -1.7);
    box(root, 0x111921, 0.36, 3.32, 0.16, x, 2.68, -1.23);
    box(root, 0x93d9fa, 0.078, 3, 0.18, x, 2.68, -1.21).glow = 1.4;
    for (const y of [0.23, 0.38, 0.53, 0.68]) box(root, copper, 0.49, 0.05, 1.01, x, y, -1.7);
    root.add(new PointLight3D(0x74cfff, 6, 6)).setPosition(x, 2, -1);
  }
  root.add(new PointLight3D(0xff954d, 12, 6)).setPosition(-2.8, 2.5, 1.5);
  const group = root.add(new Node3D());
  let cleanup = () => {},
    status = () => "",
    paused = false,
    last = 0,
    elapsed = 0,
    mode = "rig";
  let click = (p: V) => {},
    planeZ = 0,
    dirty = true;
  function rig() {
    cam.position.set(1.7, 2.8, 7.6);
    cam.lookAt(0, 1.73, 0);
    cam.fov = 33;
    const parts: RigPart3D[] = [],
      joints: RigJoint3D[] = [];
    function link(id: string, x: number, y: number, w: number, h: number, d: number, color: number) {
      const node = group.add(new Transform3D()).setPosition(x, y, 0);
      parts.push({ id, node, shape: { kind: "box", halfExtents: [w / 2, h / 2, d / 2] }, density: 2, friction: 0.77 });
      box(node, color, w, h, d);
      return node;
    }
    function joint(a: string, b: string, x: number, y: number, u: number, v: number, hinge = false) {
      const anchors = { a, b, anchorA: new V(x, y, 0), anchorB: new V(u, v, 0) };
      joints.push(
        hinge
          ? { ...anchors, kind: "hinge", axis: new V(1, 0, 0), limits: [-1.6, 0.18] }
          : { ...anchors, kind: "ball" },
      );
    }
    const chest = link("chest", 0, 2.24, 0.91, 0.72, 0.48, white),
      head = link("head", 0, 3, 0.68, 0.59, 0.56, white);
    box(chest, navy, 0.65, 0.39, 0.09, 0, 0, 0.24);
    box(chest, copper, 0.5, 0.28, 0.09, 0, 0, 0.29);
    for (let i = -1; i <= 1; i++) box(chest, 0x703113, 0.06, 0.18, 0.025, i * 0.12, 0, 0.345);
    box(head, navy, 0.64, 0.31, 0.16, 0, 0, 0.234);
    box(head, 0x101b23, 0.55, 0.215, 0.08, 0, 0, 0.308);
    box(head, copper, 0.24, 0.055, 0.32, 0, 0.296, -0.02);
    const waist = link("waist", 0, 1.64, 0.72, 0.38, 0.44, navy);
    box(waist, steel, 0.48, 0.2, 0.17, 0, 0.205, 0);
    dot(chest, navy, 0.18, 0, 0.425, 0);
    joint("chest", "head", 0, 0.43, 0, -0.33);
    joint("chest", "waist", 0, -0.41, 0, 0.19);
    for (const s of [-1, 1]) {
      dot(head, cyan, 0.054, s * 0.135, 0.012, 0.35).glow = 1.7;
      dot(head, steel, 0.109, s * 0.333, 0, 0);
      const upper = link("arm" + s, s * 0.73, 2.221, 0.342, 0.567, 0.4, copper),
        lower = link("hand" + s, s * 0.73, 1.526, 0.36, 0.62, 0.41, white);
      dot(upper, navy, 0.186, 0, 0.29, 0);
      dot(lower, steel, 0.153, 0, 0.351, 0);
      box(lower, navy, 0.33, 0.23, 0.35, 0, -0.32, 0);
      const leg = link("leg" + s, s * 0.235, 1.089, 0.36, 0.6, 0.411, white),
        shin = link("foot" + s, s * 0.235, 0.366, 0.36, 0.63, 0.39, steel);
      dot(leg, navy, 0.18, 0, 0.32, 0);
      dot(shin, navy, 0.17, 0, 0.35, 0);
      box(shin, copper, 0.275, 0.32, 0.12, 0, 0.05, 0.195);
      box(shin, navy, 0.39, 0.22, 0.61, 0, -0.25, 0.085);
      joint("chest", "arm" + s, s * 0.619, 0.225, -s * 0.111, 0.244);
      joint("arm" + s, "hand" + s, 0, -0.348, 0, 0.347, true);
      joint("waist", "leg" + s, s * 0.235, -0.206, 0, 0.345);
      joint("leg" + s, "foot" + s, 0, -0.36, 0, 0.363, true);
    }
    const model = new Articulation3D(world, parts, joints, 0),
      lod = new PhysicsLod3D(world, model.bodies, 20);
    let live = false,
      t = 0;
    const unbind = scene.bindRig3D(model, (dt) => {
      t += dt;
      const a = 0.175 * Math.sin(t * 1.65);
      head.quaternion = [0, Math.sin(a), 0, Math.cos(a)];
    });
    const toggle = () => {
      if (!lod.active) return;
      live = !live;
      model.blendTo(live ? 1 : 0, live ? 0.17 : 0.86);
      action.textContent = live ? "Return to animation" : "Release rig";
      if (live) {
        scene.updateTree(1 / 60);
        model.body("chest").applyImpulse({ x: 0.68, y: 0.23, z: 0.58 }, true);
      }
    };
    action.textContent = "Release rig";
    action.onclick = toggle;
    secondary.hidden = false;
    secondary.textContent = "Suspend physics";
    secondary.onclick = () => {
      lod.update(lod.active ? 25 : 0);
      action.disabled = !lod.active;
      secondary.textContent = lod.active ? "Suspend physics" : "Resume physics";
    };
    click = () => {
      if (!live) toggle();
      else if (lod.active) model.body("chest").applyImpulse({ x: -0.55, y: 1.75, z: 0 }, true);
    };
    status = () =>
      lod.active ? "10 joints · " + Math.round(model.physicsWeight * 100) + "% physics" : "Physics suspended";
    cleanup = () => {
      unbind();
      lod.dispose();
      model.dispose();
    };
    el("hint").textContent =
      "Release the 11-part robot, then click the view to give it a lift. Return to animation to blend back into the idle pose.";
  }
  let saved: SurfaceState3D | undefined;
  function panel() {
    cam.position.set(2.4, 2.95, 7);
    cam.lookAt(0, 1.98, 0);
    cam.fov = 32;
    const sheet = mesh(group, G.plane(5.6, 3), 0x88afc8, 0, 2, 0);
    sheet.rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      box(group, navy, 5.92, 0.17, 0.23, 0, 2 + s * 1.56, 0);
      box(group, steel, 0.18, 3.21, 0.25, s * 2.88, 2, 0);
      box(group, copper, 0.275, 0.5, 0.33, s * 2.89, 2, 0);
      box(group, navy, 0.36, 0.53, 0.63, s * 2.69, 0.251, 0);
      for (let j = -5; j <= 5; j++) dot(group, steel, 0.055, j * 0.54, 2 + s * 1.56, 0.116);
    }
    const surface = new DeformableSurface3D(sheet, profiles.metal, { subdivisions: 6, maxMarks: 12 });
    let i = 0;
    const dent = (x: number, z: number) => {
      surface.stamp(new V(x, 0, z), new V(0, 1, 0), 0.61, 8, ++i * 0.91);
      dirty = true;
    };
    click = (p) => {
      if (Math.abs(p.x) < 2.78 && Math.abs(p.y - 2) < 1.49) dent(p.x, 2 - p.y);
    };
    dent(-0.82, 0.33);
    dent(0.62, -0.28);
    action.textContent = "Save surface";
    action.onclick = () => {
      saved = surface.snapshot();
      secondary.disabled = false;
      action.textContent = "Saved · update";
    };
    secondary.hidden = false;
    secondary.disabled = !saved;
    secondary.textContent = "Restore";
    secondary.onclick = () => {
      if (saved) {
        surface.restore(saved);
        dirty = true;
      }
    };
    status = () => surface.markCount + " marks · 8,192 triangles";
    cleanup = () => {
      surface.dispose();
      sheet.geometry.dispose();
    };
    el("hint").textContent =
      "Click the metal sheet to dent it. Save a snapshot, add more dents and restore the earlier shape. The snapshot lasts while this page is open.";
  }
  function wall() {
    cam.position.set(2.1, 3.15, 8.35);
    cam.lookAt(0, 1.55, 0);
    cam.fov = 30;
    const layout = fractureGrid3D(new V(), new V(6, 3.6, 0.38), 10, 8, 0.014);
    for (const [i, p] of layout.pieces.entries()) {
      group.add(p.node);
      const color = [0xb09e89, 0xb7a58e, 0x998e81, 0xae9e90, 0x988b7e][(i * 17) % 5];
      box(p.node, color, 0.586, 0.436, 0.38);
      if (i >= 30 && i < 40) box(p.node, copper, 0.57, 0.07, 0.022, 0, 0, 0.19);
    }
    const structure = new Fracture3D(world, layout, profiles.stone);
    click = (p) => structure.apply(p, 1.27, 18, new V(0.36, 1.8, 5.5));
    action.textContent = "Remove supports";
    action.onclick = () => {
      for (const p of layout.pieces) if (p.support) structure.apply(p.node.position, 0.25, 7, new V(0, 0, 0.65));
    };
    status = () => structure.released + " / 80 blocks released";
    cleanup = () => structure.dispose();
    el("hint").textContent =
      "Click a block to loosen its neighbours. Remove the bottom supports to release every disconnected section.";
  }
  const experiments = { rig, panel, wall };
  function choose(id: keyof typeof experiments) {
    cleanup();
    group.clear();
    mode = id;
    paused = false;
    dirty = true;
    action.disabled = false;
    secondary.hidden = true;
    secondary.disabled = false;
    el("pause").textContent = "Pause";
    el("tools").style.display = mode === "panel" ? "none" : "flex";
    for (const key of Object.keys(experiments)) el(key).setAttribute("aria-pressed", String(key === mode));
    el("label").textContent = {
      rig: "01 / Articulation",
      panel: "02 / Cold-formed metal",
      wall: "03 / Stone assembly",
    }[id];
    experiments[id]();
  }
  for (const id of Object.keys(experiments) as (keyof typeof experiments)[]) el(id).onclick = () => choose(id);
  el("reset").onclick = () => choose(mode as keyof typeof experiments);
  el("pause").onclick = () => {
    paused = !paused;
    el("pause").textContent = paused ? "Resume" : "Pause";
  };
  el("step").onclick = () => {
    paused = true;
    el("pause").textContent = "Resume";
    scene.updateTree(1 / 60);
    dirty = true;
  };
  canvas.onpointerdown = (e) => {
    const r = canvas.getBoundingClientRect(),
      ray = cam.screenRay(((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height, W, H);
    click(ray.at((planeZ - ray.origin.z) / ray.direction.z));
    dirty = true;
  };
  choose("rig");
  function draw(ms: number) {
    const dt = Math.min(0.075, (ms - last) / 1000);
    last = ms;
    if (!paused && mode !== "panel") {
      elapsed += dt;
      while (elapsed >= 1 / 60) {
        scene.updateTree(1 / 60);
        elapsed -= 1 / 60;
      }
      dirty = true;
    }
    if (dirty) {
      renderer.begin(0x121e2a);
      renderer.render3D(scene.collectFrame3D(true));
      renderer.end(post);
      dirty = false;
    }
    el("stats").textContent = status();
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
start().catch(fail);
