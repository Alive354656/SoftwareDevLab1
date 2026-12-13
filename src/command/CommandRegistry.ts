import type { CommandEntry } from "../core/ExtensionRegistry";
import { CommandError } from "./CommandError";
import { HelpText } from "./HelpText";

export class CommandRegistry {
  constructor(private readonly entries: ReadonlyMap<string, CommandEntry>) {}

  resolve(name: string): CommandEntry {
    const entry = this.entries.get(name);
    if (!entry) {
      throw new CommandError(`unknown command: ${name}`);
    }
    return entry;
  }

  get help(): string {
    return HelpText.render([...this.entries.values()].map(entry => entry.definition));
  }
}
