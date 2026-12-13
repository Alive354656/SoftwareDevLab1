import { CommandError, type Command, type QueryContext } from "../../src/api";

export class ProbeCommand implements Command {
  constructor(private readonly args: readonly string[]) {}

  assertUsage(): void {
    if (this.args.length) {
      throw new CommandError("usage: probe");
    }
  }

  execute({ document, cwd }: QueryContext): string {
    if (!document) return cwd;
    return [...document.walk()].map(shape =>
      shape.id + (shape.isContainer ? "/" : ""),
    ).join(" ");
  }
}
