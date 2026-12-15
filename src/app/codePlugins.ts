import type { PluginEntry } from "./PluginLoader";

// 只指定包和顺序。A、B 共用加载器解析入口、检查默认导出和构造实例。
export function codePlugins(): PluginEntry[] {
  return [
    { module: "../../plugins/stats" },
    { module: "../../plugins/dir" },
    { module: "../../plugins/box" },
    { module: "../../plugins/box-attributes" },
    { module: "../../plugins/box-tag" },
    { module: "../../plugins/modified-star" },
  ];
}
