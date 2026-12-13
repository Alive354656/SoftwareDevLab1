import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { PassThrough, Readable } from "node:stream";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { ModifiedStarDecorator } from "../../plugins/modified-star/ModifiedStarDecorator";
import ModifiedStarPlugin from "../../plugins/modified-star/ModifiedStarPlugin";
import type { DocumentView, ShapeView } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Repl } from "../../src/cli/Repl";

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

it("modified-star package resolution and explicit import yield identical REPL output", async () => {
  const require = createRequire(import.meta.url);
  const manifest = require("../../plugins/modified-star/package.json");
  const entry = pathToFileURL(require.resolve("../../plugins/modified-star"));
  const { default: PackagePlugin }: typeof import("../../plugins/modified-star/ModifiedStarPlugin") =
    await import(entry.href);

  const replay = async (plugin: ModifiedStarPlugin) => {
    const runtime = createDefaultRuntime();
    const batch = runtime.beginRegistration();
    plugin.activate(batch.context);
    assert.deepEqual(batch.names(), {
      commands: [], shapes: [], attributes: [], decorators: [], ...manifest.contributes,
    });
    batch.commit();
    const input = Readable.from(["init\ncreate g outer\ncreate rect r 0 0 5 5 in outer\ntree\nundo\ntree\n"]);
    const chunks: Buffer[] = [];
    const output = new PassThrough();
    output.on("data", (chunk: Buffer) => chunks.push(chunk));
    await new Repl(runtime.createSession(), input, output).run();
    return Buffer.concat(chunks);
  };

  const direct = await replay(new ModifiedStarPlugin());
  assert.match(direct.toString("utf8"), /^svg \(800x600\) \*$/m);
  assert.doesNotMatch(direct.toString("utf8"), /^error:/m);
  assert.deepEqual(await replay(new PackagePlugin()), direct);
});
