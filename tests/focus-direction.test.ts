// Focus by direction in grids and wrapped menus, and lists that scroll to the focused row.
import { describe, expect, test } from "bun:test";
import { App } from "../src/app/app.ts";
import { Button, Column, FocusGroup, Grid, Node2D, Scene, ScrollContainer } from "../src/scene/index.ts";
import { MenuScene } from "../src/shell/index.ts";

async function appWith(scene: Scene, width = 640, height = 360): Promise<App> {
  const app = await App.create({ headless: true, config: { seed: 1, viewport: { width, height }, fps: false } });
  app.scenes.change(scene);
  app.frame(1 / 60);
  return app;
}
const button = (n: number | string) => new Button(`${n}`, 0, 0, 80, 30);

describe("directional focus", () => {
  const grid = (n: number, cols: number, wrap = false) => {
    const g = new Grid({ cols, gap: 10 });
    const items = Array.from({ length: n }, (_, i) => g.add(button(i)));
    g.layout();
    const focus = new FocusGroup(items, wrap, { directional: true });
    const go = (...names: string[]) => { for (const d of names) focus.onAction(d, true); return focus.index; };
    return { g, items, focus, go };
  };

  test("arrows move to the neighbour in a grid", () => {
    const { focus, items, go } = grid(8, 3); // 0 1 2 / 3 4 5 / 6 7
    focus.set(0);
    expect(go("right")).toBe(1);
    expect(go("down")).toBe(4);
    expect(go("left")).toBe(3);
    expect(go("down", "right")).toBe(7);
    expect(go("up", "up", "right")).toBe(2);
    // Nothing below the last row's gap but the row is not empty: the nearest is taken.
    expect(go("down", "down")).toBe(7);
    focus.set(2);
    expect(go("up")).toBe(2);
    expect(go("right")).toBe(2);
    items[1].disabled = true;
    expect(go("left")).toBe(0);
    items[3].visible = false;
    expect(go("down")).toBe(4); // 6 is straight below but further
  });

  test("with wrap it comes in from the far side of the same row or column", () => {
    const { focus, go } = grid(9, 3, true);
    focus.set(5);
    expect(go("right")).toBe(3);
    expect(go("up", "up")).toBe(6);
    expect(go("left")).toBe(8);
  });

  test("positions count through scaled, moved and turned parents, and before any draw", () => {
    const root = new Node2D();
    const a = root.add(button("a"));
    const box = root.add(new Node2D(200, 0));
    box.scale = 0.5; box.rotation = Math.PI / 2;
    const b = box.add(button("b")); // drawn from 185 to 200, downwards
    const c = root.add(button("c")); c.x = 0; c.y = 100;
    const focus = new FocusGroup([a, c, b], false, { directional: true });
    focus.set(0);
    focus.onAction("right", true);
    expect(focus.current).toBe(b);
    focus.onAction("left", true);
    expect(focus.current).toBe(a);
  });

  test("the first arrow focuses something, prev, next and confirm still work", () => {
    const { focus, go } = grid(4, 2);
    expect(go("down")).toBe(0);
    expect(go("next", "next")).toBe(2);
    expect(go("prev")).toBe(1);
    expect(focus.onAction("confirm", true)).toBe(true);
    expect(focus.moveToward("left")).toBe(true);
    expect(focus.moveToward("left")).toBe(false);
  });

  test("groups without the option stay linear", () => {
    const { items } = grid(6, 3);
    const focus = new FocusGroup(items);
    focus.set(0);
    focus.onAction("down", true);
    expect(focus.index).toBe(1);
    expect(focus.onAction("right", true)).toBe(false);
    focus.onAction("up", true); focus.onAction("up", true);
    expect(focus.index).toBe(5);
  });
});

describe("wrapped menus", () => {
  test("left and right go across, whatever the columns hold", async () => {
    const menu = new MenuScene({ entries: Array.from({ length: 9 }, (_, i) => ({ label: `${i}`, disabled: i === 6 })) });
    const app = await appWith(menu, 900, 300);
    const lines = (menu as unknown as { list: Column }).list.lines;
    expect(lines).toBeGreaterThan(1);
    const per = Math.ceil(9 / lines);
    menu.focus.set(0);
    const press = (n: string) => { menu.onAction(n, true); return menu.focus.index; };
    expect(press("right")).toBe(per);
    expect(press("down")).toBe(per + 1 === 6 ? 7 : per + 1);
    expect(press("left")).toBeLessThan(per);
    // Down still runs on from one column to the next.
    menu.focus.set(per - 1);
    expect(press("down")).toBe(per);
    // Past the end of a shorter last column, right takes its nearest row instead of doing nothing.
    expect(lines * per).toBeGreaterThan(9);
    menu.focus.set(per * (lines - 1) - 1);
    expect(press("right")).toBe(8);
    expect(press("right")).toBe(8);
    app.destroy();
  });
});

describe("scroll lists", () => {
  const list = async () => {
    const scene = new Scene();
    const scroll = scene.ui.add(new ScrollContainer(20, 20, 100, 100));
    const col = scroll.content.add(new Column({ gap: 0 }));
    const items = Array.from({ length: 12 }, (_, i) => col.add(button(i)));
    const app = await appWith(scene);
    const seen = (b: Button) => { const y = b.y + col.y + scroll.content.y; return y >= 0 && y + b.h <= 100; };
    return { scene, app, scroll, items, seen };
  };

  test("the focused row is always in view", async () => {
    const { app, scroll, items, seen } = await list();
    const focus = new FocusGroup(items);
    focus.set(0);
    for (let i = 1; i < 12; i++) { focus.move(1); expect(seen(items[i])).toBe(true); app.frame(1 / 60); expect(seen(items[i])).toBe(true); }
    expect(scroll.scrollY).toBe(260);
    focus.move(1); // wraps to the first
    expect(scroll.scrollY).toBe(0);
    // A row already in view does not move the list.
    focus.move(1); focus.move(1);
    expect(scroll.scrollY).toBe(0);
    app.destroy();
  });

  test("focusing with the mouse does not move the list, and it can be asked for or refused", async () => {
    const { app, scroll, items, seen } = await list();
    const focus = new FocusGroup(items);
    focus.set(3); // half in view, as when the pointer is over it
    expect(scroll.scrollY).toBe(0);
    scroll.scrollToControl(items[3]);
    expect(seen(items[3])).toBe(true);
    const still = new FocusGroup(items, true, { followScroll: false });
    still.set(3); still.move(1); still.move(1);
    expect(scroll.scrollY).toBeLessThan(40);
    app.destroy();
  });

  test("a fling stops, and nested lists each scroll their own part", async () => {
    const { scene, app, scroll, items, seen } = await list();
    app.pointer.handleDown(50, 100); app.frame(1 / 60);
    app.pointer.handleMove(50, 60); app.frame(1 / 60);
    app.pointer.handleUp(50, 60); app.frame(1 / 60);
    const focus = new FocusGroup(items);
    focus.set(1); focus.move(-1);
    for (let i = 0; i < 30; i++) app.frame(1 / 60);
    expect(seen(items[0])).toBe(true);
    const outer = scene.ui.add(new ScrollContainer(200, 0, 100, 120, { contentHeight: 600 }));
    const inner = outer.content.add(new ScrollContainer(0, 300, 100, 60, { contentHeight: 400 }));
    const a = inner.content.add(button("a")), b = inner.content.add(button("b"));
    b.y = 200;
    const f = new FocusGroup([a, b]);
    f.set(0); f.move(1);
    expect(inner.scrollY).toBe(170);
    expect(outer.scrollY).toBe(240);
    app.destroy();
    expect(scroll.scrollX).toBe(0);
  });
});
