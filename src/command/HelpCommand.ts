import { Command, type CommandResult } from "./Command";
import { CommandError } from "./CommandError";
import type { EditorContext } from "./EditorContext";

export class HelpCommand extends Command {
  override assertUsage(): void {
    if (this.args.length !== 0) {
      throw new CommandError("usage: help");
    }
  }

  override execute(ctx: EditorContext): CommandResult {
    return {
      message: ctx.help,
      warnings: [],
      effect: "none",
    };
  }
}
