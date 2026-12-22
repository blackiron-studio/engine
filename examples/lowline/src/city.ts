import type { Rect } from "@blackiron-studio/engine/core";
import { ArcadeWorld2D, ArcadeVehicle2D } from "@blackiron-studio/engine/physics";
export const SIZE = { w: 2540, h: 2200 };
export const XS = [260, 740, 1220, 1700, 2180],
  YS = [260, 740, 1220, 1700];
export const START = { x: 664, y: 1300 };
export const PICKUP = { x: 1272, y: 684 },
  DROP = { x: 2250, y: 1700 };
export interface Building extends Rect {
  label: string;
}
export const buildings: Building[] = [];
const LABELS = ["HARBOUR LIGHT", "STUDIO 04", "NORTHSTAR RECORDS", "GRAND HOTEL", "ORPHEUS CINEMA", "", "MOTOR CLUB", "COLD STORAGE", "NIGHT MARKET", "NOODLE HOUSE", "LOWLINE FM", "THE ARCADE"];
for (let j = 0; j < YS.length - 1; j++)
  for (let i = 0; i < XS.length - 1; i++) {
    if (i === 1 && j === 1) continue; // civic park
    const x = XS[i] + 92,
      y = YS[j] + 92;
    buildings.push({
      x,
      y,
      w: 190,
      h: 280,
      label: LABELS[i + j * 4],
    });
    buildings.push({
      x: x + 214,
      y: y + 36,
      w: 90,
      h: 244,
      label: "",
    });
  }
export const world = new ArcadeWorld2D(
  { x: 135, y: 135, w: 2210, h: 1880 },
  buildings,
);
export const distance = (
  a: { x: number; y: number },
  b: { x: number; y: number },
) => Math.hypot(a.x - b.x, a.y - b.y);
export const angleDelta = (a: number, b: number) =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
export interface Car {
  motor: ArcadeVehicle2D;
  color: number;
  /** Which body and livery it wears; looks only, every car handles from its motor. */
  model: string;
  kind: "parked" | "traffic" | "police";
  route: { x: number; y: number }[];
  waypoint: number;
  health: number;
  cooldown: number;
}
export function makeCar(
  x: number,
  y: number,
  angle: number,
  color: number,
  kind: Car["kind"] = "parked",
  model = kind === "police" ? "police" : "sedan",
): Car {
  return {
    motor: new ArcadeVehicle2D(
      x,
      y,
      angle,
      kind === "police" ? { topSpeed: 255, acceleration: 185 } : {},
    ),
    color,
    model,
    kind,
    route: [],
    waypoint: 0,
    health: 100,
    cooldown: 0,
  };
}
const FLEET: [model: string, color: number][] = [
  ["taxi", 0xf2b035], ["van", 0xdfe4e4], ["hatch", 0xc7473f], ["sedan", 0x5d87a8], ["suv", 0x3d4c5c], ["pickup", 0x9c5a3a],
  ["sport", 0xd8dde2], ["sedan", 0x8f98a6], ["taxi", 0xf2b035], ["hatch", 0x5fae9d], ["van", 0x4f79b5], ["suv", 0xb9a184],
];
/** Cars circle each block clockwise, keeping to the right: one round the northern blocks, where the
 * pursuit starts, and two round the rest. */
export function makeTraffic(): Car[] {
  const cars = [
    makeCar(777, 1260, 0, 0xefb561, "parked", "coupe"),
    // Left clear of the lanes, or the traffic behind them never moves again.
    makeCar(1118, 980, 0, 0xc33d4e, "parked", "sport"),
    makeCar(2070, 1796, 0, 0x7db5bb, "parked", "pickup"),
  ];
  for (let i = 0; i < 20; i++) {
    const block = i < 12 ? i : i - 8,
      col = block % 4,
      row = Math.floor(block / 4),
      x = XS[col],
      y = YS[row],
      offset = 24;
    const route = [
      { x: x + offset, y: y + offset },
      { x: XS[col + 1] - offset, y: y + offset },
      { x: XS[col + 1] - offset, y: YS[row + 1] - offset },
      { x: x + offset, y: YS[row + 1] - offset },
    ];
    const waypoint = (i + (i < 12 ? 0 : 2)) % 4,
      p = route[waypoint],
      next = route[(waypoint + 1) % 4],
      [model, color] = FLEET[(i * 5 + (i < 12 ? 0 : 3)) % 12];
    const c = makeCar(p.x, p.y, Math.atan2(next.y - p.y, next.x - p.x), color, "traffic", model);
    c.route = route;
    c.waypoint = (waypoint + 1) % 4;
    cars.push(c);
  }
  return cars;
}
export type Signal = "go" | "amber" | "stop";
/** The lights at crossing (i, j) for traffic along x or along y. Neighbours alternate. */
export function signalAt(i: number, j: number, alongX: boolean, time: number): Signal {
  const t = (time + ((i + j) % 2) * 7 + (alongX ? 7 : 0)) % 14;
  return t < 5.4 ? "go" : t < 6.8 ? "amber" : "stop";
}
/** Whether a car heading for the corner at `aim` should be waiting at its stop line. */
export function heldAt(m: { x: number; y: number }, aim: { x: number; y: number }, time: number): boolean {
  const d = distance(m, aim);
  if (d < 84 || d > 128) return false;
  const near = (v: number, list: number[]) => list.findIndex((q) => Math.abs(q - v) < 40);
  const i = near(aim.x, XS),
    j = near(aim.y, YS);
  return i >= 0 && j >= 0 && signalAt(i, j, Math.abs(aim.x - m.x) > Math.abs(aim.y - m.y), time) !== "go";
}
/** Road intersection routing; a authored orthogonal grid, not general urban navigation. */
export function roadRoute(
  from: { x: number; y: number },
  to: { x: number; y: number },
): { x: number; y: number }[] {
  const near = (v: number, list: number[]) =>
    list.reduce((a, b) => (Math.abs(a - v) < Math.abs(b - v) ? a : b));
  const x = near(from.x, XS),
    y = near(from.y, YS),
    tx = near(to.x, XS),
    ty = near(to.y, YS);
  const result: { x: number; y: number }[] = [];
  if (Math.abs(from.x - x) < Math.abs(from.y - y))
    result.push({ x: from.x, y });
  else result.push({ x, y: from.y });
  result.push({ x, y });
  let ix = XS.indexOf(x),
    iy = YS.indexOf(y);
  while (ix !== XS.indexOf(tx)) {
    ix += Math.sign(XS.indexOf(tx) - ix);
    result.push({ x: XS[ix], y: YS[iy] });
  }
  while (iy !== YS.indexOf(ty)) {
    iy += Math.sign(YS.indexOf(ty) - iy);
    result.push({ x: XS[ix], y: YS[iy] });
  }
  result.push({ x: to.x, y: to.y });
  return result;
}
/** The shortest way along the streets, for the driver's eyes: road centre lines, then the door. */
export function guide(from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] {
  const near = (v: number, list: number[]) => list.reduce((a, b) => (Math.abs(a - v) < Math.abs(b - v) ? a : b)),
    onto = (p: { x: number; y: number }) => {
      const x = near(p.x, XS),
        y = near(p.y, YS),
        up = Math.abs(p.x - x) < Math.abs(p.y - y);
      return { up, x: up ? x : p.x, y: up ? p.y : y };
    },
    best = (a: number, b: number, list: number[]) => list.reduce((p, q) => (Math.abs(a - p) + Math.abs(b - p) <= Math.abs(a - q) + Math.abs(b - q) ? p : q)),
    a = onto(from),
    b = onto(to),
    out = [{ x: a.x, y: a.y }];
  if (a.up && b.up && a.x !== b.x) {
    const y = best(a.y, b.y, YS);
    out.push({ x: a.x, y }, { x: b.x, y });
  } else if (!a.up && !b.up && a.y !== b.y) {
    const x = best(a.x, b.x, XS);
    out.push({ x, y: a.y }, { x, y: b.y });
  } else if (a.up !== b.up) out.push(a.up ? { x: a.x, y: b.y } : { x: b.x, y: a.y });
  out.push({ x: b.x, y: b.y }, { x: to.x, y: to.y });
  return out;
}
export function clearLine(
  a: { x: number; y: number },
  b: { x: number; y: number },
  radius = 24,
): boolean {
  const n = Math.ceil(distance(a, b) / 20);
  for (let i = 1; i <= n; i++)
    if (
      !world.free(
        a.x + ((b.x - a.x) * i) / n,
        a.y + ((b.y - a.y) * i) / n,
        radius,
      )
    )
      return false;
  return true;
}
