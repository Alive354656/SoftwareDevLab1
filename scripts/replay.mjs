import { execFileSync, spawnSync } from "node:child_process";

import * as fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const loader = import.meta.resolve("tsx");
const temp = fs.mkdtempSync(path.join(root, ".replay-"));
const cwd = path.join(temp, "work");
const logs = "docs/replay";
const config = path.resolve(process.argv[2] ?? "plugins.config.json");
const extended = process.argv.length > 2;
const preview = process.argv[3] === "--commands";
const current = preview ? path.dirname(config) : root;
const baseline = "test/fixtures/phase1";

function compare(expected, actual, label) {
  if (expected.equals(actual)) return;
  let i = 0;
  while (i < expected.length && expected[i] === actual[i]) i++;
  throw Error(`${label}: first difference at byte ${i}, expected ${expected[i]}, got ${actual[i]}`);
}

function run(key, mode, svg) {
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd);
  if (key === "1" || key === "commands") fs.copyFileSync("test/fixtures/other.svg", path.join(cwd, "other.svg"));
  if (key === "commands") fs.mkdirSync(path.join(cwd, "empty"));
  const input = fs.readFileSync("doc/transcript/cli-" + key + ".txt");
  const entry = path.join(mode === "final" ? temp : current, "src/app/Program.ts");
  const args = mode === "B" ? ["--config", config] : [];
  const result = spawnSync(process.execPath, ["--import", loader, entry, ...args], { cwd, input, timeout: 20000 });
  if (result.error) throw result.error;
  const prefix = logs + "/" + key + "-" + mode;
  fs.writeFileSync(prefix + ".stdout", result.stdout);
  assert.equal(result.status, 0, result.stderr.toString());
  assert.equal(result.stderr.length, 0, result.stderr.toString());
  if (extended) assert.doesNotMatch(result.stdout.toString(), /^error:/m);
  if (key === "commands") {
    assert.match(result.stdout.toString(), /circle: 2  rect: 1  \(total 3, containers 1\)/);
    assert.match(result.stdout.toString(), /\[DIR\]  empty\n\[FILE\]  other.svg/);
  }
  const saved = svg ? fs.readFileSync(path.join(cwd, svg)) : Buffer.alloc(0);
  if (svg) fs.writeFileSync(prefix + ".svg", saved);
  return [result.stdout, saved];
}

try {
  fs.mkdirSync(logs, { recursive: true });
  if (!extended) {
    const archive = path.join(temp, "final.tar");
    execFileSync("git", ["archive", "--output", archive, "final", "src", "package.json"]);
    execFileSync("tar", ["-xf", archive, "-C", temp]);
  }
  const cases = preview ? { commands: null } : extended ? { box: "flowchart-box.svg", commands: null }
    : { 1: "demo.svg", group: "flowchart.svg", help: null, extra: null };
  for (const [key, svg] of Object.entries(cases)) {
    const [stdout, saved] = run(key, "A", svg);
    for (const mode of extended ? ["B"] : ["final", "B"]) {
      const [out, file] = run(key, mode, svg);
      compare(stdout, out, key + "/" + mode + " stdout");
      compare(saved, file, key + "/" + mode + " SVG");
    }
    if (!extended) {
      const expected = baseline + "/" + key + ".stdout";
      if (process.env.CAPTURE_FINAL === "1") fs.copyFileSync(logs + "/" + key + "-final.stdout", expected);
      compare(fs.readFileSync(expected), stdout, key);
      if (svg) compare(fs.readFileSync(baseline + "/" + svg), saved, svg);
    }
    console.log(key, stdout.length, saved.length, "matched");
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
