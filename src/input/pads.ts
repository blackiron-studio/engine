// Controllers by number. A press on the first controller arrives as "Gamepad1A" and also counts
// as "GamepadA", so a game for one player binds the plain code and hears every controller, and a
// game for two binds "Gamepad1A" and "Gamepad2A".

import type { Binding } from "./actions.ts";

/** Split "Gamepad2A" into controller 2 and "GamepadA"; null for a code that names no controller. */
export function splitPadCode(code: string): { pad: number; code: string } | null {
  const m = /^Gamepad(\d+)(\D.*)$/.exec(code);
  // A button without a name is "Gamepad17" plain and "Gamepad1Button17" by number.
  return m ? { pad: Number(m[1]), code: `Gamepad${m[2].replace(/^Button(?=\d+$)/, "")}` } : null;
}

/** The code of a button on one controller: `padCode(2, "GamepadA")` is "Gamepad2A". Keys are left as they are. */
export function padCode(pad: number, code: string): string {
  if (!code.startsWith("Gamepad")) return code;
  const name = (splitPadCode(code)?.code ?? code).slice("Gamepad".length);
  return `Gamepad${pad}${/^\d+$/.test(name) ? "Button" : ""}${name}`;
}

/**
 * One player's copy of a set of bindings: every action gets `prefix`, and controller codes are
 * tied to controller `pad`: `app.input.map(playerActions("p1-", 1, moves))`, and "p2-" and 2 for
 * the second player.
 */
export function playerActions(prefix: string, pad: number, bindings: Record<string, Binding>): Record<string, string[]> {
  if (!Number.isInteger(pad) || pad < 1) throw new RangeError(`Controllers are numbered from 1, not ${pad}`);
  return Object.fromEntries(Object.entries(bindings).map(([action, codes]) => [prefix + action, (Array.isArray(codes) ? codes : [codes]).map((c) => padCode(pad, c))]));
}
