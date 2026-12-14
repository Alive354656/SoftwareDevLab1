import type { PluginEntry } from "./PluginLoader";

// 模块路径相对本文件。按数组顺序激活，每次启动创建独立实例。
export function codePlugins(): PluginEntry[] {
  return [
    {
      module: "../../plugins/stats",
      create: async () => new (await import("../../plugins/stats/StatsPlugin")).default(),
    },
    {
      module: "../../plugins/dir",
      create: async () => new (await import("../../plugins/dir/DirPlugin")).default(),
    },
    {
      module: "../../plugins/modified-star",
      create: async () => new (await import("../../plugins/modified-star/ModifiedStarPlugin")).default(),
    },
  ];
}
