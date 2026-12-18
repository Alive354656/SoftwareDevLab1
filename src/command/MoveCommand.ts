import type { AttributeResult } from "../api";
import { NumberText } from "../model/NumberText";
import type { Shape } from "../model/Shape";
import { CommandError } from "./CommandError";
import { FieldCommand } from "./FieldCommand";

export class MoveCommand extends FieldCommand {
  override assertUsage(): void {
    if (this.args.length !== 3) {
      throw new CommandError("usage: move <id> <dx> <dy>");
    }
  }

  protected override change(shape: Shape): AttributeResult {
    const dx = NumberText.parse(this.args[1]);
    const dy = NumberText.parse(this.args[2]);
    const backward = shape.describeMove(dx, dy, true);
    shape.move(dx, dy);
    return { forward: shape.describeMove(dx, dy, false), backward };
  }
}
