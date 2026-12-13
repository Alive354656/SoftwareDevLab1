import type { DocumentView, ShapeView } from "../api";
import type { Document } from "../model/Document";
import { Shape } from "../model/Shape";

/** 捕获值副本，插件保存的旧视图不随下一条命令改变。 */
export class DocumentSnapshot implements DocumentView {
  readonly width: number;
  readonly height: number;
  readonly roots: readonly ShapeView[];
  readonly #index = new Map<string, ShapeView>();

  constructor(document: Document) {
    this.width = document.width;
    this.height = document.height;
    const roots: ShapeView[] = [];
    document.forEachRoot(shape => roots.push(DocumentSnapshot.node(shape)));
    this.roots = Object.freeze(roots);
    const index = (node: ShapeView): void => {
      this.#index.set(node.id, node);
      node.children.forEach(index);
    };
    roots.forEach(index);
    Object.freeze(this);
  }

  static node(shape: Shape): ShapeView {
    const children: ShapeView[] = [];
    shape.forEachChild(child => children.push(this.node(child)));
    return Object.freeze({
      id: shape.id, kind: shape.typeName, tag: shape.svgTag,
      isContainer: shape.asContainer() !== null,
      parentId: shape.parent instanceof Shape ? shape.parent.id : null,
      fields: shape.snapshotFields(),
      children: Object.freeze(children),
    });
  }

  walk(): Iterable<ShapeView> {
    return this.#index.values();
  }

  find(id: string): ShapeView | undefined {
    return this.#index.get(id);
  }
}
