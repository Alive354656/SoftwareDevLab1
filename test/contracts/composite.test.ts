import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { ModelError, type PluginContext, type ShapeBuilder } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Pair } from "./Pair";
import { PairPaint } from "./PairPaint";
import { RecordingDecorator } from "./RecordingDecorator";

function session(configure?: (ctx: PluginContext) => void) {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  batch.context.registerShape("pair", Pair);
  configure?.(batch.context);
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  return editor;
}

function state(editor: ReturnType<typeof session>) {
  return {
    svg: editor.document!.toSvg(), tree: editor.executeLine("tree"),
    file: editor.filePath, undo: editor.undoDepth, redo: editor.redoDepth, lock: editor.historyLocked,
  };
}

it("rejects empty and whitespace-only ids before creation or grouping, preserving redo", () => {
  const editor = session();
  for (const line of ["create g a", "create g b", "move b 1 2", "undo"]) editor.executeLine(line);
  const before = state(editor);
  for (const id of ['""', '"  "', '"\t"']) {
    for (const line of [`create pair ${id}`, `create g ${id}`, `group ${id} a b`]) {
      assert.deepEqual(editor.executeLine(line), ["error: shape id must not be blank"], line);
      assert.deepEqual(state(editor), before);
    }
  }
  assert.deepEqual(editor.executeLine("redo"), ["g#b moved by (1,2)"]);
  assert.deepEqual(editor.executeLine('create text t 0 0 ""'), ["text#t created"]);
});

it("validates every nested part even if a provider constructs it without the builder", () => {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  batch.context.registerShape("pair", {
    usage: Pair.usage, svgTag: Pair.svgTag, consumed: Pair.consumed, fromElement: Pair.fromElement,
    create(id, params, builder) {
      const outer = Pair.create(id, [], builder);
      const inner = params[0] === "missing" ? new Pair("inner") :
        Pair.create(params[0] === "blank" ? " " : "inner", [], builder);
      outer.insertChild(inner, outer.childCount());
      if (params[0] !== "orphan") inner.assignParent(outer);
      return outer;
    },
  });
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  const before = state(editor);
  for (const [mode, reason] of [
    ["missing", /invalid pair#inner: expected rect#inner-a/],
    ["blank", /shape id must not be blank/],
    ["orphan", /inconsistent shape identity/],
  ] as const) {
    assert.match(editor.executeLine("create pair p " + mode)[0], reason);
    assert.deepEqual(state(editor), before);
  }
  assert.deepEqual(editor.executeLine("create pair p valid"), ["pair#p created with two parts"]);
  assert.equal(editor.document!.require("inner-b").parent, editor.document!.require("inner"));
});

it("rejects a provider that masks missing SVG parts by pre-populating fromElement", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "prebuilt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "missing.svg");
  writeFileSync(file, '<svg width="10" height="10"><g id="p" data-kind="pair"/></svg>');
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  let builder: ShapeBuilder;
  batch.context.registerShape("pair", {
    usage: Pair.usage, svgTag: Pair.svgTag, consumed: Pair.consumed,
    create(id, params, shapes) {
      builder = shapes;
      return Pair.create(id, params, shapes);
    },
    fromElement: (_element, id) => Pair.create(id, [], builder),
  });
  batch.commit();
  const editor = runtime.createSession();
  for (const line of ["init", "create pair keep", "move keep 1 2", "undo"]) editor.executeLine(line);
  const before = state(editor);
  const original = editor.document;
  assert.deepEqual(editor.executeLine(`read "${file}"`), [
    "error: shape provider failed: pair (fromElement must not create children)",
  ]);
  assert.equal(editor.document, original);
  assert.deepEqual(state(editor), before);
  assert.deepEqual(editor.executeLine("redo"), ["pair#keep moved by (1,2)"]);
});

it("checks derived ids, required parts, nesting and structural undo", () => {
  const editor = session();
  const run = (line: string) => editor.executeLine(line)[0];
  run("create rect conflict-b 0 0 1 1");
  const initial = state(editor);
  assert.equal(run("create pair conflict"), "error: id already exists: conflict-b");
  assert.equal(editor.document!.find("conflict-a"), undefined);
  assert.deepEqual(state(editor), initial);
  assert.equal(run("create pair p"), "pair#p created with two parts");
  assert.equal(run("create pair q in p"), "pair#q created with two parts in pair#p");
  run("create g target");
  const before = state(editor);
  for (const line of ["delete p-b", "addto target p-b", "group bad conflict-b p-b"]) {
    assert.equal(run(line), "error: protected child: p-b");
    assert.deepEqual(state(editor), before);
  }
  for (const id of ["p", "q"]) {
    assert.equal(run("ungroup " + id), "error: cannot ungroup composite shape: " + id);
  }
  assert.equal(run("move p 3 4"), "pair#p moved by (3,4)");
  assert.match(run("tree q"), /^g#q\n.*rect#q-a +x=3 y=4/);
  run("undo");
  assert.equal(editor.document!.toSvg(), before.svg);
  run("delete p");
  assert.equal(editor.document!.find("q-b"), undefined);
  run("undo");
  assert.equal(editor.document!.toSvg(), before.svg);
  run("redo");
  assert.equal(editor.document!.find("p"), undefined);
  run("undo");
  assert.equal(run("delete q-b"), "error: protected child: q-b");
});

it("restores the first detached member on a later exception, including identity and redo", () => {
  const observer = new RecordingDecorator();
  const editor = session(ctx => ctx.registerDecorator("record", observer));
  for (const line of ["create g a", "create circle b 20 30 1", "move b 3 0", "undo"]) {
    editor.executeLine(line);
  }
  const doc = editor.document!;
  const first = doc.require("a");
  const before = state(editor);
  const view = observer.current;
  const events = [...observer.events];
  const detach = doc.detach.bind(doc);
  doc.detach = shape => {
    if (shape.id === "b") throw new ModelError("injected");
    detach(shape);
  };
  assert.deepEqual(editor.executeLine("group g a b"), ["error: injected"]);
  assert.deepEqual(state(editor), before);
  assert.equal(doc.find("g"), undefined);
  assert.equal(doc.require("a"), first);
  assert.equal(first.parent, doc);
  assert.equal(doc.indexInParent(first), 0);
  assert.equal(observer.current, view);
  assert.deepEqual(observer.events, events);
  assert.deepEqual(editor.executeLine("redo"), ["circle#b moved to (23,30)"]);
  assert.equal(doc.require("a"), first);
  assert.equal(doc.indexInParent(first), 0);
});

it("round-trips nested providers, rejects damaged files atomically and falls back without a plugin", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "pair-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "pair.svg");
  const bad = path.join(dir, "broken.svg");
  const editor = session();
  editor.executeLine("create pair p");
  editor.executeLine("create pair q in p");
  editor.executeLine(`save "${file}"`);
  const xml = readFileSync(file, "utf8");
  assert.match(xml, /<g id="q" data-kind="pair">/);
  assert.deepEqual(editor.executeLine(`read "${file}"`), [`read ${file} (6 elements)`]);
  assert.equal(editor.document!.require("q").typeName, "pair");
  assert.equal(editor.document!.toSvg(), xml);
  editor.executeLine("move q 1 2");
  editor.executeLine("undo");
  const before = state(editor);
  const original = editor.document;
  for (const broken of [
    xml.replace(/<circle id="q-b".*\/>/, ""),
    xml.replace(/<circle id="q-b".*\/>/, '<g id="q-b"/>'),
    xml.replace('id="q-b"', 'id="p-a"'),
  ]) {
    writeFileSync(bad, broken);
    assert.match(editor.executeLine(`read "${bad}"`)[0], /^error: (invalid pair#q|id already exists)/);
    assert.equal(editor.document, original);
    assert.deepEqual(state(editor), before);
  }
  assert.deepEqual(editor.executeLine("redo"), ["pair#q moved by (1,2)"]);

  const plain = createDefaultRuntime().createSession();
  const messages = plain.executeLine(`read "${file}"`);
  assert.equal(messages[0], "warning: ignored attribute data-kind on g#p");
  assert.equal(plain.document!.require("q").typeName, "g");
  assert.equal(plain.document!.elementCount(), 6);
  assert.doesNotMatch(plain.document!.toSvg(), /data-kind/);
  assert.deepEqual(plain.executeLine("create pair x"), [
    "error: unknown shape type: pair (is the plugin loaded?)",
  ]);
  const copy = path.join(dir, "copy.svg");
  assert.deepEqual(plain.executeLine(`save "${copy}"`), [`saved to ${copy} (6 elements)`]);
  assert.doesNotMatch(readFileSync(copy, "utf8"), /data-kind/);
  assert.deepEqual(editor.executeLine(`read "${copy}"`), [`read ${copy} (6 elements)`]);
  assert.equal(editor.document!.require("q").typeName, "g");
  assert.deepEqual(editor.executeLine(`read "${file}"`), [`read ${file} (6 elements)`]);
  assert.equal(editor.document!.require("q").typeName, "pair");
  assert.equal(editor.document!.toSvg(), xml);
});

it("restores both parts in one step without re-running the handler or leaking write access", () => {
  const paint = new PairPaint();
  const editor = session(ctx => ctx.registerAttribute("paint-pair", paint));
  editor.executeLine("create pair p");
  const before = state(editor);
  assert.deepEqual(editor.executeLine("set p paint red"), ["painted p"]);
  assert.equal(editor.undoDepth, before.undo + 1);
  assert.equal(editor.document!.require("p-a").fill, "red");
  assert.equal(editor.document!.require("p-b").stroke, "red");
  const after = state(editor);
  assert.throws(() => paint.lastEdit!.setField("p-a", "fill", "late"), /closed/);
  assert.deepEqual(editor.executeLine("undo"), ["restored p"]);
  assert.deepEqual(state(editor), { ...before, redo: 1 });
  assert.deepEqual(editor.executeLine("redo"), ["painted p"]);
  assert.deepEqual(state(editor), after);
  assert.equal(paint.calls, 1);
  assert.deepEqual(editor.executeLine("set p-a fill blue"), ["rect#p-a updated: fill=blue"]);
  assert.deepEqual(editor.executeLine("set p-a paint red"), ["error: unknown attribute: paint"]);
});

it("compensates a failed undo or redo including the part that wrote before throwing", () => {
  const paint = new PairPaint();
  const observer = new RecordingDecorator();
  const editor = session(ctx => {
    ctx.registerAttribute("paint", paint);
    ctx.registerDecorator("watch", observer);
  });
  editor.executeLine("create pair p");
  editor.executeLine("set p paint blue");
  const second = editor.document!.require("p-b");
  const restore = second.restoreFields.bind(second);
  for (const [action, message] of [["undo", "restored p"], ["redo", "painted p"]]) {
    const before = state(editor);
    const view = observer.current;
    const events = [...observer.events];
    let fail = true;
    second.restoreFields = fields => {
      restore(fields);
      if (fail) {
        fail = false;
        throw action === "undo" ? new ModelError("injected") : new Error("injected");
      }
    };
    assert.deepEqual(editor.executeLine(action), ["error: injected"]);
    assert.deepEqual(state(editor), before);
    assert.equal(observer.current, view);
    assert.deepEqual(observer.events, events);
    assert.deepEqual(editor.executeLine(action), [message]);
    assert.equal(editor.document!.require("p-a").fill, action === "redo" ? "blue" : undefined);
    assert.equal(second.stroke, action === "redo" ? "blue" : undefined);
  }
  assert.equal(paint.calls, 1);
});

it("reports a failed compensation but still restores the other parts", () => {
  const editor = session(ctx => ctx.registerAttribute("paint", new PairPaint()));
  editor.executeLine("create pair p");
  editor.executeLine("set p paint blue");
  const before = state(editor);
  const second = editor.document!.require("p-b");
  const restore = second.restoreFields;
  second.restoreFields = fields => {
    throw new Error(fields.stroke === "blue" ? "cannot compensate" : "cannot undo");
  };
  assert.deepEqual(editor.executeLine("undo"), [
    "error: cannot undo (rollback failed: p-b: cannot compensate)",
  ]);
  assert.deepEqual(state(editor), before);
  second.restoreFields = restore;
  assert.deepEqual(editor.executeLine("undo"), ["restored p"]);
});

it("keeps capture failures inside the session before a write and after a partial change", () => {
  const editor = session(ctx => ctx.registerDecorator("record", new RecordingDecorator()));
  for (const line of ["create pair p", "move p 1 2", "undo"]) editor.executeLine(line);
  const before = state(editor);
  const part = editor.document!.require("p-b");
  const capture = part.captureFields.bind(part);
  const failure = ["error: cannot capture fields: p-b (injected)"];
  part.captureFields = () => { throw new Error("injected"); };
  for (const line of ["set p fill red", "move p 3 4", "scale p 2", "tree"]) {
    assert.deepEqual(editor.executeLine(line), failure);
  }
  let calls = 0;
  part.captureFields = () => {
    if (++calls === 2) throw new Error("injected");
    return capture();
  };
  assert.deepEqual(editor.executeLine("move p 5 6"), failure);
  assert.deepEqual(state(editor), before);
  assert.deepEqual(editor.executeLine("redo"), ["pair#p moved by (1,2)"]);
});

it("reads previous text from the frozen child view and writes through the text attribute", () => {
  const editor = session(ctx => ctx.registerAttribute("rewrite", {
    handles: (target, attr) => target.kind === "g" && attr === "rewrite",
    apply(edit, _attr, value) {
      const child = edit.target.children[0];
      edit.setField(child.id, "text", value);
      return { forward: "wrote " + value, backward: "restored " + child.fields.content };
    },
  }));
  editor.executeLine("create g group");
  editor.executeLine('create text t 10 20 "旧文字" in group');
  const original = editor.document!.toSvg();
  assert.deepEqual(editor.executeLine('set group rewrite "A & B"'), ["wrote A & B"]);
  assert.match(editor.document!.toSvg(), />A &amp; B<\/text>/);
  assert.deepEqual(editor.executeLine("undo"), ["restored 旧文字"]);
  assert.equal(editor.document!.toSvg(), original);
  assert.deepEqual(editor.executeLine("redo"), ["wrote A & B"]);
  assert.match(editor.document!.toSvg(), />A &amp; B<\/text>/);
});

it("rejects ambiguous handlers in registration order before calling apply", () => {
  const paint = new PairPaint();
  const editor = session(ctx => {
    ctx.registerAttribute("second", paint);
    ctx.registerAttribute("first", new PairPaint());
  });
  editor.executeLine("create pair p");
  const before = state(editor);
  assert.deepEqual(editor.executeLine("set p paint red"), [
    "error: conflicting attribute handlers: second, first",
  ]);
  assert.equal(paint.calls, 0);
  assert.deepEqual(state(editor), before);
});

it("rolls back a partial write, bad result or escaped write and keeps a working redo", () => {
  const observer = new RecordingDecorator();
  const editor = session(ctx => {
    ctx.registerDecorator("record", observer);
    ctx.registerAttribute("fault", {
      handles: (target, attr) => target.kind === "pair" && attr === "fill",
      apply(edit, _attr, value) {
        edit.setField("p-a", "fill", "red");
        if (value === "throw") throw new Error("injected");
        if (value === "outside") edit.setField("b", "fill", "red");
        return { forward: "", backward: "bad" };
      },
    });
  });
  for (const line of ["create pair p", "create circle b 20 30 1", "move b 3 0", "undo"]) {
    editor.executeLine(line);
  }
  const before = state(editor);
  const view = observer.current;
  const events = [...observer.events];
  for (const [value, reason] of [
    ["throw", "injected"], ["outside", "outside target subtree: b"], ["bad", "invalid edit messages"],
  ]) {
    assert.deepEqual(editor.executeLine("set p fill " + value), [
      `error: attribute handler failed: fault (${reason})`,
    ]);
    assert.deepEqual(state(editor), before);
    assert.equal(observer.current, view);
    assert.deepEqual(observer.events, events);
  }
  assert.deepEqual(editor.executeLine("redo"), ["circle#b moved to (23,30)"]);
  assert.equal(editor.document!.require("p-a").fill, undefined);
  assert.equal(editor.document!.require("p").fill, undefined);
});

it("rejects inconsistent provider identity and keeps the pre-edit lock", () => {
  const editor = session(ctx => ctx.registerShape("broken", {
    usage: "usage: create broken <id>",
    consumed: new Set(),
    create: (id, _params, builder) => builder.create("rect", id, ["0", "0", "1", "1"]),
    fromElement() { throw new Error("unused"); },
  }));
  const before = state(editor);
  assert.ok(before.lock);
  assert.deepEqual(editor.executeLine("create broken b"), [
    "error: shape provider failed: broken (inconsistent shape identity)",
  ]);
  assert.deepEqual(state(editor), before);
  assert.deepEqual(editor.executeLine("create g valid"), ["g#valid created"]);
});
