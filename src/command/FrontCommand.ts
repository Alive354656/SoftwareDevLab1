import type { Document, StructureSnapshot } from "../model/Document";
import { Command, type CommandResult } from "./Command";
import { CommandError } from "./CommandError";
import { requireDocument, type EditorContext } from "./EditorContext";

export class FrontCommand extends Command {
  private executed = false;
  private document: Document | null = null;
  private before: StructureSnapshot | null = null;
  private after: StructureSnapshot | null = null;
  private forward = "";
  private backward = "";

  override assertUsage(): void {
    if (this.args.length !== 1) {
      throw new CommandError("usage: front <id>");
    }
  }

  override execute(ctx: EditorContext): CommandResult {
    const document = requireDocument(ctx);
    if (this.executed) {
      document.restoreStructure(this.heldAfter(document));
      return { message: this.forward, warnings: [], effect: "record" };
    }
    const shape = document.require(this.args[0] ?? "");
    // 后写入文件的后绘制，所以同级末尾才是上层。已经在末尾时快照相同，仍记一次撤销。
    const index = document.siblingCount(shape) - 1;
    const forward = `${shape.label()} brought to front`;
    const backward = `${shape.label()} z-order restored`;
    const { before, after } = document.editStructure(() => {
      document.moveWithinParent(shape, index);
    });
    this.document = document;
    this.before = before;
    this.after = after;
    this.forward = forward;
    this.backward = backward;
    this.executed = true;
    return { message: this.forward, warnings: [], effect: "record" };
  }

  override undo(): string {
    const document = this.document;
    const before = this.before;
    if (!this.executed || document === null || before === null) {
      throw new Error("front was not executed");
    }
    document.restoreStructure(before);
    return this.backward;
  }

  private heldAfter(document: Document): StructureSnapshot {
    if (this.after === null || this.document !== document) {
      throw new Error("front was not executed");
    }
    return this.after;
  }
}
