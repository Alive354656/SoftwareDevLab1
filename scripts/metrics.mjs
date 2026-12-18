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

// 文档和 JSON 使用同一份快照。按课程口径合并两类插件，仍保留拆分行。
function report(base, target) {
  const rows = [
    "# SVG 编辑器历史指标",
    "",
    "由 [metrics.mjs](../../scripts/metrics.mjs) 从 Git 生成。[history.json](history.json) 保存两端提交、逐文件明细与未合并的分类。[接入差异](assembly.json)单独核查。",
    "",
    "在完整克隆中用 Node.js 24 安装锁定依赖，运行 `npm run metrics -- final p2`。标签发布前用候选源码提交代替 p2，复核方法见[验收记录](../../doc/phase2/验收计划.md#5-过程节点和指标)。",
    "",
    "| 范围 | 基线行数 | 目标行数 | 基线圈复杂度 | 目标圈复杂度 | 圈复杂度增量 |",
    "|---|---:|---:|---:|---:|---:|",
  ];
  function row(label, ...groups) {
    const sum = (s, key) => groups.reduce((n, g) => n + (s.totals[g]?.[key] ?? 0), 0);
    const before = sum(base, "cc");
    const after = sum(target, "cc");
    rows.push(`| ${label} | ${sum(base, "lines")} | ${sum(target, "lines")} | ${before} | ${after} | ${after > before ? "+" : ""}${after - before} |`);
  }
  row("内核", "kernel");
  row("装配处", "assembly");
  row("插件合计", "builtin", "optional");
  row("**CLI 合计**", "kernel", "assembly", "builtin", "optional");
  row("插件明细 · 内置", "builtin");
  row("插件明细 · 可选", "optional");
  row("VS Code（单列）", "vscode");
  rows.push("",
    "仅计 TS / TSX 非空行，包含注释，排除声明、测试、依赖与构建产物。插件两行明细只用于拆分，不重复计入 CLI。",
    "",
    `使用 TypeScript ${ts.version} 的语法树。每个有函数体的函数、if、循环、三元表达式、非默认 case、catch、逻辑与、逻辑或和空值合并各计 1。此口径用于两版静态对比。`,
    "",
    "## 文件职责",
    "",
    "两版均按职责分类。旧工厂与注册表含具体分支，作为通用分发入口计入内核。内置命令和六类图形归入插件，便于在目录未迁移的情况下比较。",
  );
  const sections = [
    ["kernel", "内核", "会话、解析、命令历史、公共契约、注册事务、文档模型与 SVG 读写"],
    ["assembly", "装配处", "启动、内置实现登记、代码表、配置解析及逐包加载"],
    ["builtin", "内置插件", "具体编辑命令、查询命令及原有图形实现"],
    ["optional", "可选插件", "独立注册命令、目录适配器、复合图形、属性处理和树标签"],
    ["vscode", "VS Code", "激活、文件装饰、源码解析与大纲定位"],
  ];
  const old = new Map(base.files.map(file => [file.path, file]));
  const current = new Map(target.files.map(file => [file.path, file]));
  const paths = [...new Set([...old.keys(), ...current.keys()])].sort();
  const values = file => file ? file.lines + " / " + file.cc : "—";
  for (const [group, name, description] of sections) {
    const files = paths.filter(path => role(path) === group);
    if (!files.length) continue;
    rows.push("", "### " + name, "", description + "。", "",
      "| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |", "|---|---:|---:|");
    for (const path of files) {
      rows.push(`| \`${path}\` | ${values(old.get(path))} | ${values(current.get(path))} |`);
    }
  }
  return rows.join("\n") + "\n";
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
writeFileSync("docs/metrics/README.md", report(base, target));
console.log(base.commit, target.commit, target.totals, delta);
