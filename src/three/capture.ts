import {
  AnimationClip3D,
  normalizeQuaternion,
  Transform3D,
  type AnimationChannel3D,
  type Quaternion,
} from "./animation.ts";
import type { Node3D } from "./node.ts";

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [x, y, z, w] = a,
    [i, j, k, r] = b;
  return [
    w * i + x * r + y * k - z * j,
    w * j - x * k + y * r + z * i,
    w * k + x * j - y * i + z * r,
    w * r - x * i - y * j - z * k,
  ];
}
export interface CaptureBinding3D {
  /** Source joint name to destination name. Set null to skip. */
  names?: Record<string, string | null>;
  /** Scale positional channels to world units. */
  scale?: number;
  inPlace?: boolean;
  /** Require every non-skipped source joint to exist. */
  strict?: boolean;
  name?: string;
}

/** Bind Y-up BVH motion to matching local joint axes. Apply at rest, before playing other clips. */
export function bindBVH3D(text: string, root: Node3D, options: CaptureBinding3D = {}) {
  const scale = options.scale ?? 1;
  if (!Number.isFinite(scale) || scale <= 0 || text.length > 64 * 1024 * 1024)
    throw RangeError("Invalid BVH size or scale");
  const tokens = /[^\s{}]+|[{}]/g;
  const read = () => {
    const m = tokens.exec(text);
    if (!m) throw Error("Truncated BVH");
    return m[0];
  };
  const expect = (word: string) => {
    if (read() !== word) throw Error("Expected BVH " + word);
  };
  const number = () => {
    const v = Number(read());
    if (!Number.isFinite(v)) throw Error("Invalid BVH number");
    return v;
  };
  const targets = new Map<string, Transform3D | null>();
  for (const t of [...(root instanceof Transform3D ? [root] : []), ...root.findAll(Transform3D)])
    if (t.name) targets.set(t.name, targets.has(t.name) ? null : t);
  const used = new Set<Transform3D>();
  const joints: { names: string[]; target?: Transform3D; rotation?: Float32Array; translation?: Float32Array }[] = [];
  const missing: string[] = [];
  function joint(depth: number) {
    if (depth > 128 || joints.length >= 1024) throw Error("BVH hierarchy limit");
    const src = read(),
      id = options.names && Object.hasOwn(options.names, src) ? options.names[src] : src;
    const node = id === null ? undefined : targets.get(id);
    if (node === null || (node && (used.has(node) || node.matrix)))
      throw Error("Ambiguous or matrix-only BVH target " + id);
    if (node) used.add(node);
    else if (id !== null) missing.push(src);
    expect("{");
    expect("OFFSET");
    number();
    number();
    number();
    expect("CHANNELS");
    const count = number();
    if (!Number.isInteger(count) || count < 0 || count > 6) throw Error("Invalid BVH channels");
    const names = Array.from({ length: count }, read);
    if (new Set(names).size !== count || names.some((n) => !/^[XYZ](position|rotation)$/.test(n)))
      throw Error("Unsupported BVH channel");
    joints.push({ names, target: node });
    for (;;) {
      const key = read();
      if (key === "}") return;
      if (key === "JOINT") joint(depth + 1);
      else if (key === "End") {
        expect("Site");
        expect("{");
        expect("OFFSET");
        number();
        number();
        number();
        expect("}");
      } else throw Error("Unexpected BVH tag " + key);
    }
  }
  expect("HIERARCHY");
  expect("ROOT");
  joint(0);
  if (options.strict && missing.length) throw Error("Unmapped BVH joints: " + missing.join(", "));
  expect("MOTION");
  expect("Frames:");
  const frames = number();
  expect("Frame");
  expect("Time:");
  const dt = number();
  if (!Number.isInteger(frames) || frames < 1 || dt <= 0 || frames * joints.length > 4000000)
    throw RangeError("Invalid BVH duration");
  const times = Float32Array.from({ length: frames }, (_, i) => i * dt),
    channels: AnimationChannel3D[] = [];
  for (const j of joints) {
    const target = j.target;
    if (!target) continue;
    if (j.names.some((n) => n.endsWith("rotation"))) {
      j.rotation = new Float32Array(frames * 4);
      channels.push({ target, times, path: "rotation", values: j.rotation, interpolation: "LINEAR" });
    }
    if ((!options.inPlace || j !== joints[0]) && j.names.some((n) => n.endsWith("position"))) {
      j.translation = new Float32Array(frames * 3);
      channels.push({ target, times, path: "translation", values: j.translation, interpolation: "LINEAR" });
    }
  }
  if (!channels.length) throw Error("No matching BVH channels");
  for (let i = 0; i < frames; i++)
    for (const j of joints) {
      const t = j.target;
      let q: Quaternion = [0, 0, 0, 1];
      if (j.translation && t) j.translation.set([t.x, t.y, t.z], i * 3);
      for (const n of j.names) {
        const value = number(),
          axis = "XYZ".indexOf(n[0]);
        if (n.endsWith("position")) {
          if (j.translation) j.translation[i * 3 + axis] += value * scale;
        } else if (j.rotation) {
          const angle = (value * Math.PI) / 360;
          const delta: Quaternion = [0, 0, 0, Math.cos(angle)];
          delta[axis] = Math.sin(angle);
          q = multiply(q, delta);
        }
      }
      if (t && j.rotation) j.rotation.set(normalizeQuaternion(multiply(t.quaternion, q)), i * 4);
    }
  if (tokens.exec(text)) throw Error("Extra BVH sample data");
  return { clip: new AnimationClip3D(options.name ?? "capture", channels), missing, frames };
}
