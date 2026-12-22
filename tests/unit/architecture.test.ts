import { readFileSync, readdirSync } from "node:fs";
import { posix } from "node:path";
import { preProcessFile } from "typescript";
import { expect, it } from "vitest";

const graph = new Map<string, string[]>();
for (const entry of readdirSync("src", { recursive: true, encoding: "utf8" })) {
  const file = entry.replaceAll("\\", "/");
  if (!/\.tsx?$/.test(file)) continue;
  const source = readFileSync("src/" + file, "utf8");
  const imports = preProcessFile(source, true, true)
    .importedFiles.map(({ fileName }) => fileName)
    .filter((name) => name.startsWith("@/") || name.startsWith("."))
    .filter((name) => !/\.(css|json)$/.test(name))
    .map((name) =>
      name.startsWith("@/")
        ? name.slice(2)
        : posix.join(posix.dirname(file), name),
    );
  graph.set(file.replace(/\.tsx?$/, ""), imports);
}

it("keeps frontend, backend and shared imports within their boundaries", () => {
  const allowed: Record<string, string[]> = {
    frontend: ["frontend", "shared"],
    backend: ["backend", "shared"],
    shared: ["shared"],
    app: ["app", "frontend", "backend", "shared"],
  };
  for (const [file, imports] of graph) {
    const layer = file.split("/")[0];
    for (const target of imports) {
      const edge = file + " imports " + target;
      expect(graph.has(target), edge).toBe(true);
      expect(allowed[layer], edge).toContain(target.split("/")[0]);
      if (file.startsWith("backend/domain/")) {
        expect(target, edge).toMatch(/^(backend\/domain|shared)\//);
      }
    }
  }
});

it("has no circular source imports", () => {
  const done = new Set<string>();
  function visit(file: string, path: string[]) {
    if (done.has(file)) return;
    if (path.includes(file)) throw new Error([...path, file].join(" -> "));
    for (const target of graph.get(file) ?? []) visit(target, [...path, file]);
    done.add(file);
  }
  for (const file of graph.keys()) visit(file, []);
});

it("keeps NLU independent of the dialogue manager, providers and tool execution", () => {
  for (const [file, deps] of graph) {
    if (!file.startsWith("backend/application/nlu/")) continue;
    for (const dep of deps)
      expect(dep, file).toMatch(
        /^(backend\/application\/nlu\/|shared\/(types|constants|schemas)\/)/,
      );
  }
});
