import assert from "node:assert/strict";
import { it } from "node:test";
import BoxAttributesPlugin from "../../plugins/box-attributes/BoxAttributesPlugin";
import BoxTagPlugin from "../../plugins/box-tag/BoxTagPlugin";
import type { PluginContext } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { FixtureBox } from "./FixtureBox";

function session(configure?: (ctx: PluginContext) => void) {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  batch.context.registerShape("box", FixtureBox);
  new BoxAttributesPlugin().activate(batch.context);
  configure?.(batch.context);
  batch.commit();
  const editor = runtime.createSession();
  for (const line of ["init", "create g outer", "create box n1 in outer"]) editor.executeLine(line);
  return editor;
}

it("targets only the derived box part and restores each set in one step", () => {
  const editor = session();
  const doc = editor.document!;
  for (const [command, message, oldText, newText] of [
    ["fill #f5a623", "fill propagated to n1-rect", 'fill="blue"', 'fill="#f5a623"'],
    ['label "处理数据 v2"', 'label updated: "处理数据 v2"', ">开始<", ">处理数据 v2<"],
  ]) {
    const before = doc.toSvg();
    const depth = editor.undoDepth;
    assert.deepEqual(editor.executeLine("set n1 " + command), ["box#n1 " + message]);
    assert.equal(editor.undoDepth, depth + 1);
    const after = before.replace(oldText, newText);
    assert.notEqual(after, before);
    assert.equal(doc.toSvg(), after);
    editor.executeLine("undo");
    assert.equal(doc.toSvg(), before);
    assert.deepEqual(editor.executeLine("redo"), ["box#n1 " + message]);
    assert.equal(doc.toSvg(), after);
  }
  assert.deepEqual(editor.executeLine("set n1-rect label x"), ["error: unknown attribute: label"]);
  assert.deepEqual(editor.executeLine("set n1-rect fill red"), ["rect#n1-rect updated: fill=red"]);
});

it("rejects conflicting box handlers and rolls back a partial write without fallback", () => {
  for (const conflict of [true, false]) {
    const editor = session(ctx => ctx.registerAttribute("fault", {
      handles: (target, attr) => target.kind === "box" && attr === (conflict ? "fill" : "stroke"),
      apply(edit) {
        edit.setField("n1-rect", "fill", "green");
        throw new Error("injected");
      },
    }));
    editor.executeLine("set n1 label next");
    editor.executeLine("undo");
    const before = editor.document!.toSvg();
    const depth = editor.undoDepth;
    assert.deepEqual(editor.executeLine(conflict ? "set n1 fill red" : "set n1 stroke red"), [
      conflict ? "error: conflicting attribute handlers: box-attributes, fault"
        : "error: attribute handler failed: fault (injected)",
    ]);
    assert.equal(editor.document!.toSvg(), before);
    assert.equal(editor.undoDepth, depth);
    assert.equal(editor.redoDepth, 1);
    assert.deepEqual(editor.executeLine("redo"), ['box#n1 label updated: "next"']);
    assert.deepEqual(editor.executeLine("undo"), ['box#n1 label restored: "开始"']);
  }
});

it("appends the box tag only to composite rows without shifting details or requiring a star", () => {
  for (const star of [false, true]) {
    const editor = session(ctx => {
      new BoxTagPlugin().activate(ctx);
      if (star) ctx.registerDecorator("star", { decorate: row => !row.isCanvas && row.id === "n1" ? "*" : "" });
    });
    const plain = editor.document!.renderTree();
    const expected = plain.replace("g#n1", star ? "g#n1 (box) *" : "g#n1 (box)");
    assert.notEqual(expected, plain);
    assert.deepEqual(editor.executeLine("tree"), [expected]);
  }
  assert.doesNotMatch(session().executeLine("tree")[0], /\(box\)/);
});
