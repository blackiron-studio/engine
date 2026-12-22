import { expect, test } from "bun:test";
import pkg from "../package.json";
import { VERSION } from "../src/index.ts";

test("the engine reports the version it was released as", () => {
  expect(VERSION).toBe(pkg.version);
});
