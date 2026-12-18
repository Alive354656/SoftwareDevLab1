import type { Plugin } from "../api";
import type { PluginEntry } from "./PluginLoader";

// 只在编译期解析包的 main，检查默认导出的构造与激活协议。
// 运行时仍由加载器逐包导入，避免一项求值失败中断整个启动过程。
type CheckedPaths<T extends Record<string, { default: new () => Plugin }>> = keyof T;
type CodePath = CheckedPaths<{
  "../../plugins/stats": typeof import("../../plugins/stats");
  "../../plugins/dir": typeof import("../../plugins/dir");
  "../../plugins/box": typeof import("../../plugins/box");
  "../../plugins/box-attributes": typeof import("../../plugins/box-attributes");
  "../../plugins/box-tag": typeof import("../../plugins/box-tag");
  "../../plugins/modified-star": typeof import("../../plugins/modified-star");
}>;

export function codePlugins(): PluginEntry[] {
  return [
    { module: "../../plugins/stats" },
    { module: "../../plugins/dir" },
    { module: "../../plugins/box" },
    { module: "../../plugins/box-attributes" },
    { module: "../../plugins/box-tag" },
    { module: "../../plugins/modified-star" },
  ] satisfies (PluginEntry & { module: CodePath })[];
}
