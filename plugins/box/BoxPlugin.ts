import type { Plugin, PluginContext } from "../../src/api";
import { Box } from "./Box";

export default class BoxPlugin implements Plugin {
  activate(context: PluginContext): void {
    context.registerShape("box", Box);
  }
}
