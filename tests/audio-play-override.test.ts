import { expect, spyOn, test } from "bun:test";
import { createTestApp } from "../src/testkit/index.ts";

test("tests and tools can spy on play", async () => {
  const { audio } = await createTestApp();
  const spy = spyOn(audio, "play");
  audio.play("door").stop();
  expect(spy).toHaveBeenCalledWith("door");
});

test("a game may wrap play, with or without returning the handle", async () => {
  const { audio } = await createTestApp();
  const heard: string[] = [];
  const original = audio.play.bind(audio);
  audio.play = (name, opts = {}) => {
    heard.push(name);
    original(name, opts);
  };
  audio.play("door", { volume: 0.5 });
  expect(heard).toEqual(["door"]);
  // Wrapping twice, as recorded takes over layered sounds do, runs both.
  const second = audio.play.bind(audio);
  audio.play = (name, opts) => second(`${name}.2`, opts);
  audio.play("door");
  expect(heard).toEqual(["door", "door.2"]);
});
