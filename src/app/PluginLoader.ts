import { readFileSync, statSync } from "node:fs";
import { createRequire, findPackageJSON, registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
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

interface PluginLocation {
  entry: URL;
  manifest: string;
}

function resolveEntry(specifier: string, anchor: string): PluginLocation {
  const parent = anchor.startsWith("file:") ? new URL(anchor) : pathToFileURL(anchor);
  if (path.isAbsolute(specifier) || /^\.{1,2}[\\/]/.test(specifier)) {
    const target = path.resolve(path.dirname(fileURLToPath(parent)), specifier);
    // Node 用末尾的 / 标识目录请求。Windows 的 path.sep 仍会触发同名文件探测。
    const isDirectory = statSync(target, { throwIfNoEntry: false })?.isDirectory();
    const entry = pathToFileURL(createRequire(parent).resolve(isDirectory ? target + "/" : specifier));
    const manifest = isDirectory
      ? path.join(target, "package.json") : findPackageJSON(entry);
    if (!manifest) throw Error("missing manifest");
    return { entry, manifest };
  }

  // 按包名取根清单，避免 dist/package.json 覆盖插件声明。
  const manifest = findPackageJSON(specifier, parent);
  if (!manifest) throw Error("missing manifest");
  // 只在本次同步解析中替换起点，保留 Node 的实际 ESM 条件和解析链。
  const hook = registerHooks({
    resolve(request, context, next) {
      return next(request, request === specifier && context.parentURL === import.meta.url
        ? { ...context, parentURL: parent.href } : context);
    },
  });
  try {
    const entry = new URL(import.meta.resolve(specifier));
    if (entry.protocol !== "file:" || !statSync(entry).isFile()) throw Error("missing entry");
    return { entry, manifest };
  } finally {
    hook.deregister();
  }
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
      let location: PluginLocation;
      try {
        location = resolveEntry(item.module, anchor);
      } catch {
        this.report("error: plugin not found: " + item.module);
        continue;
      }
      let name = item.module;
      const batch = this.runtime.beginRegistration();
      try {
        const manifest = JSON.parse(readFileSync(location.manifest, "utf8"));
        if (typeof manifest.name === "string") name = manifest.name;
        let plugin = await item.create?.();
        if (!plugin) {
          const Type = (await import(location.entry.href)).default;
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
