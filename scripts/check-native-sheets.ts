/** Texture sheets, loading groups, compressed art, mipmaps, turned normals and mesh effects on the
 * real desktop host and its GPU, by the pixels it draws. Run it after `verify`, which builds the host.
 * bun scripts/check-native-sheets.ts [picture.png to judge instead of running the host]
 */
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { buildNative } from "../cli/commands/build.ts";
import { decodePNG } from "../cli/png.ts";
import { loadProject } from "../cli/project.ts";

const engine = resolve(import.meta.dir, "..");
const output = join(engine, ".blackiron/verification/native-sheets");
await mkdir(output, { recursive: true });
let picture = process.argv[2];
let log = "";
if (!picture) {
  picture = join(output, "native.png");
  await rm(picture, { force: true });
  const native = await buildNative(await loadProject(join(engine, "tests/fixtures/native2d")));
  const build = Bun.spawn(["cargo", "build", "--locked", "--release", "--features", "v8", "--manifest-path", join(engine, "host/Cargo.toml")], { stdout: "inherit", stderr: "inherit" });
  if (await build.exited) throw new Error("Native build failed");
  const host = join(engine, `host/target/release/blackiron-host${process.platform === "win32" ? ".exe" : ""}`);
  const run = Bun.spawn([host, native.dir, "--size", "640x360", "--snapshot", picture, "--snapshot-frame", "100", "--exit", "--fixed-dt", "16.666666666666668"], { stdout: "pipe", stderr: "pipe", env: { ...process.env, RUST_LOG: "info" } });
  const timer = setTimeout(() => run.kill(), 120_000);
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited]);
  clearTimeout(timer);
  log = out + err;
  await Bun.write(join(output, "native.log"), log);
  if (code !== 0) throw new Error(`The host failed (${code}): ${log.slice(-3000)}`);
  if (!log.includes("[check] loaded: two")) throw new Error(`The second level did not load: ${log.slice(-3000)}`);
}

const image = decodePNG(new Uint8Array(await Bun.file(picture).arrayBuffer()));
const scale = image.width / 640;
const at = (x: number, y: number): number[] => {
  const i = (Math.floor((y + 0.5) * scale) * image.width + Math.floor((x + 0.5) * scale)) * 4;
  return [...image.rgba.subarray(i, i + 3)];
};
const wrong: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) wrong.push(what); };

// The light dims everything alike, so compare hues.
const hue = (x: number, y: number, want: number[], what: string) => {
  const got = at(x, y), top = Math.max(...got);
  check(top > 40 && want.every((v, i) => Math.abs(v / Math.max(...want) - got[i] / top) < 0.09), `${what} is ${got}, not a shade of ${want}`);
};
for (const x of [60, 240]) for (const d of [-15, 0, 15]) hue(x + d, 60, [0, 0, 255], "pixel art of a loaded group");
for (const x of [120, 300]) for (const d of [-15, 0, 15]) hue(x + d, 60 + d, [0x20, 0x40, 0xa0], "compressed art");
hue(180, 60, [0x20, 0xc0, 0x40], "art of the main atlas between two groups' sheets");
hue(420, 60, [255, 255, 255], "a bent sprite's hit flash");
let lo = 255, hi = 0;
for (let y = 48; y < 72; y++) for (let x = 488; x < 512; x++) { const [v] = at(x, y); lo = Math.min(lo, v); hi = Math.max(hi, v); }
check(lo > 30 && hi - lo < 25, `a shrunk pattern is not smooth: ${lo} to ${hi}`);
for (const [name, y0] of [["pixel", 170], ["smooth", 270]] as const) for (const [turn, x] of [["as painted", 80], ["mirrored", 180], ["turned", 280], ["upside down", 380], ["bent", 460]] as const) {
  const y = turn === "bent" ? y0 - 20 : y0;
  const [left, right, top, bottom] = [at(x - 20, y), at(x + 20, y), at(x, y - 20), at(x, y + 20)].map((c) => c[0]);
  check(right > left * 2 + 20 && Math.abs(top - bottom) < 30, `the ${name} dome ${turn} is not lit from the right: left ${left}, right ${right}, top ${top}, bottom ${bottom}`);
}
for (const line of log.split("\n")) if (/\[check\]|gpu:/.test(line)) console.log(line.trim());
if (wrong.length) throw new Error(`Native sheet rendering failed (${picture}):\n  ${wrong.join("\n  ")}`);
console.log(`Native sheets: every pixel check passed (${image.width}x${image.height}).`);
