import type { CommandDefinition } from "../api";

const DESCRIPTION_COLUMN = 42;

export class HelpText {
  static render(rows: readonly Pick<CommandDefinition, "syntax" | "description">[]): string {
    return rows.map(({ syntax, description }) => {
      const spaces = Math.max(1, DESCRIPTION_COLUMN - syntax.length);
      return syntax + " ".repeat(spaces) + description;
    }).join("\n");
  }
}
