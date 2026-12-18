import type { AttributeEdit, AttributeHandler, AttributeResult, ShapeView } from "../../src/api";

export class BoxAttributes implements AttributeHandler {
  handles(target: ShapeView, attr: string): boolean {
    return target.kind === "box" && (attr === "fill" || attr === "label");
  }

  apply(edit: AttributeEdit, attr: string, value: string): AttributeResult {
    const { id, children } = edit.target;
    const label = attr === "label";
    const partId = id + (label ? "-label" : "-rect");
    const part = children.find(child => child.id === partId);
    if (!part || part.kind !== (label ? "text" : "rect")) {
      throw new Error("invalid box part: " + partId);
    }
    edit.setField(partId, label ? "text" : "fill", value);
    if (label) {
      return {
        forward: `box#${id} label updated: ${JSON.stringify(value)}`,
        backward: `box#${id} label restored: ${JSON.stringify(part.fields.content)}`,
      };
    }
    return {
      forward: `box#${id} fill propagated to ${partId}`,
      backward: `box#${id} fill restored on ${partId}`,
    };
  }
}
