import { CommandError, type Command, type QueryContext } from "../../src/api";

export class StatsCommand implements Command {
  constructor(private readonly args: readonly string[]) {}

  assertUsage(): void {
    if (this.args.length !== 0) {
      throw new CommandError("usage: stats");
    }
  }

  execute({ document }: QueryContext): string {
    if (document === null) {
      throw new CommandError("no document. use 'init' or 'read' first");
    }

    const counts = new Map<string, number>();
    let total = 0;
    let containers = 0;
    for (const shape of document.walk()) {
      if (shape.isContainer) {
        containers++;
      } else {
        counts.set(shape.kind, (counts.get(shape.kind) ?? 0) + 1);
        total++;
      }
    }

    const parts = Array.from(counts, ([kind, count]) => `${kind}: ${count}`);
    parts.push(`(total ${total}, containers ${containers})`);
    return parts.join("  ");
  }
}
