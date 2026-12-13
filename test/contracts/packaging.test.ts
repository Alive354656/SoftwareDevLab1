import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CommandError, ContainerShape, DuplicateRegistrationError, Shape, type Plugin } from "../../src/api";
import { createDefaultRuntime } from "../../src/app/DefaultRuntime";
import { Pair } from "./Pair";

const contributes = {
  commands: ["probe"], shapes: ["pair"], attributes: ["pair-paint"], decorators: ["record"],
};

// 复制示例到独立包，保留 ../../src/api 导入和同一份实际内核源码。
function example(t: TestContext, esm: boolean) {
  const root = mkdtempSync(path.join(tmpdir(), "plugin-package-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  symlinkSync(fileURLToPath(new URL("../../src", import.meta.url)), path.join(root, "src"), "dir");
  const dir = path.join(root, "plugins", "example");
  mkdirSync(dir, { recursive: true });
  for (const name of ["ExamplePlugin", "Pair", "PairPaint", "ProbeCommand", "RecordingDecorator"]) {
    copyFileSync(new URL(`./${name}.ts`, import.meta.url), path.join(dir, name + ".ts"));
  }
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({
    name: "example", type: esm ? "module" : undefined, main: "./ExamplePlugin.ts", contributes,
  }));
  return { root, entry: path.join(dir, "ExamplePlugin.ts"), file: path.join(root, "pair.svg") };
}

async function exercise(Type: new () => Plugin, file: string) {
  const runtime = createDefaultRuntime();
  const batch = runtime.beginRegistration();
  await new Type().activate(batch.context);
  assert.deepEqual(batch.names(), contributes);
  batch.commit();
  const editor = runtime.createSession();
  editor.executeLine("init");
  assert.deepEqual(editor.executeLine("create pair p"), ["pair#p created with two parts"]);
  assert.deepEqual(editor.executeLine("probe extra"), ["error: usage: probe"]);
  assert.deepEqual(editor.executeLine("create pair bad extra"), ["error: usage: create pair <id>"]);
  assert.deepEqual(editor.executeLine("set p paint blue"), ["painted p"]);
  assert.deepEqual(editor.executeLine("undo"), ["restored p"]);
  assert.deepEqual(editor.executeLine("redo"), ["painted p"]);
  assert.deepEqual(editor.executeLine(`save "${file}"`), [`saved to ${file} (3 elements)`]);
  assert.deepEqual(editor.executeLine(`read "${file}"`), [`read ${file} (3 elements)`]);
  const p = editor.document!.require("p");
  const a = editor.document!.require("p-a");
  assert.ok(p instanceof Shape && p instanceof ContainerShape);
  assert.ok(a instanceof Shape && !(a instanceof ContainerShape));
  assert.equal(a.fill, "blue");
  assert.ok(p.encloses(a));
  assert.deepEqual(editor.executeLine("delete p-a"), ["error: protected child: p-a"]);
  assert.deepEqual(editor.executeLine("probe"), ["p/ p-a p-b"]);
}

it("loads a separate ESM package by static and dynamic import", async t => {
  const { root, entry, file } = example(t, true);
  const host = path.join(root, "host.mts");
  writeFileSync(host, 'import Example from "./plugins/example/ExamplePlugin.ts"; export default Example;');
  await exercise((await import(pathToFileURL(host).href)).default, file);
  await exercise((await import(pathToFileURL(entry).href)).default, file);
});

it("recognizes public classes across tsx require and import when a package omits type", async t => {
  const { entry, file } = example(t, false);
  const require = createRequire(import.meta.url);
  await exercise(require(entry).default, file);
  const api: typeof import("../../src/api") = require("../../src/api");
  assert.ok(new DuplicateRegistrationError("commands", "probe") instanceof api.DuplicateRegistrationError);
});

it("does not confuse concrete subclasses, plain records or lookalike errors", () => {
  const editor = createDefaultRuntime().createSession();
  editor.executeLine("init");
  editor.executeLine("create g plain");
  assert.equal(editor.document!.require("plain") instanceof Pair, false);
  assert.equal({ typeName: "pair", svgTag: "g" } instanceof Shape, false);
  assert.equal(Object.assign(new Error("failed"), { name: "CommandError" }) instanceof CommandError, false);
});
