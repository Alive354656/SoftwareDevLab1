import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

// 固定到两组独立演示提交，分支移动后仍检查同一对父子提交。
const pairs = [
  [["stats"], "f1a5aaee40b49d535a3e54faeb68d8244a4b016f", "3317b6d727347c10f01facc8dbce94877fb75f03"],
  [["dir"], "b97100838a01631b973eb393ae265cb9623803d4", "96dd5f65f410336e2d148e9af422ad1b616abde5"],
  [["modified-star"], "7ed2fe21b61c029f444e0ac81fe675d50314e686", "5805a07917e412017ad74e974abb6b75f89a6639"],
  [["box", "box-attributes", "box-tag"], "7ae3b19dde534d9e8efa687e1814185fafb671f9", "e7f230263958c5626de9de7eebf50334b4cc426d"],
];

function git(...args) {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8" }).trim();
}

function paths(ref) {
  return git("ls-tree", "-r", "--name-only", ref, "--", "src", "plugins", "plugins.config.json").split("\n");
}

function audit(mode, commit, packages) {
  const parent = git("rev-parse", "--verify", commit + "^");
  const assembly = mode === "A" ? "src/app/codePlugins.ts" : "plugins.config.json";
  const diff = git("diff", "--no-renames", "--name-status", parent, commit, "--");
  const before = paths(parent);
  const after = paths(commit);
  for (const file of ["src/api/index.ts", "src/core/RegistrationBatch.ts", "src/model/Document.ts",
    "src/app/PluginLoader.ts", "src/app/codePlugins.ts", "plugins.config.json"]) {
    assert.ok(before.includes(file) && after.includes(file), commit + ": missing " + file);
  }
  const existing = before.filter(file => file.startsWith("plugins/") && file.endsWith("/package.json"));
  for (const dir of packages) {
    assert.ok(!before.some(file => file.startsWith(dir + "/")), commit + ": already present " + dir);
    assert.ok(after.includes(dir + "/package.json"), commit + ": missing " + dir);
    const manifest = JSON.parse(git("show", commit + ":" + dir + "/package.json"));
    assert.ok(after.includes(dir + "/" + manifest.main.replace(/^\.\//, "")), dir + ": missing entry");
  }
  // 只排除本次新增的确切目录。任何额外运行文件或元数据变更均需人工复核。
  const remaining = git("diff", "--no-renames", "--name-status", parent, commit, "--", ".",
    ...packages.map(dir => ":(exclude)" + dir + "/"));
  assert.equal(remaining, "M\t" + assembly, commit + ": unexpected changes\n" + diff);
  const changes = diff.split("\n").filter(line => !line.endsWith("\t" + assembly));
  assert.ok(changes.every(line => packages.some(dir => line.startsWith("A\t" + dir + "/"))));
  console.log(mode, parent.slice(0, 7), "->", commit.slice(0, 7), packages.join(", "), remaining);
  return { mode, parent, commit, existing, changes, remaining };
}

const target = git("rev-parse", "--verify", "--end-of-options", (process.argv[2] ?? "1dc773d") + "^{commit}");
const targetPaths = paths(target);
const results = [];
for (const [names, a, b] of pairs) {
  const packages = names.map(name => "plugins/" + name);
  const A = audit("A", a, packages);
  const B = audit("B", b, packages);
  assert.equal(git("diff", "--name-status", a, b, "--", ...packages), "", "different A/B packages");
  for (const dir of packages) {
    assert.ok(targetPaths.includes(dir + "/package.json"), target + ": missing " + dir);
  }
  const laterChanges = git("diff", "--name-status", a, target, "--", ...packages);
  if (laterChanges) console.log("Changes since demo:", laterChanges);
  results.push({ packages, A, B, laterChanges });
}
mkdirSync("docs/metrics", { recursive: true });
writeFileSync("docs/metrics/assembly.json", JSON.stringify({ target, results }, null, 2) + "\n");
