import { ContainerShape, type ShapeBuilder } from "../../src/api";

// 故意颠倒部件顺序，确保处理器按派生 ID 寻址。
export class FixtureBox extends ContainerShape {
  static readonly usage = "usage: create box <id>";
  static readonly svgTag = "g";
  static readonly consumed = new Set<string>();

  override get typeName(): string { return "box"; }

  static create(id: string, _params: readonly string[], shapes: ShapeBuilder): FixtureBox {
    const box = new FixtureBox(id);
    box.appendPart(shapes.create("text", id + "-label", ["0", "0", "开始"]));
    box.appendPart(shapes.create("rect", id + "-rect", ["0", "0", "1", "1", "blue"]));
    return box;
  }

  static fromElement(): never { throw new Error("unused"); }
}
