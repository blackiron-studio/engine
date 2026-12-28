import { expect, test } from "bun:test";
import { resolve } from "node:path";
import ts from "typescript";

const engine = resolve(import.meta.dir, "..");

// package.json tells bundlers that engine modules do nothing when imported, so a game ships only
// those it uses. A module that did act on import would then vanish from builds without a word.
test("no engine module acts on being imported", async () => {
  // Fills a table of its own, which goes or stays with the module.
  const own = ["src/three/gltf.ts"];
  const acting: string[] = [];
  for (const file of new Bun.Glob("src/**/*.ts").scanSync(engine)) {
    const path = file.replaceAll("\\", "/");
    if (path.endsWith(".test.ts") || own.includes(path)) continue;
    const source = ts.createSourceFile(path, await Bun.file(resolve(engine, file)).text(), ts.ScriptTarget.Latest, true);
    for (const s of source.statements) {
      const declares =
        ts.isVariableStatement(s) || ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) ||
        ts.isEnumDeclaration(s) || ts.isModuleDeclaration(s) || ts.isExportDeclaration(s) || ts.isExportAssignment(s) || ts.isEmptyStatement(s) ||
        (ts.isImportDeclaration(s) && !!s.importClause);
      if (!declares) acting.push(`${path}:${source.getLineAndCharacterOfPosition(s.getStart()).line + 1}`);
    }
  }
  expect(acting).toEqual([]);
});

test("a game's bundle leaves out the parts of the engine it does not use", async () => {
  const r = await Bun.build({ entrypoints: [resolve(engine, "templates/blank/src/main.ts")], target: "browser" });
  expect(r.success).toBe(true);
  const js = await r.outputs[0].text();
  expect(js).toContain("src/scene/scene.ts");
  expect(js).not.toContain("src/net/rollback.ts");
  expect(js).not.toContain("src/combat/world.ts");
  // Art that a game defines by importing a file for its effect stays.
  expect(js).toContain("templates/blank/src/art.ts");
});
