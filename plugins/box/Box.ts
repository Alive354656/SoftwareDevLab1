import { ContainerShape, type ElementData, ModelError, NumberText, type ShapeBuilder } from "../../src/api";

export class Box extends ContainerShape {
  static readonly usage = 'usage: create box <id> <x> <y> <w> <h> "title" [in <containerId>]';
  static readonly svgTag = "g";
  static readonly consumed = new Set(["fill", "stroke", "stroke-width"]);

  override get typeName(): string {
    return "box";
  }

  protected override get requiredChildren() {
    return [
      { id: this.id + "-rect", kind: "rect" },
      { id: this.id + "-label", kind: "text" },
    ];
  }

  static create(id: string, params: readonly string[], shapes: ShapeBuilder): Box {
    if (params.length !== 5) throw new ModelError(Box.usage);
    const box = new Box(id);
    const [rect, label] = box.requiredChildren;
    const [x, y, width, height, title] = params;
    box.appendPart(shapes.create(rect.kind, rect.id, [x, y, width, height, "#4a90d9"]));
    // Phase 1 §4.4 的文字起点距左边 20，基线在垂直中点下方 5。
    box.appendPart(shapes.create(label.kind, label.id, [
      NumberText.format(NumberText.parse(x) + 20),
      NumberText.format(NumberText.parse(y) + NumberText.parse(height) / 2 + 5),
      title,
    ]));
    return box;
  }

  static fromElement(element: ElementData, id: string): Box {
    const box = new Box(id);
    box.readAppearance(element);
    return box;
  }

  override describeCreation(): string {
    const [rect, label] = this.requiredChildren;
    return `box#${this.id} created (g#${this.id} + rect#${rect.id} + text#${label.id})`;
  }
}
