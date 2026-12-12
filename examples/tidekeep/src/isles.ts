import {
  Geometry3D as G,
  Material3D,
  Texture3D,
  Mesh3D,
  Node3D,
  Vec3,
  surfaceField,
  SpriteEmitter3D,
  desktopQuality,
  cinematicPreset3D,
  type Scene3D,
} from "@blackiron-studio/engine/three";
import {
  Batch,
  brass,
  dice,
  flagCloth,
  house,
  ivory,
  light,
  oak,
  paint,
  pier,
  sand,
  slate,
  spire,
  tau,
  timber,
  tree,
  wall,
} from "./craft.ts";
import { hull } from "./ship.ts";
import { islands, lanes, distance, type Match, type Convoy } from "./match.ts";
const outcrops = [
  [-14.5, -8, 2.4],
  [-11.4, -9, 1.15],
  [-1.88, -10.9, 1.65],
  [1, -10.24, 0.79],
  [14.5, -7.2, 2.75],
  [-14.8, 9.12, 2.5],
  [-11.8, 10.26, 1.3],
  [14, 9.65, 2.69],
  [10.78, 10.31, 0.86],
  [-16.1, -3.6, 0.68],
  [12.15, -7, 0.62],
  [-0.65, 10.93, 0.89],
  [16.4, 4.35, 0.86],
] as const;
const coast = (a: number, i: number) =>
  1 + 0.08 * Math.sin(a * 3 + 1.5 * i) + 0.044 * Math.cos(a * 7 + i) + 0.03 * Math.sin(a * 11);
function shore(b: Batch, i: number, r: number) {
  const rand = dice(1881 + i);
  const point = (k: number, radius: number, y: number) => {
    const a = (k * tau) / 56,
      rad = r * coast(a, i) * radius;
    return new Vec3(Math.sin(a) * rad, y, Math.cos(a) * rad);
  };
  const levels = [
    [1.04, -0.2, 0xecbd75],
    [0.98, 0.14, 0xffdf98],
    [0.88, 0.21, 0xc28850],
    [0.84, 0.39, 0x936a40],
    [0.82, 0.47, 0x6da536],
    [0.77, 0.54, 0x8db93b],
    [0.01, 0.54, 0x8db93b],
  ];
  for (let j = 0; j < levels.length - 1; j++) {
    const [radius, y, color] = levels[j],
      [next, ny] = levels[j + 1];
    for (let k = 0; k < 56; k++) {
      const c = j === 2 && rand() < 0.37 ? 0xab7247 : j === 4 && rand() < 0.36 ? 0x84b93f : color;
      b.face(c, point(k, radius, y), point(k + 1, radius, y), point(k + 1, next, ny), point(k, next, ny));
    }
  }
  b.round(0x91bb41, 0, 0.53, 0, r * 0.08, 0.02);
  for (let j = 0; j < 48; j++) {
    const a = rand() * tau,
      p = point((a * 56) / tau, 0.87 + rand() * 0.28, 0),
      s = 0.048 + rand() ** 3 * 0.25;
    b.crag(
      j % 4 === 0 ? 0xb7afa2 : j % 3 === 0 ? 0x667074 : 0x9b8a71,
      p.x,
      0.066,
      p.z,
      s,
      s * (0.42 + rand()),
      s * 0.72,
      a,
    );
  }
  for (let j = 0; j < 80; j++) {
    const a = rand() * tau,
      rad = r * (0.46 + rand() * 0.31),
      x = rad * Math.sin(a),
      z = rad * Math.cos(a);
    b.crag(
      [0xd4d849, 0x71a734, 0xeed955, 0x479048, 0xffe6aa][j % 5],
      x,
      0.548,
      z,
      0.036 + rand() * 0.067,
      0.043 + rand() * 0.062,
      0.059,
      a,
    );
  }
  for (let j = 0; j < 14; j++) {
    const d = (j + 0.6) * r * 0.056;
    b.block(
      j % 4 ? 0xf6d388 : 0xe6b672,
      Math.sin(j * 0.5) * 0.064,
      0.552,
      d,
      0.4 + rand() * 0.099,
      0.018,
      0.13,
      rand() * 0.15,
    );
  }
  const harbor = i === 0 || i === 6;
  if (harbor) {
    const sign = i === 0 ? -1 : 1;
    pier(b, sign * 1.22, r * 0.65, sign * 0.59, 1.36, 0.62);
    house(b, sign * 0.88, r * 0.49, 0.57, sign * 0.23, 0);
  } else pier(b, 0, r * 0.81, 0, 0.95, 0.62);
}
function town(index: number, side: number) {
  const b = new Batch(),
    home = index === 0 || index === 6;
  if (home) {
    b.block(0xcb965b, 0, 0.71, 0, 2.41, 0.4, 1.51);
    b.block(wall, 0, 1.06, 0, 2.34, 0.59, 1.38);
    for (let j = -4; j <= 4; j++) b.block(ivory, j * 0.23, 1.405, 0.636, 0.157, 0.21, 0.176);
    b.block(timber, 0, 0.98, 0.726, 0.52, 0.79, 0.09);
    for (let j = -4; j <= 4; j++) {
      b.block(sand, j * 0.23, 1.52, 0.636, 0.184, 0.044, 0.21);
      const a = j * 0.34;
      b.block(ivory, 0.307 * Math.sin(a), 1.094 + 0.3 * Math.cos(a), 0.765, 0.093, 0.119, 0.1, 0, 0, -a);
    }
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 4; j++)
        b.block(j % 2 ? wall : ivory, sign * 0.314, 0.671 + 0.14 * j, 0.745, 0.112, 0.129, 0.135);
      b.block(brass, sign * 0.117, 0.987, 0.819, 0.047, 0.093, 0.032);
      for (const y of [0.774, 1.185]) b.block(slate, sign * 0.153, y, 0.81, 0.186, 0.035, 0.02);
    }
    for (let j = -2; j <= 2; j++) b.block(oak, j * 0.085, 0.981, 0.78, 0.062, 0.64, 0.04);
    for (const x of [-0.98, 0.98]) for (const z of [-0.61, 0.62]) spire(b, x, z, z > 0 ? 1.06 : 1.26, 0.354, side);
    spire(b, 0, -0.32, 1.83, 0.56, side);
    house(b, -1.62, 0.22, 0.71, 0.37, side);
    house(b, 1.54, 0.02, 0.65, -0.42, side);
  } else if (index === 3) {
    // A tidal observatory with a gold dome, lantern and open colonnade.
    b.round(0xa77842, 0, 0.64, 0, 1.24, 0.22, 1, 16);
    b.round(sand, 0, 0.79, 0, 1.12, 0.15, 1, 16);
    b.round(wall, 0, 0.92, 0, 0.96, 0.13, 1, 16);
    for (let k = 0; k < 10; k++) {
      const x = 0.81 * Math.sin((k * tau) / 10 + 0.314),
        z = 0.81 * Math.cos((k * tau) / 10 + 0.314);
      b.round(ivory, x, 1.423, z, 0.104, 0.96, 0.82, 8);
      b.round(brass, x, 1.012, z, 0.15, 0.13);
      b.round(brass, x, 1.83, z, 0.15, 0.13);
    }
    for (let j = 0; j < 3; j++) b.block(wall, 0, 0.6 + j * 0.11, 1.25 - j * 0.13, 0.68, 0.124, 0.24);
    b.round(paint[side], 0, 1.98, 0, 1.08, 0.22, 1, 16);
    b.round(brass, 0, 2.13, 0, 1.14, 0.11, 1, 16);
    // Hammered copper dome with raised radial ribs and a two-tone eave.
    const cap = (u: number, h: number) => {
      const r = 1.026 * Math.cos(h);
      return new Vec3(r * Math.sin(u), 2.13 + 0.82 * Math.sin(h), r * Math.cos(u));
    };
    for (let i = 0; i < 40; i++) {
      const a = (i * tau) / 40,
        c = ((i + 1) * tau) / 40;
      for (let j = 0; j < 9; j++) {
        const h = j * 0.155,
          k = (j + 1) * 0.155;
        b.face([0xfeb72d, 0xffc247, 0xffbd3a, 0xffac20][i % 4], cap(a, h), cap(c, h), cap(c, k), cap(a, k));
        if (i % 4 === 0) b.beam(0xffdf83, cap(a, h), cap(a, k), 0.022, 6);
      }
      const x = Math.sin(a),
        z = Math.cos(a);
      b.block(i % 2 ? ivory : brass, 1.08 * x, 2.025, 1.08 * z, 0.085, 0.097, 0.077, a);
      if (i % 4 === 0) b.dot(paint[side], 1.09 * x, 2.134, 1.09 * z, 0.065);
    }
    b.round(slate, 0, 2.89, 0, 0.27, 0.15);
    b.round(brass, 0, 3.045, 0, 0.14, 0.26, 0.45);
  } else if (index === 1 || index === 5) {
    // Windmills.
    spire(b, -0.19, 0, 1.32, 0.525, side);
    house(b, 0.8, 0.58, 0.86, -0.55, side);
    house(b, -0.83, 0.7, 0.63, 0.4, side);
  } else {
    // Lighthouses.
    for (let j = 0; j < 5; j++)
      b.round(
        j % 2 ? (side ? paint[side] : 0xc45132) : ivory,
        0.18,
        0.04 + 0.54 + 0.326 * (j + 0.5),
        -0.11,
        0.47 - j * 0.042,
        0.332,
        0.92,
        12,
      );
    b.round(slate, 0.18, 2.23, -0.11, 0.49, 0.15, 1, 24);
    b.round(brass, 0.18, 2.297, -0.11, 0.5, 0.04, 1, 24);
    for (let j = 0; j < 16; j++) {
      const a = (j * tau) / 16;
      const at = (angle: number, y: number) =>
        new Vec3(0.18 + 0.472 * Math.sin(angle), y, -0.11 + 0.472 * Math.cos(angle));
      b.beam(slate, at(a, 2.31), at(a, 2.543), 0.016);
      b.beam(brass, at(a, 2.543), at(a + tau / 16, 2.543), 0.018);
      if (j % 4 === 0) b.dot(ivory, at(a, 0).x, 2.57, at(a, 0).z, 0.04);
    }
    for (let j = 0; j < 4; j++) {
      const a = -0.7 + j * 0.51,
        y = 0.83 + j * 0.354,
        r = 0.44 - j * 0.043;
      b.block(slate, 0.18 + r * Math.sin(a), y, -0.11 + r * Math.cos(a), 0.128, 0.175, 0.064, a);
      b.block(0xffdf73, 0.18 + (r + 0.035) * Math.sin(a), y, -0.11 + (r + 0.035) * Math.cos(a), 0.068, 0.12, 0.021, a);
    }
    b.round(0xffc448, 0.18, 2.5, -0.11, 0.29, 0.45);
    for (let j = 0; j < 6; j++)
      b.round(
        oak,
        0.18 + Math.sin((j * tau) / 6) * 0.29,
        2.5,
        -0.11 + Math.cos((j * tau) / 6) * 0.29,
        0.034,
        0.45,
        1,
        5,
      );
    for (let k = 0; k < 4; k++)
      b.round(side ? paint[side] : 0xc44526, 0.18, 2.737 + k * 0.096, -0.11, 0.502 - 0.108 * k, 0.124, 0.58, 20);
    b.round(brass, 0.18, 3.124, -0.11, 0.096, 0.088, 0.63, 12);
    house(b, -0.71, 0.245, 0.88, 0.36, side);
    house(b, 0.82, 0.59, 0.63, -0.44, side);
  }
  return b.build();
}

function rotor() {
  const b = new Batch();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    b.block(timber, Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0, 0.054, 1, 0.077, 0, 0, -a);
    b.block(
      wall,
      Math.sin(a) * 0.65 + Math.cos(a) * 0.1,
      Math.cos(a) * 0.65 - Math.sin(a) * 0.1,
      0.015,
      0.19,
      0.64,
      0.048,
      0,
      0,
      -a,
    );
    for (let j = 0; j < 4; j++)
      b.block(
        oak,
        Math.sin(a) * (0.34 + j * 0.19) + Math.cos(a) * 0.1,
        Math.cos(a) * (0.34 + j * 0.19) - Math.sin(a) * 0.1,
        0.043,
        0.19,
        0.023,
        0.02,
        0,
        0,
        -a,
      );
  }
  b.dot(brass, 0, 0, 0.074, 0.12);
  return b.build();
}
export const line = (from: number, to: number, t: number, lateral = 0) => {
  const a = islands[from],
    b = islands[to],
    d = distance(from, to),
    u = (b.x - a.x) / d,
    v = (b.z - a.z) / d;
  const s = a.r + 0.1 + (d - a.r - b.r - 0.2) * t;
  return { x: a.x + u * s - v * lateral, z: a.z + v * s + u * lateral, angle: Math.atan2(u, v) };
};
export class Board {
  private ports: { root: Node3D; models: Mesh3D[]; flag: Mesh3D; ring: Mesh3D; levels: Node3D[]; mill?: Mesh3D }[] = [];
  private time = 0;
  private boats = new Map<number, Node3D>();
  private boat = [hull(1), hull(2)];
  private exhibit: Mesh3D;
  private berthAngle = 0.88;
  private routes: { a: number; b: number; m: Mesh3D }[] = [];
  private floats: Mesh3D[] = [];
  private glints: Mesh3D[] = [];
  private birds: Node3D[] = [];
  private sparks: SpriteEmitter3D;
  private flag = flagCloth();
  private sea: Mesh3D;
  private wake = G.plane(1, 1);
  private white = new Material3D({ unlit: true, opacity: 0.66, color: 0xbffffb });
  constructor(private scene: Scene3D) {
    const w = scene.world3D,
      env = scene.environment;
    const cam = scene.camera3D;
    cam.projection = "orthographic";
    cam.orthoHeight = 18;
    cam.setPosition(0, 27, 24).lookAt(0, 0, 0);
    env.quality = desktopQuality();
    env.cinematic = { ...cinematicPreset3D("strategy"), taa: 0.46, bloom: 0.34 };
    env.fogColor = 0xb5dcee;
    Object.assign(env, {
      sunColor: 0xffe2b2,
      sunIntensity: 2.86,
      ambient: 0xe9f8ff,
      ambientIntensity: 0.745,
      groundColor: 0x7d8fbc,
      shadowExtent: 19,
      shadowMapSize: 2048,
      shadowBias: 0.00075,
      contactOcclusion: 0.99,
      fogDensity: 0,
      exposure: 1,
      temporalWeight: 0.46,
      screenBounce: env.quality === "cinematic" ? 0.35 : 0,
      screenReflections: 0,
      lightShafts: 0,
    });
    env.sunDirection.set(-0.68, 1, 0.38);
    const rand = dice(591);
    const field = surfaceField(512, 36, (x, z) => {
      let depth = 4;
      for (let i = 0; i < 7; i++) {
        const a = islands[i],
          d = Math.hypot(x - a.x, z - a.z);
        if (d < 6) depth = Math.min(depth, d - a.r * coast(Math.atan2(x - a.x, z - a.z), i));
      }
      for (const [u, v, r] of outcrops) depth = Math.min(depth, Math.hypot(x - u, z - v) - r * 0.76);
      return 0.048 + depth * 0.425 + 0.065 * Math.sin(x * 5 + Math.cos(z * 4)) * Math.sin(z * 5);
    });
    const col = new Uint8ClampedArray(512 * 512 * 4);
    for (let j = 0; j < 512; j++)
      for (let i = 0; i < 512; i++) {
        const x = (i / 512 - 0.5) * 36,
          z = (j / 512 - 0.5) * 36;
        const wave =
          Math.sin(x * 0.72 + Math.sin(z * 1.41)) +
          Math.cos(z * 0.93 + Math.cos(x * 0.94)) +
          0.32 * Math.sin(x * 6 + z * 13) +
          rand() * 0.32;
        const f = 0.88 - 0.65 * ((x * x) / 256 + (z * z) / 145) + wave * 0.075;
        const glint =
          Math.max(0, Math.sin(x * 5.1 + z * 24 + Math.cos(x * 3.4) + Math.sin(z * 12)) * Math.cos(x * 9 - z * 3)) ** 8;
        const ripple = 16 * glint + 2 * Math.cos(z * 38 + 3 * Math.sin(x * 3.7)) + Math.sin(x * 14 + z * 28) * 3;
        col.set([9 + 5 * wave + ripple, 68 + 62 * f + ripple, 109 + 43 * f + ripple, 255], (j * 512 + i) * 4);
      }
    this.sea = w.add(
      new Mesh3D(
        G.plane(36, 36),
        new Material3D({
          map: new Texture3D(512, 512, col),
          surfaceField: field,
          fieldSize: 36,
          water: 0.056,
          roughness: 0.36,
          metallic: 0.13,
        }),
      ),
    );
    this.sea.castShadow = false;
    const model = this.boat[0];
    this.exhibit = w.add(new Mesh3D(model.geometry, model.material));
    this.exhibit.visible = false;
    for (let i = 0; i < islands.length; i++) {
      const { x, z, r } = islands[i],
        root = w.add(new Node3D()).setPosition(x, 0, z),
        b = new Batch();
      shore(b, i, r);
      for (let j = 0; j < 13; j++) {
        const a = -1.52 + (3.04 * j) / 12,
          d = r * (0.59 + 0.109 * rand());
        const type = (i === 2 || i === 5 || i === 3) && j % 3 === 0 ? 2 : j % 4 === 0 ? 3 : j % 2;
        tree(b, Math.sin(a) * d, -Math.cos(a) * d, 0.69 + rand() * 0.79, type);
      }
      for (const j of [-1, 1])
        for (let n = 0; n < 3; n++)
          tree(b, j * r * (0.38 + 0.104 * n), r * (0.58 - 0.11 * n), 0.48 + rand() * 0.29, n % 2 ? 3 : 1);
      const mast = i === 3 ? 3.13 : i === 6 || i === 0 ? 3.46 : i === 1 || i === 5 ? 2.97 : 3.07;
      const fx = i === 1 || i === 5 ? -0.19 : i === 2 || i === 4 ? 0.18 : 0,
        fz = i === 0 || i === 6 ? -0.32 : 0;
      b.round(timber, fx, mast + 0.39, fz, 0.035, 1, 1, 6);
      b.dot(brass, fx, mast + 0.88, fz, 0.068);
      const sc = root.add(b.build());
      sc.staticShadow = true;
      const models = [0, 1, 2].map((side) => root.add(town(i, side)));
      const flag = root
        .add(new Mesh3D(this.flag, new Material3D({ doubleSided: true, roughness: 0.66 })))
        .setPosition(fx, mast + 0.39, fz);
      const mill = i === 1 || i === 5 ? root.add(rotor()).setPosition(-0.19, 1.618, 0.613) : undefined;
      const ring = root.add(new Mesh3D(G.ring(r + 0.4, r + 0.34, 88), new Material3D({ unlit: true, opacity: 0.91 })));
      ring.y = 0.122;
      ring.castShadow = false;
      const levels = [-1, 1].map((side) => {
        const g = new Batch();
        g.round(wall, 0, 0.96, 0, 0.127, 0.87, 1, 6);
        g.round(brass, 0, 1.49, 0, 0.187, 0.39, 0, 6);
        g.dot(ivory, 0, 1.73, 0, 0.068);
        return root.add(g.build()).setPosition(side * r * 0.49, 0, r * 0.48);
      });
      this.ports.push({ root, models, ring, flag, mill, levels });
      const boat = root.add(new Mesh3D(this.boat[i === 6 ? 1 : 0].geometry, this.boat[i === 6 ? 1 : 0].material));
      const sign = i === 0 ? -1 : 1;
      boat.setScale(1.2).setPosition(sign * 2.51, 0.035, r * 0.72 + 0.69);
      boat.rotation.y = -sign * 0.91;
      this.floats.push(boat);
      if (i !== 0 && i !== 6) boat.visible = false;
    }
    const scatter = new Batch();
    for (const [x, z, r] of outcrops) {
      scatter.crag(0xd0b481, x, -0.18, z, r, 0.61 * r, r * 0.91);
      if (r > 1) scatter.round(0x739835, x, 0.09, z, r * 0.82, 0.81, 0.76, 9);
      for (let j = 0; j < 25; j++) {
        const a = rand() * tau,
          d = rand() * r * 1.15,
          s = r * (0.12 + rand() * 0.265);
        scatter.crag(
          [0x78918c, 0x486074, 0x94a6a0, 0x4d635e][j % 4],
          x + d * Math.sin(a),
          -0.036,
          z + d * Math.cos(a),
          s,
          s * (1 + rand()),
          s * 0.81,
          a,
        );
      }
      if (r > 1) {
        for (let j = 0; j < 13; j++)
          tree(scatter, x + (rand() - 0.5) * r, z + (rand() - 0.5) * r, r * (0.36 + rand() * 0.52), j % 2, 0.49);
        for (let j = 0; j < 42; j++) {
          const a = rand() * tau,
            d = r * (0.48 + rand() * 0.51);
          scatter.crag(
            j % 2 ? 0xa9a080 : 0x90b956,
            x + d * Math.cos(a),
            0.25,
            z + d * Math.sin(a),
            0.11 + rand() * 0.26,
            0.16 + rand() * 0.33,
            0.18,
            a,
          );
        }
      }
    }
    w.add(scatter.build()).staticShadow = true;
    const chip = G.sphere(1, 6, 3),
      shine = new Material3D({ unlit: true, color: 0xa8f4ff });
    for (let i = 0; i < 220; i++) {
      const g = w.add(new Mesh3D(chip, shine)).setPosition(rand() * 32 - 16, 0.077, rand() * 24 - 12);
      g.castShadow = false;
      this.glints.push(g);
    }
    for (const [a, b] of lanes) {
      const len = distance(a, b) - islands[a].r - islands[b].r;
      const group = new Batch(),
        steps = Math.floor(len / 0.32);
      for (let j = 1; j < steps; j++) {
        const { x, z } = line(a, b, j / steps);
        group.round(0xffffff, x, 0.106, z, 0.044, 0.018, 1, 7);
      }
      const m = w.add(group.build());
      m.castShadow = false;
      m.material.unlit = true;
      this.routes.push({ a, b, m });
    }
    const gull = new Batch();
    for (const s of [-1, 1]) {
      gull.block(ivory, s * 0.13, 0.08, 0, 0.29, 0.033, 0.1, 0, 0, s * 0.49);
      gull.block(ivory, s * 0.327, 0.1, -0.01, 0.21, 0.03, 0.063, 0, 0, -s * 0.43);
    }
    const wing = gull.build();
    for (let j = 0; j < 7; j++) this.birds.push(w.add(new Mesh3D(wing.geometry, wing.material)));
    this.sparks = w.add(new SpriteEmitter3D(cam, 180, 0xffc15c, 61));
    this.sparks.acceleration.y = -4.5;
  }
  // Show the actual fleet mesh in a clear stretch of water. The simulation
  // stays paused while the tide and the displayed ship continue moving.
  inspect(side: 0 | 1 | 2) {
    const cam = this.scene.camera3D,
      env = this.scene.environment;
    this.exhibit.visible = side !== 0;
    for (const route of this.routes) route.m.visible = side === 0;
    for (const fleet of this.boats.values()) fleet.visible = side === 0;
    for (const bird of this.birds) bird.visible = side === 0;
    if (side === 0) {
      cam.orthoHeight = 18;
      cam.setPosition(0, 27, 24).lookAt(0, 0, 0);
      env.shadowTarget.set(0, 0, 0);
      env.shadowExtent = 19;
      return;
    }
    const model = this.boat[side - 1];
    this.exhibit.geometry = model.geometry;
    this.exhibit.material = model.material;
    cam.orthoHeight = 2.53;
    cam.setPosition(0, 5.25, 19.5).lookAt(0, 0.757, 9.5);
    env.shadowTarget.set(0, 0.7, 9.5);
    env.shadowExtent = 3.1;
    this.turnShip(0, 0);
  }
  turnShip(dt: number, angle: number) {
    this.berthAngle += angle;
    const t = (this.time += dt);
    this.exhibit.setPosition(0, 0.012 + 0.018 * Math.sin(t * 2), 9.5);
    this.exhibit.rotation.set(0.023 * Math.cos(t * 2), this.berthAngle, 0.045 * Math.sin(t * 1.6));
    this.scene.environment.windTime = t;
  }
  celebrate(i: number) {
    const p = islands[i];
    this.sparks.emit(new Vec3(p.x, 1.24, p.z), new Vec3(0, 2, 0), 44, 2.25, 1.1, 0.19);
  }
  private flotilla(f: Convoy) {
    const root = this.scene.world3D.add(new Node3D()),
      model = this.boat[f.side - 1];
    const count = f.size >= 16 ? 3 : f.size >= 8 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const x = i === 0 ? 0 : i === 1 ? -0.64 : 0.64,
        z = i === 0 ? 0.49 : -0.59;
      const m = root.add(new Mesh3D(model.geometry, model.material));
      m.setPosition(x, 0, z).setScale(i === 0 ? 0.95 : 0.78);
      for (const s of [-1, 1]) {
        const foam = root.add(new Mesh3D(this.wake, this.white));
        foam.castShadow = false;
        foam.setPosition(x + 0.37 * s, 0.094, z - 0.66).setScale(0.058, 1, 0.93);
        foam.rotation.y = -0.42 * s;
      }
    }
    this.boats.set(f.id, root);
    return root;
  }
  update(dt: number, state: Match, selected: number, hover: number) {
    const t = (this.time += dt);
    this.scene.environment.windTime = t;
    for (let k = 0; k < 13; k++)
      for (let v = 0; v <= 1; v++) {
        const a = k / 12;
        this.flag.positions[(k * 2 + v) * 3 + 2] = a * 0.16 * Math.sin(10 * a - t * 5);
        this.flag.positions[(k * 2 + v) * 3 + 1] = v * 0.46 + a * 0.067 * Math.sin(8 * a - t * 5) - 0.063 * a;
      }
    this.flag.touch(false);
    this.ports.forEach(({ models, mill, flag, levels, ring }, i) => {
      const p = state.ports[i],
        side = p.owner;
      models.forEach((m, j) => (m.visible = j === side));
      if (mill) mill.rotation.z = t * 1.45;
      flag.tint = side ? paint[side] : 0xffde81;
      levels.forEach((m, j) => (m.visible = p.level > j + 1));
      ring.visible = selected === i || hover === i;
      ring.tint = i === selected ? 0xffdb73 : ivory;
      ring.setScale(1 + 0.016 * Math.sin(t * 4));
    });
    for (const { a, b, m } of this.routes) {
      const focus = a === selected || b === selected;
      m.opacity = focus ? 0.93 : 0.37;
      m.tint = focus ? (a === hover || b === hover ? 0xffcd46 : ivory) : 0xc6f5f4;
    }
    this.glints.forEach((m, j) => {
      const glow = Math.sin(j * 36.7 + t * (0.8 + 0.03 * (j % 20))) ** 8;
      m.visible = glow > 0.03;
      if (m.visible) m.setScale(0.04 + 0.12 * glow, 0.012, 0.008 + 0.021 * glow);
    });
    this.floats.forEach((m, i) => {
      const owner = state.ports[i].owner;
      if (owner && (i === 6 || i === 0)) {
        m.geometry = this.boat[owner - 1].geometry;
        m.material = this.boat[owner - 1].material;
      }
      m.y = 0.05 + 0.033 * Math.sin(t * 2 + i);
      m.rotation.z = 0.09 * Math.cos(t * 2 + i);
    });
    this.birds.forEach((m, i) => {
      const a = i < 4 ? 1 : -1,
        k = i % 4,
        ang = t * 0.195 + k * 0.258 + a * 2.28;
      m.position.set(
        a * 10 + Math.cos(ang) * (2.66 + k * 0.44),
        1.85 + Math.cos(t * 2 + i) * 0.16,
        -3.44 + Math.sin(ang) * 1.47,
      );
      m.rotation.y = 0.64 * Math.cos(ang);
      m.rotation.z = Math.sin(t * 3 + i) * 0.26;
      m.setScale(0.79, 0.71, 0.67);
    });
    for (const [id, m] of this.boats)
      if (!state.fleets.some((f) => f.id === id)) {
        this.scene.world3D.remove(m);
        this.boats.delete(id);
      }
    for (const f of state.fleets) {
      const o = this.boats.get(f.id) ?? this.flotilla(f),
        s = f.travel / f.duration;
      const { x, z, angle } = line(f.from, f.to, s, 0.34 * Math.sin(Math.PI * s));
      o.setPosition(x, 0.036 + 0.038 * Math.cos(t * 4), z);
      o.rotation.y = angle;
      o.rotation.z = 0.073 * Math.sin(t * 3);
    }
  }
  dispose() {
    for (const m of [...this.scene.world3D.findAll(Mesh3D), ...this.boat]) {
      m.geometry.dispose();
      m.material.map?.dispose();
    }
    this.sea.material.surfaceField?.dispose();
    this.wake.dispose();
  }
}
