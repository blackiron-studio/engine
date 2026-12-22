// On-screen touch controls: a virtual stick on the left and action buttons on the right.
// They press the same named actions as the keyboard, so games need no special code.

import type { App } from "../app/app.ts";
import type { FontSpec } from "../render/types.ts";
import type { DrawContext } from "./draw.ts";
import { type Node, Node2D } from "./node.ts";

/** Controls holding an action down now; empty nearly always. */
const holding = new Set<TouchControls>();

/** @internal Once a frame: let go of what controls hold that no longer update, since they cannot see the finger lift. */
export function releaseIdleTouches(app: App): void {
  for (const t of holding) if (t.scene?.attachedApp === app && !t._live()) t._release();
}

export interface TouchButton {
  action: string;
  label: string;
}

export interface TouchControlsOptions {
  /** Actions pressed by the stick's four directions. */
  stick?: { left: string; right: string; up: string; down: string };
  buttons?: TouchButton[];
  /** Show even without a touch pointer, for testing. */
  always?: boolean;
  size?: number;
  /** The face for the button labels; the 10-unit bitmap font by default, which is small on a phone. */
  font?: FontSpec;
}

interface StickState {
  id: number | null;
  ox: number;
  oy: number;
  dx: number;
  dy: number;
}

export class TouchControls extends Node2D {
  readonly stick: TouchControlsOptions["stick"];
  readonly buttons: TouchButton[];
  readonly always: boolean;
  readonly size: number;
  font: FontSpec | null;
  private st: StickState = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  private held = new Set<string>();
  private buttonDown = new Map<string, number | null>();

  constructor(opts: TouchControlsOptions = {}) {
    super();
    this.stick = opts.stick;
    this.buttons = opts.buttons ?? [];
    this.always = opts.always ?? false;
    this.size = opts.size ?? 48;
    this.font = opts.font ?? null;
    this.name = "touch";
  }

  /** @internal Whether it is shown and running, up to the scene, and that scene is the one in front. */
  _live(): boolean {
    for (let n: Node | null = this; n; n = n.parent) if (!n.visible || n.paused) return false;
    return this.scene !== null && this.scene.attachedApp?.scene === this.scene;
  }

  /** @internal Let go of the stick and every action held. */
  _release(): void {
    const input = this.scene?.attachedApp?.input;
    for (const action of this.held) input?.release(action);
    this.held.clear();
    holding.delete(this);
    this.st = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
  }

  private get active(): boolean {
    const app = this.scene?.app;
    if (!app) return false;
    return this.always || app.pointer.type === "touch";
  }

  private buttonRect(i: number, w: number, h: number): { x: number; y: number; r: number } {
    const r = this.size * 0.55;
    const x = w - this.size * 1.2 - i * this.size * 1.4;
    const y = h - this.size * 1.2;
    return { x, y, r };
  }

  override update(): void {
    const app = this.scene?.app;
    if (!app) return;
    const active = this.active && this._live();
    const scene = this.scene;
    if (!scene) return;
    // In the units of the layer the controls draw in: UI units inside a grown `ui` layer.
    const area = scene.areaOf(this);
    const w = area.width;
    const h = area.height;
    const touches = new Map<number, { x: number; y: number }>();
    for (const [id, t] of app.pointer.touches) touches.set(id, area.ui ? scene.toUI(t.x, t.y) : t);
    const dead = this.size * 0.25;
    const press = (a: string) => {
      if (!this.held.has(a)) {
        this.held.add(a);
        holding.add(this);
        app.input.press(a);
      }
    };
    const release = (a: string) => {
      if (this.held.has(a)) {
        this.held.delete(a);
        app.input.release(a);
      }
    };
    if (!active) {
      this._release();
      return;
    }
    // Stick: the first touch on the left half owns it until it lifts.
    if (this.stick) {
      if (this.st.id !== null && !touches.has(this.st.id)) this.st.id = null;
      if (this.st.id === null) {
        for (const [id, t] of touches) {
          if (t.x < w / 2 && t.y > h * 0.3) {
            this.st = { id, ox: t.x, oy: t.y, dx: 0, dy: 0 };
            break;
          }
        }
      }
      if (this.st.id !== null) {
        const t = touches.get(this.st.id);
        if (t) {
          this.st.dx = Math.max(-this.size, Math.min(this.size, t.x - this.st.ox));
          this.st.dy = Math.max(-this.size, Math.min(this.size, t.y - this.st.oy));
        }
      } else {
        this.st.dx = 0;
        this.st.dy = 0;
      }
      const s = this.stick;
      if (this.st.dx < -dead) press(s.left);
      else release(s.left);
      if (this.st.dx > dead) press(s.right);
      else release(s.right);
      if (this.st.dy < -dead) press(s.up);
      else release(s.up);
      if (this.st.dy > dead) press(s.down);
      else release(s.down);
    }
    // Buttons: any touch inside the circle holds it.
    this.buttons.forEach((b, i) => {
      const { x, y, r } = this.buttonRect(i, w, h);
      let down = false;
      for (const t of touches.values()) if ((t.x - x) ** 2 + (t.y - y) ** 2 <= r * r) down = true;
      if (down) press(b.action);
      else release(b.action);
    });
  }

  override render(ctx: DrawContext): void {
    if (!this.active) return;
    const area = this.scene?.areaOf(this);
    const w = area?.width ?? ctx.width;
    const h = area?.height ?? ctx.height;
    if (this.stick) {
      const ox = this.st.id !== null ? this.st.ox : this.size * 1.4;
      const oy = this.st.id !== null ? this.st.oy : h - this.size * 1.4;
      const k = (this.size * 2.2) / 32;
      ctx.sprite("__ring", ox, oy, { sx: k, sy: k, alpha: 0.35 });
      const kk = (this.size * 0.9) / 64;
      ctx.sprite("__blob", ox + this.st.dx, oy + this.st.dy, { sx: kk, sy: kk, alpha: 0.55 });
    }
    this.buttons.forEach((b, i) => {
      const { x, y, r } = this.buttonRect(i, w, h);
      const k = (r * 2.1) / 32;
      const held = this.held.has(b.action);
      ctx.sprite("__ring", x, y, { sx: k, sy: k, alpha: held ? 0.9 : 0.4 });
      if (this.font) ctx.text(b.label, x, y - ctx.lineHeight(1, this.font) / 2, { align: "center", color: 0xffffff, alpha: held ? 1 : 0.6, font: this.font });
      else ctx.text(b.label, x, y - 4, { align: "center", color: 0xffffff, alpha: held ? 1 : 0.6 });
      // Measured by `auditScreen` and `blackiron screens` like any other tap target.
      if (area?.ui) this.scene?.reportTarget(b.label || b.action, x - r, y - r, r * 2, r * 2);
    });
  }

  override exit(): void {
    this._release();
    this.buttonDown.clear();
  }
}
