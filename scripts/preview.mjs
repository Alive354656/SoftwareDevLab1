// 将待合入插件导出到临时副本，不改变当前分支的装配。
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import path from "node:path";

const root = fs.mkdtempSync(path.resolve(".preview-"));
const packages = [
  ["b1c44e8", "stats", "StatsPlugin"],
  ["ec7fb4f", "dir", "DirPlugin"],
  ["d7ef3d8", "modified-star", "ModifiedStarPlugin"],
];
try {
  fs.cpSync("src", path.join(root, "src"), { recursive: true });
  fs.copyFileSync("package.json", path.join(root, "package.json"));
  const imports = [];
  const instances = [];
  const plugins = [];
  for (const [ref, name, type] of packages) {
    const archive = path.join(root, name + ".tar");
    execFileSync("git", ["archive", "--output", archive, ref, "plugins/" + name]);
    execFileSync("tar", ["-xf", archive, "-C", root]);
    imports.push(`import ${type} from "../../plugins/${name}/${type}";`);
    instances.push(`{ module: "../../plugins/${name}", instance: new ${type}() }`);
    plugins.push({ module: "./plugins/" + name });
  }
  fs.writeFileSync(path.join(root, "src/app/codePlugins.ts"),
    imports.join("\n") + "\nexport function codePlugins() { return [" + instances.join(",") + "]; }");
  const config = path.join(root, "plugins.json");
  fs.writeFileSync(config, JSON.stringify({ plugins }));
  execFileSync(process.execPath, ["scripts/replay.mjs", config, "--commands"], { stdio: "inherit" });
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
