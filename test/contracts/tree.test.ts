import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Pair } from "./Pair";
import { RecordingDecorator } from "./RecordingDecorator";

function setup() {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  const probe = new RecordingDecorator();
  batch.context.registerShape("pair", Pair);
  batch.context.registerDecorator("record", probe);
  batch.context.registerDecorator("kind", {
    decorate: row => row.isCanvas ? "" : "(" + row.kind + ")",
  });
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  return { editor, probe };
}

it("appends labels after alignment and retains the true parent at the start of a subtree", () => {
  const { editor, probe } = setup();
  editor.executeLine("create g parent");
  editor.executeLine("create pair p in parent");
  const plain = editor.document!.renderTree().split("\n");
  const decorated = editor.executeLine("tree")[0].split("\n");
  assert.deepEqual(decorated, [
    plain[0] + " [canvas]",
    plain[1] + " [container] (g)",
    plain[2] + " [container] (pair)",
    plain[3] + " (rect)",
    plain[4] + " (circle)",
  ]);
  probe.rows.length = 0;
  assert.equal(editor.executeLine("tree p")[0].split("\n")[0], "g#p [container] (pair)");
  const row = probe.rows[0];
  assert.ok(!row.isCanvas);
  assert.equal(row.parentId, "parent");
  assert.equal(row.tag, "g");
  assert.equal(row.kind, "pair");
  assert.deepEqual(row.children.map(child => child.id), ["p-a", "p-b"]);
  assert.ok(Object.isFrozen(row));
  const other = setup();
  assert.deepEqual(other.probe.events, ["baseline"]);
  assert.equal(other.probe.current?.find("p"), undefined);
  assert.deepEqual(createDefaultRuntime().createSession().executeLine("init"), ["canvas 800x600 created"]);
});

it("distinguishes save points from locks, observes undo and redo, and ignores failures", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "tree-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "saved.svg");
  const { editor, probe } = setup();
  const run = (line: string) => editor.executeLine(line)[0];
  run("create rect a 1 2 3 4");
  run(`save "${file}"`);
  assert.ok(editor.historyLocked);
  assert.deepEqual(probe.events, ["baseline", "change", "baseline"]);
  const saved = probe.baseline;
  run("move a 3 0");
  assert.equal(probe.current!.find("a")!.fields.x, 4);
  assert.equal(saved!.find("a")!.fields.x, 1);
  run("undo");
  assert.deepEqual(probe.current!.roots, saved!.roots);
  for (const line of ["tree", "canvas", "help", "show a"]) run(line);
  for (const line of ["set a bogus red", `save "${dir}"`, `read "${file}.missing"`]) {
    assert.match(run(line), /^error:/);
  }
  assert.equal(probe.events.length, 5);
  assert.equal(probe.baseline, saved);
  assert.equal(editor.redoDepth, 1);
  run("redo");
  assert.equal(probe.current!.find("a")!.fields.x, 4);
  run("canvas 900 600");
  assert.ok(editor.historyLocked);
  assert.equal(probe.current!.width, 900);
  assert.equal(probe.baseline, saved);
  run(`read "${file}"`);
  assert.equal(probe.baseline!.width, 800);
  assert.deepEqual(probe.events.slice(3), ["change", "change", "change", "change", "baseline"]);
  run("init");
  assert.equal(probe.baseline!.roots.length, 0);
});

it("isolates observer errors after a commit and rejects multiline labels without touching history", () => {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  const observer = new RecordingDecorator();
  batch.context.registerDecorator("bad", {
    onChange() { throw new Error("injected"); },
    decorate: () => "one\ntwo",
  });
  batch.context.registerDecorator("good", observer);
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  assert.deepEqual(editor.executeLine("create g a"), [
    "g#a created", "error: tree decorator failed: bad (injected)",
  ]);
  assert.equal(observer.current!.roots.length, 1);
  assert.deepEqual(editor.executeLine("tree"), ["error: tree decorator failed: bad (invalid label)"]);
  assert.equal(editor.undoDepth, 1);
  editor.executeLine("undo");
  assert.equal(editor.redoDepth, 1);
  assert.equal(observer.current!.roots.length, 0);
});

it("rejects async tree hooks without leaking a rejection or blocking later observers", async () => {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  const observer = new RecordingDecorator();
  batch.context.registerDecorator("async", {
    async onBaseline() { throw new Error("rejected baseline"); },
    async onChange() {
      await Promise.resolve();
      throw new Error("rejected change");
    },
    decorate: () => "",
  });
  batch.context.registerDecorator("good", observer);
  batch.commit();
  const editor = runtime.createSession();
  const failure = "error: tree decorator failed: async (expected synchronous callback)";
  assert.deepEqual(editor.executeLine("init"), ["canvas 800x600 created", failure]);
  assert.deepEqual(editor.executeLine("create g a"), ["g#a created", failure]);
  // 让 Node 检测到未处理的拒绝，然后继续驱动同一个会话。
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(observer.events, ["baseline", "change"]);
  assert.deepEqual(editor.executeLine("tree a"), ["g#a [container]"]);
  assert.deepEqual(editor.executeLine("undo"), ["g#a removed", failure]);
  assert.deepEqual(editor.executeLine("redo"), ["g#a created", failure]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(observer.current!.find("a")?.kind, "g");
});

it("does not notify after a rolled-back edit and keeps the saved lock and path", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "failed-edit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  const probe = new RecordingDecorator();
  batch.context.registerDecorator("events", probe);
  batch.context.registerAttribute("partial", {
    handles: () => true,
    apply(edit) {
      edit.setField(edit.target.id, "fill", "red");
      throw new Error("injected");
    },
  });
  batch.commit();
  const session = runtime.createSession();
  session.executeLine("init");
  session.executeLine("create rect r 0 0 5 5");
  const file = path.join(dir, "file.svg");
  session.executeLine(`save "${file}"`);
  assert.deepEqual(session.executeLine("set r fill blue"), [
    "error: attribute handler failed: partial (injected)",
  ]);
  assert.equal(session.filePath, file);
  assert.equal(session.historyLocked, true);
  assert.equal(session.document!.require("r").fill, undefined);
  assert.deepEqual(probe.events, ["baseline", "change", "baseline"]);
  assert.equal(probe.current, probe.baseline);
});
