import type { TreeDecorator, TreeRow } from "../api";
import { CommandError } from "../command/CommandError";
import type { Document } from "../model/Document";
import { DocumentSnapshot } from "./DocumentSnapshot";

export type DocumentEvent = "baseline" | "change";

export class TreeDecorations {
  constructor(private readonly decorators: ReadonlyMap<string, TreeDecorator>) {}

  /** 只在提交后通知。观察者故障不能撤销已成功的保存或破坏历史。 */
  notify(document: Document, event: DocumentEvent): string[] {
    const hook = event === "baseline" ? "onBaseline" : "onChange";
    let snapshot: DocumentSnapshot | undefined;
    const errors: string[] = [];
    for (const [name, decorator] of this.decorators) {
      try {
        if (decorator[hook]) {
          snapshot ??= new DocumentSnapshot(document);
          this.requireSynchronous(decorator[hook](snapshot));
        }
      } catch (error) {
        errors.push(`error: ${this.failure(name, error)}`);
      }
    }
    return errors;
  }

  render(document: Document, id?: string): string {
    if (!this.decorators.size) return document.renderTree(id);
    const snapshot = new DocumentSnapshot(document);
    return document.renderTree(id, nodeId => {
      if (nodeId === null) {
        return this.suffix(Object.freeze({
          isCanvas: true, width: snapshot.width, height: snapshot.height,
        }));
      }
      const node = snapshot.find(nodeId);
      if (!node) throw new CommandError(`no such shape: ${nodeId}`);
      return this.suffix(Object.freeze({ ...node, isCanvas: false }));
    });
  }

  private suffix(row: TreeRow): string {
    let text = "";
    for (const [name, decorator] of this.decorators) {
      try {
        const label = decorator.decorate(row);
        this.requireSynchronous(label);
        if (typeof label !== "string" || /[\r\n]/.test(label) || label !== label.trim()) {
          throw new Error("invalid label");
        }
        if (label) text += " " + label;
      } catch (error) {
        throw new CommandError(this.failure(name, error));
      }
    }
    return text;
  }

  private requireSynchronous(result: unknown): void {
    // TypeScript 允许返回 Promise 的函数赋给 void 回调。同步报告违约并接住后续拒绝。
    if (result != null && (typeof result === "object" || typeof result === "function") &&
        "then" in result && typeof result.then === "function") {
      void Promise.resolve(result).catch(() => {});
      throw new Error("expected synchronous callback");
    }
  }

  private failure(name: string, error: unknown): string {
    const reason = error instanceof Error ? error.message : String(error);
    return `tree decorator failed: ${name} (${reason})`;
  }
}
