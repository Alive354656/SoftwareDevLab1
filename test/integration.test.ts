import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { codePlugins } from "../src/app/codePlugins";
import { createDefaultRuntime } from "../src/app/DefaultRuntime";
import type { EditorSession } from "../src/app/EditorSession";
import { PluginLoader, type PluginEntry } from "../src/app/PluginLoader";

const anchor = new URL("../src/app/codePlugins.ts", import.meta.url);
const config = fileURLToPath(new URL("../plugins.config.json", import.meta.url));
const fixture = fileURLToPath(new URL("./fixtures/group4-box.svg", import.meta.url));
const read = `read "${fixture}"`;
const names = ["stats", "dir", "box", "box-attributes", "box-tag", "modified-star"];

function configured(): PluginEntry[] {
  return JSON.parse(readFileSync(config, "utf8")).plugins;
}

function workspace(t: TestContext) {
  const dir = mkdtempSync(path.resolve(".integration-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function session(t: TestContext, mode: "A" | "B", disabled: string[] = []) {
  const runtime = createDefaultRuntime();
  const errors: string[] = [];
  const loader = new PluginLoader(runtime, error => errors.push(error));
  if (mode === "A") {
    const entries = codePlugins().filter(item => !disabled.includes(path.basename(item.module)));
    await loader.load(entries, anchor.href);
  } else if (disabled.length) {
    const file = path.join(workspace(t), "disabled.json");
    const plugins = configured().map(item => ({
      ...item, module: path.resolve(path.dirname(config), item.module),
      enabled: !disabled.includes(path.basename(item.module)),
    }));
    writeFileSync(file, JSON.stringify({ plugins }));
    await loader.configure(file);
  } else {
    await loader.configure(config);
  }
  assert.deepEqual(errors, []);
  return runtime.createSession();
}

function run(editor: EditorSession, command: string) {
  const output = editor.executeLine(command).join("\n");
  assert.doesNotMatch(output, /^error:/m, command + ": " + output);
  return output;
}

function state(editor: EditorSession) {
  return {
    file: editor.filePath, svg: editor.document!.toSvg(), tree: run(editor, "tree"),
    undo: editor.undoDepth, redo: editor.redoDepth, locked: editor.historyLocked, cwd: process.cwd(),
  };
}

it("A and B select the same six packages, order and options through independent entries", () => {
  const a = codePlugins();
  const b = configured();
  for (const [items, base] of [[a, fileURLToPath(anchor)], [b, config]] as const) {
    assert.deepEqual(items.map(item => ({
      dir: path.resolve(path.dirname(base), item.module), enabled: item.enabled ?? true, options: item.options,
    })), names.map(name => ({ dir: path.resolve("plugins", name), enabled: true, options: undefined })));
  }
  assert.ok(a.every(item => !("create" in item)));
  assert.ok(b.every(item => !("create" in item)));
});

for (const mode of ["A", "B"] as const) {
  it(mode + " preserves box identity, tags and save points across edit, save, undo, redo and read", async t => {
    const editor = await session(t, mode);
    run(editor, read);
    const clean = state(editor);
    assert.equal(clean.svg, readFileSync(fixture, "utf8"));
    assert.doesNotMatch(clean.tree, /\*/);
    assert.match(clean.tree, /g#n2 \(box\)$/m);
    assert.equal(run(editor, "stats"), "rect: 2  text: 2  line: 1  (total 5, containers 3)");
    run(editor, 'set n2 label "新版"');
    const changed = state(editor);
    assert.equal(changed.undo, clean.undo + 1);
    assert.equal(changed.svg, clean.svg.replace(">处理数据<", ">新版<"));
    assert.deepEqual(changed.tree.split("\n").filter(row => row.endsWith(" *"))
      .map(row => row.match(/(?:svg|\w+#[\w-]+)/)![0]), ["svg", "g#flowchart", "g#n2", "text#n2-label"]);
    assert.match(changed.tree, /g#n2 \(box\) \*$/m);
    const file = path.join(workspace(t), "saved.svg");
    run(editor, `save "${file}"`);
    assert.equal(readFileSync(file, "utf8"), changed.svg);
    const saved = state(editor);
    assert.equal(saved.tree, changed.tree.replace(/ \*$/gm, ""));
    run(editor, "set n2 fill red");
    const red = state(editor);
    assert.equal(red.svg, saved.svg.replace("#f5a623", "red"));
    assert.equal(red.undo, saved.undo + 1);
    assert.match(red.tree, /g#n2 \(box\) \*$/m);
    run(editor, "undo");
    assert.equal(run(editor, "tree"), saved.tree);
    run(editor, "redo");
    assert.deepEqual(state(editor), red);
    run(editor, `read "${file}"`);
    assert.equal(run(editor, "tree"), saved.tree);
    assert.equal(editor.document!.toSvg(), saved.svg);
    assert.deepEqual(editor.executeLine("ungroup n2"), ["error: cannot ungroup composite shape: n2"]);
    assert.deepEqual(editor.executeLine("delete n2-label"), ["error: protected child: n2-label"]);
  });

  it(mode + " keeps redo and the saved path after queries, bad edits and a failed save", async t => {
    const editor = await session(t, mode);
    run(editor, read);
    run(editor, "move n1 10 20");
    const moved = state(editor);
    run(editor, "undo");
    const before = state(editor);
    assert.equal(before.redo, 1);
    run(editor, "stats");
    run(editor, "dir");
    const missing = path.join(workspace(t), "missing", "bad.svg");
    for (const command of ["stats extra", "dir extra", "delete n1-rect", "set n1 invalid value",
      `save "${missing}"`]) {
      assert.match(editor.executeLine(command)[0], /^error:/, command);
      assert.deepEqual(state(editor), before);
    }
    run(editor, "redo");
    assert.deepEqual(state(editor), moved);
  });

  it(mode + " rejects a damaged box read without losing dirty labels, file path or redo", async t => {
    const editor = await session(t, mode);
    run(editor, read);
    run(editor, "set n1 fill green");
    run(editor, 'set n2 label "later"');
    const after = state(editor);
    run(editor, "undo");
    const dirty = state(editor);
    assert.match(dirty.tree, /g#n1 \(box\) \*$/m);
    assert.doesNotMatch(dirty.tree, /g#n2 \(box\) \*/);
    assert.equal(dirty.redo, 1);
    const broken = path.join(workspace(t), "missing-label.svg");
    writeFileSync(broken, dirty.svg.replace(/<text id="n2-label".*<\/text>/, ""));
    const original = editor.document;
    assert.match(editor.executeLine(`read "${broken}"`)[0], /^error: invalid box#n2/);
    assert.equal(editor.document, original);
    assert.deepEqual(state(editor), dirty);
    run(editor, "redo");
    assert.deepEqual(state(editor), after);
  });

  it(mode + " supports each tag alone, both tags and no tags with the same document", async t => {
    for (const [off, suffix] of [
      [[], " (box) *"], [["box-tag"], " *"], [["modified-star"], " (box)"],
      [["box-tag", "modified-star"], ""],
    ] as const) {
      const editor = await session(t, mode, [...off]);
      run(editor, "init");
      run(editor, 'create box n 0 0 100 40 "start"');
      const tree = run(editor, "tree");
      assert.equal(tree.split("\n")[1], "└── g#n" + suffix);
      if (!suffix) assert.equal(tree, editor.document!.renderTree());
    }
  });

  it(mode + " disables commands, attribute handler and provider independently", async t => {
    for (const name of ["dir", "stats"]) {
      const editor = await session(t, mode, [name]);
      run(editor, read);
      assert.deepEqual(editor.executeLine(name), ["error: unknown command: " + name]);
      assert.doesNotMatch(editor.help, new RegExp("^" + name + " ", "m"));
      run(editor, name === "dir" ? "stats" : "dir");
    }
    const noAttributes = await session(t, mode, ["box-attributes"]);
    run(noAttributes, read);
    const before = state(noAttributes);
    assert.match(noAttributes.executeLine("set n2 label blocked")[0], /^error:/);
    assert.deepEqual(state(noAttributes), before);
    const plain = await session(t, mode, ["box"]);
    run(plain, read);
    assert.doesNotMatch(run(plain, "tree"), /\(box\)/);
    assert.equal(plain.document!.toSvg(), before.svg.replaceAll(' data-kind="box"', ""));
    run(plain, "ungroup n2");
  });
}

it("independent A and B instances do not share baselines, dirty rows or history", async t => {
  const [first, second] = await Promise.all([session(t, "A"), session(t, "B")]);
  run(first, read);
  run(second, read);
  const original = state(second);
  run(first, "set n1 fill red");
  const edited = state(first);
  assert.match(edited.tree, /g#n1 \(box\) \*$/m);
  assert.deepEqual(state(second), original);
  run(second, 'set n2 label "B"');
  run(second, `save "${path.join(workspace(t), "second.svg")}"`);
  assert.deepEqual(state(first), edited);
  assert.doesNotMatch(run(second, "tree"), /\*/);
});

function statsFixture(t: TestContext) {
  const cwd = workspace(t);
  for (const item of ["src", "plugins", "plugins.config.json"]) {
    cpSync(path.resolve(item), path.join(cwd, item), { recursive: true });
  }
  const dir = path.join(cwd, "plugins/stats");
  const main = path.join(dir, "StatsPlugin.ts");
  const source = readFileSync(main, "utf8");
  function cli(mode: "A" | "B") {
    const args = mode === "A" ? [] : ["--config", "plugins.config.json"];
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/app/Program.ts", ...args], {
      cwd, encoding: "utf8", timeout: 20000,
      input: 'help\ninit\nstats\ncreate box n 0 0 100 40 "title"\ntree\n',
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
    return result.stdout;
  }
  return { cwd, dir, main, source, cli };
}

it("typechecks the constructor exported by the package main in code assembly", t => {
  const f = statsFixture(t);
  cpSync("tsconfig.json", path.join(f.cwd, "tsconfig.json"));
  const manifest = path.join(f.dir, "package.json");
  const pkg = JSON.parse(readFileSync(manifest, "utf8"));
  // 保留原类，只有通过包入口检查才会发现新构造器需要参数。
  writeFileSync(path.join(f.dir, "Alternate.ts"), `
    import StatsPlugin from "./StatsPlugin";
    export default class Alternate extends StatsPlugin {
      constructor(public required: string) { super(); }
    }
  `);
  writeFileSync(manifest, JSON.stringify({ ...pkg, main: "./Alternate.ts" }));
  const tsc = fileURLToPath(import.meta.resolve("typescript/bin/tsc"));
  const result = spawnSync(process.execPath, [tsc, "--noEmit", "--pretty", "false", "--noErrorTruncation"], {
    cwd: f.cwd, encoding: "utf8", timeout: 30000,
  });
  if (result.error) throw result.error;
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /codePlugins\.ts.*error TS/);
  assert.match(result.stdout, /new \(required: string\) => Alternate/);
});

it("both CLI entries reject a missing default export but still activate box", t => {
  const f = statsFixture(t);
  writeFileSync(f.main, f.source.replace("export default class", "export class"));
  for (const mode of ["A", "B"] as const) {
    const output = f.cli(mode);
    const prefix = mode === "A" ? "../../" : "./";
    assert.deepEqual(output.split("\n").filter(line => line.startsWith("error:")), [
      "error: plugin has no default export: " + prefix + "plugins/stats",
      "error: unknown command: stats",
    ]);
    assert.doesNotMatch(output, /^stats +/m);
    assert.match(output, /g#n \(box\) \*$/m);
  }
});

it("both CLI entries follow a changed stats main even when the old class still exists", t => {
  const f = statsFixture(t);
  const file = path.join(f.dir, "package.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  manifest.main = "./Alternate.ts";
  writeFileSync(file, JSON.stringify(manifest));
  writeFileSync(path.join(f.dir, manifest.main),
    f.source.replace("count shapes and containers", "alternate stats entry"));
  const a = f.cli("A");
  assert.equal(a, f.cli("B"));
  assert.match(a, /^stats +alternate stats entry$/m);
  assert.doesNotMatch(a, /^error:/m);
});
