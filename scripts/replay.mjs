import { execFileSync, spawnSync } from "node:child_process";

import * as fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const loader = import.meta.resolve("tsx");
const temp = fs.mkdtempSync(path.join(root, ".replay-"));
const cwd = path.join(temp, "work");
const logs = "docs/replay";
const config = path.resolve("test/fixtures/empty-plugins.json");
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
  if (key === "1") fs.copyFileSync("test/fixtures/other.svg", path.join(cwd, "other.svg"));
  const input = fs.readFileSync("doc/transcript/cli-" + key + ".txt");
  const entry = path.join(mode === "final" ? temp : root, "src/app/Program.ts");
  const args = mode === "current" ? ["--config", config] : [];
  const result = spawnSync(process.execPath, ["--import", loader, entry, ...args], { cwd, input, timeout: 20000 });
  if (result.error) throw result.error;
  const prefix = logs + "/" + key + "-" + mode;
  fs.writeFileSync(prefix + ".stdout", result.stdout);
  assert.equal(result.status, 0, result.stderr.toString());
  assert.equal(result.stderr.length, 0, result.stderr.toString());
  const saved = svg ? fs.readFileSync(path.join(cwd, svg)) : Buffer.alloc(0);
  if (svg) fs.writeFileSync(prefix + ".svg", saved);
  return [result.stdout, saved];
}

try {
  fs.mkdirSync(logs, { recursive: true });
  const archive = path.join(temp, "final.tar");
  execFileSync("git", ["archive", "--output", archive, "final", "src", "package.json"]);
  execFileSync("tar", ["-xf", archive, "-C", temp]);
  const cases = { 1: "demo.svg", group: "flowchart.svg", help: null, extra: null };
  for (const [key, svg] of Object.entries(cases)) {
    const [expected, file] = run(key, "final", svg);
    const [stdout, saved] = run(key, "current", svg);
    compare(fs.readFileSync(baseline + "/" + key + ".stdout"), expected, key + " fixture");
    compare(expected, stdout, key + " stdout");
    if (svg) {
      compare(fs.readFileSync(baseline + "/" + svg), file, svg + " fixture");
      compare(file, saved, svg);
    }
    console.log(key, stdout.length, saved.length, "matched");
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
