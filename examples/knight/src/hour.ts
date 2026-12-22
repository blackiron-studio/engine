// The hours of the vigil: dusk, deep night, first light. One number for each, read by the sky, the
// distance and the lights, so the whole picture turns together.

export const mixColor = (a: number, b: number, t: number): number => {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = (a >> 16) + ((b >> 16) - (a >> 16)) * k;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k;
  const l = (a & 255) + ((b & 255) - (a & 255)) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(l);
};

export class Hour {
  night = 0;
  dawn = 0;
  /** Torches burn at 1 and are out at 0. */
  fire = 1;
  nightTo = 0;
  dawnTo = 0;
  fireTo = 1;

  update(dt: number): void {
    const go = (a: number, b: number, rate: number) => (Math.abs(b - a) < 0.002 ? b : a + (b - a) * Math.min(1, dt * rate));
    this.night = go(this.night, this.nightTo, 0.35);
    this.dawn = go(this.dawn, this.dawnTo, 1);
    this.fire = go(this.fire, this.fireTo, 1.4);
  }

  pick(dusk: number, night: number, dawn: number): number {
    return mixColor(mixColor(dusk, night, this.night), dawn, this.dawn);
  }

  /** What the courtyard gets with no torch near. */
  get ambient(): number {
    return mixColor(0x262a4c, this.pick(0x6e5a8a, 0x464e8c, 0xf2cebc), 0.35 + 0.65 * Math.max(this.fire, this.dawn));
  }
  get distance(): number {
    return this.pick(0xffffff, 0x5c6ab4, 0xffdccc);
  }
  get moon(): number {
    return this.pick(0x9a90d8, 0x9cc0ff, 0xffd8a8);
  }
}
