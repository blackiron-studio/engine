// Vigil: a small game around one generated sprite sheet. A knight holds a ruined courtyard from dusk
// to dawn against empty suits of armour. The rules are in game.ts, the pictures in art/, and the
// Animation lab (T from the title or the pause menu) shows how the figures are made.

import "./art.ts";
import type { App } from "@blackiron-studio/engine/app";
import { buildLut } from "@blackiron-studio/engine/render";
import { defineAudio } from "./audio.ts";
import { VigilScene } from "./play.ts";

export default async function main(app: App): Promise<void> {
  app.input.map({
    left: ["KeyA", "ArrowLeft", "GamepadDpadLeft", "GamepadLeftStickLeft"],
    right: ["KeyD", "ArrowRight", "GamepadDpadRight", "GamepadLeftStickRight"],
    up: ["KeyW", "ArrowUp", "GamepadDpadUp", "GamepadLeftStickUp"],
    down: ["KeyS", "ArrowDown", "GamepadDpadDown", "GamepadLeftStickDown"],
    attack: ["Space", "KeyJ", "GamepadA"],
    guard: ["ShiftLeft", "ShiftRight", "KeyK", "GamepadL1", "GamepadR1"],
    step: ["KeyL", "KeyQ", "GamepadB"],
    take: ["KeyE", "GamepadX"],
    confirm: ["Enter", "Space", "GamepadA"],
    pause: ["Escape", "KeyP", "GamepadStart"],
    lab: ["KeyT", "GamepadY"],
    mute: ["KeyM"],
    // The lab's own.
    hurt: ["KeyH"],
    victory: ["KeyV"],
  });
  defineAudio(app.audio);
  // The system's wish for less motion: no shake, shorter stops, no slow motion, quiet banners.
  const media = (globalThis as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia;
  if (typeof media === "function" && media("(prefers-reduced-motion: reduce)").matches) app.accessibility.reducedMotion = true;
  // Colour grade: shadows lean to violet, highlights to amber.
  app.basePost.lut = buildLut((t) => [Math.min(1, t * 1.03 + 0.012 * (1 - t)), t * (0.985 + 0.02 * t), Math.min(1, t * 0.965 + 0.035 * (1 - t))]);
  app.scenes.change(new VigilScene());
}
