import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import BoxPlugin from "../../plugins/box/BoxPlugin";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";

function session() {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  new BoxPlugin().activate(batch.context);
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  return editor;
}

const create = 'create box n1 120 100 160 60 "开始"';

it("builds the box template and rejects any conflicting id without losing redo", () => {
  for (const id of ["n1", "n1-rect", "n1-label"]) {
    const editor = session();
    editor.executeLine("create g " + id);
    editor.executeLine("move " + id + " 1 2");
    editor.executeLine("undo");
    const before = editor.document!.toSvg();
    assert.deepEqual(editor.executeLine(create), ["error: id already exists: " + id]);
    assert.equal(editor.document!.toSvg(), before);
    assert.equal(editor.document!.elementCount(), 1);
    assert.deepEqual(editor.executeLine("redo"), [`g#${id} moved by (1,2)`]);
  }
  const editor = session();
  assert.match(editor.executeLine("create box n1 1 2 3 4")[0], /usage: create box/);
  assert.match(editor.executeLine("create box n1 x 2 3 4 title")[0], /invalid number/);
  assert.deepEqual(editor.executeLine(create), ["box#n1 created (g#n1 + rect#n1-rect + text#n1-label)"]);
  const tree = editor.executeLine("tree n1")[0];
  assert.match(tree, /^g#n1\n.*rect#n1-rect +x=120 y=100 w=160 h=60 fill=#4a90d9/);
  assert.match(tree, /text#n1-label +\(140,135\) "开始"/);
});

it("protects both parts while allowing nesting, grouping, moving and undoing deletion", () => {
  const editor = session();
  const run = (line: string) => editor.executeLine(line)[0];
  run(create);
  run("create box inner 1 2 20 10 title in n1");
  run("create g other");
  assert.equal(run("group flow n1 other"), "g#flow created with 2 children");
  const before = editor.document!.toSvg();
  assert.equal(run("ungroup n1"), "error: cannot ungroup composite shape: n1");
  for (const id of ["n1-rect", "n1-label", "inner-label"]) {
    for (const command of ["delete", "addto other", "group bad other"]) {
      assert.equal(run(command + " " + id), "error: protected child: " + id);
    }
  }
  assert.equal(editor.document!.toSvg(), before);
  assert.equal(run("move n1 3 4"), "box#n1 moved by (3,4)");
  assert.match(run("tree inner"), /rect#inner-rect +x=4 y=6.*\n.*text#inner-label +\(24,16\)/);
  run("undo");
  assert.equal(editor.document!.toSvg(), before);
  run("delete n1");
  assert.equal(editor.document!.elementCount(), 2);
  run("undo");
  assert.equal(editor.document!.toSvg(), before);
  run("redo");
  assert.equal(editor.document!.find("inner-label"), undefined);
});

it("round-trips nested boxes, degrades to groups and rejects damaged reads atomically", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "svg-box-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "valid.svg");
  const bad = path.join(dir, "broken.svg");
  const editor = session();
  editor.executeLine(create);
  editor.executeLine('create box nested 2 3 60 30 "A & B" in n1');
  editor.executeLine("set n1 stroke red");
  editor.executeLine(`save "${file}"`);
  const xml = readFileSync(file, "utf8");
  assert.match(xml, /<g id="nested" data-kind="box">/);
  assert.deepEqual(editor.executeLine(`read "${file}"`), [`read ${file} (6 elements)`]);
  const doc = editor.document!;
  assert.equal(doc.require("nested").typeName, "box");
  assert.equal(doc.toSvg(), xml);
  editor.executeLine("move nested 1 2");
  editor.executeLine("undo");
  for (const [broken, reason] of [
    [xml.replace(/<text id="nested-label".*<\/text>/, ""), "invalid box#nested"],
    [xml.replace(/<rect id="n1-rect".*\/>/, '<g id="n1-rect"/>'), "invalid box#n1"],
    [xml.replace('id="nested-label"', 'id="n1-rect"'), "id already exists"],
  ]) {
    writeFileSync(bad, broken);
    assert.ok(editor.executeLine(`read "${bad}"`)[0].startsWith("error: " + reason));
    assert.equal(editor.document, doc);
    assert.equal(editor.filePath, file);
    assert.equal(doc.toSvg(), xml);
  }
  assert.deepEqual(editor.executeLine("redo"), ["box#nested moved by (1,2)"]);
  const plain = createDefaultRuntime().createSession();
  plain.executeLine(`read "${file}"`);
  assert.equal(plain.document!.require("nested").typeName, "g");
  assert.equal(plain.document!.toSvg(), xml.replaceAll(' data-kind="box"', ""));
});
