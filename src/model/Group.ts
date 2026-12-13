import { ContainerShape } from "./ContainerShape";
import { ElementData } from "./ElementData";
import { ModelError } from "./ModelError";

export class Group extends ContainerShape {
  static readonly usage = "usage: create g <id> [in <containerId>]";

  static readonly consumed: ReadonlySet<string> = new Set(["fill", "stroke", "stroke-width"]);

  static create(id: string, params: readonly string[]): Group {
    if (params.length !== 0) {
      throw new ModelError(Group.usage);
    }
    return new Group(id);
  }

  static fromElement(element: ElementData, id: string): Group {
    // 子元素由读取器逐层创建。工厂不递归，也不把子元素当成不支持的标签。
    const group = new Group(id);
    group.readAppearance(element);
    return group;
  }

  override get typeName(): string {
    return "g";
  }

  override get canUngroup(): boolean {
    return true;
  }
}
