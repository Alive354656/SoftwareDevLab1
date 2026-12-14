import type { Plugin, PluginContext, TreeDecorator, TreeRow } from "../../src/api";

export default class BoxTagPlugin implements Plugin, TreeDecorator {
  activate(context: PluginContext): void {
    context.registerDecorator("box-tag", this);
  }

  decorate(row: TreeRow): string {
    return !row.isCanvas && row.kind === "box" ? "(box)" : "";
  }
}
