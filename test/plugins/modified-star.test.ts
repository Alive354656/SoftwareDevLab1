import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { ModifiedStarDecorator } from "../../plugins/modified-star/ModifiedStarDecorator";
import type { DocumentView, ShapeView } from "../../src/api";

function rect(id: string, parentId: string | null, fields: ShapeView["fields"] = {}): ShapeView {
  return { id, parentId, fields, kind: "rect", tag: "rect", isContainer: false, children: [] };
}

function group(id: string, ...children: ShapeView[]): ShapeView {
  return { id, children, parentId: null, kind: "g", tag: "g", isContainer: true, fields: {} };
}

function view(roots: readonly ShapeView[], width = 800): DocumentView {
  const byId = new Map<string, ShapeView>();
  const index = (node: ShapeView): void => {
    byId.set(node.id, node);
    node.children.forEach(index);
  };
  roots.forEach(index);
  return { roots, width, height: 600, walk: () => byId.values(), find: id => byId.get(id) };
}

function marked(decorator: ModifiedStarDecorator, doc: DocumentView): string[] {
  const canvas = decorator.decorate({ isCanvas: true, width: doc.width, height: doc.height });
  const ids = [...doc.walk()]
    .filter(node => decorator.decorate({ ...node, isCanvas: false }) === "*")
    .map(node => node.id);
  return canvas === "*" ? ["canvas", ...ids] : ids;
}

it("modified-star marks new rows until saved and recomputes differences against saved field values", () => {
  const star = new ModifiedStarDecorator();
  const empty = view([]);
  star.onBaseline(empty);
  assert.deepEqual(marked(star, empty), []);

  const savedRect = rect("r", "group", { x: 5, y: 2 });
  const sibling = rect("s", "group", { x: 9, y: 2 });
  const saved = view([group("group", savedRect, sibling)]);
  star.onChange(saved);
  assert.deepEqual(marked(star, saved), ["canvas", "group", "r", "s"]);
  star.onBaseline(saved);
  assert.deepEqual(marked(star, saved), []);

  const edited = view([group("group", rect("r", "group", { x: 7, y: 2 }), sibling)]);
  star.onChange(edited);
  assert.deepEqual(marked(star, edited), ["canvas", "group", "r"]);

  const restored = view([group("group", rect("r", "group", { y: 2, x: 5 }), sibling)]);
  star.onChange(restored);
  assert.deepEqual(marked(star, restored), []);
  star.onChange(edited);
  assert.deepEqual(marked(star, edited), ["canvas", "group", "r"]);
});

it("modified-star distinguishes canvas changes, sibling order, deletion and reparenting", () => {
  const star = new ModifiedStarDecorator();
  const a = rect("a", "left");
  const b = rect("b", "left");
  const c = rect("c", "right");
  const left = group("left", a, b);
  const right = group("right", c);
  star.onBaseline(view([left, right]));

  for (const [current, expected] of [
    [view([left, right], 800.000000001), []],
    [view([left, right], 900), ["canvas"]],
    [view([right, left]), ["canvas"]],
    [view([group("left", b, a), right]), ["canvas", "left"]],
    [view([left, group("right")]), ["canvas", "right"]],
    [view([group("left", b), group("right", c, rect("a", "right"))]),
      ["canvas", "left", "right", "a"]],
  ] as const) {
    star.onChange(current);
    assert.deepEqual(marked(star, current), expected);
  }
});

it("modified-star loads through the CLI config and honors enabled:false", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "modified-star-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const disabled = path.join(dir, "disabled.json");
  const modulePath = fileURLToPath(new URL("../../plugins/modified-star", import.meta.url));
  writeFileSync(disabled, JSON.stringify({ plugins: [{ module: modulePath, enabled: false }] }));

  const program = fileURLToPath(new URL("../../src/app/Program.ts", import.meta.url));
  const enabled = fileURLToPath(new URL("../../plugins.config.json", import.meta.url));
  const fixture = fileURLToPath(new URL("../fixtures/minimal.svg", import.meta.url));
  const input = [
    `read "${fixture}"`, "tree", "create rect added 1 2 3 4 in flow", "tree", "undo", "tree", "",
  ].join("\n");
  const run = (config: string) => {
    const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), program, "--config", config], {
      cwd: dir, input, encoding: "utf8", timeout: 20000,
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.doesNotMatch(result.stdout, /^error:/m);
    return result.stdout;
  };

  const output = run(enabled);
  const trees = output.split(/\nsvg> (?:\n|$)/).filter(reply => reply.startsWith("svg (400x200)"));
  assert.equal(trees.length, 3);
  assert.equal(trees[0], trees[2]);
  assert.doesNotMatch(trees[0], / \*$/m);
  const markedRows = trees[1].split("\n").filter(row => row.endsWith(" *"));
  assert.equal(markedRows.length, 3);
  assert.deepEqual(markedRows.slice(0, 2), ["svg (400x200) *", "└── g#flow *"]);
  assert.match(markedRows[2], /^\s+└── rect#added\s+.* \*$/);

  assert.equal(run(disabled), output.replace(/ \*$/gm, ""));
});
