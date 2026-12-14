import { readFileSync } from "node:fs";
import { createRequire, findPackageJSON } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DuplicateRegistrationError, type Plugin, type RegistrationNames } from "../api";
import type { DefaultRuntime } from "./DefaultRuntime";

export interface PluginEntry {
  module: string;
  options?: unknown;
  enabled?: boolean;
  // 代码装配可直接提供实例，仍读取同一份包清单。
  instance?: Plugin;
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
    const resolve = createRequire(anchor).resolve;
    for (const item of entries) {
      if (item.enabled === false) continue;
      let entry: string;
      try {
        entry = resolve(item.module);
      } catch {
        this.report("error: plugin not found: " + item.module);
        continue;
      }
      let name = item.module;
      const batch = this.runtime.beginRegistration();
      try {
        const url = pathToFileURL(entry);
        const manifest = JSON.parse(readFileSync(findPackageJSON(url)!, "utf8"));
        name = manifest.name ?? name;
        let plugin = item.instance;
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
        const reason = error instanceof Error ? error.message : String(error);
        this.report("error: " + (error instanceof DuplicateRegistrationError ? reason
          : `plugin failed to activate: ${name} (${reason})`));
      }
    }
  }
}
