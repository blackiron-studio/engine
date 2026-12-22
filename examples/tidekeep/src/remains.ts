import { Mesh3D, Node3D, type Scene3D } from "@blackiron-studio/engine/three";
import { Batch, dice, tau } from "./craft.ts";
import { ash, iron, stone, bronze, black, colors, fold, v } from "./gothic.ts";
import { type Piece, clamp } from "./realm.ts";
import { deck } from "./woodland.ts";

// Settled poses share geometry and a single palette per uniform. Local -Z
// points towards the head. All of the equipment is part of the same draw.
function fallen(kind: string, side: number, pose: number) {
  const b = new Batch(),
    guard = kind === "guard",
    cloth = colors[side],
    lining = fold[side];
  const rim = side === 1 ? 0xc39561 : 0xc9d9e7;
  const rand = dice(117 + pose * 17);
  for (let i = 0; i < 16; i++) {
    const a = (tau * i) / 16,
      q = (tau * (i + 1)) / 16;
    const hem = (t: number) => v(0.455 * Math.cos(t), 0.039 + rand() * 0.04, 0.147 + 0.681 * Math.sin(t));
    b.face(i % 2 ? lining : cloth, v(0.02, 0.135, -0.291), hem(a), hem(q));
  }
  for (const dir of [-1, 1]) {
    const hip = v(0.113 * dir, 0.148, 0.194);
    const knee = v(0.173 * dir + 0.084 * pose, 0.145 + rand() * 0.105, 0.51);
    const foot = v((dir === pose ? 0.34 : 0.172) * dir, 0.099, 0.89 - rand() * 0.154);
    b.beam(guard ? iron : lining, hip, knee, guard ? 0.104 : 0.181, 8);
    b.beam(guard ? stone : lining, knee, foot, guard ? 0.084 : 0.147, 7);
    b.block(black, foot.x, 0.123, foot.z, 0.18, 0.214, 0.221, 0.29 * dir);
    b.crag(iron, knee.x, knee.y, knee.z, 0.119, 0.105, 0.113);
    const elbow = v(0.431 * dir, 0.102, -0.207 + dir * pose * 0.146);
    const hand = v((dir === pose ? 0.59 : 0.36) * dir, 0.094, dir === pose ? -0.455 : 0.091);
    b.beam(guard ? iron : lining, v(dir * 0.19, 0.195, -0.282), elbow, 0.089, 8);
    b.beam(stone, elbow, hand, 0.079, 8);
    b.crag(iron, hand.x, 0.104, hand.z, 0.077, 0.083, 0.121);
    b.crag(guard ? ash : cloth, dir * 0.249, 0.209, -0.314, 0.162, 0.126, 0.159);
  }
  for (let i = 0; i < 6; i++)
    b.crag(i === 4 ? bronze : guard ? stone : lining, 0, 0.175, -0.34 + i * 0.101, 0.234, 0.178, 0.123);
  b.block(cloth, 0, 0.346, -0.016, 0.138, 0.025, 0.39);
  b.block(rim, 0, 0.365, -0.028, 0.067, 0.028, 0.08, 0.785);
  b.crag(guard ? iron : lining, 0, 0.188, -0.622, 0.206, 0.191, 0.251);
  b.crag(guard ? 0xb7afac : black, pose * 0.057, 0.291, -0.607, 0.151, 0.105, 0.162);
  if (guard) {
    b.block(black, 0.056 * pose, 0.386, -0.624, 0.237, 0.027, 0.063, 0.21 * pose);
    b.block(bronze, 0.052 * pose, 0.388, -0.6, 0.03, 0.021, 0.201, 0.21 * pose);
    for (let j = 0; j < 5; j++)
      b.crag(cloth, -0.04 * j * pose, 0.21 - j * 0.03, -0.841 - j * 0.036, 0.091, 0.071, 0.11);
    // A fallen blade rests beside the free hand, opposite the shield.
    b.beam(iron, v(0.601 * pose, 0.069, -0.481), v(0.561 * pose, 0.058, -0.155), 0.031, 6);
    b.beam(rim, v(0.364 * pose, 0.062, -0.197), v(0.77 * pose, 0.062, -0.151), 0.03, 6);
    for (const dir of [-1, 1]) {
      const root = v(0.56 * pose, 0.095, -0.129);
      b.face(
        dir < 0 ? 0xc1bdba : ash,
        root,
        v(0.56 * pose + 0.056 * dir, 0.061, -0.136),
        v(0.503 * pose + 0.038 * dir, 0.062, 0.493),
        v(0.483 * pose, 0.073, 0.69),
      );
    }
    const center = v(-0.54 * pose, 0.17, 0.154);
    const edge = (x: number, z: number) =>
      v(center.x + x * 0.235 + z * 0.138, 0.104 + z * 0.035, center.z + z * 0.308 - x * 0.104);
    const corners = [edge(0, -1.23), edge(1, -0.82), edge(1, 0.21), edge(0, 1.29), edge(-1, 0.21), edge(-1, -0.82)];
    for (let j = 0; j < 6; j++) {
      const a = corners[j],
        q = corners[(j + 1) % 6];
      b.face(j % 2 ? lining : cloth, center, a, q);
      b.beam(rim, a, q, 0.023, 5);
    }
    b.block(rim, center.x, 0.18, center.z, 0.141, 0.021, 0.141, 0.44);
  } else if (kind === "sage") {
    b.beam(bronze, v(-0.813, 0.049, 0.46), v(0.642, 0.051, -0.799), 0.027);
    b.crag(cloth, 0.642, 0.073, -0.799, 0.113, 0.083, 0.118);
  } else b.block(0x754936, 0.43, 0.128, 0.348, 0.316, 0.257, 0.337, 0.34);
  return b.build();
}

function stain() {
  const b = new Batch(),
    rand = dice(183);
  for (let i = 0; i < 28; i++) {
    const a = rand() * tau,
      d = i === 0 ? 0 : 0.094 + rand() * 0.699,
      x = Math.sin(a) * d,
      z = 0.77 * Math.cos(a) * d;
    const r = i === 0 ? 0.34 : i < 8 ? 0.084 + rand() * 0.129 : 0.019 + rand() * 0.041;
    const at = (k: number) =>
      v(x + r * Math.sin((k * tau) / 9), 0.003 + i * 0.00028, z + r * 0.67 * Math.cos((k * tau) / 9));
    for (let k = 0; k < 9; k++) b.face(i % 4 ? 0x630b19 : 0x410a16, v(x, 0.005 + i * 0.00028, z), at(k), at(k + 1));
  }
  return b.build();
}
function rubble() {
  const b = new Batch(),
    rand = dice(58);
  for (let i = 0; i < 54; i++) {
    const a = 2.4 * i,
      r = Math.sqrt(i / 54) * 1.12;
    b.block(
      [stone, ash, black, iron][i % 4],
      r * Math.sin(a),
      0.068 + (0.92 - r) * rand() * 0.23,
      r * Math.cos(a),
      0.14 + rand() * 0.32,
      0.17,
      0.282,
      rand() * tau,
      rand() * 0.52,
      rand() * 0.53,
    );
  }
  for (let i = 0; i < 7; i++)
    b.beam(
      0x332127,
      v(rand() - 0.5, 0.094, rand() - 0.5),
      v(rand() - 0.5, rand() * 0.57 + 0.176, rand() - 0.5),
      0.052,
      6,
    );
  return b.build();
}
type Fall = {
  root: Node3D;
  body: Mesh3D;
  legs: Mesh3D[];
  piece: Piece;
  age: number;
  yaw: number;
  pose: number;
  start: number;
};
export const remainsLimit = 48;
export class Aftermath {
  private templates = new Map<string, Mesh3D>();
  private falling: Fall[] = [];
  private settled: Node3D[] = [];
  constructor(private scene: Scene3D) {}
  /** Build the settled poses ahead of the first casualty. */
  prepare() {
    const out: Mesh3D[] = [];
    const keep = (key: string, build: () => Mesh3D) => {
      if (!this.templates.has(key)) this.templates.set(key, build());
      out.push(this.templates.get(key)!);
    };
    for (const [kind, side] of [
      ["guard", 1],
      ["guard", 2],
      ["sage", 1],
      ["sage", 2],
      ["worker", 1],
    ] as const)
      for (const pose of [-1, 1]) keep(kind + side + ":" + pose, () => fallen(kind, side, pose));
    keep("stain", stain);
    keep("rubble", rubble);
    return out;
  }
  get count() {
    return this.settled.length;
  }
  private instance(parent: Node3D, key: string, build: () => Mesh3D) {
    let model = this.templates.get(key);
    if (!model) {
      model = build();
      this.templates.set(key, model);
    }
    const m = parent.add(new Mesh3D(model.geometry, model.material));
    m.castShadow = false;
    return m;
  }
  drop(piece: Piece, root: Node3D, body: Mesh3D, legs: Mesh3D[]) {
    const pose = piece.id % 2 ? 1 : -1;
    let yaw = (piece.lastHit?.bearing ?? root.rotation.y) + pose * (0.18 + (piece.id % 7) * 0.105);
    // Keep the entire length of a fallen model on the narrow bridge deck.
    if (deck(piece.x, piece.z) > 0) yaw = Math.sin(yaw) > 0 ? Math.PI / 2 : -Math.PI / 2;
    else if (piece.unit) {
      // Spread nearby casualties without relocating the feet or changing pathfinding.
      const candidates = [0, 0.68 * pose, -0.68 * pose, 1.22 * pose, -1.22 * pose];
      for (const angle of candidates) {
        const x = piece.x - 0.61 * Math.sin(yaw + angle),
          z = piece.z - 0.61 * Math.cos(yaw + angle);
        if (this.settled.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 0.54)) continue;
        if (
          this.falling.some(
            (f) => (f.piece.x - 0.61 * Math.sin(f.yaw) - x) ** 2 + (f.piece.z - 0.61 * Math.cos(f.yaw) - z) ** 2 < 0.54,
          )
        )
          continue;
        yaw += angle;
        break;
      }
    }
    this.falling.push({ root, body, legs, piece, age: 0, yaw, pose, start: root.rotation.y });
  }
  private settle(f: Fall) {
    const { piece: p, yaw, pose } = f;
    const base = this.scene.world3D.add(new Node3D());
    const x = p.x - (p.unit ? 0.61 : 0) * Math.sin(yaw);
    const z = p.z - (p.unit ? 0.61 : 0) * Math.cos(yaw);
    const h = p.unit ? deck(x, z) : 0;
    base.setPosition(x, h + (h ? 0.026 : 0.014) + (p.id % 9) * 0.001, z);
    if (h) base.rotation.z = -0.039 * x;
    const pivot = base.add(new Node3D());
    pivot.rotation.y = yaw;
    if (p.unit) {
      pivot.setScale(1.13);
      this.instance(pivot, p.kind + p.side + ":" + pose, () => fallen(p.kind, p.side, pose)).tint = 0xf3e7e9;
      this.instance(pivot, "stain", stain)
        .setPosition(0.14 * pose, 0, -0.331)
        .setScale(1.37, 1, 1.45);
    } else this.instance(pivot, "rubble", rubble).setScale(p.r);
    this.settled.push(base);
    if (this.settled.length > remainsLimit) this.scene.world3D.remove(this.settled.shift()!);
  }
  update(dt: number) {
    if (!this.falling.length) return;
    this.falling = this.falling.filter((f) => {
      const { piece: p, root, body, legs, pose, yaw, start } = f;
      // Masonry takes longer to come down than a soldier.
      const t = clamp((f.age += dt) / (p.unit ? 0.54 : 1.45), 0, 1);
      if (p.unit) {
        const twist = Math.atan2(Math.sin(yaw - start), Math.cos(yaw - start));
        root.rotation.y = start + twist * (1 - (1 - t) ** 3);
        const k = t * t * (2 - t);
        body.rotation.set(-1.57 * k, 0, 0.11 * pose * Math.sin(t * Math.PI));
        body.setPosition(0, 0.202 * k - 0.15 * Math.sin(t * Math.PI), 0.286 * k);
        for (const [i, m] of legs.entries()) {
          m.rotation.x = -1.57 * k;
          m.x = (i ? 1 : -1) * (0.119 + 0.126 * k);
          m.z = 0.286 * k;
          m.y = 0.104 * k;
        }
      } else {
        const fall = t * t * (1.6 - 0.6 * t),
          quake = (1 - t) * 0.045;
        body.scale.y = Math.max(0.05, p.progress * (1 - 0.72 * fall));
        body.y = -p.r * 0.9 * fall;
        body.x = Math.sin(f.age * 61) * quake;
        body.z = Math.cos(f.age * 47) * quake;
        body.rotation.z = 0.2 * pose * fall;
        body.rotation.x = 0.1 * fall;
      }
      if (t < 1) return true;
      this.scene.world3D.remove(root);
      this.settle(f);
      return false;
    });
  }
  reset() {
    for (const f of this.falling) this.scene.world3D.remove(f.root);
    for (const n of this.settled) this.scene.world3D.remove(n);
    this.settled = [];
    this.falling = [];
  }
  dispose() {
    this.reset();
    for (const model of this.templates.values()) {
      model.geometry.dispose();
      model.material.map?.dispose();
    }
    this.templates.clear();
  }
}
