import type { AttributeResult } from "../api";
import { NumberText } from "../model/NumberText";
import type { Shape } from "../model/Shape";
import { CommandError } from "./CommandError";
import { FieldCommand } from "./FieldCommand";

export class ScaleCommand extends FieldCommand {
  override assertUsage(): void {
    if (this.args.length !== 2) {
      throw new CommandError("usage: scale <id> <factor>");
    }
  }

  protected override change(shape: Shape): AttributeResult {
    const factor = NumberText.parse(this.args[1]);
    shape.scale(factor);
    return {
      forward: `${shape.label()} scaled by ${NumberText.format(factor)}`,
      backward: `${shape.label()} scaled back by ${NumberText.format(1 / factor)}`,
    };
  }
}
