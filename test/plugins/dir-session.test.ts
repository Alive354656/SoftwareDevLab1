import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import DirPlugin from "../../plugins/dir/DirPlugin";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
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

it("dir loads through CLI configuration, honors enabled:false, and keeps the working directory", t => {
  const root = mkdtempSync(path.join(tmpdir(), "plugin-dir-cli-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = path.join(root, "working");
  const other = fileURLToPath(new URL("../fixtures/other.svg", import.meta.url));
  mkdirSync(path.join(cwd, "empty"), { recursive: true });
  copyFileSync(other, path.join(cwd, "other.svg"));

  const program = fileURLToPath(new URL("../../src/app/Program.ts", import.meta.url));
  const enabled = fileURLToPath(new URL("../../plugins.config.json", import.meta.url));
  const disabled = path.join(root, "disabled.json");
  const modulePath = fileURLToPath(new URL("../../plugins/dir", import.meta.url));
  writeFileSync(disabled, JSON.stringify({ plugins: [{ module: modulePath, enabled: false }] }));

  const run = (config: string, commands: readonly string[]) => {
    const result = spawnSync(
      process.execPath,
      ["--import", import.meta.resolve("tsx"), program, "--config", config],
      { cwd, input: commands.join("\n") + "\n", encoding: "utf8", timeout: 20000 },
    );
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    return result.stdout;
  };

  const saved = path.join(root, "saved.svg");
  const output = run(enabled, [
    "help", "dir", 'read "' + other + '"', "dir", 'save "' + saved + '"', "dir",
  ]);
  assert.match(output, /^dir +list the current directory$/m);
  assert.doesNotMatch(output, /^error:/m);
  const listing = "[DIR]  empty\n[FILE]  other.svg";
  const replies = [
    listing, `warning: assigned id rect1 to unnamed <rect>\nread ${other} (7 elements)`,
    listing, `saved to ${saved} (7 elements)`, listing,
  ];
  assert.ok(output.endsWith(replies.map(reply => "\n" + reply + "\nsvg> ").join("")), output);

  const off = run(disabled, ["help", "dir"]);
  assert.doesNotMatch(off, /^dir +list the current directory$/m);
  assert.match(off, /^error: unknown command: dir$/m);
});
