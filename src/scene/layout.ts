// UI layout helpers: anchoring to screen edges (so UI holds at any aspect ratio),
// simple row and column containers, and keyboard focus for menus.

import type { DrawContext } from "./draw.ts";
import { matApply } from "../render/types.ts";
import { Node, Node2D, layerMatrix } from "./node.ts";
import { Control } from "./ui.ts";

export type AnchorX = "left" | "center" | "right" | "stretch";
export type AnchorY = "top" | "center" | "bottom" | "stretch";

export interface AnchorOptions {
  x?: AnchorX;
  y?: AnchorY;
  /** Offset from the anchor point in logical units. */
  dx?: number;
  dy?: number;
  /** Size of the anchored box, so "right" and "bottom" align its far edge. */
  w?: number;
  h?: number;
  /** Keep this far from the edges, as a fixed margin. */
  safe?: number;
  /** Also stay clear of the notch, rounded corners and home bar on the edges it is anchored to. */
  safeArea?: boolean;
  /**
   * Width and height as a fraction of the screen (0.5 is half of it), instead of `w` and `h`.
   * With "stretch" the box runs from edge to edge, less `safe` and the insets.
   */
  wFrac?: number;
  hFrac?: number;
  /** Limits on a stretched or fractional size; a stretched box that hits `maxW` is centred. */
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  /** Called when the box's size changes, to lay its children out again. */
  onLayout?: (w: number, h: number) => void;
}

/**
 * A group positioned relative to the screen. Children are laid out in the group's own
 * space, so a HUD corner or a centred menu moves as one when the viewport changes.
 */
export class Anchor extends Node2D {
  ax: AnchorX;
  ay: AnchorY;
  dx: number;
  dy: number;
  w: number;
  h: number;
  safe: number;
  safeArea: boolean;
  wFrac: number | null;
  hFrac: number | null;
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
  onLayout: ((w: number, h: number) => void) | null;

  constructor(opts: AnchorOptions = {}) {
    super();
    this.wFrac = opts.wFrac ?? null;
    this.hFrac = opts.hFrac ?? null;
    this.minW = opts.minW ?? 0;
    this.maxW = opts.maxW ?? Infinity;
    this.minH = opts.minH ?? 0;
    this.maxH = opts.maxH ?? Infinity;
    this.onLayout = opts.onLayout ?? null;
    this.ax = opts.x ?? "left";
    this.ay = opts.y ?? "top";
    this.dx = opts.dx ?? 0;
    this.dy = opts.dy ?? 0;
    this.w = opts.w ?? 0;
    this.h = opts.h ?? 0;
    this.safe = opts.safe ?? 0;
    this.safeArea = opts.safeArea ?? false;
  }

  /** Recompute the position from the scene's size. Called each frame; cheap. */
  place(width: number, height: number): void {
    const scene = this.scene;
    let inUI = false;
    if (scene) {
      for (let p: Node | null = this; p; p = p.parent) {
        if (p === scene.ui) { width = scene.uiWidth; height = scene.uiHeight; inUI = true; break; }
      }
    }
    const [t, r, b, l] = this.safeArea && scene ? (inUI ? scene.uiInsets : (scene.attachedApp?.safeInsets ?? [0, 0, 0, 0])) : [0, 0, 0, 0];
    // Sizes that follow the screen: a fraction of it, or stretched between two edges.
    const roomW = Math.max(0, width - 2 * this.safe - l - r),
      roomH = Math.max(0, height - 2 * this.safe - t - b);
    const oldW = this.w,
      oldH = this.h;
    if (this.ax === "stretch" || this.wFrac !== null) this.w = Math.max(this.minW, Math.min(this.maxW, this.ax === "stretch" && this.wFrac === null ? roomW : Math.min(roomW, width * (this.wFrac ?? 1))));
    if (this.ay === "stretch" || this.hFrac !== null) this.h = Math.max(this.minH, Math.min(this.maxH, this.ay === "stretch" && this.hFrac === null ? roomH : Math.min(roomH, height * (this.hFrac ?? 1))));
    // A stretched box narrower than the room (maxW, wFrac) sits in the middle of it.
    this.x = this.ax === "left" ? this.safe + l + this.dx : this.ax === "right" ? width - this.safe - r - this.w + this.dx : this.ax === "stretch" ? Math.round(this.safe + l + (roomW - this.w) / 2) + this.dx : Math.round((width - this.w) / 2) + this.dx;
    this.y = this.ay === "top" ? this.safe + t + this.dy : this.ay === "bottom" ? height - this.safe - b - this.h + this.dy : this.ay === "stretch" ? Math.round(this.safe + t + (roomH - this.h) / 2) + this.dy : Math.round((height - this.h) / 2) + this.dy;
    if ((this.w !== oldW || this.h !== oldH) && this.onLayout) this.onLayout(this.w, this.h);
  }

  override ready(): void {
    const s = this.scene;
    if (s) this.place(s.width, s.height);
  }

  override update(): void {
    const s = this.scene;
    if (s) this.place(s.width, s.height);
  }

  override drawTree(ctx: DrawContext): void {
    this.place(ctx.width, ctx.height);
    super.drawTree(ctx);
  }
}

/** The box a node occupies in a container, and where the node's own origin sits inside it. */
export interface LayoutBox {
  w: number;
  h: number;
  /** Offset of the node's origin from the box's left and top edges. */
  ox: number;
  oy: number;
}

/**
 * The box a child reports for layout. Nodes that know better implement `layoutBox()`:
 * text aligned "center" or "right" draws around its origin, and containers with an
 * `origin` sit around theirs. Otherwise controls and panels have w/h, labels have width.
 */
export function layoutBox(n: Node): LayoutBox {
  if (n instanceof Row || n instanceof Column) n.layout();
  const o = n as unknown as { layoutBox?: () => LayoutBox; w?: number; h?: number; width?: number; height?: number; textHeight?: number };
  if (typeof o.layoutBox === "function") return o.layoutBox();
  const w = o.w ?? o.width ?? 0;
  const h = o.h ?? o.textHeight ?? o.height ?? 0;
  return { w, h, ox: 0, oy: 0 };
}

/** Where text sits relative to its origin for each alignment. */
export function textBox(w: number, h: number, align: "left" | "center" | "right"): LayoutBox {
  return { w, h, ox: align === "center" ? w / 2 : align === "right" ? w : 0, oy: 0 };
}

export type Origin = "start" | "center" | "end";

export interface StackOptions {
  gap?: number;
  /** Cross-axis alignment of the children. */
  align?: Origin;
  /**
   * Where the container's own origin sits in its box. "center" makes a stack self-centring,
   * so under a centred Anchor it needs no offsets.
   */
  origin?: Origin;
  /** Re-run layout every frame (default), so text that reflows or children added later stay placed. */
  auto?: boolean;
  /** Lay children out from the end: a Row runs right to left, for right-to-left locales. */
  reverse?: boolean;
  /**
   * Longest a line may run along the main axis before the next child starts a new one: a
   * Column then flows into side-by-side columns, a Row into rows. 0 (the default) never wraps.
   */
  wrap?: number;
  /** Space between wrapped lines; `gap` by default. */
  lineGap?: number;
}

/** True while a stack lays itself out to draw: the stacks inside it are laid out with it. */
let drawing = false;

function layoutToDraw(n: { layout(): unknown }): void {
  const outer = drawing;
  drawing = true;
  try {
    n.layout();
  } finally {
    drawing = outer;
  }
}

function fraction(o: Origin): number {
  return o === "start" ? 0 : o === "end" ? 1 : 0.5;
}

/** Shared placement for rows and columns; `main` is the axis children stack along. */
abstract class Stack extends Node2D {
  gap: number;
  align: Origin;
  origin: Origin;
  auto: boolean;
  reverse: boolean;
  wrap: number;
  lineGap: number | null;
  /** How many lines the last layout used: 1 unless `wrap` split the children. */
  lines = 1;
  w = 0;
  h = 0;
  /** Laid out for this draw by the stack around it. */
  private _placed = false;

  constructor(opts: StackOptions, x: number, y: number) {
    super(x, y);
    this.gap = opts.gap ?? 8;
    this.align = opts.align ?? "start";
    this.origin = opts.origin ?? "start";
    this.auto = opts.auto ?? true;
    this.reverse = opts.reverse ?? false;
    this.wrap = opts.wrap ?? 0;
    this.lineGap = opts.lineGap ?? null;
  }

  protected abstract main: "x" | "y";

  /** Place every child. Called for you each frame unless `auto` is false. */
  layout(): this {
    this._placed = drawing;
    const boxes = this.children.map((c) => layoutBox(c));
    const cross = this.main === "x" ? "h" : "w";
    const along = this.main === "x" ? "w" : "h";
    const f = fraction(this.align);
    const order = this.children.map((_, i) => i);
    if (this.reverse) order.reverse();
    // Split into lines: one, unless `wrap` caps how far a line may run.
    const lines: number[][] = [];
    let line: number[] = [];
    let run = 0;
    for (const i of order) {
      const len = boxes[i][along];
      if (this.wrap > 0 && line.length && run + this.gap + len > this.wrap) {
        lines.push(line);
        line = [];
        run = 0;
      }
      run += (line.length ? this.gap : 0) + len;
      line.push(i);
    }
    if (line.length || !lines.length) lines.push(line);
    const lineGap = this.lineGap ?? this.gap;
    let total = 0,
      offset = 0;
    for (const ln of lines) {
      let extent = 0;
      for (const i of ln) extent = Math.max(extent, boxes[i][cross]);
      let pos = 0;
      for (const i of ln) {
        const c = this.children[i];
        const b = boxes[i];
        if (c instanceof Node2D) {
          // Round the origin's final position, so odd-width text still lands on a whole pixel.
          const side = offset + (extent - b[cross]) * f;
          if (this.main === "x") {
            c.x = Math.round(pos + b.ox);
            c.y = Math.round(side + b.oy);
          } else {
            c.y = Math.round(pos + b.oy);
            c.x = Math.round(side + b.ox);
          }
        }
        pos += b[along] + this.gap;
      }
      total = Math.max(total, pos - this.gap);
      offset += extent + lineGap;
    }
    this.lines = lines.length;
    total = Math.max(0, total);
    const extent = Math.max(0, offset - lineGap);
    if (this.main === "x") {
      this.w = total;
      this.h = extent;
    } else {
      this.w = extent;
      this.h = total;
    }
    // Shift everything so the container's origin lands where `origin` says.
    const sx = Math.round(this.w * fraction(this.origin));
    const sy = Math.round(this.h * fraction(this.origin));
    if (sx || sy) {
      for (const c of this.children) {
        if (c instanceof Node2D) {
          c.x -= sx;
          c.y -= sy;
        }
      }
    }
    return this;
  }

  layoutBox(): LayoutBox {
    return { w: this.w, h: this.h, ox: Math.round(this.w * fraction(this.origin)), oy: Math.round(this.h * fraction(this.origin)) };
  }

  override ready(): void {
    this.layout();
  }

  override drawTree(ctx: DrawContext): void {
    if (this.auto && !this._placed) layoutToDraw(this);
    this._placed = false;
    super.drawTree(ctx);
  }
}

/** Lays children out left to right. */
export class Row extends Stack {
  protected main = "x" as const;

  constructor(opts: StackOptions = {}, x = 0, y = 0) {
    super(opts, x, y);
  }
}

/** Lays children out top to bottom. */
export class Column extends Stack {
  protected main = "y" as const;

  constructor(opts: StackOptions = {}, x = 0, y = 0) {
    super(opts, x, y);
  }
}

export type FocusDirection = "up" | "down" | "left" | "right";

export interface FocusOptions {
  /** "up", "down", "left" and "right" go to the nearest control that way, for grids; by default "up" and "down" step through the list. */
  directional?: boolean;
  /** Scroll lists so a control reached with the keys is in view; true by default. */
  followScroll?: boolean;
}

/** A control's box on screen: left, top, right, bottom. */
function boxOf(c: Control): [number, number, number, number] {
  const { m } = layerMatrix(c);
  const p = [matApply(m, 0, 0), matApply(m, c.w, 0), matApply(m, 0, c.h), matApply(m, c.w, c.h)];
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * Keyboard and gamepad focus for a list of controls. Feed it the scene's actions:
 * `focus.onAction(name, pressed)` with "up", "down" and "confirm". For a grid, pass
 * `{ directional: true }` and feed it "left" and "right" too.
 */
export class FocusGroup {
  index = -1;

  constructor(
    public items: Control[] = [],
    public wrap = true,
    options: FocusOptions = {},
  ) {
    this.directional = options.directional ?? false;
    this.followScroll = options.followScroll ?? true;
  }

  directional: boolean;
  followScroll: boolean;

  get current(): Control | null {
    const control = this.items[this.index];
    return control && this.usable(control) ? control : null;
  }

  private usable(control: Control): boolean {
    if (control.disabled) return false;
    for (let node: Node | null = control; node; node = node.parent) {
      if (!node.visible || (node instanceof Control && node.disabled)) return false;
    }
    return true;
  }

  /** Read the focused control's text through the screen reader when one is on. */
  announce = true;

  set(i: number): void {
    for (const c of this.items) c.focused = false;
    this.index = -1;
    if (i < 0 || i >= this.items.length) return;
    for (let step = 0; step < this.items.length; step++) {
      const candidate = (i + step) % this.items.length;
      if (this.usable(this.items[candidate])) { this.index = candidate; break; }
    }
    const c = this.current;
    if (c) {
      c.focused = true;
      const label = (c as { text?: string; label?: string }).text ?? (c as { label?: string }).label;
      if (this.announce && label && c.scene) c.scene.app.accessibility.announce(label);
    }
  }

  move(dir: 1 | -1): void {
    if (this.items.length === 0) return;
    let i = this.index < 0 ? (dir > 0 ? -1 : this.items.length) : this.index;
    for (let step = 0; step < this.items.length; step++) {
      i += dir;
      if (i < 0 || i >= this.items.length) {
        if (!this.wrap) return;
        i = (i + this.items.length) % this.items.length;
      }
      if (this.usable(this.items[i])) { this.set(i); this.reveal(); return; }
    }
  }

  /**
   * Focus the nearest usable control in a direction, by where the controls are on screen. When
   * there is none, `wrap` comes in from the far side of the same row or column. True when it moved.
   */
  moveToward(dir: FocusDirection, wrap = this.wrap): boolean {
    const from = this.index;
    const start = this.current ?? this.items[from];
    if (!start) {
      this.move(dir === "down" || dir === "right" ? 1 : -1);
      return this.index !== from;
    }
    const sideways = dir === "left" || dir === "right";
    const sign = dir === "right" || dir === "down" ? 1 : -1;
    // Each box as [near, far] along the direction and [low, high] across it.
    const span = (c: Control): [number, number, number, number] => {
      const [x0, y0, x1, y1] = boxOf(c);
      const [a0, a1, c0, c1] = sideways ? [x0, x1, y0, y1] : [y0, y1, x0, x1];
      return sign > 0 ? [a0, a1, c0, c1] : [-a1, -a0, c0, c1];
    };
    const [near, far, low, high] = span(start);
    let best = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    let opposite = -1;
    let oppositeAt = near;
    this.items.forEach((c, i) => {
      if (c === start || !this.usable(c)) return;
      const [n, f, l, h] = span(c);
      const across = Math.max(0, l - high, low - h);
      const level = Math.min(high, h) - Math.max(low, l) > 0;
      if (level && n < oppositeAt) {
        oppositeAt = n;
        opposite = i;
      }
      if (!((near < n || far <= n) && far < f)) return;
      // A little for being off centre, so of two equally close the straighter one wins. Along a
      // row, anything level comes before anything above or below.
      const score = Math.max(0, n - far) + across * 3 + Math.abs((l + h - low - high) / 2) * 0.1 + (sideways && !level ? 1e6 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0 && wrap) best = opposite;
    if (best < 0) return false;
    this.set(best);
    this.reveal();
    return true;
  }

  /** Scroll every list around the focused control, innermost first, until it shows. */
  private reveal(): void {
    const c = this.current;
    if (!c || !this.followScroll) return;
    for (let p = c.parent; p; p = p.parent) (p as { scrollToControl?(c: Node2D): void }).scrollToControl?.(c);
  }

  /** Returns true when the action was consumed. */
  onAction(name: string, pressed: boolean): boolean {
    if (!pressed) return false;
    if (this.directional && (name === "up" || name === "down" || name === "left" || name === "right")) return this.moveToward(name);
    if (name === "down" || name === "next") {
      this.move(1);
      return true;
    }
    if (name === "up" || name === "prev") {
      this.move(-1);
      return true;
    }
    if (name === "confirm" && this.current) {
      this.current.onPress();
      return true;
    }
    return false;
  }
}


/** Padding around one child; its box is the child's plus the margins. */
export class Margin extends Node2D {
  constructor(
    public pad: number | { top: number; right: number; bottom: number; left: number } = 8,
    x = 0,
    y = 0,
  ) {
    super(x, y);
  }

  private get pads(): { top: number; right: number; bottom: number; left: number } {
    return typeof this.pad === "number" ? { top: this.pad, right: this.pad, bottom: this.pad, left: this.pad } : this.pad;
  }

  layout(): this {
    const p = this.pads;
    for (const c of this.children) {
      if (c instanceof Node2D) {
        const b = layoutBox(c);
        c.x = p.left + b.ox;
        c.y = p.top + b.oy;
      }
    }
    return this;
  }

  layoutBox(): LayoutBox {
    const p = this.pads;
    let w = 0;
    let h = 0;
    for (const c of this.children) {
      const b = layoutBox(c);
      w = Math.max(w, b.w);
      h = Math.max(h, b.h);
    }
    return { w: w + p.left + p.right, h: h + p.top + p.bottom, ox: 0, oy: 0 };
  }

  override ready(): void {
    this.layout();
  }

  override drawTree(ctx: DrawContext): void {
    layoutToDraw(this);
    super.drawTree(ctx);
  }
}

/** Shows one child at a time; `show(index)` or `show(name)` switches. Its box is the largest child's. */
export class Pages extends Node2D {
  private current = 0;

  get index(): number {
    return this.current;
  }

  show(which: number | string): void {
    const i = typeof which === "number" ? which : this.children.findIndex((c) => c.name === which);
    if (i < 0 || i >= this.children.length) return;
    this.current = i;
    this.children.forEach((c, k) => {
      c.visible = k === i;
    });
  }

  override ready(): void {
    this.show(this.current);
  }

  layoutBox(): LayoutBox {
    let w = 0;
    let h = 0;
    for (const c of this.children) {
      const b = layoutBox(c);
      w = Math.max(w, b.w);
      h = Math.max(h, b.h);
    }
    return { w, h, ox: 0, oy: 0 };
  }
}

/**
 * A row of buttons over a Pages: pressing a tab shows its page. `tabs.add(label, page)` builds
 * both; the focus group moves along the tabs with left and right.
 */
export class Tabs extends Column {
  readonly bar: Row;
  readonly pages: Pages;
  readonly focus = new FocusGroup([], true);
  private readonly buttons: Control[] = [];
  onChange: ((index: number, name: string) => void) | null = null;

  constructor(
    private readonly makeButton: (label: string, onPress: () => void) => Control,
    opts: StackOptions = {},
    x = 0,
    y = 0,
  ) {
    super(opts, x, y);
    this.bar = this.add(new Row({ gap: opts.gap ?? 8 }));
    this.pages = this.add(new Pages());
  }

  /** Add a tab; the page is named after the label. */
  tab(label: string, page: Node2D): this {
    const index = this.buttons.length;
    page.name = label;
    const button = this.bar.add(this.makeButton(label, () => this.select(index)));
    this.buttons.push(button);
    this.focus.items = this.buttons;
    this.pages.add(page);
    // Only the selected page shows; a page added later starts hidden.
    this.pages.show(this.pages.index);
    if (index === 0) this.focus.set(0);
    return this;
  }

  get selected(): number {
    return this.pages.index;
  }

  select(index: number): void {
    this.pages.show(index);
    this.focus.set(index);
    this.onChange?.(index, this.pages.children[index]?.name ?? "");
  }

  /** Left and right move between tabs; returns true when consumed. */
  onAction(name: string, pressed: boolean): boolean {
    if (!pressed) return false;
    if (name === "left" || name === "prev") {
      this.select((this.selected + this.buttons.length - 1) % this.buttons.length);
      return true;
    }
    if (name === "right" || name === "next") {
      this.select((this.selected + 1) % this.buttons.length);
      return true;
    }
    return false;
  }
}
