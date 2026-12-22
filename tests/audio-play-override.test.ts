import { expect, test } from "bun:test";
import { createTestApp } from "../src/testkit/index.ts";

test("a game's own play function may return nothing, and callers still get a safe handle", async () => {
  const { audio } = await createTestApp();
  const heard: string[] = [];
  const original = audio.play.bind(audio);
  audio.play = (name, opts = {}) => {
    heard.push(name);
    original(name, opts);
  };
  const handle = audio.play("door", { volume: 0.5 });
  handle.setPosition(3, 4);
  handle.stop(0.2);
  expect(handle.playing).toBe(false);
  expect(heard).toEqual(["door"]);
  // Wrapping twice, as recorded takes over layered sounds do, runs both.
  const second = audio.play.bind(audio);
  audio.play = (name, opts) => second(`${name}.2`, opts);
  audio.play("door");
  expect(heard).toEqual(["door", "door.2"]);
});
