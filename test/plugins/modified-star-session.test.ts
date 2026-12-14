import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import ModifiedStarPlugin from "../../plugins/modified-star/ModifiedStarPlugin";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";

function createSession(plugin?: ModifiedStarPlugin, withTypeLabel = false) {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  if (withTypeLabel) {
    batch.context.registerDecorator("box-type-label", {
      decorate: row => !row.isCanvas && row.id === "n1" ? "(box)" : "",
    });
  }
  plugin?.activate(batch.context);
  batch.commit();
  return runtime.createSession();
}

type Session = ReturnType<typeof createSession>;

function execute(session: Session, ...commands: string[]): void {
  for (const command of commands) {
    const output = session.executeLine(command);
    assert.doesNotMatch(output.join("\n"), /^error:/m, command);
  }
}

function assertTree(session: Session, suffixes: readonly string[]): void {
  const plain = session.document!.renderTree().split("\n");
  assert.equal(plain.length, suffixes.length);
  assert.deepEqual(session.executeLine("tree"), [
    plain.map((line, index) => line + suffixes[index]).join("\n"),
  ]);
}

it("modified-star compares edits, failed saves, undo and redo to the last successful save", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "modified-star-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const saved = path.join(dir, "saved.svg");
  const missing = path.join(dir, "missing", "failed.svg");
  const session = createSession(new ModifiedStarPlugin());

  execute(session, "init");
  assertTree(session, [""]);
  execute(session, "create g outer", "create g inner in outer",
    "create rect item 1 2 3 4 in inner", "create circle sibling 5 6 2 in inner");
  assertTree(session, [" *", " *", " *", " *", " *"]);

  execute(session, `save "${saved}"`);
  assertTree(session, ["", "", "", "", ""]);
  const savedTree = session.executeLine("tree");
  execute(session, "move item 4 0");
  assertTree(session, [" *", " *", " *", " *", ""]);
  const dirtyTree = session.executeLine("tree");

  assert.deepEqual(session.executeLine(`save "${missing}"`), [`error: cannot write file: ${missing}`]);
  assert.equal(session.filePath, saved);
  assert.deepEqual(session.executeLine("tree"), dirtyTree);
  execute(session, "undo");
  assert.deepEqual(session.executeLine("tree"), savedTree);
  execute(session, "redo");
  assert.deepEqual(session.executeLine("tree"), dirtyTree);
});

it("modified-star resets on document changes and isolates simultaneous sessions", () => {
  const plugin = new ModifiedStarPlugin();
  const first = createSession(plugin);
  const second = createSession(plugin);
  const fixture = fileURLToPath(new URL("../fixtures/minimal.svg", import.meta.url));

  execute(first, `read "${fixture}"`);
  execute(second, `read "${fixture}"`);
  assertTree(first, ["", "", "", "", ""]);
  execute(first, "move start 1 0");
  assertTree(first, [" *", " *", " *", "", ""]);
  assertTree(second, ["", "", "", "", ""]);
  execute(second, "move end 1 0");
  assertTree(second, [" *", " *", "", "", " *"]);
  assertTree(first, [" *", " *", " *", "", ""]);

  execute(first, "init");
  assertTree(first, [""]);
  assertTree(second, [" *", " *", "", "", " *"]);
  execute(second, `read "${fixture}"`);
  assertTree(second, ["", "", "", "", ""]);
});

it("modified-star uses the saved SVG precision for round-trip movement", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "modified-star-precision-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const before = path.join(dir, "before.svg");
  const after = path.join(dir, "after.svg");
  const session = createSession(new ModifiedStarPlugin());

  execute(session, "init", "create rect r 0.1 0 1 1", `save "${before}"`);
  const savedTree = session.executeLine("tree");
  execute(session, "move r 0.2 0", "move r -0.2 0");
  const roundTripTree = session.executeLine("tree");
  execute(session, `save "${after}"`);
  assert.deepEqual(readFileSync(after), readFileSync(before));
  assert.deepEqual(roundTripTree, savedTree);

  execute(session, "move r 0.00000001 0");
  assertTree(session, [" *", " *"]);
  execute(session, "undo");
  assert.deepEqual(session.executeLine("tree"), savedTree);
});

it("modified-star composes with a type label in registration order and can be disabled", () => {
  const disabled = createSession();
  const typeOnly = createSession(undefined, true);
  const starOnly = createSession(new ModifiedStarPlugin());
  const combined = createSession(new ModifiedStarPlugin(), true);
  for (const session of [disabled, typeOnly, starOnly, combined]) {
    execute(session, "init", "create g n1");
  }

  assert.deepEqual(disabled.executeLine("tree"), ["svg (800x600)\n└── g#n1"]);
  assertTree(typeOnly, ["", " (box)"]);
  assertTree(starOnly, [" *", " *"]);
  assertTree(combined, [" *", " (box) *"]);
  assert.deepEqual(combined.executeLine("tree n1"), ["g#n1 (box) *"]);
});
