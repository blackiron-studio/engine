// Runtime audit: command-line paths that wrote, copied or reloaded the wrong things.

import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { bundleFonts } from "../cli/commands/build.ts";
import type { Project } from "../cli/project.ts";
import { ignoredChange } from "../cli/serve.ts";

const ENGINE = resolve(import.meta.dir, "..");
const dirs: string[] = [];
const temp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "blackiron-audit-"));
  dirs.push(d);
  return d;
};
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe("cli", () => {
  test("`blackiron new` works when the engine is installed under node_modules", () => {
    const root = temp();
    const engine = join(root, "node_modules", "@blackiron-studio", "engine");
    mkdirSync(join(engine, "templates"), { recursive: true });
    for (const d of ["cli", "src"]) cpSync(join(ENGINE, d), join(engine, d), { recursive: true });
    cpSync(join(ENGINE, "package.json"), join(engine, "package.json"));
    symlinkSync(join(ENGINE, "node_modules"), join(engine, "node_modules"));
    const kept = (p: string) => !/\/(node_modules|dist|atlas|screenshots|\.blackiron)(\/|$)/.test(p.slice(ENGINE.length));
    cpSync(join(ENGINE, "templates", "blank"), join(engine, "templates", "blank"), { recursive: true, filter: kept });
    const run = Bun.spawnSync(["bun", join(engine, "cli", "blackiron.ts"), "new", "my-game"], { cwd: root, stderr: "pipe" });
    expect(run.stderr.toString()).toBe("");
    expect(existsSync(join(root, "my-game", "blackiron.json"))).toBe(true);
    expect(existsSync(join(root, "my-game", "src"))).toBe(true);
  });

  test("a font family name in a stylesheet cannot place files outside the font cache", async () => {
    const root = temp();
    const project = { root, config: { fonts: ["https://fonts.test/css"] } } as unknown as Project;
    globalThis.fetch = (async (url: string) =>
      new Response(String(url).endsWith("/css") ? `@font-face { font-family: '../../../escaped'; src: url(https://fonts.test/a.ttf); }` : "font")) as unknown as typeof fetch;
    const out = join(root, "native");
    await bundleFonts(project, out);
    expect(readdirSync(join(root, ".blackiron", "fonts"))).toHaveLength(1);
    expect(readdirSync(join(root, "native", "fonts"))).toHaveLength(1);
    expect(readdirSync(root).sort()).toEqual([".blackiron", "native"]);
  });

  test("git commands and Finder do not reload the running game; sources do", () => {
    for (const quiet of [".git/index", ".git/index.lock", "assets/.DS_Store", "dist/index.html"]) expect(ignoredChange(quiet)).toBe(true);
    for (const real of ["src/main.ts", "blackiron.json", ".gitignore", "assets/hero.png"]) expect(ignoredChange(real)).toBe(false);
  });
});
