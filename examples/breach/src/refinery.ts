import {
  Material3D,
  Mesh3D,
  ShapeBuilder3D,
  PointLight3D,
  Vec3,
  bakeIrradiance,
  type Scene3D,
} from "@blackiron-studio/engine/three";

/** Rain channels are flush with the ground. All heavy construction sits beyond the walkable deck. */
export function refinery(scene: Scene3D, s: Record<string, Material3D>) {
  const w = scene.world3D,
    env = scene.environment;
  const steel = new ShapeBuilder3D(0.68),
    copper = new ShapeBuilder3D(0.82),
    black = new ShapeBuilder3D(0.54);
  const blue = new ShapeBuilder3D(),
    amber = new ShapeBuilder3D(),
    stripe = new ShapeBuilder3D(),
    white = new ShapeBuilder3D();
  const spill: { position: Vec3; color: number; power: number }[] = [];
  const lamp = (x: number, y: number, z: number, color: number, intensity: number, range: number) => {
    if (env.quality !== "portable") w.add(new PointLight3D(color, intensity, range)).setPosition(x, y, z);
    spill.push({ position: new Vec3(x, y, z), color, power: intensity * 0.008 });
  };
  for (const sign of [-1, 1]) {
    const neon = sign === 1 ? blue : amber,
      light = sign === 1 ? 0x37e9ff : 0xff6932;
    for (let j = 0; j < 20; j++) {
      const z = -28 + j * 2.7;
      const x = sign * 5.12;
      black.box(0.56, 0.007, 2.65, { at: [x, 0.006, z] });
      for (let q = 0; q < 16; q++) steel.box(0.48, 0.012, 0.066, { at: [x, 0.012, z + q * 0.16 - 1.22] });
      stripe.box(0.075, 0.014, 2.05, { at: [x - sign * 0.41, 0.012, z] });
      neon.box(0.063, 0.018, 1.3, { at: [x + sign * 0.38, 0.015, z] });
      if (j % 2 === 0) lamp(x + sign * 0.38, 0.36, z, light, 2.4, 2.65);
      if (j % 4 === 0) {
        for (let k = 0; k < 3; k++)
          for (const d of [-1, 1])
            stripe.box(0.08, 0.013, 0.42, { at: [sign * 3.96 + d * 0.15, 0.009, z + k * 0.26], rot: [0, d * 0.84, 0] });
      }
    }
    for (const z of [-25, -15, -5, 5, 15, 23]) {
      const x = sign * 24;
      steel.box(0.76, 7.3, 1.4, { at: [x, 3.54, z], bevel: 0.05 });
      copper.box(0.32, 3.2, 1.46, { at: [x - sign * 0.36, 4.2, z], bevel: 0.025 });
      neon.box(0.13, 2.66, 0.14, { at: [x - sign * 0.59, 4.5, z] });
      lamp(x - sign * 1.1, 4.1, z, light, 12, 6);
    }
    // Service conduits rise into paired transformer cabinets, with weathered ribs and lit gauges.
    for (const z of [11.58, -1.96]) {
      const x = sign * 8;
      for (let j = 0; j < 3; j++) {
        const y = 0.18 + 0.104 * j;
        steel.box(3.54, 0.075, 0.09, { at: [x, y, z] });
        for (let i = 0; i < 5; i++) copper.box(0.1, 0.088, 0.12, { at: [x + i * 0.73 - 1.45, y, z], bevel: 0.012 });
      }
      for (const d of [-1, 1]) {
        steel.box(0.43, 1.71, 0.19, { at: [x + d * 1.61, 0.91, z], bevel: 0.032 });
        black.box(0.35, 1.42, 0.09, { at: [x + d * 1.61, 0.95, z + 0.094] });
        for (let i = 0; i < 9; i++)
          (i < 7 ? steel : neon).box(0.29, 0.048, 0.045, { at: [x + d * 1.61, 0.91 + i * 0.073, z + 0.14] });
      }
      neon.box(2.46, 0.035, 0.075, { at: [x, 1.73, z] });
      lamp(x, 1.48, z + 0.4, light, 5.6, 3.2);
    }
    for (let i = 0; i < 4; i++) {
      const x = sign * (6 + i * 5.8),
        z = -37 - (i % 2) * 4,
        h = [14, 23, 17, 28][i];
      steel.lathe(
        [
          [0, h],
          [1.3, h],
          [1.4, h - 0.55],
          [1.43, 5],
          [0, 5],
        ],
        { at: [x, 0, z], segments: 38, corner: 0.08 },
      );
      for (let y = 7; y < h; y += 2.2) {
        copper.lathe(
          [
            [1.69, y + 0.24],
            [1.69, y],
            [1.31, y],
            [1.31, y + 0.24],
          ],
          { at: [x, 0, z], segments: 36, closed: true },
        );
        for (let k = 0; k < 12; k++) {
          const a = (k * Math.PI) / 6;
          (k % 3 ? steel : neon).box(0.08, 1.27, 0.1, {
            at: [x + Math.sin(a) * 1.5, y + 0.93, z + Math.cos(a) * 1.5],
            rot: [0, a, 0],
          });
        }
      }
      amber.lathe(
        [
          [1.44, h],
          [1.44, h - 0.18],
          [1.38, h - 0.18],
          [1.38, h],
        ],
        { at: [x, 0, z], segments: 36, closed: true },
      );
    }
    for (const z of [-16, 2]) {
      for (let i = 0; i < 7; i++) {
        const x = sign * (1 + i * 1.76);
        black.box(1.34, 0.32, 0.6, { at: [x, 7.39, z + 0.38], bevel: 0.06 });
        white.box(1.12, 0.08, 0.51, { at: [x, 7.24, z + 0.38] });
        if (i % 2 === 1) lamp(x, 6.99, z, light, 28, 8.5);
      }
    }
  }
  const glow = (color: number) => new Material3D({ color, emissive: color, emissiveIntensity: 2.1, unlit: true });
  for (const [b, m] of [
    [steel, s.bare],
    [copper, s.panelOrange],
    [black, s.darkConcrete],
    [blue, glow(0x2cc9ff)],
    [amber, glow(0xff6317)],
    [white, glow(0xffdfaa)],
    [stripe, new Material3D({ color: 0xe6972f, roughness: 0.44 })],
  ] as const) {
    const part = w.add(new Mesh3D(scene.resources.own(b.buildOne()!), m));
    part.castShadow = false;
  }
  env.projector = {
    position: new Vec3(-4, 7.15, 2.4),
    target: new Vec3(-1, 0, 9),
    power: 86,
    range: 17,
    color: 0xff9a53,
    fov: 57,
  };
  env.irradiance = bakeIrradiance(96, 34, spill);
}
