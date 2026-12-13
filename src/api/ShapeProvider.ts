import type { ElementData } from "../model/ElementData";
import type { Shape } from "../model/Shape";

export interface ShapeBuilder {
  create(kind: string, id: string, params: readonly string[]): Shape;
}

export interface ShapeProvider {
  readonly usage: string;
  readonly consumed: ReadonlySet<string>;
  /** 复合类型声明其底层 SVG 元素名，读取时与 data-kind 共同匹配。 */
  readonly svgTag?: string;
  /** 返回完整、尚未挂入文档的子树。所有部件均有非空白 id 和正确的父子关系。 */
  create(id: string, params: readonly string[], builder: ShapeBuilder): Shape;
  /** 仅还原当前节点的字段。由读取器从文件逐个挂入子节点后再检查必需部件。 */
  fromElement(element: ElementData, id: string): Shape;
}
