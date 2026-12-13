import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

export function helpFromPlan(): string {
  const text = readFileSync(path.join(root, "doc/实现计划.md"), "utf8");
  const slice = text.slice(text.indexOf("### 9.3 help"));
  const fence = "```text\n";
  const start = slice.indexOf(fence) + fence.length;
  const end = slice.indexOf("```", start);
  const block = slice.slice(start, end);
  return block.endsWith("\n") ? block.slice(0, -1) : block;
}
