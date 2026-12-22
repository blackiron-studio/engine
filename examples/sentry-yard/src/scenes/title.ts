// The title: the yard itself on a wet night, sentries sweeping, the camera drifting, with the
// menu standing to the left of it.

import { TileMapData } from "@blackiron-studio/engine/core";
import { type Anchor, type DrawContext, Node2D } from "@blackiron-studio/engine/scene";
import { TitleScene } from "@blackiron-studio/engine/shell";
import "../art.ts";
import { CELL, TILE } from "../units.ts";
import { BARREL, LAYOUT, LEGEND, levelsOf } from "../yard.ts";
import { HeroView, SentryView } from "./actors.ts";
import { ZOOM, grade } from "./mood.ts";
import { Cone, ConeStain, YardSet } from "./set.ts";

export class YardTitle extends TitleScene {
  override ready(): void {
    super.ready();
    grade(this);
    const calm = this.app.accessibility.reducedMotion;
    const data = TileMapData.fromAscii(LAYOUT, LEGEND);
    const set = new YardSet(this, data, calm);
    set.setFog(() => 2, true);
    const watch = this.world.add(new Watch(this, set, data, calm));
    this.camera.zoom = ZOOM;
    watch.place(0);
    // The menu keeps to the left on a wide screen, over a fall of shadow.
    const wide = this.uiWidth >= 760;
    if (wide) Object.assign(this.panel as Anchor, { ax: "left", dx: Math.max(240, this.uiWidth * 0.26) });
    this.ui.add(new Shade(wide)).zIndex = -1;
    this.app.audio.setMood("menu", { crossfade: 1 });
  }
}

/** Darkness behind the menu so it reads, fading out over the yard. */
class Shade extends Node2D {
  constructor(private readonly side: boolean) {
    super();
  }
  override render(ctx: DrawContext): void {
    const s = this.scene, W = (s?.uiWidth ?? ctx.width) + 400, H = (s?.uiHeight ?? ctx.height) + 400, x = -200, y = -200;
    if (!this.side) { ctx.rect(x, y, W, H, 0x050a10, 0.55); return; }
    const solid = 200 + (W - 400) * 0.2, fall = (W - 400) * 0.42;
    ctx.rect(x, y, solid, H, 0x050a10, 0.84);
    // A hazard strip down the edge of the menu.
    for (let i = 0; i < 40; i++) { const t = (i / 40) * (H + 40) + y - 20; ctx.quad([18, t + 12, 24, t + 6, 24, t + 16, 18, t + 22], 0xffb547, 0.8); }
    ctx.sprite("ramp", x + solid + fall / 2, y + H / 2, { sx: -fall / 64, sy: H / 4, tint: 0x050a10, alpha: 0.84 });
  }
}

/** The life of the yard behind the menu. */
class Watch extends Node2D {
  private time = 0;
  private readonly sentries: { view: SentryView; cone: Cone; base: number }[] = [];
  private readonly hero: HeroView;
  constructor(private readonly title: YardTitle, private readonly set: YardSet, data: TileMapData, private readonly calm: boolean) {
    super();
    const grid = {
      cols: data.cols, rows: data.rows, cell: CELL,
      opaque: (c: number, r: number) => data.get(c, r) === BARREL,
      height: (c: number, r: number) => levelsOf(data.get(c, r)) * TILE.rise,
    };
    LAYOUT.forEach((line, r) => {
      for (let c = 0; c < line.length; c++) {
        if (line[c] !== "S" && line[c] !== "T") continue;
        const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL, base = Math.atan2(12 * CELL - y, 12 * CELL - x);
        const cone = set.layer.add(new Cone(grid, 26, 15));
        cone.tint = 0xff9a50;
        cone.rim = 0.55;
        cone.strength = 0.6;
        title.world.add(new ConeStain(cone));
        this.sentries.push({ view: new SentryView(set, title.world, x, y, levelsOf(data.get(c, r)) * TILE.rise, base, false), cone, base });
      }
    });
    this.hero = new HeroView(set, title.world, 10.4 * CELL, 14.6 * CELL, -1.2);
  }
  place(dt: number): void {
    this.time += dt;
    const t = this.calm ? 0 : this.time, cam = this.title.camera;
    // Look a little left of the action, which sits right of the menu.
    cam.x = 8.4 * CELL + Math.sin(t * 0.09) * 34;
    cam.y = 13.8 * CELL + Math.cos(t * 0.075) * 30;
    this.hero.pose(dt, { x: 10.4 * CELL, y: 14.6 * CELL, z: 0, aim: -1.2 + Math.sin(t * 0.5) * 0.35, vx: 0, vy: 0, shotgun: false, reloading: null, alive: true, flash: 0 });
    this.sentries.forEach((s, i) => {
      const facing = s.base + Math.sin(this.time * 0.5 + i * 1.7) * 0.9;
      s.view.pose(dt, { facing, health: 1, alert: false, seen: true, explored: true, flash: 0 });
      s.cone.aim(s.view.x, s.view.y, facing, 1.7, 300, s.view.z + 18, 18);
      this.set.pool.track(`eye${i}`, s.view.x, s.view.y, s.view.z + 26, { color: 0xff9a60, radius: 74, intensity: 0.5 });
    });
    this.set.pool.track("hero", 10.4 * CELL, 14.6 * CELL, 26, { color: 0xb8d0ec, radius: 105, intensity: 0.45 });
  }
  override update(dt: number): void {
    this.place(dt);
    this.set.weather(dt);
  }
}
