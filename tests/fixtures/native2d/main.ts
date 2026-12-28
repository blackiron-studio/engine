// Two levels whose art comes and goes on texture sheets of its own. The picture is of the second,
// after both were loaded in turn twice; scripts/check-native-sheets.ts knows what it must show.

import "./art.ts";
import type { App } from "@blackiron-studio/engine/app";
import { Light2D, LightLayer, Scene, Skin2D, Sprite } from "@blackiron-studio/engine/scene";

class Level extends Scene {
  constructor(readonly level: string) { super(); }

  override ready(): void {
    this.background = 0;
    this.camera.x = 320;
    this.camera.y = 180;
    const add = (name: string, x: number, y: number) => this.world.add(new Sprite(name === "main" ? name : `${this.level}.${name}`, x, y));
    ["pixel", "smooth", "main", "pixel", "smooth"].forEach((name, i) => add(name, 60 + i * 60, 60));
    const bones = [{ name: "b", x0: 0, y0: -20, x1: 0, y1: 20 }];
    this.world.add(new Skin2D({ sprite: `${this.level}.pixel`, bones, material: { kind: "flash", p0: 1 } }, 420, 60));
    const weave = add("weave", 500, 60);
    weave.scaleX = weave.scaleY = 0.125;
    // Every sprite is lit evenly by the ambient light but the domes, which the light turns.
    for (const [row, name] of ["dome", "ball"].entries()) {
      const y = 170 + row * 100;
      add(name, 80, y);
      add(name, 180, y).flipX = true;
      add(name, 280, y).rotation = Math.PI / 2;
      add(name, 380, y).rotation = Math.PI;
      const bent = this.world.add(new Skin2D({ sprite: `${this.level}.${name}`, bones }, 480, y));
      bent.setBone("b", { rot: Math.PI / 2 });
    }
    const lights = this.world.add(new LightLayer(0x000000));
    lights.add(new Light2D({ radius: 3000, color: 0xffffff, intensity: 1, falloff: 0.2, height: 0.1 }, 1700, 220));
  }
}

export default async function main(app: App): Promise<void> {
  console.log(`[check] texture formats: ${(globalThis as { __blackironHost?: { textureFormats?(): string } }).__blackironHost?.textureFormats?.() ?? "web"}`);
  for (const level of ["one", "two", "one", "two"]) {
    app.scenes.change(new Scene());
    await app.useArt(level);
    app.scenes.change(new Level(level));
  }
  console.log(`[check] loaded: ${app.loadedArt.join()}, sheets: ${app.atlas.sheets.map((s) => (s ? `${s.width}x${s.height}` : "-")).join(" ")}`);
}
