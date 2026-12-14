import { CommandError, type Command, type QueryContext } from "../../src/api";
import type { DirectoryEntry, DirectoryReader } from "./DirectoryReader";

export class DirCommand implements Command {
  constructor(
    private readonly args: readonly string[],
    private readonly directoryReader: DirectoryReader,
  ) {}

  assertUsage(): void {
    if (this.args.length !== 0) {
      throw new CommandError("usage: dir");
    }
  }

  execute({ cwd }: QueryContext): string {
    let entries: readonly DirectoryEntry[];
    try {
      entries = this.directoryReader.read(cwd);
    } catch {
      throw new CommandError(`cannot read directory: ${cwd}`);
    }

    const ordered = entries.filter(entry => entry.name !== "." && entry.name !== "..");
    ordered.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
      if (a.name < b.name) return -1;
      if (a.name > b.name) return 1;
      return 0;
    });

    if (ordered.length === 0) return "(empty directory)";
    return ordered.map(entry => {
      const marker = entry.isDirectory ? "[DIR]" : "[FILE]";
      const name = entry.name
        .replace(/\\/g, "\\\\")
        .replace(/\r/g, "\\r")
        .replace(/\n/g, "\\n")
        .replace(/[\x00-\x1f\x7f-\x9f]/g, char => "\\x" + char.charCodeAt(0).toString(16).padStart(2, "0"));
      return `${marker}  ${name}`;
    }).join("\n");
  }
}
