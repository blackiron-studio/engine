// Lightning over the sea: a forked bolt far out, a flicker in the sky and across the deck, and the
// thunder that follows it.

import { Material3D, Mesh3D, type Environment3D, type Geometry3D, type Node3D } from "@blackiron-studio/engine/three";
import { Sculpt, type V3 } from "./sculpt.ts";

/** The player's system asks for less motion: no lightning, shake or view punch. */
export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const noise = (seed: number) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

/** A forked bolt 300 m out on -z, from the cloud to the water. */
function fork(seed: number): Geometry3D {
  const r = noise(seed),
    s = new Sculpt();
  const run = (x: number, y: number, end: number, w: number, depth: number): void => {
    const pts: V3[] = [[x, y, -300]],
      radii = [w];
    while (y > end) {
      x += (r() - 0.5) * 13;
      y -= 3 + r() * 7;
      pts.push([x, Math.max(end, y), -300 + (r() - 0.5) * 6]);
      radii.push(w * Math.max(0.25, depth ? 1 - pts.length / 11 : 1));
      if (!depth && r() < 0.3) run(x, y, y - 18 - r() * 30, w * 0.45, 1);
      if (depth && pts.length > 10) break;
    }
    if (pts.length > 1) s.tube(pts, radii, 5);
  };
  run((r() - 0.5) * 30, 132, -9, 0.62, 0);
  return s.buildOne()!;
}
const forks: (Geometry3D | undefined)[] = [];

export class Lightning {
  private readonly bolts: Mesh3D[];
  private readonly base: number;
  private readonly r = noise(4242);
  private next = 3.2;
  private age = 9;
  private boom = -1;
  private live = 0;
  /** True for the one update in which the thunder arrives. */
  thunder = false;
  constructor(
    parent: Node3D,
    private readonly env: Environment3D,
    private readonly sky: Mesh3D,
  ) {
    this.base = env.ambientIntensity;
    const glow = new Material3D({ color: 0xe6f4ff, emissive: 0xbfe4ff, emissiveIntensity: 2.5, shading: "unlit", fog: false });
    this.bolts = [0, 1, 2].map((i) => {
      const m = parent.add(new Mesh3D((forks[i] ??= fork(31 + i * 17)), glow));
      m.castShadow = m.receiveShadow = m.visible = false;
      return m;
    });
  }
  /** `calm` keeps the distant thunder but none of the flicker. */
  update(dt: number, calm: boolean): void {
    this.thunder = false;
    this.next -= dt;
    this.age += dt;
    if (this.next <= 0) {
      this.next = 7 + this.r() * 10;
      this.age = 0;
      this.boom = 0.9 + this.r() * 1.6;
      this.live = Math.floor(this.r() * 3);
      // Mostly to the north, where the glass and the open sky are.
      this.bolts[this.live].rotation.y = (this.r() - 0.5) * 2.4;
    }
    if (this.boom > 0 && (this.boom -= dt) <= 0) this.thunder = true;
    // Two strokes and a tail.
    const t = this.age,
      flash = calm ? 0 : t < 0.07 ? 1 : t < 0.12 ? 0.25 : t < 0.2 ? 0.8 : Math.max(0, 0.6 * (1 - (t - 0.2) / 0.45));
    for (const [i, b] of this.bolts.entries()) b.visible = !calm && i === this.live && t < 0.24 && !(t > 0.08 && t < 0.12);
    // Short of white: a clipped sky smears colour into the wet reflections.
    this.sky.glow = flash * 0.5;
    this.env.ambientIntensity = this.base * (1 + flash * 1.8);
  }
}
