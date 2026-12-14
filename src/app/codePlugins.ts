import type { PluginEntry } from "./PluginLoader";

// 模块路径相对本文件。按数组顺序激活，每次启动创建独立实例。
export function codePlugins(): PluginEntry[] {
  return [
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
  ];
}
