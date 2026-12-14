import type { Plugin, PluginContext } from "../../src/api";
import { StatsCommand } from "./StatsCommand";

export default class StatsPlugin implements Plugin {
  activate(context: PluginContext): void {
    context.registerCommand({
      name: "stats",
      syntax: "stats",
      description: "count shapes and containers",
      needsDocument: true,
      create: args => new StatsCommand(args),
    });
  }
}
