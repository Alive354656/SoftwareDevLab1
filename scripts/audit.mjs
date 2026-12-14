import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

function git(...args) {
  return execFileSync("git", ["-c", "core.quotePath=false", ...args], { encoding: "utf8" }).trim();
}
const [, , ref, mode, name] = process.argv;
assert.ok(ref && ["A", "B"].includes(mode) && /^[\w-]+$/.test(name ?? ""),
  "usage: node scripts/audit.mjs <commit> A|B <plugin-directory-name>");
const commit = git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
const parent = git("rev-parse", commit + "^");
const prefix = "plugins/" + name + "/";
const allowed = mode === "A" ? "src/app/codePlugins.ts" : "plugins.config.json";
const files = rev => git("ls-tree", "-r", "--name-only", rev).split("\n");
const before = files(parent);
const after = files(commit);
console.log(parent, commit, git("diff", "--no-renames", "--name-status", parent, commit));
for (const file of ["src/core/RegistrationBatch.ts", "src/app/PluginLoader.ts", allowed]) {
  assert.ok(before.includes(file) && after.includes(file), "missing " + file);
}
assert.ok(!before.some(p => p.startsWith(prefix)), "package already existed");
assert.ok(after.includes(prefix + "package.json"), "missing new manifest");
const changed = git("diff", "--no-renames", "--name-only", parent, commit).split("\n");
assert.ok(changed.includes(allowed), "missing assembly change");
for (const file of changed) {
  if (file === allowed || file.startsWith(prefix)) continue;
  assert.ok(/^(test\/|docs?\/|README\.md$|package(-lock)?\.json$)/.test(file), "unexpected change: " + file);
  console.log("Review separately:", file);
}
console.log("Unchanged existing plugin files:", before.filter(p => p.startsWith("plugins/")).length);
