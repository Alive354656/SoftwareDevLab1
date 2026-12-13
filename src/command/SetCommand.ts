import type { AttributeResult } from "../api";
import type { Shape } from "../model/Shape";
import { CommandError } from "./CommandError";
import { requireDocument, type EditorContext } from "./EditorContext";
import { FieldCommand } from "./FieldCommand";

export class SetCommand extends FieldCommand {
  override assertUsage(): void {
    if (this.args.length !== 3) {
      throw new CommandError("usage: set <id> <attr> <value>");
    }
  }

  protected override change(shape: Shape, ctx: EditorContext): AttributeResult {
    const [, name, value] = this.args;
    const result = ctx.attributes.apply(requireDocument(ctx), shape, name, value);
    if (result) return result;

    const previous = shape.assignmentText(name);
    shape.setAttribute(name, value);
    const next = shape.assignmentText(name);
    if (next === undefined) {
      throw new CommandError("set did not store the attribute");
    }
    return {
      forward: `${shape.label()} updated: ${next}`,
      backward: `${shape.label()} updated: ${previous ?? `${name} removed`}`,
    };
  }
}
