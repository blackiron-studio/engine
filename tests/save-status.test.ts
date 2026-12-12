import { expect, test } from "bun:test";
import { Store, memoryBackend } from "../src/save/store.ts";

test("save inspection distinguishes damaged, unsupported, future and missing data", () => {
  const backend = memoryBackend();
  const opts = { backend, key: "slot", version: 2, initial: () => 0 };
  const s = new Store(opts);
  expect(s.loadResult().status).toBe("missing");
  for (const raw of ["{", "null", '{"v":-1e200,"data":0}', '{"v":2}']) {
    backend.set("slot", raw);
    expect(s.loadResult().status).toBe("corrupt");
  }
  backend.set("slot", '{"v":3,"data":42}');
  expect(s.loadResult().status).toBe("future");
  expect(backend.get("slot")).toBe('{"v":3,"data":42}');
  backend.set("slot", '{"v":1,"data":5}');
  expect(s.loadResult().status).toBe("unsupported");
  expect(new Store({ ...opts, migrate: Number }).loadResult()).toEqual({ status: "migrated", data: 5 });
  s.save(10);
  expect(s.loadResult()).toEqual({ status: "loaded", data: 10 });
});
