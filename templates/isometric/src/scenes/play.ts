// Highground: an island of terraces seen from the classic isometric angle. Walk, hop up ledges,
// find the sun coins and throw crates to use as steps. The island itself lives in island.ts and
// world/; this file is the game on top: moving the hero, coins, crates, saving and the HUD.
// The kernel sorts everything by depth, so the script only says where things are.

import { Rng } from "@blackiron-studio/engine/core";
import { Anchor, Button, type DrawContext, Label, Scene, Sprite, SpritePool, TouchControls, type Node2D } from "@blackiron-studio/engine/scene";
import { Hints } from "@blackiron-studio/engine/shell";
import "../art.ts";
import { COIN_FRAMES } from "../art/fx.ts";
import { BUILDINGS, CELL, COINS, COIN_ORDER, COLS, ISLAND_SEED, PLACES, REACHABLE, ROWS, START, STONE, TILE, WATER, kindAt, levelAt, sunlight } from "../island.ts";
import { BUTTON, CREAM, GOLD_BUTTON, GOLD, GlassPause, INK, UI_FONT, panel } from "../look.ts";
import { title } from "../main.ts";
import { type Progress, shell } from "../shell.ts";
import { mixTint } from "../world/daylight.ts";
import { Marks } from "../world/effects.ts";
import { Puppet } from "../world/folk.ts";
import type { IslandMap } from "../world/ground.ts";
import { castShadow, FLOOR, floorBias, place } from "../world/life.ts";
import type { Tree } from "../world/plants.ts";
import { Scenery } from "../world/scenery.ts";
import { Banner, CoinCounter, ControlGuide, FlyingCoins, HintPill, IslandChart, PauseIcon } from "./hud.ts";

const GRAVITY = 560;
const JUMP = 175;
const SPEED = 118;
const JUMP_BUFFER = 0.12;
const COYOTE_TIME = 0.1;
/** How far around the hero the chart is revealed, in cells. */
const SIGHT = 6.5;
const CRATE_HEIGHT = TILE.rise;

export class PlayScene extends Scene {
  private scenery!: Scenery;
  private map!: IslandMap;
  private trees: Tree[] = [];
  private hero!: Puppet;
  private contact!: Sprite;
  private footRing!: Sprite;
  private readonly cameraGround = { x: 0, y: 0, z: 0 };
  private readonly walker = { x: 0, y: 0, z: 0 };
  private coins!: SpritePool;
  private halos!: SpritePool;
  private sparks!: SpritePool;
  private marks!: Marks;
  private marker!: Sprite;
  private hop!: Sprite;

  private counter!: CoinCounter;
  private banner!: Banner;
  private fliers!: FlyingCoins;
  private pad?: TouchControls;
  private chart?: Node2D;
  private pauseButton?: Button;
  private guide?: ControlGuide;
  private hints?: HintPill;
  
  private readonly coinHalos = new Map<number, number>();
  private readonly coinShadows = new Map<number, Sprite>();
  private readonly coinCells: number[] = [];
  private readonly coinKeys = new Map<number, number>();
  private readonly pickupLabels: { label: Label; age: number }[] = [];
  private readonly bubble = { text: "", alpha: 0 };

  // The hero's body: ground position, height, vertical speed.
  private gx = 0;
  private gy = 0;
  private gz = 0;
  private vz = 0;
  private grounded = true;
  private jumpBuffer = 0;
  private coyote = COYOTE_TIME;
  private landingPulse = 0;
  private lead = { x: 0, y: 0 };
  /** Depth bias of the hero's shadow and ring on the floor they lie on. */
  shadowBias = FLOOR;
  private steps = 0;
  private cheer = 0;

  private scorePulse = 0;
  private score = 0;
  private placed = 0;
  private walked = false;
  private jumped = false;
  private completed = false;
  private elapsed = 0;
  private lastReveal = -1;
  private readonly explored = new Set<number>();
  private readonly found = new Set<string>();
  private readonly collected = new Set<number>();
  private readonly crateCells = new Set<number>();
  /** Crates in the hero's hands or the air. */
  private readonly throws: { key: number; age: number; from: { x: number; y: number; z: number } | null; crate: Sprite }[] = [];
  private readonly effects = new Rng(51);
  private readonly restored: Progress | null;
  private readonly mapSeed = ISLAND_SEED;
  private totalCoins = COINS;

  constructor(progress: Progress | null = null) {
    super();
    // A save from another island (the seed was changed since) cannot be placed on this one.
    if (progress?.mapSeed !== undefined && progress.mapSeed !== ISLAND_SEED) progress = null;
    this.restored = progress;
    for (const cell of progress?.collectedCells ?? []) this.collected.add(cell);
    for (const cell of progress?.exploredCells ?? []) this.explored.add(cell);
    if (progress?.effectsState) this.effects.state = progress.effectsState;
    if (progress) {
      this.score = progress.coins;
      this.placed = progress.crates;
    }
  }

  override ready(): void {
    this.name = "play";
    this.scenery = new Scenery(this);
    this.map = this.scenery.map;
    this.trees = this.scenery.trees;

    [this.gx, this.gy] = this.map.cellCenter(START.c, START.r);
    if (this.restored?.player) {
      const { x, y } = this.restored.player, cell = this.map.cellAt(x, y);
      if (Number.isFinite(x) && Number.isFinite(y) && REACHABLE.has(cell.row * COLS + cell.col)) [this.gx, this.gy] = [x, y];
    }
    for (const p of PLACES) if (this.explored.has(Math.floor(p.y / CELL) * COLS + Math.floor(p.x / CELL)) && this.restored) this.found.add(p.name);

    this.placeCoins();
    // Short bursts at the hero's feet; they expire above the surface they started on.
    this.sparks = this.world.add(new SpritePool({ capacity: 192, sprite: "spark", gravityZ: -120, additive: true, smooth: true }));
    this.marks = this.world.add(new Marks());
    this.marker = this.world.add(new Sprite("marker"));
    this.marker.depthBias = FLOOR + 3;
    this.hop = this.world.add(new Sprite("hop"));
    this.hop.depthBias = 14;
    this.hop.alpha = 0;
    for (const key of this.restored?.crateCells ?? []) this.addCrate(key, false);

    this.gz = this.floorAt(this.gx, this.gy);
    this.world.add(new HeroShadow(this));
    this.contact = this.flat("contact", this.gx, this.gy, this.gz, 0.6);
    this.footRing = this.flat("ring", this.gx, this.gy, this.gz, 1);
    this.hero = this.world.add(new Puppet("hero", this.gx, this.gy));
    this.hero.z = this.gz;
    this.hero.depthBias = 2;
    Object.assign(this.walker, { x: this.gx, y: this.gy, z: this.gz });
    this.scenery.follow(this.walker);
    this.scenery.day.set(this.score / this.totalCoins);

    this.camera.zoom = 1.55;
    Object.assign(this.cameraGround, { x: this.gx, y: this.gy, z: this.gz });
    this.camera.follow(this.cameraGround, 7);
    this.camera.z = this.gz;

    this.buildHud();
    this.onResize();
    this.reveal();
    this.app.audio.setMood("ridge", { crossfade: 1 });
    if (this.coinCells.length === 0) this.finish();
  }

  // ---------------------------------------------------------------- setting up

  /** Coins lie only on cells the hero can reach; a cell's number identifies its coin in saves. */
  private placeCoins(): void {
    this.halos = this.world.add(new SpritePool({ capacity: 64, sprite: "halo", additive: true, smooth: true }));
    this.coins = this.world.add(new SpritePool({ capacity: 64, sprite: "coin.0", smooth: true }));
    this.totalCoins = Math.min(COINS, COIN_ORDER.length);
    // Legacy saves kept only a total. Retire that many coins once, always the same ones.
    if (this.restored && !this.restored.collectedCells) for (const key of COIN_ORDER.slice(0, Math.min(this.score, this.totalCoins))) this.collected.add(key);
    this.score = 0;
    for (const key of COIN_ORDER.slice(0, this.totalCoins)) {
      if (this.collected.has(key)) { this.score++; continue; }
      const [x, y] = this.map.cellCenter(key % COLS, Math.floor(key / COLS)), z = this.map.heightAt(x, y);
      const handle = this.coins.spawn({ x, y, z: z + 12 });
      if (handle < 0) continue;
      this.coinCells.push(handle);
      this.coinKeys.set(handle, key);
      this.coinHalos.set(handle, this.halos.spawn({ x, y, z: z + 13, alpha: 0.5 }));
      this.coinShadows.set(handle, this.flat("contact", x, y, z, 0.38));
    }
  }

  /** Something flat on the ground at a real height, under whoever stands there. */
  private flat(sprite: string, x: number, y: number, z: number, scale: number): Sprite {
    const s = this.world.add(new Sprite(sprite, x, y));
    s.z = z;
    s.depthBias = FLOOR + 1;
    s.scale = scale;
    return s;
  }

  private buildHud(): void {
    const left = this.ui.add(new Anchor({ x: "left", y: "top", safe: 20, safeArea: true }));
    this.counter = left.add(new CoinCounter());
    const right = this.ui.add(new Anchor({ x: "right", y: "top", safe: 20, safeArea: true }));
    this.chart = right.add(new IslandChart((ctx) => this.drawChart(ctx)));
    this.pauseButton = right.add(new Button("", -56, 0, 56, 56, { onPress: () => this.pauseGame(), style: BUTTON }));
    this.pauseButton.name = "Pause";
    this.pauseButton.add(new PauseIcon());
    const corner = this.ui.add(new Anchor({ x: "left", y: "bottom", safe: 20, safeArea: true }));
    this.guide = corner.add(new ControlGuide(() => this.walked && this.jumped));
    this.banner = this.ui.add(new Banner());
    this.fliers = this.ui.add(new FlyingCoins());
    this.world.add(new Bubble(this.bubble, this.scenery));
    this.pad = this.ui.add(new TouchControls({ always: true, size: 62, font: { ...UI_FONT, size: 15, weight: 700 }, stick: { left: "left", right: "right", up: "up", down: "down" }, buttons: [{ action: "jump", label: "JUMP" }] }));
    // Tutorial hints from the shell: each names when it applies and what ends it.
    const touch = this.app.screen.touch;
    this.hints = this.ui.add(new HintPill(new Hints(this.app, [
      { id: "walk", text: "Follow the gold. Explore every terrace.", until: () => this.walked, duration: 7 },
      { id: "jump", text: touch ? "Tap JUMP to hop onto a ledge" : "{jump} to jump onto a ledge", action: "jump", when: () => this.walked, delay: 0.6, duration: 9 },
      { id: "crate", text: touch ? "Tap a cell to throw a crate there, then climb it" : "Click a cell to throw a crate there, then climb it", when: () => this.jumped, delay: 1, duration: 8 },
      { id: "pause", text: "{pause} pauses · {reset} starts a fresh island", when: () => this.score > 0 && !touch, delay: 1, duration: 6 },
    ], shell.settings)));
    this.updateHud();
  }

  private updateHud(): void {
    this.counter.set(this.score, this.totalCoins, this.placed);
  }

  override onResize(): void {
    if (!this.pad || !this.guide || !this.chart || !this.pauseButton) return;
    this.pad.visible = this.app.screen.touch && !this.completed;
    this.guide.visible = !this.app.screen.touch && !this.completed;
    this.chart.visible = !this.app.screen.compact;
    this.updateHud();
  }

  // ---------------------------------------------------------------- the ground underfoot

  /** Height of the walkable surface: the terrace, or the lid of a crate standing on it. */
  private floorAt(x: number, y: number): number {
    const { col, row } = this.map.cellAt(x, y), key = row * COLS + col;
    return this.map.heightAt(x, y) + (this.crateCells.has(key) && !this.throws.some((t) => t.key === key) ? CRATE_HEIGHT : 0);
  }

  /** Walk unless the next step is water, off the island, inside a building, or too high to step onto. */
  private tryMove(dx: number, dy: number): void {
    const nx = this.gx + dx, ny = this.gy + dy, { col, row } = this.map.cellAt(nx, ny);
    if (!this.map.inBounds(col, row) || kindAt(col, row) === WATER) return;
    if (this.floorAt(nx, ny) > this.gz + 2) return;
    for (const b of BUILDINGS) {
      const d = Math.hypot(nx - b.x, ny - b.y);
      if (d < b.radius && d < Math.hypot(this.gx - b.x, this.gy - b.y)) return;
    }
    this.gx = nx;
    this.gy = ny;
  }

  /** The chart is filled in around the hero, once per cell crossed. */
  private reveal(): void {
    const { col, row } = this.map.cellAt(this.gx, this.gy), center = row * COLS + col;
    if (center === this.lastReveal) return;
    this.lastReveal = center;
    const reach = Math.ceil(SIGHT);
    for (let r = Math.max(0, row - reach); r <= Math.min(ROWS - 1, row + reach); r++)
      for (let c = Math.max(0, col - reach); c <= Math.min(COLS - 1, col + reach); c++) if ((c - col) ** 2 + (r - row) ** 2 <= SIGHT ** 2) this.explored.add(r * COLS + c);
  }

  // ---------------------------------------------------------------- feedback

  private beginJump(): void {
    this.jumpBuffer = 0; this.coyote = 0;
    this.vz = JUMP; this.grounded = false; this.jumped = true;
    this.landingPulse = 0;
    this.app.audio.play("jump");
    const floor = this.floorAt(this.gx, this.gy);
    this.surfaceBurst(this.gx, this.gy, floor, 6);
    this.marks.dust(this.gx, this.gy, floor, 5, 26);
  }

  private surfaceBurst(x: number, y: number, z: number, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = this.effects.next() * Math.PI * 2, speed = 12 + this.effects.next() * 34;
      this.sparks.spawn({ x, y, z: z + 2, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, vz: 28 + this.effects.next() * 22, life: 0.3 + this.effects.next() * 0.1, scale: 0.35 + this.effects.next() * 0.55 });
    }
  }

  /** Fade only what stands in front of the hero and covers it; everything keeps its true depth. */
  private updateOcclusion(dt: number): void {
    const hx = this.gx - this.gy, hy = (this.gx + this.gy) * 0.5 - this.hero.z - 24;
    const rate = 1 - Math.exp(-14 * dt);
    const fade = (node: Node2D, half: number, height: number) => {
      const tx = node.x - node.y, ty = (node.x + node.y) * 0.5 - node.z;
      const covers = node.x + node.y > this.gx + this.gy + 0.5 && Math.abs(tx - hx) < half && hy > ty - height - 9 && hy < ty + 8;
      node.alpha += ((covers ? 0.22 : 1) - node.alpha) * rate;
    };
    for (const tree of this.trees) fade(tree, 25 * tree.scaleX + 9, 70 * tree.scaleY);
    for (const t of this.scenery.tall) fade(t.node, t.half, t.height);
  }

  private updateFeedback(dt: number): void {
    this.scorePulse = Math.max(0, this.scorePulse - dt * 3);
    this.counter.pulse = this.scorePulse;
    for (let i = this.pickupLabels.length - 1; i >= 0; i--) {
      const item = this.pickupLabels[i];
      item.age += dt;
      item.label.z += dt * 26;
      item.label.alpha = Math.min(1, (0.7 - item.age) * 4);
      if (item.age >= 0.7) { item.label.destroy(); this.pickupLabels.splice(i, 1); }
    }
    this.cheer = Math.max(0, this.cheer - dt);
    this.hero.cheering = this.completed || this.cheer > 0;
  }

  /** Naming a place the first time the hero walks up to it. */
  private discover(): void {
    for (const p of PLACES) {
      if (this.found.has(p.name) || Math.hypot(p.x - this.gx, p.y - this.gy) > p.reach) continue;
      this.found.add(p.name);
      this.banner.show(p.name, `Discovered · ${this.found.size} of ${PLACES.length}`);
      this.marks.sparkle(this.gx, this.gy, this.gz + 30, this.gz, 12);
      this.cheer = 0.9;
      this.app.audio.play("discover");
      return;
    }
  }

  // ---------------------------------------------------------------- crates

  /** The cell under a screen point, trying each level from the top so ledges pick correctly. */
  private pick(sx: number, sy: number): { col: number; row: number } | null {
    for (let level = 3; level >= 0; level--) {
      const [wx, wy] = this.camera.screenToWorld(sx, sy, level * TILE.rise), cell = this.map.cellAt(wx, wy);
      if (this.map.inBounds(cell.col, cell.row) && this.map.elevationAt(cell.col, cell.row) === level && kindAt(cell.col, cell.row) !== WATER) return cell;
    }
    return null;
  }

  override onPointerDown(x: number, y: number): void {
    if (this.hoveredControl || this.completed) return;
    if (this.app.pointer.type === "touch") {
      const p = this.toUI(x, y);
      if ((p.x < this.uiWidth / 2 && p.y > this.uiHeight * 0.3) || (p.x > this.uiWidth - 125 && p.y > this.uiHeight - 125)) return;
    }
    const cell = this.pick(x, y);
    if (!cell) return;
    const key = cell.row * COLS + cell.col, [cx, cy] = this.map.cellCenter(cell.col, cell.row);
    if (this.crateCells.has(key) || BUILDINGS.some((b) => Math.hypot(b.x - cx, b.y - cy) < b.radius + 4)) return;
    this.addCrate(key, true);
    this.placed++;
    this.updateHud();
    shell.saves?.autosave(this.progress());
  }

  private addCrate(key: number, thrown: boolean): void {
    const col = key % COLS, row = Math.floor(key / COLS);
    if (!Number.isInteger(key) || !this.map.inBounds(col, row) || kindAt(col, row) === WATER || this.crateCells.has(key)) return;
    this.crateCells.add(key);
    const [x, y] = this.map.cellCenter(col, row), crate = this.world.add(new Sprite("crate", x, y));
    crate.z = this.map.heightAt(x, y);
    crate.depthBias = -1;
    if (sunlight(x, y, crate.z + 8) < 0.5) crate.tint = 0xb4bce0;
    if (thrown) {
      crate.visible = false;
      this.hero.carrying = "crate";
      this.throws.push({ key, age: 0, from: null, crate });
    } else this.crateShadow(x, y, crate.z);
  }

  private crateShadow(x: number, y: number, z: number): void {
    const s = this.flat("cast", x + 5, y - 2, z, 0.8);
    s.alpha = 0.3 + sunlight(x, y, z + 2) * 0.4;
    s.scaleY = 1.35;
  }

  /** Lift a crate, throw it in an arc, and let it land with a thump. */
  private updateThrows(dt: number): void {
    const LIFT = 0.16, FLY = 0.42;
    for (let i = this.throws.length - 1; i >= 0; i--) {
      const t = this.throws[i], c = t.crate, col = t.key % COLS, row = Math.floor(t.key / COLS), [x, y] = this.map.cellCenter(col, row), z = this.map.heightAt(x, y);
      t.age += dt;
      if (t.age < LIFT) continue;
      if (!t.from) {
        t.from = { x: this.gx, y: this.gy, z: this.gz + 38 };
        if (!this.throws.some((o) => o !== t && !o.from)) this.hero.carrying = null;
        this.app.audio.play("throw");
        c.visible = true;
      }
      const k = Math.min(1, (t.age - LIFT) / FLY), f = t.from;
      c.setPosition(f.x + (x - f.x) * k, f.y + (y - f.y) * k);
      c.z = f.z + (z - f.z) * k + Math.sin(k * Math.PI) * 34;
      c.depthBias = k < 1 ? 10 : -1;
      if (k < 1) continue;
      this.throws.splice(i, 1);
      this.crateShadow(x, y, z);
      this.marks.dust(x, y, z, 9, 44);
      c.scaleX = 1.14; c.scaleY = 0.82;
      this.tweens.to(c, { scaleX: 1, scaleY: 1 }, 0.3, { ease: "outBack" });
      this.app.audio.play("place");
    }
  }

  // ---------------------------------------------------------------- the frame

  override update(dt: number): void {
    this.elapsed += dt;
    this.scenery.update(dt);
    this.scenery.day.toward(this.score / this.totalCoins, dt, 0.06);
    this.updateFeedback(dt);
    this.updateThrows(dt);
    this.updateBubble(dt);
    if (this.completed) return;
    this.moveHero(dt);
    this.updateOcclusion(dt);
    this.updateCoins();
    this.updateMarker();
    this.reveal();
    this.discover();
    if (this.coinCells.length === 0) this.finish();
  }

  private moveHero(dt: number): void {
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.landingPulse = Math.max(0, this.landingPulse - dt * 4);
    if (this.jumpBuffer > 0 && this.coyote > 0) this.beginJump();
    const input = this.app.input;
    // Screen-relative input: right on the keyboard is right on the screen, which is +x, -y on the ground.
    let ix = input.axis("left", "right"), iy = input.axis("up", "down"), strength = 1;
    const stick = this.app.gamepad.leftStick, magnitude = Math.min(1, Math.hypot(stick.x, stick.y));
    if (this.app.gamepad.connected && magnitude > 0.25) {
      // Radial remapping keeps light stick travel slow; digital stick bindings still serve menus.
      ix = stick.x; iy = stick.y; strength = (magnitude - 0.25) / 0.75;
      input.lastDevice = "gamepad";
    }
    const beforeX = this.gx, beforeY = this.gy, moving = ix !== 0 || iy !== 0;
    let aimX = 0, aimY = 0;
    if (moving) {
      const len = Math.hypot(ix, iy);
      aimX = ((ix + iy) / len) * Math.SQRT1_2;
      aimY = ((iy - ix) / len) * Math.SQRT1_2;
      this.tryMove(aimX * SPEED * strength * dt, 0);
      this.tryMove(0, aimY * SPEED * strength * dt);
      this.walked = true;
      this.hero.face = Math.atan2(iy, ix);
    }
    // Height: gravity, landing on whatever the ground is here.
    const floor = this.floorAt(this.gx, this.gy);
    this.vz -= GRAVITY * dt;
    this.gz += this.vz * dt;
    if (this.gz <= floor) {
      if (!this.grounded && this.vz < -60) {
        this.app.audio.play("land");
        this.landingPulse = 1;
        this.surfaceBurst(this.gx, this.gy, floor, 10);
        this.marks.dust(this.gx, this.gy, floor, 7, 38);
        this.camera.shake(0.8, 0.12);
      }
      this.gz = floor;
      this.vz = 0;
      this.grounded = true;
      if (this.jumpBuffer > 0) this.beginJump();
    } else this.grounded = false;

    const moved = Math.hypot(this.gx - beforeX, this.gy - beforeY), hero = this.hero;
    hero.pace = this.grounded ? moved / Math.max(1e-6, SPEED * dt) : 0;
    hero.stride += moved * 0.115;
    hero.air = this.grounded ? null : this.vz;
    // A footfall every half stride: dust, and a soft step.
    const step = Math.floor(hero.stride / Math.PI + 0.5);
    if (step !== this.steps && this.grounded && moved > 0) {
      if (hero.pace > 0.6) this.marks.dust(this.gx - aimX * 5, this.gy - aimY * 5, floor, 1, 8);
      this.app.audio.play(kindAt(Math.floor(this.gx / CELL), Math.floor(this.gy / CELL)) === STONE ? "step.stone" : "step.grass");
    }
    this.steps = step;
    hero.setPosition(this.gx, this.gy);
    hero.z = this.gz;
    const stretch = this.grounded ? -Math.sin(this.landingPulse * Math.PI) * 0.17 : Math.max(-0.05, Math.min(0.12, this.vz / 1400));
    hero.scaleX = 1 - stretch * 0.6;
    hero.scaleY = 1 + stretch;
    hero.tint = mixTint(0xb9c2ea, 0xffffff, sunlight(this.gx, this.gy, this.gz + 20));

    // The contact shadow and ring stay on the ground below, so a jump's height reads at a glance.
    const above = Math.max(0, this.gz - floor), lift = this.shadowBias = floorBias(this.gx, this.gy, floor, 9);
    this.contact.depthBias = this.footRing.depthBias = lift;
    hero.depthBias = Math.max(2, lift + 1);
    this.contact.setPosition(this.gx, this.gy); this.contact.z = floor;
    this.contact.scale = Math.max(0.34, 0.62 - above / 110);
    this.contact.alpha = Math.max(0.5, 0.9 - above / 90);
    this.footRing.setPosition(this.gx, this.gy); this.footRing.z = floor;
    this.footRing.scale = 0.62 + this.landingPulse * 0.4;
    this.footRing.alpha = 0.35 + Math.min(0.55, above / 24) + this.landingPulse * 0.4;
    Object.assign(this.walker, { x: this.gx, y: this.gy, z: floor });

    // The view leads a little in the direction of travel.
    const ease = 1 - Math.exp(-2.2 * dt);
    this.lead.x += (aimX * 22 * strength - this.lead.x) * ease;
    this.lead.y += (aimY * 22 * strength - this.lead.y) * ease;
    this.cameraGround.x = this.gx + this.lead.x; this.cameraGround.y = this.gy + this.lead.y; this.cameraGround.z = floor;
    this.showHop(dt, aimX, aimY);
  }

  /** Chevrons over a ledge the hero is heading for, when one jump is enough to reach it. */
  private showHop(dt: number, aimX: number, aimY: number): void {
    let on = 0;
    if (this.grounded && (aimX || aimY)) {
      const x = this.gx + aimX * 17, y = this.gy + aimY * 17, { col, row } = this.map.cellAt(x, y), top = this.floorAt(x, y);
      if (this.map.inBounds(col, row) && kindAt(col, row) !== WATER && top > this.gz + 2 && top <= this.gz + TILE.rise + 1) {
        const [cx, cy] = this.map.cellCenter(col, row);
        this.hop.setPosition(cx, cy);
        this.hop.z = top + 12 + Math.sin(this.elapsed * 7) * 2.5;
        on = 1;
      }
    }
    this.hop.alpha += (on - this.hop.alpha) * (1 - Math.exp(-12 * dt));
  }

  /** The pool draws the coins; the script turns them and checks the ones near the hero. */
  private updateCoins(): void {
    for (let i = this.coinCells.length - 1; i >= 0; i--) {
      const h = this.coinCells[i], c = this.coins.get(h);
      if (!c.alive) continue;
      const surface = this.map.heightAt(c.x, c.y), crated = this.crateCells.has(this.coinKeys.get(h)!) ? CRATE_HEIGHT : 0;
      const bob = surface + crated + 13 + Math.sin(this.elapsed * 2.6 + h * 1.7) * 2.6, turn = Math.cos(this.elapsed * 2.1 + h * 0.8);
      const frame = Math.min(COIN_FRAMES - 1, Math.round((Math.acos(Math.abs(turn)) / (Math.PI / 2)) * (COIN_FRAMES - 1)));
      this.coins.set(h, { z: bob, sprite: `coin.${frame}`, sx: turn < 0 ? -0.92 : 0.92, sy: 0.92 });
      const halo = this.coinHalos.get(h);
      if (halo !== undefined) this.halos.set(halo, { z: bob, alpha: 0.42 + Math.sin(this.elapsed * 2.4 + h) * 0.14 });
      if (Math.hypot(c.x - this.gx, c.y - this.gy) < 16 && Math.abs(surface + crated - this.gz) < 20) this.collect(i, c.x, c.y, bob, surface + crated);
    }
  }

  private collect(index: number, x: number, y: number, z: number, floor: number): void {
    const h = this.coinCells[index], halo = this.coinHalos.get(h);
    this.coins.free(h);
    this.coinCells.splice(index, 1);
    this.score++;
    this.collected.add(this.coinKeys.get(h)!);
    this.coinKeys.delete(h);
    this.coinShadows.get(h)?.destroy();
    this.coinShadows.delete(h);
    if (halo !== undefined) { this.halos.free(halo); this.coinHalos.delete(h); }
    this.updateHud();
    this.scorePulse = 1;
    this.cheer = 0.5;
    const label = this.world.add(new Label("+1", x, y, { color: 0xffedb0, align: "center", shadow: 0x5a2c1a, font: { ...UI_FONT, size: 17, weight: 700 } }));
    label.z = z + 40;
    label.depthBias = 40;
    this.pickupLabels.push({ label, age: 0 });
    this.marks.sparkle(x, y, z, floor);
    const [sx, sy] = this.camera.worldToScreen(x, y, z), at = this.toUI(sx, sy);
    this.fliers.launch(at.x, at.y);
    this.app.audio.play("coin");
    this.app.haptic("light");
    shell.saves?.autosave(this.progress());
  }

  /** The marker follows the pointer's cell; a click throws a crate there. */
  private updateMarker(): void {
    const p = this.app.pointer, cell = p.type === "touch" ? null : this.pick(p.x, p.y);
    this.marker.visible = cell !== null;
    if (!cell) return;
    const [x, y] = this.map.cellCenter(cell.col, cell.row);
    this.marker.setPosition(x, y);
    this.marker.z = this.map.heightAt(x, y);
    this.marker.alpha = 0.55 + Math.sin(this.elapsed * 4) * 0.12;
  }

  private updateBubble(dt: number): void {
    const g = this.scenery.islanders.greeting;
    if (g) this.bubble.text = g.text;
    this.bubble.alpha += ((g ? 1 : 0) - this.bubble.alpha) * (1 - Math.exp(-9 * dt));
  }

  // ---------------------------------------------------------------- the chart

  private readonly quad = new Float32Array(8);

  /** A tiny relief of the island from the game's own angle: what has been seen, coins left, the hero. */
  private drawChart(ctx: DrawContext): void {
    const hw = 4.2, hh = 2.1, lift = 3.4, q = this.quad;
    const at = (c: number, r: number): [number, number] => [(c - r) * hw, 6 + (c + r) * hh];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const kind = kindAt(c, r), e = levelAt(c, r);
      if (kind === WATER) continue;
      const seen = this.explored.has(r * COLS + c), tone = (color: number) => (seen ? color : mixTint(color, 0x3a5a86, 0.72));
      const [x, y0] = at(c, r), y = y0 - e * lift, drop = e * lift + 1.6;
      q[0] = x - hw; q[1] = y; q[2] = x; q[3] = y + hh; q[4] = x; q[5] = y + hh + drop; q[6] = x - hw; q[7] = y + drop;
      if (levelAt(c, r + 1) < e || kindAt(c, r + 1) === WATER) ctx.quad(q, tone(0xd9a066));
      q[0] = x; q[1] = y + hh; q[2] = x + hw; q[3] = y; q[4] = x + hw; q[5] = y + drop; q[6] = x; q[7] = y + hh + drop;
      if (levelAt(c + 1, r) < e || kindAt(c + 1, r) === WATER) ctx.quad(q, tone(0x7d5a63));
      q[0] = x; q[1] = y - hh; q[2] = x + hw; q[3] = y; q[4] = x; q[5] = y + hh; q[6] = x - hw; q[7] = y;
      ctx.quad(q, tone(kind === STONE ? 0xf0dfba : kind === 2 ? 0xf4dca6 : e ? 0xb2c454 : 0x8fb244));
    }
    const pulse = 0.6 + Math.sin(this.elapsed * 4) * 0.4;
    for (const handle of this.coinCells) {
      const key = this.coinKeys.get(handle)!, c = key % COLS, r = Math.floor(key / COLS), [x, y] = at(c, r);
      if (this.explored.has(key)) ctx.sprite("coin.0", x, y - levelAt(c, r) * lift - 1.5, { sx: 0.27, sy: 0.27 });
      else ctx.rect(x - 1, y - levelAt(c, r) * lift - 1, 2, 2, GOLD, 0.45);
    }
    const [x, y0] = at(this.gx / CELL - 0.5, this.gy / CELL - 0.5), y = y0 - (this.gz / TILE.rise) * lift;
    ctx.sprite("__disc", x, y - 2, { sx: 0.36 + pulse * 0.12, sy: 0.36 + pulse * 0.12, tint: 0xffffff, alpha: 0.35 });
    ctx.sprite("__disc", x, y - 2, { sx: 0.27, sy: 0.27, tint: INK });
    ctx.sprite("__disc", x, y - 2, { sx: 0.18, sy: 0.18, tint: 0xff7a52 });
  }

  // ---------------------------------------------------------------- menus, saving, the end

  override onAction(name: string, pressed: boolean): void {
    if (!pressed) return;
    if (name === "jump" && !this.completed) this.jumpBuffer = JUMP_BUFFER;
    if (name === "reset") this.app.scenes.change(new PlayScene(), { transition: "fade", duration: 0.5 });
    if (name === "pause") this.pauseGame();
  }

  private pauseGame(): void {
    this.jumpBuffer = 0;
    this.app.scenes.push(new GlassPause({ settings: shell.settings ?? undefined, onQuit: () => this.quit() }), { overlay: true });
  }

  private progress(): Progress {
    return { coins: this.score, crates: this.placed, mapSeed: this.mapSeed, collectedCells: [...this.collected], crateCells: [...this.crateCells], exploredCells: [...this.explored], player: { x: this.gx, y: this.gy }, effectsState: this.effects.state };
  }

  private quit(): void {
    shell.saves?.autosave(this.progress());
    this.app.scenes.change(title(this.app), { transition: "fade", duration: 0.5 });
  }

  /** Every coin found: the sun goes down, the lamps are lit and the hero celebrates. */
  private finish(): void {
    if (this.completed) return;
    this.completed = true;
    this.marker.visible = false;
    this.hop.alpha = 0;
    if (this.guide) this.guide.visible = false;
    if (this.hints) this.hints.visible = false;
    if (this.pad) this.pad.visible = false;
    this.hero.pace = 0;
    this.hero.air = null;
    this.hero.face = Math.PI / 2;
    this.app.audio.play("discover");
    shell.saves?.autosave(this.progress());
    const card = this.ui.add(new Anchor({ x: "center", y: "bottom", safe: 24, safeArea: true }));
    card.add(panel(-230, -178, 460, 178));
    const sun = card.add(new Sprite("ui.sun", 0, -178));
    sun.scale = 1.15;
    card.add(new Label("THE ISLAND IS YOURS", 0, -138, { align: "center", color: GOLD, shadow: INK, font: { ...UI_FONT, size: 26, weight: 700 } }));
    card.add(new Label(`All ${this.totalCoins} sun coins found. Sleep well, little island.`, 0, -100, { align: "center", color: CREAM, font: { ...UI_FONT, size: 15, weight: 600 } }));
    card.add(new Button("Explore again", -120, -72, 240, 56, { onPress: () => this.app.scenes.change(new PlayScene(), { transition: "fade", duration: 0.4 }), style: { ...GOLD_BUTTON, font: { ...UI_FONT, size: 17, weight: 700 } } }));
  }

  /** @internal For HeroShadow. */
  get body(): { x: number; y: number; z: number; floor: number } {
    return { x: this.gx, y: this.gy, z: this.gz + this.hero.hop, floor: this.floorAt(this.gx, this.gy) };
  }
}

/** The hero's long shadow, sliding away along the sun while in the air. */
class HeroShadow extends Sprite {
  constructor(private readonly play: PlayScene) { super("cast"); }
  override render(ctx: DrawContext): void {
    const b = this.play.body;
    castShadow(ctx, b.x, b.y, b.z, b.floor, 1, this.play.shadowBias);
  }
}

/** What an islander says when the hero comes close. */
class Bubble extends Sprite {
  constructor(private readonly say: { text: string; alpha: number }, private readonly scenery: Scenery) { super("marker"); }
  private at = { x: 0, y: 0, z: 0 };
  override render(ctx: DrawContext): void {
    if (this.say.alpha < 0.03) return;
    const g = this.scenery.islanders.greeting;
    if (g) this.at = { x: g.x, y: g.y, z: g.z };
    const font = { ...UI_FONT, size: 11, weight: 700 }, w = ctx.measure(this.say.text, 1, 0, font) + 18;
    place(ctx, this.at.x, this.at.y, this.at.z, 500, this.say.alpha);
    ctx.sprite("__disc", -3, 5, { sx: 0.2, sy: 0.2, tint: 0xfffaea });
    ctx.sprite("__disc", -w / 2 + 10, -8, { sx: 20 / 32, sy: 20 / 32, tint: 0xfffaea });
    ctx.sprite("__disc", w / 2 - 10, -8, { sx: 20 / 32, sy: 20 / 32, tint: 0xfffaea });
    ctx.rect(-w / 2 + 10, -18, w - 20, 20, 0xfffaea);
    ctx.text(this.say.text, 0, -15, { align: "center", color: 0x4a2c3a, font, scenery: true });
  }
}
