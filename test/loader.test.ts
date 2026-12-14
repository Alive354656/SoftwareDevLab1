import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
  return { root, runtime, loader, config, errors, pkg, run };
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
  await f.loader.load([{ module: "./wrong", create: () => ({
    activate(ctx) { ctx.registerDecorator("y", { decorate: () => "bad" }); },
  }) }], f.config);
  await f.run({ module: "./wrong", options }, { module: "./right", options });
  assert.equal(f.errors.length, 2);
  assert.equal(f.errors[0], f.errors[1]);
  assert.match(f.errors[0], /manifest mismatch: wrong .*declared: .*"x".*registered: .*"y"/);
  const session = f.runtime.createSession();
  session.executeLine("init");
  assert.match(session.executeLine("tree")[0], /OK/);
});

it("resolves an import-only package from the configuration directory", async t => {
  const f = fixture(t);
  f.pkg("node_modules/only-import", ["mark"], tag);
  writeFileSync(path.join(f.root, "node_modules/only-import/package.json"), JSON.stringify({
    name: "only-import", type: "module", exports: { ".": { import: "./index.js" } },
    contributes: { decorators: ["mark"] },
  }));
  await f.run({ module: "only-import", options: { id: "mark", label: "*" } });
  assert.deepEqual(f.errors, []);
  const editor = f.runtime.createSession();
  editor.executeLine("init");
  assert.match(editor.executeLine("tree")[0], /\*$/);
});

it("recovers a staged name even when the thrown value cannot be stringified", async t => {
  const f = fixture(t);
  f.pkg("opaque", ["mark"], tag.replace('Error("boom")', "Object.create(null)"));
  f.pkg("next", ["mark"], tag);
  await f.run({ module: "./opaque", options: { id: "mark", fail: true } },
    { module: "./next", options: { id: "mark", label: "ok" } });
  assert.deepEqual(f.errors, ["error: plugin failed to activate: opaque (unknown error)"]);
  const editor = f.runtime.createSession();
  assert.deepEqual(editor.executeLine("init"), ["canvas 800x600 created"]);
  assert.match(editor.executeLine("tree")[0], /ok$/);
});

it("isolates code plugin imports and constructors and never evaluates the code table for config", t => {
  const f = fixture(t);
  cpSync(new URL("../src", import.meta.url), path.join(f.root, "src"), { recursive: true });
  f.pkg("broken", [], 'import "./missing.js";');
  f.pkg("ctor", [], 'export default class { constructor() { throw Error("constructor"); } }');
  f.pkg("good", ["mark"], tag);
  const app = path.join(f.root, "src/app");
  const table = path.join(app, "codePlugins.ts");
  writeFileSync(table, `export function codePlugins() { return [
    { module: "../../broken" }, { module: "../../ctor" },
    { module: "../../good", options: { id: "mark", label: "*" } }
  ]; }`);
  function cli(...args: string[]) {
    const result = spawnSync(process.execPath, ["--import", "tsx", path.join(app, "Program.ts"), ...args],
      { input: "init\ntree\n", encoding: "utf8", timeout: 15000 });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /canvas 800x600 created/);
    return result.stdout;
  }
  const output = cli();
  assert.match(output, /plugin failed to activate: broken .*missing/);
  assert.match(output, /plugin failed to activate: ctor \(constructor\)/);
  assert.match(output, /svg \(800x600\) \*/);
  writeFileSync(table, 'throw Error("must not load");');
  writeFileSync(f.config, '{"plugins":[]}');
  assert.doesNotMatch(cli("--config", f.config), /error:|\*/);
});

function nestedPackage(root: string, name: string, declared: string, inner?: string) {
  const dir = path.join(root, name);
  mkdirSync(path.join(dir, "dist"), { recursive: true });
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({
    name: path.basename(name), type: "module", main: "./dist/index.js", exports: "./dist/index.js",
    contributes: { decorators: [declared] },
  }));
  writeFileSync(path.join(dir, "dist/package.json"), JSON.stringify({
    type: "module", contributes: inner ? { decorators: [inner] } : undefined,
  }));
  writeFileSync(path.join(dir, "dist/index.js"), tag);
}

it("uses the package root even when dist has a module format manifest", async t => {
  const f = fixture(t);
  nestedPackage(f.root, "node_modules/mark", "mark");
  nestedPackage(f.root, "local", "local");
  await f.run({ module: "mark", options: { id: "mark", label: "first" } },
    { module: "./local", options: { id: "local", label: "second" } });
  assert.deepEqual(f.errors, []);
  const editor = f.runtime.createSession();
  assert.deepEqual(editor.executeLine("init"), ["canvas 800x600 created"]);
  assert.match(editor.executeLine("tree")[0], /first\s*second$/);
});

for (const [ext, absolute] of [["js", false], ["ts", false], ["js", true], ["ts", true]] as const) {
  it(`loads a directory beside a same-named .${ext} file by ${absolute ? "absolute" : "relative"} path`, async t => {
    const f = fixture(t);
    f.pkg("local", ["file"], tag);
    f.pkg("local/mark", ["dir"], tag);
    writeFileSync(path.join(f.root, "local", `mark.${ext}`), `export default class {
      activate(ctx, opts) { ctx.registerDecorator(opts.id, { decorate: () => "FILE" }); }
    }`);
    const target = absolute ? path.join(f.root, "local", "mark") : "./local/mark";
    await f.run(
      { module: target, options: { id: "dir", label: "DIR" } },
      { module: `${target}.${ext}`, options: { id: "file" } },
    );
    assert.deepEqual(f.errors, []);
    const editor = f.runtime.createSession();
    editor.executeLine("init");
    assert.match(editor.executeLine("tree")[0], /DIR\s+FILE$/);
  });
}

it("rejects a misleading dist declaration and releases the staged name", async t => {
  const f = fixture(t);
  nestedPackage(f.root, "node_modules/@example/bad", "wrong", "mark");
  f.pkg("next", ["mark"], tag);
  await f.run({ module: "@example/bad", options: { id: "mark", label: "bad" } },
    { module: "./next", options: { id: "mark", label: "reused" } });
  assert.equal(f.errors.length, 1);
  assert.match(f.errors[0], /^error: plugin manifest mismatch: bad .*"wrong".*"mark"/);
  const editor = f.runtime.createSession();
  assert.deepEqual(editor.executeLine("init"), ["canvas 800x600 created"]);
  assert.match(editor.executeLine("tree")[0], /reused$/);
});

it("resolves a module-sync only export from the config directory", async t => {
  const f = fixture(t);
  f.pkg("node_modules/sync", ["sync"], tag);
  writeFileSync(path.join(f.root, "node_modules/sync/package.json"), JSON.stringify({
    name: "sync", type: "module", exports: { ".": { "module-sync": "./index.js" } },
    contributes: { decorators: ["sync"] },
  }));
  await f.run({ module: "sync", options: { id: "sync", label: "sync" } });
  assert.deepEqual(f.errors, []);
  const editor = f.runtime.createSession();
  editor.executeLine("init");
  assert.match(editor.executeLine("tree")[0], /sync$/);
});

it("honors runtime --conditions instead of a fixed condition list", t => {
  const f = fixture(t);
  f.pkg("node_modules/custom", ["flag"], tag);
  writeFileSync(path.join(f.root, "node_modules/custom/package.json"), JSON.stringify({
    name: "custom", type: "module", exports: { ".": { "lab-test": "./index.js", default: "./absent.js" } },
    contributes: { decorators: ["flag"] },
  }));
  writeFileSync(f.config, JSON.stringify({
    plugins: [{ module: "custom", options: { id: "flag", label: "custom-ok" } }],
  }));
  const result = spawnSync(process.execPath, [
    "--conditions=lab-test", "--import", "tsx", "src/app/Program.ts", "--config", f.config,
  ], { input: "init\ntree\n", encoding: "utf8", timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /error:/);
  assert.match(result.stdout, /custom-ok/);
});
