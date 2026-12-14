import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
if (args.length !== 6) {
  console.error("usage: node verify-group3-assembly.mjs <stats-A> <stats-B> <dir-A> <dir-B> <star-A> <star-B>");
  process.exit(2);
}

const root = process.cwd();
const scratch = fs.mkdtempSync(path.join(tmpdir(), "lab2-group3-ab-"));
const loader = createRequire(path.join(root, "package.json")).resolve("tsx");
const cwd = path.join(scratch, "work");
const logs = path.join(scratch, "outputs");
const sourceDirectories = new Map();
const modes = { a: "src/app/codePlugins.ts", b: "plugins.config.json" };
const names = ["stats", "dir", "modified-star"];
const commits = args.map(resolveCommit);
const revisions = { a: [commits[0], commits[2], commits[4]], b: [commits[1], commits[3], commits[5]] };
fs.mkdirSync(logs, { recursive: true });

function git(...args) {
  return execFileSync("git", args, { cwd: root, maxBuffer: 5 * 1024 * 1024 });
}

function resolveCommit(ref) {
  return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").toString().trim();
}

function exportCommit(ref) {
  const sha = resolveCommit(ref);
  const previous = sourceDirectories.get(sha);
  if (previous) return previous;
  const directory = path.join(scratch, sha);
  const archive = path.join(scratch, sha + ".tar");
  fs.mkdirSync(directory);
  git("archive", "--output", archive, sha);
  execFileSync("tar", ["-xf", archive, "-C", directory]);
  fs.unlinkSync(archive);
  fs.symlinkSync(path.join(root, "node_modules"), path.join(directory, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  sourceDirectories.set(sha, directory);
  return directory;
}

function validateScope() {
  for (const [mode, commits] of Object.entries(revisions)) {
    for (const [index, revision] of commits.entries()) {
      const parent = revision + "^";
      const item = names[index];
      const directory = "plugins/" + item;
      assert.equal(git("rev-parse", parent).toString().trim(),
        git("rev-parse", commits[index - 1] ?? "fed1e10").toString().trim());
      const lines = git("diff", "--name-status", parent, revision).toString().trim().split("\n");
      assert.equal(lines.filter(line => line === "M\t" + modes[mode]).length, 1);
      assert(lines.length > 1);
      assert(lines.filter(line => line !== "M\t" + modes[mode]).every(line => line.startsWith("A\t" + directory + "/")));
      for (const anchor of [parent, revision]) {
        for (const file of ["src/api", "src/model", "src/cli", "src/app/EditorSession.ts", "src/app/PluginLoader.ts", ...names.slice(0, index).map(name => "plugins/" + name)]) {
          git("cat-file", "-e", anchor + ":" + file);
        }
      }
      git("cat-file", "-e", revision + ":" + directory + "/package.json");
      git("diff", "--exit-code", parent, revision, "--", "src", "plugins", ":(exclude)" + directory, ...(mode === "a" ? [":(exclude)" + modes.a] : []));
      console.log(mode.toUpperCase(), item, revision.slice(0, 7), lines.length, "scope OK");
    }
  }
}

function configuration(mode, source, disabled) {
  if (mode === "a" || mode === "final") return [];
  if (mode === "off") return ["--config", path.join(source, "test/fixtures/empty-plugins.json")];
  const config = path.join(source, disabled ? "plugins.disabled-" + disabled + ".json" : "plugins.config.json");
  if (disabled) {
    const value = JSON.parse(fs.readFileSync(path.join(source, "plugins.config.json"), "utf8"));
    const entry = value.plugins.find(plugin => plugin.module === "./plugins/" + disabled);
    assert(entry);
    entry.enabled = false;
    fs.writeFileSync(config, JSON.stringify(value, null, 2) + "\n");
  }
  return ["--config", config];
}

function execute(label, ref, mode, input, { fixture = false, empty = false, saved, disabled } = {}) {
  const source = exportCommit(ref);
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd);
  if (fixture) fs.copyFileSync(path.join(exportCommit("fed1e10"), "test/fixtures/other.svg"), path.join(cwd, "other.svg"));
  if (empty) fs.mkdirSync(path.join(cwd, "empty"));
  const result = spawnSync(process.execPath, ["--import", loader, path.join(source, "src/app/Program.ts"), ...configuration(mode, source, disabled)], { cwd, input, timeout: 20000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr.toString());
  assert.equal(result.stderr.length, 0, result.stderr.toString());
  fs.writeFileSync(path.join(logs, label + ".stdout"), result.stdout);
  fs.writeFileSync(path.join(logs, label + ".stderr"), result.stderr);
  const s = saved ? fs.readFileSync(path.join(cwd, saved)) : null;
  if (s) fs.writeFileSync(path.join(logs, label + ".svg"), s);
  return [result.stdout, s];
}

function signature(bytes) {
  return bytes ? bytes.length + " " + createHash("sha256").update(bytes).digest("hex") : "no saved SVG";
}
function equal(first, second, label) {
  for (const [k, outcome] of first.entries()) assert.deepEqual(outcome, second[k], label + " part " + k);
}
function literal(lines) {
  return Buffer.from(lines.join("\n") + "\n");
}
function occurrence(input, pattern) {
  return input.split(pattern).length - 1;
}
function noErrors(output) {
  assert.doesNotMatch(output.toString(), /^error:/m);
}
function replayPair(label, pair, lines, options = {}) {
  const input = literal(lines);
  fs.writeFileSync(path.join(logs, label + ".txt"), input);
  const a = execute(label + "-a", pair[0], "a", input, options);
  const b = execute(label + "-b", pair[1], "b", input, options);
  equal(a, b, label);
  noErrors(a[0]);
  console.log(label, signature(a[0]), "SVG", signature(a[1]));
  return a[0].toString();
}

const base = exportCommit("fed1e10");
const phase1Fixtures = path.join(base, "test/fixtures/phase1");
for (const [key, saved] of Object.entries({ 1: "demo.svg", group: "flowchart.svg", help: null, extra: null })) {
  const options = { fixture: key === "1", saved };
  const input = fs.readFileSync(path.join(base, "doc/transcript/cli-" + key + ".txt"));
  const f = execute("phase1-" + key + "-final", "final", "final", input, options);
  equal(f, [fs.readFileSync(path.join(phase1Fixtures, key + ".stdout")), saved ? fs.readFileSync(path.join(phase1Fixtures, saved)) : null], "reference to fixture");
  equal(f, execute("phase1-" + key + "-a-off", "fed1e10", "a", input, options), "Phase 1 " + key + " A disabled");
  equal(f, execute("phase1-" + key + "-b-off", commits[5], "off", input, options), "Phase 1 " + key + " B disabled");
  console.log("phase1-" + key, signature(f[0]), "SVG", signature(f[1]));
}

validateScope();
const opts = { fixture: true, empty: true };
const metrics = "rect: 2  text: 1  circle: 2  ellipse: 1  (total 6, containers 1)";
const listing = "[DIR]  empty\n[FILE]  other.svg";
const statsOnly = replayPair("01-stats", [commits[0], commits[1]], ["help", "init", "stats", "read other.svg", "stats"], opts);
assert.match(statsOnly, /^stats\s+count shapes and containers$/m);
assert(statsOnly.includes("(total 0, containers 0)") && statsOnly.includes(metrics));
const query = ["dir", "init 80 60", "create g flow", "create rect r 0 0 8 8 in flow", "create circle c 9 8 2", "stats", "tree", "read other.svg", "dir", "stats", "tree g1"];
const queries = replayPair("02-stats-dir", [commits[2], commits[3]], query, opts);
assert.equal(occurrence(queries, listing), 2);
assert(queries.includes(metrics) && queries.includes("rect: 1  circle: 1  (total 2, containers 1)"));
assert.doesNotMatch(queries, / \*$/m);
const joint = replayPair("03-joint-query-tree", [commits[4], commits[5]], query, opts);
assert.equal(occurrence(joint, listing), 2);
assert(joint.includes(metrics));
assert.match(joint, /^svg \(80x60\) \*$/m);
assert.match(joint, /^g#g1$/m);
const star = ["init 80 60", "create g flow", "create rect r 0 0 8 8 in flow", "create circle c 9 8 2", "tree", "save edited.svg", "tree", "move r 5 0", "tree flow", "undo", "tree", "redo", "tree flow", "read other.svg", "tree g1"];
const decorated = replayPair("04-savepoint", [commits[4], commits[5]], star, {...opts, saved: "edited.svg"});
assert.equal(occurrence(decorated, "svg (80x60) *\n"), 1);
assert.equal(occurrence(decorated, "svg (80x60)\n"), 2);
assert.equal(occurrence(decorated, "\ng#flow *\n"), 2);
assert.match(decorated, /^g#g1$/m);

for (const name of names) {
  const [actual] = execute("disabled-" + name, commits[5], "b", literal(query), { ...opts, disabled: name });
  const output = actual.toString();
  if (name === "stats") assert.equal(occurrence(output, "error: unknown command: stats"), 2);
  else assert(output.includes(metrics));
  if (name === "dir") assert.equal(occurrence(output, "error: unknown command: dir"), 2);
  else assert.equal(occurrence(output, listing), 2);
  if (name === "modified-star") assert.doesNotMatch(output, / \*$/m);
  else assert.match(output, /^svg \(80x60\) \*$/m);
  console.log("disabled-" + name, signature(actual));
}
console.log("workspace", scratch);
