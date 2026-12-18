import assert from "node:assert/strict";
import { it } from "node:test";
import type { CommandDefinition, DocumentView } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { helpFromPlan } from "../helpFromPlan";
import { ProbeCommand } from "./ProbeCommand";

const probe: CommandDefinition = {
  name: "probe", syntax: "probe", description: "list nodes", needsDocument: false,
  create: args => new ProbeCommand(args),
};

it("publishes help and dispatch together, with rollback and a reusable name", () => {
  const runtime = createDefaultRuntime();
  const first = runtime.beginRegistration();
  first.context.registerCommand(probe);
  first.commit();
  const failed = runtime.beginRegistration();
  failed.context.registerCommand({ ...probe, name: "ghost", syntax: "ghost" });
  failed.context.registerCommand({ ...probe, name: "retry", syntax: "retry" });
  assert.throws(() => failed.context.registerCommand({ ...probe, name: "init" }),
    /duplicate registration: commands\/init/);
  failed.discard();
  const last = runtime.beginRegistration();
  const syntax = "retry " + "x".repeat(42);
  last.context.registerCommand({ ...probe, name: "retry", syntax, needsDocument: true });
  last.commit();
  const session = runtime.createSession();
  assert.deepEqual(session.executeLine("help"), [
    helpFromPlan() + "\n" + "probe".padEnd(42) + "list nodes\n" + syntax + " list nodes",
  ]);
  assert.deepEqual(session.executeLine("ghost"), ["error: unknown command: ghost"]);
  assert.deepEqual(session.executeLine("probe"), [process.cwd()]);
  assert.deepEqual(session.executeLine("retry args"), ["error: no document. use 'init' or 'read' first"]);
  assert.deepEqual(session.executeLine("probe extra"), ["error: usage: probe"]);
  assert.throws(() => runtime.beginRegistration(), /closed/);
  const plain = createDefaultRuntime().createSession();
  assert.deepEqual(plain.executeLine("help"), [helpFromPlan()]);
  assert.deepEqual(plain.executeLine("probe"), ["error: unknown command: probe"]);
});

it("provides immutable preorder snapshots and preserves redo even when a query fails", () => {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  batch.context.registerCommand(probe);
  const snapshots: DocumentView[] = [];
  batch.context.registerCommand({
    ...probe, name: "fail", syntax: "fail",
    create: () => ({
      assertUsage() {},
      execute(ctx) {
        if (ctx.document) snapshots.push(ctx.document);
        throw new Error("injected");
      },
    }),
  });
  batch.commit();
  const session = runtime.createSession();
  for (const line of [
    "init", "create g outer", "create g empty in outer", "create rect a 0 1 2 3 in outer",
    "create g last", "move a 10 0", "undo",
  ]) {
    assert.doesNotMatch(session.executeLine(line)[0], /^error:/);
  }
  assert.deepEqual(session.executeLine("probe"), ["outer/ empty/ a last/"]);
  assert.deepEqual(session.executeLine("fail"), ["error: command failed: fail (injected)"]);
  const view = snapshots[0];
  const a = view.find("a")!;
  assert.equal(a.parentId, "outer");
  assert.ok(Object.isFrozen(a.fields) && Object.isFrozen(view.roots[0].children));
  assert.equal(Reflect.set(a.fields, "x", 100), false);
  assert.equal(session.redoDepth, 1);
  assert.deepEqual(session.executeLine("redo"), ["rect#a moved to (10,1)"]);
  assert.equal(a.fields.x, 0);
});
