import type { Plugin, PluginContext } from "../../src/api";
import { ModifiedStarDecorator } from "./ModifiedStarDecorator";

export default class ModifiedStarPlugin implements Plugin {
  activate(context: PluginContext): void {
    context.registerDecorator("modified-star", new ModifiedStarDecorator());
  }
}
