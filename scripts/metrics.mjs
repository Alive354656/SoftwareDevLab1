import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import ts from "typescript";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function role(file) {
  if (/^(vscode|extension|vscode-extension)\//.test(file)) return "vscode";
  if (file.startsWith("plugins/")) return "optional";
  if (file.startsWith("src/app/") && file !== "src/app/EditorSession.ts") return "assembly";
  if (/^src\/command\/(?!FieldCommand)\w+Command\.ts$/.test(file)
    || /^src\/model\/(Circle|Ellipse|Group|Line|Rect|Text)\.ts$/.test(file)) return "builtin";
  return "kernel";
}

// 每个有函数体的函数计 1，另计判断、循环、非默认分支、捕获和短路。
function complexity(tree) {
  let count = 0;
  const k = ts.SyntaxKind;
  function visit(node) {
    if ((ts.isFunctionLike(node) && node.body) || ts.isIfStatement(node)
      || ts.isIterationStatement(node, false) || ts.isConditionalExpression(node)
      || ts.isCaseClause(node) || ts.isCatchClause(node)
      || (ts.isBinaryExpression(node) && [k.AmpersandAmpersandToken, k.BarBarToken,
        k.QuestionQuestionToken].includes(node.operatorToken.kind))) count++;
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return count;
}

function snapshot(ref) {
  const commit = git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");
  const paths = git("-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", commit)
    .split("\n").filter(p => /^(src|plugins|vscode|extension|vscode-extension)\/.*\.tsx?$/.test(p)
      && !/(^|\/)(test|tests|dist|out|build|node_modules|dsh)\/|\.(test|spec|d)\.ts$/.test(p));
  if (!paths.includes("src/app/Program.ts")) throw Error("missing CLI in " + ref);
  const blobs = execFileSync("git", ["cat-file", "--batch"], {
    input: paths.map(p => commit + ":" + p + "\n").join(""), maxBuffer: 64 << 20,
  });
  let offset = 0;
  const totals = {};
  const files = paths.map(path => {
    const start = blobs.indexOf(10, offset) + 1;
    const size = Number(blobs.toString("utf8", offset, start).trim().split(" ")[2]);
    if (!Number.isInteger(size)) throw Error(path);
    const code = blobs.toString("utf8", start, start + size);
    offset = start + size + 1;
    const group = role(path);
    const lines = code.split("\n").filter(line => line.trim()).length;
    const cc = complexity(ts.createSourceFile(path, code, ts.ScriptTarget.Latest));
    const sum = totals[group] ??= { lines: 0, cc: 0 };
    sum.lines += lines;
    sum.cc += cc;
    return { path, group, lines, cc };
  });
  return { commit, totals, files };
}

const base = snapshot(process.argv[2] ?? "final");
const target = snapshot(process.argv[3] ?? "HEAD");
const delta = {};
for (const group of ["kernel", "assembly", "builtin", "optional", "vscode"]) {
  delta[group] = (target.totals[group]?.cc ?? 0) - (base.totals[group]?.cc ?? 0);
}
delta.cli = delta.kernel + delta.assembly + delta.builtin + delta.optional;
mkdirSync("docs/metrics", { recursive: true });
writeFileSync("docs/metrics/history.json", JSON.stringify({
  typescript: ts.version, delta, base, target,
}, null, 2) + "\n");
console.log(base.commit, target.commit, target.totals, delta);
