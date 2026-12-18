import type { AttributeEdit, AttributeHandler, AttributeResult } from "../api";
import { CommandError } from "../command/CommandError";
import type { Document } from "../model/Document";
import type { Shape } from "../model/Shape";
import { DocumentSnapshot } from "./DocumentSnapshot";

export class AttributeDispatcher {
  constructor(private readonly handlers: ReadonlyMap<string, AttributeHandler>) {}

  /** 只有零命中返回 undefined，任何失败都由外层字段事务恢复。 */
  apply(document: Document, shape: Shape, attr: string, value: string): AttributeResult | undefined {
    if (!this.handlers.size) return undefined;
    const target = DocumentSnapshot.node(shape);
    const matches = [...this.handlers].filter(([name, handler]) => this.invoke(name, () => {
      const match = handler.handles(target, attr);
      if (typeof match !== "boolean") throw new Error("expected boolean");
      return match;
    }));
    if (!matches.length) return undefined;
    if (matches.length > 1) {
      throw new CommandError("conflicting attribute handlers: " + matches.map(([name]) => name).join(", "));
    }

    const [name, handler] = matches[0];
    let active = true;
    let failure: Error | undefined;
    const edit = Object.freeze<AttributeEdit>({
      target,
      setField(id, field, text) {
        if (!active) throw new Error("attribute edit closed");
        try {
          const part = document.find(id);
          if (!part || (part !== shape && !shape.encloses(part))) {
            throw new Error(`outside target subtree: ${id}`);
          }
          if (typeof text !== "string") throw new Error("expected text");
          part.setAttribute(field, text);
        } catch (error) {
          failure = error instanceof Error ? error : new Error(String(error));
          throw failure;
        }
      },
    });
    return this.invoke(name, () => {
      let result: AttributeResult;
      try {
        result = handler.apply(edit, attr, value);
      } finally {
        active = false;
      }
      if (failure) throw failure;
      const { forward, backward } = result ?? {};
      if (typeof forward !== "string" || !forward.trim() || typeof backward !== "string" || !backward.trim()) {
        throw new Error("invalid edit messages");
      }
      return { forward, backward };
    });
  }

  private invoke<T>(name: string, action: () => T): T {
    try {
      return action();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new CommandError(`attribute handler failed: ${name} (${reason})`);
    }
  }
}
