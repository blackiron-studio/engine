import { contentSmoke } from "./content-smoke.ts";
import { paletteSmoke } from "./palette-smoke.ts";
import { graphicsSmoke } from "./graphics-smoke.ts";
import { sheetsSmoke } from "./sheets-smoke.ts";
import { bakeAtlas } from "../../src/art/atlas.ts";
import { WebGL2Renderer } from "../../src/render/webgl2.ts";
import { defaultPost } from "../../src/render/types.ts";
import {
  Scene3D,
  createColorLut3D,
  Skin3D,
  Node3D,
  mat4Identity,
  Geometry3D,
  Material3D,
  Mesh3D,
  PointLight3D,
  Effects3D,
} from "../../src/three/index.ts";
const errors: string[] = [];
window.onerror = (event) => {
  errors.push(String(event));
  document.body.dataset.status = "FAIL";
  document.querySelector("pre")!.textContent = JSON.stringify(errors);
};
async function run(): Promise<void> {
  try {
    const graphics = await graphicsSmoke();
    const sheets = await sheetsSmoke();
    const canvas = document.querySelector("canvas")!;
    const renderer = new WebGL2Renderer(canvas, 800, 600, { scale: 1 });
    renderer.resize(800, 600, 1);
    renderer.uploadAtlas(bakeAtlas());
    const gl = (renderer as any).gl as WebGL2RenderingContext;
    const palette = paletteSmoke(renderer, gl);
    const content = contentSmoke(renderer, gl);
    const scene = new Scene3D(800, 600);
    scene.camera3D.position.set(0, 0, 8);
    scene.camera3D.lookAt(0, 0, 0);
    scene.environment.shadows = false;
    scene.environment.fogDensity = 0;
    const cube = Geometry3D.box();
    const red = scene.world3D.add(new Mesh3D(cube, new Material3D({ color: 0xff0000, unlit: true }))).setScale(2);
    red.z = 1;
    const blue = scene.world3D.add(new Mesh3D(cube, new Material3D({ color: 0x0000ff, unlit: true }))).setScale(2);
    blue.z = -2;
    const post = defaultPost();
    function draw() {
      renderer.begin(0x13202e);
      renderer.render3D(scene.collectFrame3D());
      renderer.setPass("overlay");
      renderer.rect(20, 20, 100, 20, 0x00ff00);
      renderer.end(post);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) errors.push("GL " + error);
    }
    function pixel(x: number, y: number) {
      const p = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return Array.from(p);
    }
    draw();
    const first = pixel(400, 300),
      hud = pixel(40, 570);
    if (first[0] <= first[2]) errors.push("Depth ordering first " + first);
    if (hud[1] < 200 || hud[0] > 40) errors.push("HUD corrupted " + hud);
    red.z = -5;
    draw();
    const second = pixel(400, 300);
    if (second[2] <= second[0]) errors.push("Depth ordering second " + second);
    scene.world3D.clear();
    scene.camera3D.position.set(8, 7, 10);
    scene.camera3D.lookAt(0, 0.5, 0);
    scene.environment.shadows = true;
    scene.environment.fogDensity = 0.008;
    const ground = scene.world3D.add(
      new Mesh3D(Geometry3D.plane(18, 18), new Material3D({ color: 0x718a81, roughness: 0.9 })),
    );
    ground.castShadow = false;
    const mat = new Material3D({
      color: 0x398d9e,
      metallic: 0.4,
      roughness: 0.3,
    });
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++)
        scene.world3D
          .add(new Mesh3D(cube, mat))
          .setPosition(x * 2, 0.8, z * 2)
          .setScale(0.85, 1.6, 0.85);
    scene.world3D
      .add(new Mesh3D(Geometry3D.sphere(), new Material3D({ color: 0xffb856, metallic: 0.75, roughness: 0.15 })))
      .setPosition(0, 3, 0)
      .setScale(3);
    scene.world3D.add(new PointLight3D(0x35dcff, 35, 10)).setPosition(-4, 3, 2);
    scene.world3D.add(new Mesh3D(cube, mat)).setPosition(1000, 0, 0);
    post.bloom = 0.2;
    post.vignette = 0.22;
    draw();
    if (renderer.stats3D.culled !== 1) errors.push("Culling failed " + renderer.stats3D.culled);
    if (renderer.stats3D.drawCalls !== 3) errors.push("Instancing failed " + renderer.stats3D.drawCalls);
    if (renderer.stats3D.shadowDrawCalls < 1) errors.push("No shadow draws");
    const withShadows = new Uint8Array(800 * 600 * 4);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, withShadows);
    // A cached courtyard plus the dynamic sphere must match a full depth pass.
    const scenery = scene.world3D.findAll(Mesh3D).filter((m) => m.geometry === cube);
    const setCache = (enabled: boolean) => {
      for (const mesh of scenery) mesh.staticShadow = enabled;
    };
    const compareDepth = (reference: Uint8Array, label: string) => {
      const actual = new Uint8Array(reference.length);
      gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, actual);
      if (actual.some((v, i) => Math.abs(v - reference[i]) > 1)) errors.push(label);
    };
    setCache(true);
    draw();
    draw();
    if (renderer.stats3D.shadowDrawCalls !== 1) errors.push("Static casters resubmitted");
    compareDepth(withShadows, "Cached depth changed scene pixels");
    scenery[0].position.x += 1.25;
    draw();
    if (renderer.stats3D.shadowDrawCalls < 2) errors.push("Caster motion did not invalidate cache");
    const moved = new Uint8Array(withShadows.length);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, moved);
    setCache(false);
    draw();
    compareDepth(moved, "Rebuilt static depth differs from full pass");
    scenery[0].position.x -= 1.25;
    scene.environment.shadows = false;
    draw();
    const withoutShadows = new Uint8Array(withShadows.length);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, withoutShadows);
    let shadowPixels = 0;
    for (let i = 0; i < withShadows.length; i += 4)
      if (
        withoutShadows[i] +
          withoutShadows[i + 1] +
          withoutShadows[i + 2] -
          withShadows[i] -
          withShadows[i + 1] -
          withShadows[i + 2] >
        25
      )
        shadowPixels++;
    if (shadowPixels < 100) errors.push("Shadow map did not darken scene pixels " + shadowPixels);
    scene.environment.shadows = true;
    draw();
    // Effect sprites: 240 of mixed cells, opacities and glows draw as one blended batch, and each
    // keeps its own colour, opacity, glow and cell.
    scene.world3D.clear();
    scene.environment.shadows = false;
    scene.environment.fogDensity = 0;
    scene.camera3D.position.set(0, 0, 6);
    scene.camera3D.lookAt(0, 0, 0);
    post.bloom = 0;
    post.vignette = 0;
    const fx = scene.world3D.add(new Effects3D({ capacity: 256, decals: 8, seed: 3 }));
    const textures = ["smoke", "fire", "glow", "star", "ring", "dot"];
    for (let i = 0; i < 240; i++) {
      const a = i * 2.4,
        r = 1.6 + (i % 7) * 0.12;
      fx.spawn({
        texture: textures[i % textures.length],
        kind: i % 11 === 0 ? "streak" : "billboard",
        position: { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.8, z: (i % 5) * 0.1 - 2 },
        velocity: i % 11 === 0 ? { x: 0, y: 8, z: 0 } : undefined,
        lifetime: 10,
        size: 0.3,
        colors: [0xffaa44 + i],
        opacity: 0.3 + (i % 4) * 0.2,
        glow: i % 3,
      });
    }
    fx.decal({
      texture: "scorch",
      position: { x: 2.4, y: -1.8, z: -2 },
      normal: { x: 0, y: 0, z: 1 },
      lifetime: 10,
      size: 0.5,
      colors: [0x101010],
    });
    const probe = fx.spawn({
      texture: "glow",
      position: { x: 0, y: 0, z: 0 },
      lifetime: 10,
      size: 1.2,
      colors: [0x804020],
    });
    fx.update(0.016);
    draw();
    const effectCalls = renderer.stats3D.drawCalls,
      effectMeshes = renderer.stats3D.meshes;
    if (effectCalls !== 1) errors.push("Effect sprites did not batch: " + effectCalls + " calls for " + effectMeshes);
    const solid = pixel(400, 300);
    probe.opacity = 0.4;
    fx.update(0.016);
    draw();
    const faded = pixel(400, 300);
    const probeMesh = (fx.children as Mesh3D[]).find((m) => m.visible && m.tint === 0x804020)!;
    probe.opacity = 1;
    fx.update(0.016);
    probeMesh.glow = 3;
    draw();
    const glowing = pixel(400, 300);
    probeMesh.glow = 0;
    probeMesh.uvRect.splice(0, 4, 0, 0, 0.004, 0.004);
    draw();
    const emptyCell = pixel(400, 300);
    // The probe is a dim orange (0x804020) over the dark clear colour.
    if (!(solid[0] > 100 && solid[0] > solid[1] * 1.6 && solid[1] > solid[2]))
      errors.push("Effect sprite colour " + solid);
    if (!(faded[0] < solid[0] - 30 && faded[0] > 30)) errors.push("Per-sprite opacity " + faded + " vs " + solid);
    if (!(glowing[0] > solid[0] + 40 && glowing[1] > solid[1] + 20))
      errors.push("Per-sprite glow " + glowing + " vs " + solid);
    if (!(emptyCell[0] < 40)) errors.push("Per-sprite texture window " + emptyCell);
    const finalStats = { ...renderer.stats3D };
    scene.world3D.clear();
    const actor = scene.world3D.add(new Mesh3D(Geometry3D.box(), new Material3D({ unlit: true, color: 0xff5522 })));
    const joint = scene.world3D.add(new Node3D());
    joint.position.set(0.35, 0.25, 0);
    const attributes = new Float32Array((actor.geometry.positions.length / 3) * 4);
    const secondJoint = scene.world3D.add(new Node3D());
    secondJoint.position.copy(joint.position);
    const skin = new Skin3D(
      actor,
      [joint, secondJoint],
      [mat4Identity(), mat4Identity()],
      attributes.map((_, i) => +(i % 4 === 1)),
      attributes.map((_, i) => (i % 4 < 2 ? 0.5 : 0)),
    );
    skin.update(false);
    draw();
    const cpuPixels = new Uint8Array(800 * 600 * 4);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, cpuPixels);
    skin.update(true);
    draw();
    compareDepth(cpuPixels, "WebGL GPU and CPU skinning differ");
    // Change the second row, then skip the draw between two independent edits.
    secondJoint.y -= 0.5;
    skin.update(true);
    draw();
    const partial = new Uint8Array(cpuPixels.length);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, partial);
    joint.x -= 0.5;
    skin.update(true);
    secondJoint.y += 0.5;
    skin.update(true);
    draw();
    const resumed = new Uint8Array(cpuPixels.length);
    gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, resumed);
    skin.update(false);
    draw();
    compareDepth(resumed, "Missed a palette edit across skipped draws");
    joint.x += 0.5;
    secondJoint.y -= 0.5;
    skin.update(false);
    draw();
    compareDepth(partial, "Second-row update did not match CPU skinning");
    secondJoint.y += 0.5;
    skin.update(true);
    // Exercise many independent poses with non-rigid weights and a shared source mesh.
    const rigs: Skin3D[] = [];
    const shell = Geometry3D.sphere(0.23, 24, 16),
      weights = new Float32Array((shell.positions.length / 3) * 4);
    const indices = weights.slice();
    for (let i = 0; i < weights.length; i += 4) {
      weights[i] = 0.5 - shell.positions[(i / 4) * 3 + 1] * 2;
      weights[i + 1] = 1 - weights[i];
      indices[i + 1] = 1;
    }
    for (let i = 0; i < 64; i++) {
      const n = scene.world3D.add(new Mesh3D(shell, new Material3D({ color: 0xb8cdde })));
      n.setPosition(((i % 8) - 3.5) * 0.57, ((i >> 3) - 3.5) * 0.55, 0);
      const hip = n.add(new Node3D()),
        shoulder = n.add(new Node3D());
      rigs.push(new Skin3D(n, [hip, shoulder], [mat4Identity(), mat4Identity()], indices, weights));
    }
    scene.environment.quality = "cinematic";
    scene.environment.shadows = true;
    for (let i = 0; i < 128; i++)
      scene.world3D.add(new PointLight3D(0x88ccff, 0.8, 2)).setPosition(((i % 16) - 8) * 0.2, ((i % 8) - 4) * 0.35, 0);
    for (let t = 0; t < 6; t++) {
      rigs.forEach((rig, i) => {
        rig.joints[1].rotation.z = 0.31 * Math.sin(t + i);
        rig.update(true);
      });
      draw();
    }
    const revision = rigs[0].mesh.geometry.skin!.revision;
    rigs[0].update(true);
    if (rigs[0].mesh.geometry.skin!.revision !== revision) errors.push("Stationary skin uploaded again");
    const crowd = { ...renderer.stats3D };
    if (crowd.meshes < 65) errors.push("Missing GPU skinning instances");
    scene.environment.resolutionScale = 0.72;
    draw();
    scene.environment.resolutionScale = 1;
    draw();
    if (gl.getError() !== gl.NO_ERROR) errors.push("Advanced renderer error");
    scene.environment.quality = "portable";
    draw();
    if (gl.getError() !== gl.NO_ERROR) errors.push("Portable renderer restoration error");
    for (const rig of rigs) rig.dispose();
    skin.dispose();
    scene.world3D.clear();
    scene.camera3D.setPosition(0, 1.8, 5).lookAt(0, 0.6, 0);
    Object.assign(scene.environment, {quality: "high", temporalWeight: 0, shadows: false, screenReflections: 0});
    const sample = new Material3D({color: 0xd68368, roughness: 0.38, surfaceStrength: 1});
    scene.world3D.add(new Mesh3D(Geometry3D.sphere(0.9, 48, 32), sample)).y = 0.9;
    scene.world3D.add(new Mesh3D(Geometry3D.plane(8, 8), new Material3D({roughness: 0.18})));
    const capture = () => {
      draw();
      const p = new Uint8Array(800 * 600 * 4);
      gl.readPixels(0, 0, 800, 600, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p;
    };
    const reference = capture();
    const changes = () => capture().reduce((n, v, i) => n + Number(Math.abs(v - reference[i]) > 1), 0);
    const responses = [];
    for (const model of ["skin", "hair", "fabric"] as const) {
      sample.surfaceModel = model;
      responses.push(changes());
    }
    sample.surfaceModel = "standard";
    scene.environment.screenBounce = 1.2;
    const indirect = changes();
    scene.environment.screenBounce = 0;
    scene.environment.screenReflections = 1;
    const reflected = changes();
    if (responses.some(count => count < 100)) errors.push("Missing material response " + responses);
    const info = renderer.diagnostics.mesh;
    if (info && "hdr" in info && info.hdr && (indirect < 100 || reflected < 100))
      errors.push("Missing indirect or reflection response " + [indirect, reflected]);
    let taaRevealError: number | undefined;
    // A distant moving object and the ground can share the same quantized history depth.
    // The first exposed frame should already match the unobstructed background.
    if (info && "hdr" in info && info.hdr) {
      scene.world3D.clear();
      scene.camera3D.setPosition(0, 0, 43).lookAt(0, 0, 0);
      Object.assign(scene.environment, { screenReflections: 0, contactOcclusion: 0, screenBounce: 0 });
      const backdrop = new Material3D({ color: 0x9c9c9c, roughness: 1 });
      scene.world3D.add(new Mesh3D(cube, backdrop)).setScale(30, 20, 1);
      const moving = scene.world3D.add(new Mesh3D(cube, new Material3D({ color: 0x180902 })));
      moving.setPosition(-6, 0, 1.5).setScale(4, 4, 1);
      draw();
      const clear = pixel(400, 300);
      scene.environment.temporalWeight = 0.74;
      for (let i = 0; i < 5; i++) draw();
      moving.x = 0;
      draw();
      const covered = pixel(400, 300);
      if (Math.abs(clear[1] - covered[1]) < 45) errors.push("Insufficient motion test contrast");
      for (let i = 0; i < 5; i++) draw();
      moving.x = 6;
      draw();
      const revealed = pixel(400, 300);
      taaRevealError = Math.max(...revealed.map((v, i) => Math.abs(v - clear[i])));
      if (taaRevealError > 4)
        errors.push("TAA trail on revealed background " + [clear, covered, revealed].join(" / "));
    }
    let stability: Record<string, number> | undefined;
    if (info && "hdr" in info && info.hdr) {
      // High contrast bars thinner than two pixels, tilted to cross both
      // jitter phases. Zero change alone would also pass with AA disabled.
      scene.world3D.clear();
      const camera = scene.camera3D,
        env = scene.environment;
      camera.setPosition(0, 0, 4).lookAt(0, 0, 0);
      camera.projection = "orthographic";
      camera.orthoHeight = 6;
      const black = new Material3D({ color: 0x000000, unlit: true });
      const white = new Material3D({ color: 0xffffff, unlit: true });
      scene.world3D.add(new Mesh3D(cube, black)).setScale(8, 6, 0.01);
      for (let i = -25; i <= 25; i++) {
        const bar = scene.world3D.add(new Mesh3D(cube, white));
        bar.setScale(0.014, 2, 0.01).setPosition(i * 0.041, 0, 0.02);
        bar.rotation.z = 0.27;
      }
      const crop = () => {
        draw();
        const data = new Uint8Array(128 * 64 * 4);
        gl.readPixels(336, 268, 128, 64, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const count = (a: Uint8Array, b: Uint8Array) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) >= 10) n++;
        return n;
      };
      env.cinematic = { antiAliasing: "none", taa: 0.74 };
      const off = crop();
      env.cinematic.antiAliasing = "taa";
      for (let i = 0; i < 5; i++) draw();
      const fixed = crop(),
        smoothed = count(fixed, off);
      let changed = 0;
      for (let i = 0; i < 4; i++) changed += count(crop(), fixed);
      if (changed > 8 || smoothed < 200) errors.push("Unstable or inactive TAA " + [changed, smoothed]);
      // Pan to disjoint content then return and verify a fresh stationary pair.
      camera.setPosition(2.5, 0, 4).lookAt(2.5, 0, 0);
      const pan = crop();
      if (pan.some((v, i) => i % 4 === 0 && v > 15)) errors.push("Stale history after pan");
      camera.setPosition(0, 0, 4).lookAt(0, 0, 0);
      for (let i = 0; i < 5; i++) draw();
      if (count(crop(), fixed) > 8) errors.push("TAA did not settle after pan");
      env.cinematic.antiAliasing = "fxaa";
      const fx = crop(),
        fxaaSmoothed = count(fx, off);
      if (fxaaSmoothed < 200 || count(fx, crop()) !== 0 || pixel(40, 570)[1] < 200) errors.push("FXAA regression");
      env.cinematic.antiAliasing = "none";
      if (count(off, crop()) !== 0) errors.push("AA toggle retained history");
      env.cinematic = undefined;
      stability = { changed, smoothed, fxaaSmoothed };
    }
    let optics: Record<string, number> | undefined;
    if (info && "hdr" in info && info.hdr) {
      // Stripes on the same scanline, at two different camera depths.
      scene.world3D.clear();
      const camera = scene.camera3D,
        env = scene.environment;
      camera.setPosition(0, 0, 4).lookAt(0, 0, 0);
      camera.projection = "orthographic";
      camera.orthoHeight = 6;
      Object.assign(env, { temporalWeight: 0, colorGrade: 0, exposure: 1, fogDensity: 0, shadows: false });
      const white = new Material3D({ color: 0xffffff, unlit: true });
      const dark = new Material3D({ color: 0x050505, unlit: true });
      for (let i = 0; i < 200; i++) {
        const side = i < 100 ? 0 : -4;
        scene.world3D
          .add(new Mesh3D(cube, i % 2 ? white : dark))
          .setScale(0.04, 4, 0.02)
          .setPosition(-3.98 + i * 0.04, 0, side - 0.01);
      }
      const contrast = (start: number) => {
        const row = new Uint8Array(160 * 4);
        gl.readPixels(start, 300, 160, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        let sum = 0;
        for (let i = 0; i < 156; i++) sum += Math.abs(row[i * 4] - row[(i + 4) * 4]);
        return Math.round(sum / 156);
      };
      env.cinematic = { taa: 0, depthOfField: { focus: "cameraTarget", aperture: 0.04, maxBlur: 9 } };
      draw();
      const sharpNear = contrast(120),
        blurFar = contrast(520);
      camera.lookAt(0, 0, -4);
      draw();
      const blurNear = contrast(120),
        sharpFar = contrast(520);
      if (Math.min(sharpNear, sharpFar) < 150 || Math.max(blurFar, blurNear) > 80)
        errors.push("Depth-based focus did not transfer between stripe planes");
      if (pixel(40, 570)[1] < 200) errors.push("Lens blurred the HUD");
      camera.projection = "perspective";
      camera.fov = (2 * Math.atan(0.75) * 180) / Math.PI;
      camera.lookAt(0, 0, 0);
      draw();
      const perspectiveNear = contrast(120);
      if (perspectiveNear < 150) errors.push("Perspective focus plane lost contrast");
      // A low fog bank should veil the lower half of a uniform vertical surface first.
      camera.projection = "orthographic";
      scene.world3D.clear();
      const wall = scene.world3D.add(new Mesh3D(cube, dark)).setScale(8, 6, 0.1);
      env.fogColor = 0xb3cad7;
      env.cinematic = { taa: 0, atmosphere: { density: 0.06, heightFalloff: 1.6 } };
      draw();
      const low = pixel(400, 110)[0],
        high = pixel(400, 490)[0];
      if (low < high + 40) errors.push("Missing height fog gradient");
      env.cinematic.atmosphere = { haze: 0.5, scattering: 1 };
      env.sunDirection.set(0, 0, 1);
      draw();
      const away = pixel(400, 300)[0];
      env.sunDirection.set(0, 0, -1);
      draw();
      const toward = pixel(400, 300)[0];
      if (toward < away + 20) errors.push("Missing directional air light");
      dark.fog = false;
      draw();
      const exempt = pixel(400, 300)[0];
      if (exempt >= away) errors.push("Fog opt-out ignored");
      wall.material = white;
      env.cinematic = { taa: 0, toneMapping: "reinhard" };
      draw();
      const reinhard = pixel(400, 300)[0];
      env.cinematic.toneMapping = "linear";
      draw();
      const linear = pixel(400, 300)[0];
      if (linear - reinhard < 30) errors.push("Missing tone curve change");
      optics = {
        sharpNear,
        blurFar,
        blurNear,
        sharpFar,
        perspectiveNear,
        low,
        high,
        away,
        toward,
        exempt,
        reinhard,
        linear,
      };
    }
    scene.world3D.clear();
    scene.camera3D.setPosition(0, 0, 4).lookAt(0, 0, 0);
    scene.camera3D.projection = "orthographic";
    scene.camera3D.orthoHeight = 6;
    const artEnv = scene.environment;
    Object.assign(artEnv, {
      cinematic: { taa: 0, toneMapping: "linear" },
      temporalWeight: 0,
      contactOcclusion: 0,
      colorGrade: 0,
      exposure: 1,
      fogDensity: 0,
      shadows: false,
    });
    const slate = new Material3D({ color: 0x808080, unlit: true });
    const unit = scene.world3D.add(new Mesh3D(cube, slate)).setScale(2, 2, 0.1);
    unit.outlineGroup = "focus";
    const artSample = () => {
      draw();
      return pixel(400, 300);
    };
    const plain = artSample();
    artEnv.colorGrading = { lut: createColorLut3D(4, () => [0, 1, 0]) };
    const graded = artSample();
    if (graded[1] < 220 || graded[0] > 10) errors.push("3D LUT " + graded);
    artEnv.colorGrading = { palette: [0xff0000] };
    const matched = artSample();
    if (matched[0] < 220 || matched[1] > 10 || pixel(40, 570)[1] < 200) errors.push("Palette or HUD " + matched);
    const tile = () => {
      draw();
      const p = new Uint8Array(16 * 16 * 4);
      gl.readPixels(380, 280, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return p.filter((_, i) => i % 4 === 0);
    };
    for (const pattern of ["bayer4", "bayer8", "blueNoise"] as const) {
      artEnv.colorGrading = { colorDepth: [1, 1, 1], dithering: { pattern } };
      const a = tile();
      if (new Set(a).size !== 2 || a.join() !== tile().join()) errors.push("Dither stability " + pattern);
    }
    artEnv.colorGrading = undefined;
    artEnv.outlines = {
      taggedOnly: true,
      groups: { focus: { color: 0xff0000, strength: 1, thickness: 4, occluded: 1 } },
    };
    const center = artSample(),
      edge = pixel(498, 300);
    if (edge[0] < 220 || edge[1] > 15 || center[1] < 50) errors.push("Outline " + edge + " center " + center);
    const shield = scene.world3D.add(new Mesh3D(cube, slate)).setScale(3, 3, 0.1);
    shield.z = 1;
    const hidden = artSample();
    if (hidden[0] < 220 || hidden[1] > 10) errors.push("Occluded highlight " + hidden);
    artEnv.outlines = undefined;
    artEnv.fogVolumes = [{ center: { x: 0, y: 0, z: 2 }, radius: 0.6, color: 0x0000ff, density: 8 }];
    const mist = artSample();
    if (mist[2] < mist[0] + 80) errors.push("Local fog " + mist);
    slate.fog = false;
    const exempt = artSample();
    if (Math.abs(exempt[0] - plain[0]) > 4) errors.push("Local fog bypass " + exempt);
    artEnv.fogVolumes = undefined;
    artEnv.sunDirection.set(1, 0, 0.4);
    artEnv.sunColor = 0xffffff;
    artEnv.sunIntensity = 1;
    shield.material = new Material3D({ shading: "lambert", lambertAmbient: 0, lambertDiffuse: 1 });
    const continuous = artSample();
    artEnv.lighting = { diffuseBands: 2, bandSoftness: 0 };
    const banded = artSample();
    shield.material.lighting = false;
    const restored = artSample();
    if (continuous[0] < banded[0] + 35 || Math.abs(restored[0] - continuous[0]) > 4)
      errors.push("Diffuse lighting " + [continuous, banded, restored]);
    artEnv.lighting = undefined;
    shield.material = slate;
    shield.setScale(4, 4, 0.1).setPosition(0, 0, -0.2);
    unit.x = 0.6;
    unit.setScale(0.8, 2, 0.1);
    artEnv.screenReflections = 0;
    artEnv.contactShadows = { strength: 1, radius: 1, falloff: 1, color: 0xff0000 };
    const contact = artSample();
    if (contact[0] - contact[1] < 40) errors.push("Contact without reflections " + contact);
    artEnv.contactShadows = { strength: 0, radius: 1, occlusion: 2 };
    const ao = artSample();
    if (ao[0] >= plain[0]) errors.push("Ambient occlusion " + ao);
    artEnv.contactShadows = undefined;
    artEnv.colorGrading = { scanlines: 1, curvature: 0.1, phosphor: 0.05 };
    const line = artSample();
    if (pixel(400, 301)[0] > 5 || line[0] < 80) errors.push("Display sampling " + line);
    artEnv.quality = "portable";
    artEnv.resolutionScale = 0.5;
    artEnv.colorGrading = undefined;
    artEnv.outlines = { taggedOnly: true, groups: { focus: { highlight: 1, color: 0xff0000 } } };
    const scaled = artSample(),
      mark = pixel(460, 300);
    if (mark[0] < 230 || mark[1] > 15 || scaled[1] < 40 || pixel(40, 570)[1] < 200)
      errors.push("Portable resolution scale " + [scaled, mark]);
    const artPixels = {
      plain,
      graded,
      matched,
      edge,
      hidden,
      mist,
      exempt,
      continuous,
      banded,
      restored,
      contact,
      ao,
      line,
    };
    const result = {
      artPixels,
      responses, indirect, reflected, taaRevealError, stability, optics,
      graphics,
      sheets,
      palette,
      content,
      crowd,
      shadowPixels,
      status: errors.length ? "FAIL" : "PASS",
      errors,
      first,
      second,
      hud,
      effects: { calls: effectCalls, meshes: effectMeshes, solid, faded, glowing, emptyCell },
      stats: finalStats,
      renderer: gl.getParameter(gl.RENDERER),
    };
    document.querySelector("pre")!.textContent = JSON.stringify(result, null, 2);
    document.body.dataset.status = result.status;
  } catch (error) {
    document.querySelector("pre")!.textContent = String(error);
    document.body.dataset.status = "FAIL";
  }
}
void run();
