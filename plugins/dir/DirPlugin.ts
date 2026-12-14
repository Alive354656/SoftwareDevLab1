import type { Plugin, PluginContext } from "../../src/api";
import { DirCommand } from "./DirCommand";
import type { DirectoryReader } from "./DirectoryReader";
import { NodeDirectoryReader } from "./NodeDirectoryReader";

export default class DirPlugin implements Plugin {
  constructor(private readonly directoryReader: DirectoryReader = new NodeDirectoryReader()) {}

  activate(context: PluginContext): void {
    context.registerCommand({
      name: "dir",
      syntax: "dir",
      description: "list the current directory",
      needsDocument: false,
      create: args => new DirCommand(args, this.directoryReader),
    });
  }
}
