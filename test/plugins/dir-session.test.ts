import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import { it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import DirPlugin from "../../plugins/dir/DirPlugin";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Repl } from "../../src/cli/Repl";
import { helpFromPlan } from "../helpFromPlan";

const require = createRequire(import.meta.url);
const manifest = require("../../plugins/dir/package.json");
const svg = fileURLToPath(new URL("../fixtures/minimal.svg", import.meta.url));

function dirRuntime(plugin: DirPlugin) {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  plugin.activate(batch.context);
  assert.deepEqual(batch.names(), {
    commands: [], shapes: [], attributes: [], decorators: [], ...manifest.contributes,
  });
  batch.commit();
  return runtime;
}

it("dir can be enabled before init and disappears from help and dispatch when disabled", () => {
  const disabled = createDefaultRuntime().createSession();
  assert.deepEqual(disabled.executeLine("help"), [helpFromPlan()]);
  assert.deepEqual(disabled.executeLine("dir"), ["error: unknown command: dir"]);

  const enabled = dirRuntime(new DirPlugin({ read: () => [] })).createSession();
  assert.deepEqual(enabled.executeLine("help"), [
    helpFromPlan() + "\n" + "dir".padEnd(42) + "list the current directory",
  ]);
  assert.deepEqual(enabled.executeLine("dir"), ["(empty directory)"]);
  assert.deepEqual(enabled.executeLine("dir extra"), ["error: usage: dir"]);
  assert.equal(enabled.document, null);
});

it("dir leaves cwd, document, history and change notifications untouched on success and failure", () => {
  let fail = false;
  const cwd = process.cwd();
  const runtime = dirRuntime(new DirPlugin({
    read(directory) {
      assert.equal(directory, cwd);
      if (fail) throw new Error("injected read failure");
      return [{ name: "entry", isDirectory: false }];
    },
  }));
  const events: string[] = [];
  const observer = runtime.beginRegistration();
  observer.context.registerDecorator("events", {
    onBaseline: () => { events.push("baseline"); },
    onChange: () => { events.push("change"); },
    decorate: () => "",
  });
  observer.commit();

  const session = runtime.createSession();
  assert.doesNotMatch(session.executeLine(`read "${svg}"`)[0], /^error:/);
  const document = session.document;
  const state = () => ({
    cwd: process.cwd(),
    svg: session.document?.toSvg(),
    filePath: session.filePath,
    locked: session.historyLocked,
    undo: session.undoDepth,
    redo: session.redoDepth,
    events: [...events],
  });
  const assertQueriesPreserveState = () => {
    const before = state();
    assert.deepEqual(session.executeLine("dir"), ["[FILE]  entry"]);
    assert.deepEqual(state(), before);
    fail = true;
    assert.deepEqual(session.executeLine("dir"), [`error: cannot read directory: ${cwd}`]);
    assert.deepEqual(state(), before);
    fail = false;
    assert.equal(session.document, document);
  };
  const baseline = state();
  assert.equal(baseline.locked, true);
  assertQueriesPreserveState();
  for (const line of ["move start 3 0", "move start 2 0", "undo"]) {
    assert.doesNotMatch(session.executeLine(line)[0], /^error:/);
  }
  assert.notEqual(state().svg, baseline.svg);
  assert.equal(session.undoDepth, 1);
  assert.equal(session.redoDepth, 1);
  assertQueriesPreserveState();
  assert.deepEqual(session.executeLine("redo"), ["rect#start moved to (35,70)"]);
});

it("dir package and explicit registration produce identical REPL bytes from a fixed cwd", async t => {
  const root = mkdtempSync(path.join(tmpdir(), "plugin-dir-repl-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "working");
  mkdirSync(cwd);
  mkdirSync(path.join(cwd, "docs"));
  writeFileSync(path.join(cwd, ".hidden"), "");
  writeFileSync(path.join(cwd, "sample.txt"), "");
  const saved = path.join(root, "saved.svg");
  const { default: PackagePlugin }: typeof import("../../plugins/dir/DirPlugin") =
    await import(pathToFileURL(require.resolve("../../plugins/dir")).href);

  const replay = async (plugin: DirPlugin) => {
    const commands = ["help", "dir", `read "${svg}"`, "dir", `save "${saved}"`, "dir"];
    const chunks: Buffer[] = [];
    const output = new PassThrough();
    output.on("data", (chunk: Buffer) => chunks.push(chunk));
    const session = dirRuntime(plugin).createSession();
    await new Repl(session, Readable.from(commands.map(line => line + "\n")), output).run();
    return Buffer.concat(chunks);
  };

  const initialCwd = process.cwd();
  try {
    process.chdir(cwd);
    const explicit = await replay(new DirPlugin());
    const transcript = explicit.toString("utf8");
    const listing = "\n[DIR]  docs\n[FILE]  .hidden\n[FILE]  sample.txt\n";
    assert.equal(transcript.split(listing).length - 1, 3);
    assert.doesNotMatch(transcript, /error:/);
    unlinkSync(saved);
    assert.deepEqual(await replay(new PackagePlugin()), explicit);
  } finally {
    process.chdir(initialCwd);
  }
});
