// Gamepads through the standard mapping. Buttons and stick directions become key codes
// like "GamepadA" or "GamepadLeftStickLeft", so they bind in the ActionMap next to keys.
// Each controller reports under its own number ("Gamepad2A"), which the ActionMap also takes
// as the plain code.

import type { ActionMap } from "./actions.ts";
import { padCode } from "./pads.ts";

export const GAMEPAD_BUTTONS = ["A", "B", "X", "Y", "L1", "R1", "L2", "R2", "Select", "Start", "L3", "R3", "DpadUp", "DpadDown", "DpadLeft", "DpadRight", "Home"] as const;

/** One controller, as of the last poll. */
export interface PadSticks {
  /** Its number, from 1; it keeps it while connected. */
  readonly number: number;
  /** Its name, as the browser gives it. */
  readonly id: string;
  /** Sticks as vectors after the deadzone, y pointing down. */
  readonly leftStick: { x: number; y: number };
  readonly rightStick: { x: number; y: number };
}

export class GamepadInput {
  /** Stick travel needed to count as a direction. */
  deadzone = 0.5;
  private readonly down = new Set<string>();
  /** True when at least one pad was seen on the last poll. */
  connected = false;
  /** Left stick as a vector after the deadzone, for analog movement; of whichever pad moves it. */
  readonly leftStick = { x: 0, y: 0 };
  readonly rightStick = { x: 0, y: 0 };
  /** Every connected controller, for a game with several players. */
  readonly pads: PadSticks[] = [];

  /** Controller `number`, from 1, or null while it is not connected. */
  pad(number: number): PadSticks | null {
    return this.pads.find((p) => p.number === number) ?? null;
  }

  /**
   * Read every connected pad and feed edges into the action map, or to `send` when given. Call
   * once per frame.
   */
  poll(actions: ActionMap, send: (code: string, down: boolean) => void = (code, down) => void (down ? actions.keyDown(code) : actions.keyUp(code))): void {
    const nav = (globalThis as { navigator?: Navigator }).navigator;
    if (!nav || typeof nav.getGamepads !== "function") { this.reset(actions); return; }
    let pads: (Gamepad | null)[];
    try {
      pads = nav.getGamepads();
    } catch {
      this.reset(actions);
      return;
    }
    const now = new Set<string>();
    this.connected = false;
    this.pads.length = 0;
    this.leftStick.x = this.leftStick.y = this.rightStick.x = this.rightStick.y = 0;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;
      this.connected = true;
      const number = (pad.index ?? i) + 1;
      const add = (name: string | number) => now.add(padCode(number, `Gamepad${name}`));
      pad.buttons.forEach((b, k) => {
        if (b.pressed || b.value > 0.5) add(GAMEPAD_BUTTONS[k] ?? k);
      });
      const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
      const dz = this.deadzone;
      const stick = (x: number, y: number) => (Math.hypot(x, y) > dz * 0.5 ? { x, y } : { x: 0, y: 0 });
      const own: PadSticks = { number, id: pad.id ?? "", leftStick: stick(lx, ly), rightStick: stick(rx, ry) };
      this.pads.push(own);
      if (own.leftStick.x || own.leftStick.y) Object.assign(this.leftStick, own.leftStick);
      if (own.rightStick.x || own.rightStick.y) Object.assign(this.rightStick, own.rightStick);
      if (lx < -dz) add("LeftStickLeft");
      if (lx > dz) add("LeftStickRight");
      if (ly < -dz) add("LeftStickUp");
      if (ly > dz) add("LeftStickDown");
      if (rx < -dz) add("RightStickLeft");
      if (rx > dz) add("RightStickRight");
      if (ry < -dz) add("RightStickUp");
      if (ry > dz) add("RightStickDown");
    }
    const before = [...this.down];
    this.down.clear();
    for (const code of now) this.down.add(code);
    for (const code of now) if (!before.includes(code)) send(code, true);
    for (const code of before) if (!now.has(code)) send(code, false);
  }

  /** Release everything, for focus loss. */
  reset(actions: ActionMap): void {
    for (const code of this.down) actions.keyUp(code);
    this.down.clear();
    this.connected = false;
    this.pads.length = 0;
    this.leftStick.x = this.leftStick.y = this.rightStick.x = this.rightStick.y = 0;
  }
}
