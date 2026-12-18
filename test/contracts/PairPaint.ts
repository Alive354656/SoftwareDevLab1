import type { AttributeEdit, AttributeHandler, AttributeResult, ShapeView } from "../../src/api";

export class PairPaint implements AttributeHandler {
  calls = 0;
  lastEdit?: AttributeEdit;

  handles(target: ShapeView, attr: string): boolean {
    return target.kind === "pair" && attr === "paint";
  }

  apply(edit: AttributeEdit, _attr: string, value: string): AttributeResult {
    this.calls++;
    this.lastEdit = edit;
    const id = edit.target.id;
    edit.setField(id + "-a", "fill", value);
    edit.setField(id + "-b", "stroke", value);
    return { forward: "painted " + id, backward: "restored " + id };
  }
}
