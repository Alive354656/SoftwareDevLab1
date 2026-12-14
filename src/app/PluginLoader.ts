import { readFileSync, statSync } from "node:fs";
import { createRequire, findPackageJSON } from "node:module";
import { resolve as resolveImport } from "import-meta-resolve";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DuplicateRegistrationError, type Plugin, type RegistrationNames } from "../api";
import type { DefaultRuntime } from "./DefaultRuntime";

export interface PluginEntry {
  module: string;
  options?: unknown;
  enabled?: boolean;
  // A 可延迟构造实例，模块导入与构造都在本项的异常边界内。
  create?: () => Plugin | Promise<Plugin>;
}

const categories = ["commands", "shapes", "attributes", "decorators"] as const;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readConfig(file: string): PluginEntry[] {
  const data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!Array.isArray(data?.plugins)) throw Error();
  return data.plugins.map((item: unknown) => {
    if (!record(item) || typeof item.module !== "string" || !item.module.trim()
      || ("enabled" in item && typeof item.enabled !== "boolean")) throw Error();
    return { module: item.module, enabled: item.enabled, options: item.options };
  });
}

function describe(names: Partial<RegistrationNames>): string {
  return JSON.stringify(Object.fromEntries(categories.map(key =>
    [key, [...(names[key] ?? [])].sort()])));
}

function valid(names: unknown): names is Partial<RegistrationNames> {
  return record(names) && Object.entries(names).every(([key, list]) =>
    categories.some(category => category === key) && Array.isArray(list)
    && list.every(name => typeof name === "string" && name.trim()));
}

function resolveEntry(specifier: string, anchor: string): URL {
  if (path.isAbsolute(specifier) || /^\.{1,2}[\\/]/.test(specifier)) {
    // 相对目录沿用 package.json main，也支持 TypeScript 入口。
    return pathToFileURL(createRequire(anchor).resolve(specifier));
  }
  const parent = anchor.startsWith("file:") ? anchor : pathToFileURL(anchor).href;
  const url = new URL(resolveImport(specifier, parent));
  if (url.protocol !== "file:" || !statSync(url).isFile()) throw Error("missing entry");
  return url;
}

function failure(name: string, error: unknown): string {
  try {
    if (error instanceof DuplicateRegistrationError) return error.message;
    const reason = error instanceof Error ? error.message : String(error);
    return `plugin failed to activate: ${name} (${reason})`;
  } catch {
    return `plugin failed to activate: ${name} (unknown error)`;
  }
}

export class PluginLoader {
  constructor(private runtime: DefaultRuntime, private report: (line: string) => void) {}

  async configure(file: string): Promise<void> {
    let entries: PluginEntry[];
    try {
      entries = readConfig(file);
    } catch {
      this.report("error: invalid plugin config");
      return;
    }
    await this.load(entries, path.resolve(file));
  }

  async load(entries: readonly PluginEntry[], anchor: string): Promise<void> {
    for (const item of entries) {
      if (item.enabled === false) continue;
      let url: URL;
      try {
        url = resolveEntry(item.module, anchor);
      } catch {
        this.report("error: plugin not found: " + item.module);
        continue;
      }
      let name = item.module;
      const batch = this.runtime.beginRegistration();
      try {
        const manifest = JSON.parse(readFileSync(findPackageJSON(url)!, "utf8"));
        if (typeof manifest.name === "string") name = manifest.name;
        let plugin = await item.create?.();
        if (!plugin) {
          const Type = (await import(url.href)).default;
          if (Type === undefined) {
            this.report("error: plugin has no default export: " + item.module);
            batch.discard();
            continue;
          }
          plugin = new Type() as Plugin;
        }
        await plugin.activate(batch.context, item.options);
        const actual = describe(batch.names());
        const names = manifest.contributes === undefined ? {} : manifest.contributes;
        const declared = valid(names) ? describe(names) : "invalid";
        if (declared !== actual) {
          batch.discard();
          this.report(`error: plugin manifest mismatch: ${name} (declared: ${declared}, registered: ${actual})`);
          continue;
        }
        batch.commit();
      } catch (error) {
        batch.discard();
        this.report("error: " + failure(name, error));
      }
    }
  }
}
