import type { PluginEntry } from "./PluginLoader";

// 模块路径相对本文件。按数组顺序激活，每次启动创建独立实例。
export function codePlugins(): PluginEntry[] {
  return [];
}
