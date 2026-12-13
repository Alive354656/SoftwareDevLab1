import type { AttributeResult } from "../api";
import type { FieldRecord, Shape } from "../model/Shape";
import { Command, type CommandResult } from "./Command";
import { CommandError } from "./CommandError";
import { requireDocument, type EditorContext } from "./EditorContext";

/** 只有首次执行进入领域操作。失败、撤销与重做都恢复原对象上的字段。 */
export abstract class FieldCommand extends Command {
  private edit?: {
    before: readonly FieldRecord[];
    after: readonly FieldRecord[];
    messages: AttributeResult;
  };

  protected abstract change(shape: Shape, ctx: EditorContext): AttributeResult;

  override execute(ctx: EditorContext): CommandResult {
    if (this.edit) {
      this.restoreFieldRecords(this.edit.after, this.edit.before);
    } else {
      const shape = requireDocument(ctx).require(this.args[0]);
      const before = shape.collectFields();
      try {
        const messages = this.change(shape, ctx);
        this.edit = { before, after: shape.collectFields(), messages };
      } catch (error) {
        this.rollback(before, error);
      }
    }
    return { message: this.edit.messages.forward, warnings: [], effect: "record" };
  }

  override undo(): string {
    if (!this.edit) throw new Error("edit was not executed");
    this.restoreFieldRecords(this.edit.before, this.edit.after);
    return this.edit.messages.backward;
  }

  private restoreFieldRecords(target: readonly FieldRecord[], original: readonly FieldRecord[]): void {
    for (const [index, record] of target.entries()) {
      try {
        record.shape.restoreFields(record.fields);
      } catch (error) {
        // 字段编辑不改变子树顺序。抛错的部件也可能已经写入，须一起恢复。
        this.rollback(original, error, index + 1);
      }
    }
  }

  private rollback(original: readonly FieldRecord[], error: unknown, count = original.length): never {
    const failures: string[] = [];
    for (let index = count - 1; index >= 0; index--) {
      const { shape, fields } = original[index];
      try {
        shape.restoreFields(fields);
      } catch (failure) {
        // 一个提供者拒绝原快照时，仍继续恢复其余部件。
        failures.push(`${shape.id}: ${failure instanceof Error ? failure.message : String(failure)}`);
      }
    }
    const reason = error instanceof Error ? error.message : String(error);
    const detail = failures.length ? ` (rollback failed: ${failures.join(", ")})` : "";
    throw new CommandError(reason + detail);
  }
}
