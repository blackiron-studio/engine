import { MinHeap } from "../core/grid.ts";
import { Vec3 } from "./math.ts";
/** Sampled 2.5D navigation surface for walkers. null blocks a cell; height changes obey maxStep.
 * Bake with agent-radius clearance in sampleHeight. Overlapping floors require separate grids.
 */
export class NavigationGrid3D {
  private readonly heights: Float32Array;
  constructor(
    readonly width: number,
    readonly depth: number,
    readonly cellSize: number,
    readonly originX: number,
    readonly originZ: number,
    sampleHeight: (x: number, z: number) => number | null,
    readonly maxStep = 0.4,
  ) {
    if (
      ![width, depth, cellSize, originX, originZ, maxStep].every(
        Number.isFinite,
      ) ||
      !Number.isInteger(width) ||
      !Number.isInteger(depth) ||
      width < 1 ||
      depth < 1 ||
      width * depth > 1e6 ||
      cellSize <= 0 ||
      maxStep < 0
    )
      throw new RangeError("Invalid navigation grid");
    this.heights = new Float32Array(width * depth);
    this.cost = new Uint32Array(width * depth);
    this.parents = new Int32Array(width * depth);
    this.stamps = new Int32Array(width * depth);
    for (let z = 0; z < depth; z++)
      for (let x = 0; x < width; x++) {
        const h = sampleHeight(
          originX + (x + 0.5) * cellSize,
          originZ + (z + 0.5) * cellSize,
        );
        if (h !== null && !Number.isFinite(h))
          throw new RangeError("Invalid navigation height");
        this.heights[z * width + x] = h ?? NaN;
      }
  }
  private cell(p: Readonly<Vec3>): number {
    const x = Math.floor((p.x - this.originX) / this.cellSize),
      z = Math.floor((p.z - this.originZ) / this.cellSize);
    return x < 0 || z < 0 || x >= this.width || z >= this.depth
      ? -1
      : z * this.width + x;
  }
  point(i: number): Vec3 {
    return new Vec3(
      this.originX + ((i % this.width) + 0.5) * this.cellSize,
      this.heights[i],
      this.originZ + (Math.floor(i / this.width) + 0.5) * this.cellSize,
    );
  }
  private open = new MinHeap();
  private readonly cost: Uint32Array;
  private readonly parents: Int32Array;
  // A positive stamp marks a queued cell, its negation marks a settled cell.
  private readonly stamps: Int32Array;
  private generation = 0;

  findPath(from: Readonly<Vec3>, to: Readonly<Vec3>, maxVisited = 4096): Vec3[] {
    return this.search(from, to, maxVisited).path;
  }

  /** Like findPath, with an explicit distinction between a sealed route and a visit limit. */
  search(from: Readonly<Vec3>, to: Readonly<Vec3>, maxVisited = 4096): {
    path: Vec3[];
    visited: number;
    status: "found" | "unreachable" | "exhausted" | "invalid";
  } {
    const start = this.cell(from), end = this.cell(to);
    if (!Number.isFinite(this.heights[start]) || !Number.isFinite(this.heights[end]) || !(maxVisited >= 0))
      return { path: [], visited: 0, status: "invalid" };
    if (++this.generation > 0x7fffffff) {
      this.stamps.fill(0);
      this.generation = 1;
    }
    const { open, cost, parents, stamps, generation, width, heights } = this;
    const tx = end % width, tz = Math.floor(end / width);
    open.clear();
    open.push(start, 0);
    stamps[start] = generation;
    cost[start] = 0;
    let visited = 0;
    const enqueue = (at: number, next: number) => {
      const c = cost[at] + 1;
      if (stamps[next] === -generation || (stamps[next] === generation && c >= cost[next]) ||
          !Number.isFinite(heights[next]) || Math.abs(heights[next] - heights[at]) > this.maxStep) return;
      stamps[next] = generation;
      parents[next] = at;
      cost[next] = c;
      const h = Math.abs(next % width - tx) + Math.abs(Math.floor(next / width) - tz);
      // Break ties toward the goal without changing the order of distinct f scores.
      open.push(next, (c + h) * (width + this.depth) + h);
    };
    while (open.size) {
      const at = open.pop();
      if (stamps[at] === -generation) continue;
      if (visited >= maxVisited) return { path: [], visited, status: "exhausted" };
      visited++;
      if (at === end) {
        const path = [this.point(end)];
        for (let i = end; i !== start;) path.push(this.point(i = parents[i]));
        return { path: path.reverse(), visited, status: "found" };
      }
      stamps[at] = -generation;
      const x = at % width;
      if (x + 1 < width) enqueue(at, at + 1);
      if (x > 0) enqueue(at, at - 1);
      if (at + width < heights.length) enqueue(at, at + width);
      if (at >= width) enqueue(at, at - width);
    }
    return { path: [], visited, status: "unreachable" };
  }
}
