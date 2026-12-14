import type { PluginEntry } from "./PluginLoader";

// 只延迟构造本项实例，失败由 PluginLoader 按批次处理。标签按注册顺序显示。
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
      module: "../../plugins/box",
      create: async () => new (await import("../../plugins/box/BoxPlugin")).default(),
    },
    {
      module: "../../plugins/box-attributes",
      create: async () => new (await import("../../plugins/box-attributes/BoxAttributesPlugin")).default(),
    },
    {
      module: "../../plugins/box-tag",
      create: async () => new (await import("../../plugins/box-tag/BoxTagPlugin")).default(),
    },
    {
      module: "../../plugins/modified-star",
      create: async () => new (await import("../../plugins/modified-star/ModifiedStarPlugin")).default(),
    },
  ];
}
