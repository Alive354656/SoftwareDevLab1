import { NumberText, type DocumentView, type ShapeView, type TreeDecorator, type TreeRow } from "../../src/api";

type FieldValue = ShapeView["fields"][string];

function sameValue(left: FieldValue, right: FieldValue): boolean {
  return left === right || (typeof left === "number" && typeof right === "number" &&
    Number.isFinite(left) && Number.isFinite(right) && NumberText.format(left) === NumberText.format(right));
}

function sameOrder(left: readonly ShapeView[], right: readonly ShapeView[]): boolean {
  return left.length === right.length && left.every((node, index) => node.id === right[index].id);
}

function sameNode(node: ShapeView, saved: ShapeView): boolean {
  if (node.kind !== saved.kind || node.tag !== saved.tag ||
      node.isContainer !== saved.isContainer || node.parentId !== saved.parentId ||
      !sameOrder(node.children, saved.children)) {
    return false;
  }

  const keys = Object.keys(node.fields);
  return keys.length === Object.keys(saved.fields).length && keys.every(key =>
    Object.hasOwn(saved.fields, key) && sameValue(node.fields[key], saved.fields[key]));
}

export class ModifiedStarDecorator implements TreeDecorator {
  private baseline?: DocumentView;
  private readonly dirtyIds = new Set<string>();
  private canvasDirty = false;

  onBaseline(view: DocumentView): void {
    this.baseline = view;
    this.dirtyIds.clear();
    this.canvasDirty = false;
  }

  onChange(view: DocumentView): void {
    const baseline = this.baseline;
    if (baseline === undefined) return;

    this.dirtyIds.clear();
    // 有序子节点包含删除和重排的信息，画布的有序子节点单独比较。
    this.canvasDirty = !sameValue(view.width, baseline.width) || !sameValue(view.height, baseline.height) ||
      !sameOrder(view.roots, baseline.roots);

    for (const node of view.walk()) {
      const saved = baseline.find(node.id);
      if (saved && sameNode(node, saved)) continue;

      this.canvasDirty = true;
      let ancestor: ShapeView | undefined = node;
      while (ancestor && !this.dirtyIds.has(ancestor.id)) {
        this.dirtyIds.add(ancestor.id);
        ancestor = ancestor.parentId === null ? undefined : view.find(ancestor.parentId);
      }
    }
  }

  decorate(row: TreeRow): string {
    const dirty = row.isCanvas ? this.canvasDirty : this.dirtyIds.has(row.id);
    return dirty ? "*" : "";
  }
}
