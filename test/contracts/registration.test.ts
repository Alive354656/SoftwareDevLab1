import assert from "node:assert/strict";
import { it } from "node:test";
import { DuplicateRegistrationError, type PluginContext, type Registration } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { ExtensionRegistry } from "../../src/core/ExtensionRegistry";
import ExamplePlugin from "./ExamplePlugin";

function stage(ctx: PluginContext, name: string): void {
  ctx.registerCommand({
    name, syntax: name, description: "probe", needsDocument: false,
    create: () => ({ assertUsage() {}, execute: () => name }),
  });
  ctx.registerDecorator(name, { decorate: () => name });
  ctx.registerAttribute(name, {
    handles: () => false,
    apply() { throw new Error("unreachable"); },
  });
  ctx.registerShape(name, {
    usage: name, consumed: new Set(),
    create() { throw new Error("unused"); },
    fromElement() { throw new Error("unused"); },
  });
}

it("stages all four categories privately, seals on inspection and publishes one snapshot", () => {
  const registry = new ExtensionRegistry();
  const batch = registry.beginRegistration();
  const before = registry.entries;
  assert.equal("commit" in batch.context, false);
  stage(batch.context, "demo");
  assert.deepEqual(batch.names(), {
    commands: ["demo"], shapes: ["demo"], attributes: ["demo"], decorators: ["demo"],
  });
  assert.throws(() => stage(batch.context, "late"), /registration closed/);
  for (const map of Object.values(before)) assert.equal(map.size, 0);
  batch.commit();
  assert.throws(() => batch.commit(), /registration closed/);
  for (const map of Object.values(registry.entries)) assert.deepEqual([...map.keys()], ["demo"]);
  for (const map of Object.values(before)) assert.equal(map.size, 0);
  assert.equal(new ExtensionRegistry().entries.commands.size, 0);
});

it("rejects a whole batch after a caught duplicate and permits reuse after discard", () => {
  const registry = new ExtensionRegistry();
  const first = registry.beginRegistration();
  stage(first.context, "first");
  first.commit();
  for (const conflict of ["first", "retry"]) {
    const failed: Registration = registry.beginRegistration();
    stage(failed.context, "retry");
    const duplicate = new RegExp("duplicate registration: decorators/" + conflict);
    assert.throws(() => failed.context.registerDecorator(conflict, { decorate: () => "" }), duplicate);
    assert.throws(() => failed.commit(), duplicate);
    failed.discard();
    assert.throws(() => stage(failed.context, "late"), /closed/);
    for (const map of Object.values(registry.entries)) assert.deepEqual([...map.keys()], ["first"]);
  }
  const retry = registry.beginRegistration();
  stage(retry.context, "retry");
  retry.commit();
  assert.deepEqual([...registry.entries.commands.keys()], ["first", "retry"]);
});

it("rechecks conflicts between overlapping batches and closes registration at session start", () => {
  const registry = new ExtensionRegistry();
  const first = registry.beginRegistration();
  const second = registry.beginRegistration();
  stage(first.context, "same");
  stage(second.context, "extra");
  stage(second.context, "same");
  second.names();
  first.commit();
  assert.throws(() => second.commit(), /duplicate registration: commands\/same/);
  assert.equal(registry.entries.shapes.has("extra"), false);
  const pending = registry.beginRegistration();
  stage(pending.context, "late");
  registry.seal();
  assert.throws(() => pending.commit(), /closed/);
  assert.throws(() => registry.beginRegistration(), /closed/);
});

it("runs a public-only plugin through a host batch and discards a mismatched manifest", async () => {
  const runtime = createDefaultRuntime();
  const pending = runtime.beginRegistration();
  await new ExamplePlugin().activate(pending.context);
  assert.deepEqual(pending.names().commands, ["probe"]);
  // 测试宿主假设声明不符。实际清单解析和分类比较属于组员 5。
  pending.discard();

  const batch = runtime.beginRegistration();
  await new ExamplePlugin().activate(batch.context, "example help");
  assert.deepEqual(batch.names(), {
    commands: ["probe"], shapes: ["pair"], attributes: ["pair-paint"], decorators: ["record"],
  });
  batch.commit();

  const duplicate = runtime.beginRegistration();
  assert.throws(() => duplicate.context.registerDecorator("record", { decorate: () => "" }),
    (error: unknown) => error instanceof DuplicateRegistrationError &&
      error.category === "decorators" && error.registrationName === "record");
  duplicate.discard();

  const session = runtime.createSession();
  assert.match(session.executeLine("help")[0], /probe +example help$/);
  session.executeLine("init");
  assert.deepEqual(session.executeLine("create pair p"), ["pair#p created with two parts"]);
  assert.deepEqual(session.executeLine("probe"), ["p/ p-a p-b"]);
  assert.deepEqual(session.executeLine("set p paint blue"), ["painted p"]);
  assert.match(session.executeLine("tree p")[0], /^g#p \[container\]\n.*fill=blue/);
  assert.deepEqual(session.executeLine("undo"), ["restored p"]);
  assert.doesNotMatch(session.executeLine("tree")[0], /blue/);
  const disabled = createDefaultRuntime().createSession();
  disabled.executeLine("init");
  assert.deepEqual(disabled.executeLine("probe"), ["error: unknown command: probe"]);
  assert.deepEqual(disabled.executeLine("tree"), ["svg (800x600)"]);
});

it("keeps malformed declarations private and prevents writes after a session is created", () => {
  const runtime = createDefaultRuntime();
  const failed = runtime.beginRegistration();
  stage(failed.context, "hidden");
  assert.throws(() => failed.context.registerCommand({
    name: "bad", syntax: "other", description: "wrong help", needsDocument: false,
    create() { throw new Error("unreachable"); },
  }), /invalid command: bad/);
  assert.throws(() => failed.names(), /invalid command: bad/);
  failed.discard();
  const late = runtime.beginRegistration();
  const active = runtime.createSession();
  assert.throws(() => stage(late.context, "late"), /closed/);
  assert.deepEqual(active.executeLine("hidden"), ["error: unknown command: hidden"]);
});
