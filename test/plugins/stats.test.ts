import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import StatsPlugin from "../../plugins/stats/StatsPlugin";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Pair } from "../contracts/Pair";
import { helpFromPlan } from "../helpFromPlan";

const require = createRequire(import.meta.url);
const manifest = require("../../plugins/stats/package.json");

function statsRuntime() {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  new StatsPlugin().activate(batch.context);
  assert.deepEqual(batch.names(), {
    commands: [], shapes: [], attributes: [], decorators: [], ...manifest.contributes,
  });
  batch.commit();
  return runtime;
}

it("stats appears in help and dispatch only when registered, with no arguments", () => {
  const disabled = createDefaultRuntime().createSession();
  assert.deepEqual(disabled.executeLine("help"), [helpFromPlan()]);
  assert.deepEqual(disabled.executeLine("stats"), ["error: unknown command: stats"]);

  const enabled = statsRuntime().createSession();
  assert.deepEqual(enabled.executeLine("help"), [
    helpFromPlan() + "\n" + "stats".padEnd(42) + "count shapes and containers",
  ]);
  assert.deepEqual(enabled.executeLine("stats"), ["error: no document. use 'init' or 'read' first"]);
  enabled.executeLine("init");
  assert.deepEqual(enabled.executeLine("stats extra"), ["error: usage: stats"]);
});

it("stats excludes the canvas and counts an empty group as a container", () => {
  const session = statsRuntime().createSession();
  session.executeLine("init");
  assert.deepEqual(session.executeLine("stats"), ["(total 0, containers 0)"]);
  session.executeLine("create g empty");
  assert.deepEqual(session.executeLine("stats"), ["(total 0, containers 1)"]);
});

it("stats follows current preorder through ordinary and composite containers", () => {
  const runtime = statsRuntime();
  const fixture = runtime.beginRegistration();
  fixture.context.registerShape("pair", Pair);
  fixture.commit();
  const session = runtime.createSession();

  for (const line of [
    "init",
    "create g outer",
    "create rect r1 0 0 10 10 in outer",
    "create pair p in outer",
    "create text t1 0 0 first",
    "create rect r2 0 0 5 5",
    "create text t2 0 0 second",
  ]) {
    assert.doesNotMatch(session.executeLine(line)[0], /^error:/);
  }
  assert.deepEqual(session.executeLine("stats"), ["rect: 3  circle: 1  text: 2  (total 6, containers 2)"]);
  assert.deepEqual(session.executeLine("front outer"), ["g#outer brought to front"]);
  assert.deepEqual(session.executeLine("stats"), ["text: 2  rect: 3  circle: 1  (total 6, containers 2)"]);
});

it("stats preserves SVG, the save lock, and both history stacks", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "plugin-stats-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "saved.svg");
  const session = statsRuntime().createSession();
  for (const line of ["init", "create rect r 0 0 5 5", `save "${file}"`]) {
    assert.doesNotMatch(session.executeLine(line)[0], /^error:/);
  }

  const document = session.document;
  const state = () => ({
    svg: session.document?.toSvg(),
    filePath: session.filePath,
    locked: session.historyLocked,
    undo: session.undoDepth,
    redo: session.redoDepth,
  });
  const saved = state();
  assert.equal(saved.locked, true);
  assert.deepEqual(session.executeLine("stats"), ["rect: 1  (total 1, containers 0)"]);
  assert.deepEqual(state(), saved);

  assert.deepEqual(session.executeLine("move r 10 0"), ["rect#r moved to (10,0)"]);
  assert.doesNotMatch(session.executeLine("undo")[0], /^error:/);
  const undone = state();
  assert.ok(undone.undo > 0);
  assert.equal(undone.redo, 1);
  assert.deepEqual(session.executeLine("stats"), ["rect: 1  (total 1, containers 0)"]);
  assert.deepEqual(state(), undone);
  assert.deepEqual(session.executeLine("stats extra"), ["error: usage: stats"]);
  assert.deepEqual(state(), undone);
  assert.equal(session.document, document);
  assert.deepEqual(session.executeLine("redo"), ["rect#r moved to (10,0)"]);
});

it("stats is loaded by the CLI config and can be disabled with enabled:false", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "stats-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const disabled = path.join(dir, "disabled.json");
  const modulePath = fileURLToPath(new URL("../../plugins/stats", import.meta.url));
  writeFileSync(disabled, JSON.stringify({ plugins: [{ module: modulePath, enabled: false }] }));

  const program = fileURLToPath(new URL("../../src/app/Program.ts", import.meta.url));
  const enabled = fileURLToPath(new URL("../../plugins.config.json", import.meta.url));
  const run = (config: string) => {
    const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), program, "--config", config], {
      cwd: dir, input: "help\ninit\ncreate circle c 0 0 1\nstats\n", encoding: "utf8", timeout: 20000,
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    return result.stdout;
  };
  const output = run(enabled);
  assert.match(output, /^stats +count shapes and containers$/m);
  assert.match(output, /^circle: 1  \(total 1, containers 0\)$/m);
  assert.doesNotMatch(output, /^error:/m);
  const off = run(disabled);
  assert.doesNotMatch(off, /^stats +count shapes and containers$/m);
  assert.match(off, /^error: unknown command: stats$/m);
});
