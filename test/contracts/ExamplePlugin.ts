import type { Plugin, PluginContext } from "../../src/api";
import { Pair } from "./Pair";
import { PairPaint } from "./PairPaint";
import { ProbeCommand } from "./ProbeCommand";
import { RecordingDecorator } from "./RecordingDecorator";

/** 每次激活创建独立的有状态对象。正式插件可按需登记其中任意一项。 */
export default class ExamplePlugin implements Plugin {
  activate(context: PluginContext, options?: unknown): void {
    context.registerCommand({
      name: "probe",
      syntax: "probe",
      description: typeof options === "string" ? options : "list nodes",
      needsDocument: false,
      create: args => new ProbeCommand(args),
    });
    context.registerShape("pair", Pair);
    context.registerAttribute("pair-paint", new PairPaint());
    context.registerDecorator("record", new RecordingDecorator());
  }
}
