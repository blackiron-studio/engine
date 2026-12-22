// The rules of the vigil: what a blow reaches, what a shield is worth, and that the night can be won.
import { describe, expect, test } from "bun:test";
import { type Input, BLOWS, FOES, RULES, WAVES, bot, createVigil, drain, emberNear, multiplier, noInput, reaches, spawn, step } from "../src/game.ts";

const DT = 1 / 60;
const run = (v: ReturnType<typeof createVigil>, seconds: number, input: Partial<Input> | ((i: number) => Partial<Input>) = {}) => {
  const events = drain(v);
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    step(v, { ...noInput(), ...(typeof input === "function" ? input(i) : input) }, DT);
    events.push(...drain(v));
  }
  return events;
};
/** A knight facing one foe that is about to strike, with no waves coming. */
const duel = (kind: "husk" | "lancer" | "warden" = "husk", heavy = false) => {
  const v = createVigil(3);
  v.calm = 1e9;
  v.knight.x = 500;
  v.knight.y = 290;
  const f = spawn(v, kind, 540, 290);
  f.act = "wind";
  f.heavy = heavy;
  f.t = heavy ? 1.05 : FOES[kind].wind;
  drain(v);
  return { v, f, k: v.knight };
};

describe("the sword", () => {
  test("reaches forward, not behind, and only at the same depth", () => {
    expect(reaches(0, 0, 1, 50, 45, 0, 5)).toBe(true);
    expect(reaches(0, 0, 1, 50, -40, 0, 5)).toBe(false);
    expect(reaches(0, 0, 1, 50, 45, 30, 5)).toBe(false);
    expect(reaches(0, 0, -1, 50, -45, 0, 5)).toBe(true);
  });

  test("three presses give three different cuts, and each hits a foe once", () => {
    const { v, f } = duel();
    f.act = "stagger";
    f.t = -10;
    f.life = 99;
    const events = run(v, 1.4, (i) => ({ attack: i === 0 || i === 12 || i === 34 }));
    expect(events.filter((e) => e.kind === "swing").map((e) => (e as { blow: number }).blow)).toEqual([0, 1, 2]);
    expect(events.filter((e) => e.kind === "hit").length).toBe(3);
  });

  test("a staggered foe takes double", () => {
    const { v, f } = duel("warden");
    f.act = "stagger";
    f.t = 0;
    run(v, 0.3, (i) => ({ attack: i === 0 }));
    expect(f.life).toBe(FOES.warden.life - BLOWS[0].damage * 2);
  });

  test("clean hits raise the multiplier up to four", () => {
    expect([0, 4, 5, 10, 15, 60].map(multiplier)).toEqual([1, 1, 2, 3, 4, 4]);
  });

  test("the practice dummy sways and scores nothing", () => {
    const v = createVigil(1);
    v.calm = 1e9;
    v.knight.x = 110;
    v.knight.y = 272;
    const events = run(v, 0.4, (i) => ({ attack: i === 0 }));
    expect(events.some((e) => e.kind === "dummy")).toBe(true);
    expect(v.score).toBe(0);
  });
});

describe("the shield", () => {
  test("a blow with no guard costs a life and the streak", () => {
    const { v, k } = duel();
    v.streak = 7;
    run(v, 0.3);
    expect(k.life).toBe(RULES.life - 1);
    expect(v.streak).toBe(0);
  });

  test("raised early it blocks and costs poise", () => {
    const { v, k, f } = duel();
    f.t -= 0.5;
    const events = run(v, 0.8, { guard: true });
    expect(events.some((e) => e.kind === "block")).toBe(true);
    expect(k.life).toBe(RULES.life);
    expect(k.poise).toBe(RULES.poise - 1);
  });

  test("raised at the last moment it parries, and the foe staggers", () => {
    const { v, k, f } = duel();
    const events = run(v, 0.2, { guard: true });
    expect(events.some((e) => e.kind === "parry")).toBe(true);
    expect(f.act).toBe("stagger");
    expect(k.life).toBe(RULES.life);
  });

  test("tapping the guard again and again is not a parry", () => {
    const { v, k } = duel();
    k.sinceGuard = 0.05;
    const events = run(v, 0.2, { guard: true });
    expect(events.some((e) => e.kind === "parry")).toBe(false);
    expect(events.some((e) => e.kind === "block")).toBe(true);
  });

  test("it does not cover the back", () => {
    const { v, k } = duel();
    k.face = -1;
    run(v, 0.3, { guard: true });
    expect(k.life).toBe(RULES.life - 1);
  });

  test("the last of the poise breaks the guard", () => {
    const { v, k, f } = duel();
    k.poise = 1;
    f.t -= 0.5;
    const events = run(v, 0.7, { guard: true });
    expect(events.some((e) => e.kind === "broken")).toBe(true);
    expect(k.act).toBe("broken");
  });

  test("the warden's red blow goes through a guard, not through a parry", () => {
    const held = duel("warden", true);
    held.f.t -= 0.5;
    run(held.v, 0.8, { guard: true });
    expect(held.k.life).toBe(RULES.life - 2);
    const timed = duel("warden", true);
    run(timed.v, 0.2, { guard: true });
    expect(timed.k.life).toBe(RULES.life);
    expect(timed.f.act).toBe("stagger");
  });

  test("a step slips the blow", () => {
    const { v, k } = duel();
    run(v, 0.25, (i) => ({ dash: i === 0, x: -1 }));
    expect(k.life).toBe(RULES.life);
  });
});

describe("the night", () => {
  test("an ember mends one flame, only when one is missing", () => {
    const v = createVigil(1);
    v.calm = 1e9;
    v.embers.push({ id: 9, x: v.knight.x + 6, y: v.knight.y, t: 0 });
    expect(emberNear(v)).not.toBeNull();
    run(v, 1, (i) => ({ take: i === 0 }));
    expect(v.embers.length).toBe(1);
    v.knight.life = 2;
    run(v, 1, (i) => ({ take: i === 0 }));
    expect(v.knight.life).toBe(3);
    expect(v.embers.length).toBe(0);
  });

  test("no more than two attack at once, and the crowd is bounded", () => {
    const v = createVigil(5);
    v.wave = 3;
    v.knight.life = 999;
    let most = 0;
    for (let i = 0; i < 60 * 40; i++) {
      step(v, noInput(), DT);
      drain(v);
      most = Math.max(most, v.foes.filter((f) => f.act === "wind" || f.act === "strike").length);
      expect(v.foes.length).toBeLessThanOrEqual(RULES.crowd);
    }
    expect(most).toBe(RULES.tokens);
  });

  test("a knight who does nothing falls, and the game stops there", () => {
    const v = createVigil(2);
    run(v, 90);
    expect(v.phase).toBe("lost");
    const score = v.score;
    run(v, 5, { attack: true, x: 1 });
    expect(v.knight.act).toBe("down");
    expect(v.score).toBe(score);
  });

  test("a careful player sees the dawn, and swinging alone rarely does", () => {
    let careful = 0;
    let wild = 0;
    for (let seed = 1; seed <= 12; seed++) {
      for (const skill of [1, 0]) {
        const v = createVigil(seed);
        for (let i = 0; i < 60 * 400 && v.phase !== "won" && v.phase !== "lost"; i++) {
          step(v, bot(v, skill), DT);
          drain(v);
        }
        if (v.phase === "won") {
          expect(v.wave).toBe(WAVES.length - 1);
          if (skill) careful++;
          else wild++;
        }
      }
    }
    console.log(`dawn: careful ${careful}/12, wild ${wild}/12`);
    expect(careful).toBeGreaterThanOrEqual(9);
    expect(wild).toBeLessThan(careful);
  });

  test("the same seed and the same hands give the same night", () => {
    const play = () => {
      const v = createVigil(11);
      for (let i = 0; i < 60 * 40; i++) step(v, bot(v), DT);
      return JSON.stringify([v.score, v.knight, v.foes]);
    };
    expect(play()).toBe(play());
  });
});
