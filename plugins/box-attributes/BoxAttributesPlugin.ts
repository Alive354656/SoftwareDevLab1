import type { Plugin, PluginContext } from "../../src/api";
import { BoxAttributes } from "./BoxAttributes";

export default class BoxAttributesPlugin implements Plugin {
  activate(context: PluginContext): void {
    context.registerAttribute("box-attributes", new BoxAttributes());
  }
}
