import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const loader = import.meta.resolve("tsx");
const logs = "docs/replay";
const baseline = "test/fixtures/phase1";
const config = path.resolve("test/fixtures/empty-plugins.json");
const full = path.resolve("plugins.config.json");
const cases = [
  ["1", "demo.svg"], ["group", "flowchart.svg"], ["help"], ["extra"],
];
const gitPath = execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim();
const bundled = path.resolve(gitPath, "../../../usr/bin/cmp.exe");
const cmp = process.platform === "win32" && fs.existsSync(bundled) ? bundled : "cmp";
console.log("byte comparison:", cmp);
const temp = fs.mkdtempSync(path.join(root, ".replay-"));
const cwd = path.join(temp, "work");

// 保留两份原始文件，失败时定位首个差异（偏移从零开始）。
function compare(left, right) {
  const result = spawnSync(cmp, ["-s", left, right]);
  if (result.error && result.error.code !== "ENOENT") throw result.error;
  if (result.status === 0) return;
  const a = fs.readFileSync(left);
  const b = fs.readFileSync(right);
  if (!a.equals(b)) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    throw Error(`${left} vs ${right}: byte ${i}: ${a[i] ?? "EOF"} vs ${b[i] ?? "EOF"}`);
  }
  // 未安装 cmp 时使用同样严格的 Buffer 比较。
  if (!result.error) throw Error("cmp failed: " + result.stderr);
}

function run(key, mode, args, input, svg) {
  fs.rmSync(cwd, { recursive: true, force: true });
  fs.mkdirSync(cwd);
  if (key === "1" || key === "commands") {
    fs.copyFileSync("test/fixtures/other.svg", path.join(cwd, "other.svg"));
  }
  if (key === "commands") fs.mkdirSync(path.join(cwd, "empty"));
  const entry = path.join(mode === "final" ? temp : root, "src/app/Program.ts");
  const result = spawnSync(process.execPath, ["--import", loader, entry, ...args],
    { cwd, input, timeout: 20000 });
  if (result.error) throw result.error;
  const prefix = logs + "/" + key + "-" + mode;
  fs.writeFileSync(prefix + ".stdout", result.stdout);
  fs.writeFileSync(prefix + ".stderr", result.stderr);
  assert.equal(result.status, 0, prefix + ": " + result.stderr);
  assert.equal(result.stderr.length, 0, prefix + ": " + result.stderr);
  if (svg) {
    const saved = path.join(cwd, svg);
    assert.ok(fs.existsSync(saved), prefix + ": missing " + svg + "\n" + result.stdout);
    fs.copyFileSync(saved, prefix + ".svg");
  }
  return prefix;
}

function checkPair(left, right, svg) {
  compare(left + ".stdout", right + ".stdout");
  if (svg) compare(left + ".svg", right + ".svg");
}

function sizes(prefix, svg) {
  return [fs.statSync(prefix + ".stdout").size, svg ? fs.statSync(prefix + ".svg").size : 0];
}

try {
  fs.mkdirSync(logs, { recursive: true });
  const archive = path.join(temp, "final.tar");
  execFileSync("git", ["archive", "--output", archive, "final", "src", "package.json"]);
  execFileSync("tar", ["-xf", archive, "-C", temp]);
  for (const [key, svg] of cases) {
    const input = fs.readFileSync("doc/transcript/cli-" + key + ".txt");
    const expected = run(key, "final", [], input, svg);
    const a = run(key, "A", ["--no-plugins"], input, svg);
    const b = run(key, "B", ["--config", config], input, svg);
    compare(baseline + "/" + key + ".stdout", expected + ".stdout");
    if (svg) compare(baseline + "/" + svg, expected + ".svg");
    checkPair(expected, a, svg);
    checkPair(a, b, svg);
    console.log(key, ...sizes(a, svg), "final = A = B");
  }
  for (const [key, file, svg] of [
    ["box", "group4-box.txt", "flowchart-box.svg"],
    ["commands", "cli-commands.txt"],
  ]) {
    const input = fs.readFileSync("doc/transcript/" + file);
    const a = run(key, "A", [], input, svg);
    const b = run(key, "B", ["--config", full], input, svg);
    checkPair(a, b, svg);
    const text = fs.readFileSync(a + ".stdout", "utf8");
    assert.doesNotMatch(text, /^error:/m);
    if (key === "box") {
      compare("test/fixtures/group4-box.svg", a + ".svg");
      assert.match(text, /g#n2 \(box\) \*$/m);
      assert.match(text, /box#n2 label restored: "处理数据"/);
    } else {
      // A/B 已逐字节一致，另按输入行校验每次 dir，防止双方同时多列条目。
      const commands = input.toString("utf8").trimEnd().split(/\r?\n/);
      const replies = text.split(/\nsvg> (?:\n|$)/).slice(1);
      assert.equal(replies.pop(), "", "missing final prompt");
      assert.equal(replies.length, commands.length, "unexpected command response count");
      const listings = commands.flatMap((command, i) => command === "dir" ? [replies[i]] : []);
      const expected = "[DIR]  empty\n[FILE]  other.svg";
      assert.deepEqual(listings, [expected, expected]);
      assert.equal(text.split("rect: 2  text: 1  circle: 1  (total 4, containers 2)").length - 1, 2, text);
      assert.match(text, /rect: 1  text: 1  circle: 1  \(total 3, containers 2\)/);
      assert.match(text, /g#n \(box\) \*$/m);
    }
    console.log(key, ...sizes(a, svg), "A = B");
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
