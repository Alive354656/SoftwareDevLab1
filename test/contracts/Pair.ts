import { ContainerShape, type ElementData, ModelError, type ShapeBuilder } from "../../src/api";

/** 仅使用公开能力的测试提供者。两个部件都必须是直接子节点。 */
export class Pair extends ContainerShape {
  static readonly usage = "usage: create pair <id>";
  static readonly svgTag = "g";
  static readonly consumed = new Set(["fill", "stroke", "stroke-width"]);

  override get typeName(): string {
    return "pair";
  }

  protected override get requiredChildren() {
    return [
      { id: this.id + "-a", kind: "rect" },
      { id: this.id + "-b", kind: "circle" },
    ];
  }

  static create(id: string, params: readonly string[], shapes: ShapeBuilder): Pair {
    if (params.length) throw new ModelError(Pair.usage);
    const pair = new Pair(id);
    pair.appendPart(shapes.create("rect", id + "-a", ["0", "0", "1", "1"]));
    pair.appendPart(shapes.create("circle", id + "-b", ["2", "2", "1"]));
    return pair;
  }

  static fromElement(element: ElementData, id: string): Pair {
    const pair = new Pair(id);
    pair.readAppearance(element);
    return pair;
  }

  override describeCreation(): string {
    return this.label() + " created with two parts";
  }
}
