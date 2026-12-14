import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { it, type TestContext } from "node:test";
import { createDefaultRuntime } from "../src/app/DefaultRuntime";
import { PluginLoader } from "../src/app/PluginLoader";

function fixture(t: TestContext) {
  const root = mkdtempSync(path.resolve(".loader-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const config = path.join(root, "config.json");
  const runtime = createDefaultRuntime();
  const errors: string[] = [];
  const loader = new PluginLoader(runtime, line => errors.push(line));
  function pkg(name: string, decorators: string[], body: string) {
    const dir = path.join(root, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({
      name: path.basename(dir), type: "module", main: "./index.js", contributes: { decorators },
    }));
    writeFileSync(path.join(dir, "index.js"), body);
  }
  async function run(...plugins: unknown[]) {
    writeFileSync(config, JSON.stringify({ plugins }));
    await loader.configure(config);
  }
  return { runtime, loader, config, errors, pkg, run };
}

const tag = `export default class {
  async activate(ctx, opts) {
    await Promise.resolve();
    ctx.registerDecorator(opts.id, { decorate: () => opts.label });
    if (opts.fail) throw Error("boom");
  }
}`;

it("keeps earlier registrations, discards a failed batch and reuses its name in order", async t => {
  const f = fixture(t);
  f.pkg("one", ["first"], tag);
  f.pkg("broken", ["second"], tag);
  f.pkg("node_modules/two", ["second"], tag);
  await f.run({ module: "./one", options: { id: "first", label: "(box)" } },
    { module: "./missing", enabled: false },
    { module: "./broken", options: { id: "second", fail: true } },
    { module: "two", options: { id: "second", label: "*" } },
    { module: "./one", options: { id: "first" } });
  assert.deepEqual(f.errors, ["error: plugin failed to activate: broken (boom)",
    "error: duplicate registration: decorators/first"]);
  const editor = f.runtime.createSession();
  editor.executeLine("init");
  assert.match(editor.executeLine("tree").join(""), /\(box\)\s*\*/);
  const clean = createDefaultRuntime().createSession();
  clean.executeLine("init");
  assert.doesNotMatch(clean.executeLine("tree").join(""), /box|\*/);
});

it("distinguishes resolution, missing export and dependency errors", async t => {
  const f = fixture(t);
  f.pkg("empty", [], "export const x = 1;");
  f.pkg("nested", [], 'import "./absent.js";');
  await f.run(...["./missing", "./empty", "./nested"].map(module => ({ module })));
  assert.equal(f.errors[0], "error: plugin not found: ./missing");
  assert.equal(f.errors[1], "error: plugin has no default export: ./empty");
  assert.match(f.errors[2], /^error: plugin failed to activate: nested .*absent/);
});

it("rejects the whole invalid config before activation and keeps defaults", async t => {
  const f = fixture(t);
  writeFileSync(f.config, "{");
  await f.loader.configure(f.config);
  await f.run({ module: "./missing" }, { module: "bad", enabled: 1 });
  assert.deepEqual(f.errors, Array(2).fill("error: invalid plugin config"));
  assert.deepEqual(f.runtime.createSession().executeLine("init"), ["canvas 800x600 created"]);
});

it("checks declarations for code and config, then allows reuse after mismatch", async t => {
  const f = fixture(t);
  f.pkg("wrong", ["x"], tag);
  f.pkg("right", ["y"], tag);
  const options = { id: "y", label: "OK" };
  await f.loader.load([{ module: "./wrong", instance: {
    activate(ctx) { ctx.registerDecorator("y", { decorate: () => "bad" }); },
  } }], f.config);
  await f.run({ module: "./wrong", options }, { module: "./right", options });
  assert.equal(f.errors.length, 2);
  assert.equal(f.errors[0], f.errors[1]);
  assert.match(f.errors[0], /manifest mismatch: wrong .*declared: .*"x".*registered: .*"y"/);
  const session = f.runtime.createSession();
  session.executeLine("init");
  assert.match(session.executeLine("tree")[0], /OK/);
});
