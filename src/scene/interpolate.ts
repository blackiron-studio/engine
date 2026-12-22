// Drawing between fixed steps. The simulation runs at a fixed rate (60 steps a second), so on a
// 90, 120 or 144 Hz screen some frames would show the same step twice and motion would judder.
// With interpolation on, every frame is drawn part of the way from the step before last to the
// last one. Only drawing sees those in-between poses: x, y, rotation and the rest always hold the
// real ones, so game logic, hit tests and replays do not depend on the screen.

import type { Scene } from "./scene.ts";

/** What of a node or camera is blended. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

/**
 * The frame being drawn, for the code that places nodes. `on` only while an App with
 * interpolation enabled draws; `step` names the last fixed step.
 */
export const drawnFrame = { on: false, alpha: 1, step: 0 };

/** Where a node was before and after a fixed step. */
export class StepTrack {
  /** The step each pose belongs to; a node added, moved to another parent or reset during it has none to start from. */
  private from = -1;
  private to = -1;
  private readonly a: Pose = { x: 0, y: 0, z: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  private readonly b: Pose = { x: 0, y: 0, z: 0, rotation: 0, scaleX: 1, scaleY: 1 };
  private readonly out: Pose = { x: 0, y: 0, z: 0, rotation: 0, scaleX: 1, scaleY: 1 };

  begin(step: number, p: Readonly<Pose>): void {
    this.from = step;
    copy(this.a, p);
  }

  end(step: number, p: Readonly<Pose>): void {
    if (this.from !== step) return;
    this.to = step;
    copy(this.b, p);
  }

  /** Draw the next frame at the real pose. */
  reset(): void {
    this.from = this.to = -1;
  }

  /** The pose to draw; `live` itself when there is nothing to blend. The result is reused by the next call. */
  drawn(live: Readonly<Pose>): Readonly<Pose> {
    if (this.to !== drawnFrame.step) return live;
    const { a, b, out } = this;
    const t = drawnFrame.alpha;
    // A value changed since the step (a pointer drag, a layout, a resize) is drawn as it is.
    out.x = live.x === b.x ? a.x + (b.x - a.x) * t : live.x;
    out.y = live.y === b.y ? a.y + (b.y - a.y) * t : live.y;
    out.z = live.z === b.z ? a.z + (b.z - a.z) * t : live.z;
    out.rotation = live.rotation === b.rotation && a.rotation !== b.rotation ? a.rotation + shortWay(b.rotation - a.rotation) * t : live.rotation;
    // A flip (a scale changing sign) switches at once instead of squashing through zero.
    out.scaleX = live.scaleX === b.scaleX && a.scaleX * b.scaleX > 0 ? a.scaleX + (b.scaleX - a.scaleX) * t : live.scaleX;
    out.scaleY = live.scaleY === b.scaleY && a.scaleY * b.scaleY > 0 ? a.scaleY + (b.scaleY - a.scaleY) * t : live.scaleY;
    return out;
  }
}

function copy(to: Pose, p: Readonly<Pose>): void {
  to.x = p.x;
  to.y = p.y;
  to.z = p.z;
  to.rotation = p.rotation;
  to.scaleX = p.scaleX;
  to.scaleY = p.scaleY;
}

/** The same turn, at most half a circle either way. */
function shortWay(d: number): number {
  return d - Math.PI * 2 * Math.round(d / (Math.PI * 2));
}

/** The App's switch for drawing between steps, and how far between them the frame is. */
export class Interpolation {
  enabled = false;
  /** How far the frame being drawn is from the previous fixed step (0) to the last one (1). 1 when off. */
  alpha = 1;
  /** Counts fixed steps, to tell poses of the last step from older ones. */
  step = 0;
  private scene: Scene | null = null;

  /** @internal Before a fixed step: remember where everything in the scene is. */
  beginStep(scene: Scene | null): void {
    this.step++;
    this.scene = this.enabled ? scene : null;
    this.scene?._trackStep(this.step, false);
  }

  /** @internal After it, physics included; nothing to blend when the scene changed meanwhile. */
  endStep(scene: Scene | null): void {
    if (this.scene && this.scene === scene) scene._trackStep(this.step, true);
    this.scene = null;
  }

  /** @internal */
  beginDraw(): void {
    drawnFrame.on = this.enabled;
    drawnFrame.alpha = this.alpha;
    drawnFrame.step = this.step;
  }

  /** @internal */
  endDraw(): void {
    drawnFrame.on = false;
  }
}
