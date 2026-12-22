// What the running game knows about its art: sprite names, car shapes, where roofs glow. The
// painters (art.ts, cars.ts, kit.ts, paint.ts) read it too, but nothing here paints, so a build
// that ships its atlas ready-made never has to download them.

/** The way shadows fall: light from the top left. */
export const LIGHT = { x: 0.8, y: 0.6 };
const names = (base: string, n: number) => Array.from({ length: n }, (_, i) => `${base}.${i}`);
export const ASPHALT_TILES = names("ll.ground.asphalt", 4),
  PAVING_TILES = names("ll.ground.paving", 4),
  PALMS = names("ll.tree.palm", 3),
  TREES = names("ll.tree.round", 3),
  HEADS = names("ll.ped.head", 7);
/** Building shadows: footprint and length. */
export const SHADOWS = [[190, 280, 70], [190, 280, 105], [190, 280, 140], [90, 244, 50], [90, 244, 80]] as const;
export const shadowName = (w: number, h: number, len: number) => `ll.shadow.${w}x${h}x${len}`;

export interface RoofLight {
  kind: "panel" | "dot" | "blink" | "neon";
  color: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
const glow = (kind: RoofLight["kind"], color: number, x: number, y: number, w: number, h = w): RoofLight => ({ kind, color, x, y, w, h }),
  /** `n` small lamps placed by `at`, centred on each point. */
  string = (kind: RoofLight["kind"], color: number, n: number, size: number, at: (i: number) => [number, number]) =>
    Array.from({ length: n }, (_, i) => glow(kind, color, at(i)[0] - size / 2, at(i)[1] - size / 2, size));
/** Lit skylights, pools, festoons and warning lights, in each roof's own units. */
export const ROOF_LIGHTS: Record<string, RoofLight[]> = {
  "ll.roof.a": [glow("panel", 0xffc070, 33, 105, 22, 44), glow("panel", 0xffc070, 101, 105, 22, 44), glow("blink", 0xff4040, 140, 234, 4)],
  "ll.roof.b": [glow("panel", 0xffd090, 25, 113, 140, 20)],
  "ll.roof.c": [...string("dot", 0xffd27a, 8, 4, (i) => [95 + Math.cos((i * Math.PI) / 4) * 47, 102 + Math.sin((i * Math.PI) / 4) * 47]), glow("panel", 0xffc070, 41, 161, 24, 20)],
  "ll.roof.d": [...[[31, 111], [105, 151], [31, 191]].map(([x, y]) => glow("panel", 0xffc887, x, y, 54, 26)), glow("neon", 0xff4fa0, 21, 29, 148, 24)],
  "ll.roof.s0": [glow("panel", 0xffbf6e, 21, 91, 48, 28)],
  "ll.roof.s1": [glow("panel", 0xffd3a0, 33, 21, 24, 148), glow("blink", 0xff4040, 70, 214, 3)],
  "ll.roof.s2": string("dot", 0xffd78a, 28, 3.2, (i) => [30 + (i % 7) * 7.5, 48 + Math.floor(i / 7) * 40 + Math.sin(((i % 7) / 6) * Math.PI) * 6]),
  "ll.roof.t0": [glow("neon", 0x3fd8ff, 24, 26, 50, 92), ...string("dot", 0xffd78a, 7, 3, (i) => [87.5, 19.5 + i * 17])],
  "ll.roof.t1": [],
  "ll.roof.t2": [glow("panel", 0xffb35e, 24, 26, 92, 98), ...string("blink", 0xff4040, 4, 4, (i) => [i % 2 ? 128 : 12, i < 2 ? 12 : 138])],
};

export interface Body {
  /** Half length and half width. */
  L: number;
  W: number;
  nose: number;
  tail: number;
  /** Cabin along x: rear glass base, roof rear, roof front, windscreen base. */
  cab: [number, number, number, number];
  /** Cabin half width at the base and at the roof. */
  wb: number;
  wr: number;
  /** Cabin height over the shoulder line. */
  hc: number;
  /** How far the flanks pinch in between the wheels. */
  waist: number;
  /** Wheel axles along x. */
  axles: [number, number];
  /** Pickup bed, from the tail to this x. */
  bed?: number;
}
export const BODIES = {
  coupe: { L: 31, W: 14.6, nose: 10, tail: 7, cab: [-21, -10, 1, 11], wb: 12.4, wr: 8.6, hc: 8, waist: 1.3, axles: [-19, 19] },
  sport: { L: 31, W: 15.2, nose: 13, tail: 8, cab: [-23, -9, -1, 12], wb: 11.8, wr: 7.4, hc: 6, waist: 2.1, axles: [-19, 20] },
  sedan: { L: 32, W: 14.2, nose: 8, tail: 6, cab: [-21, -13, 4, 13], wb: 12.6, wr: 9.4, hc: 8.5, waist: 0.8, axles: [-19, 20] },
  hatch: { L: 27, W: 13.8, nose: 8, tail: 5, cab: [-26, -21, 3, 12], wb: 12.4, wr: 9.6, hc: 9, waist: 0.8, axles: [-17, 17] },
  suv: { L: 32, W: 15.4, nose: 6, tail: 4, cab: [-30, -26, 6, 14], wb: 13.8, wr: 10.8, hc: 10, waist: 0.6, axles: [-20, 20] },
  pickup: { L: 35, W: 15, nose: 6, tail: 3, cab: [-9, -5, 7, 14], wb: 13.2, wr: 10.4, hc: 9.5, waist: 0.5, axles: [-22, 22], bed: -11 },
  van: { L: 35, W: 15.4, nose: 6, tail: 2.5, cab: [-34.4, -33.6, 18, 26], wb: 14.6, wr: 13, hc: 13, waist: 0.2, axles: [-22, 23] },
} satisfies Record<string, Body>;
export type BodyName = keyof typeof BODIES;
/** Looks built on those bodies. */
export const MODELS = { ...Object.fromEntries(Object.keys(BODIES).map((k) => [k, k])), taxi: "sedan", police: "sedan" } as Record<string, BodyName>;
export const modelBody = (model: string): Body => BODIES[MODELS[model]];
