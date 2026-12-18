import { sharedInstanceCheck } from "../api/sharedInstanceCheck";
import type { Document } from "./Document";
import { ModelError } from "./ModelError";
import { Shape, type FieldSnapshot } from "./Shape";
import { XmlText } from "./XmlText";

export abstract class ContainerShape extends Shape {
  static override readonly [Symbol.hasInstance] = sharedInstanceCheck(ContainerShape, "ContainerShape");

  private readonly childList: Shape[] = [];

  override get svgTag(): string {
    return "g";
  }

  get canUngroup(): boolean {
    return false;
  }

  protected get requiredChildren(): readonly { id: string; kind: string }[] {
    return [];
  }

  /** 构造插件子树时只允许挂接尚未加入文档的节点。 */
  protected appendPart(part: Shape): void {
    if (this.parent || part.parent || part === this || part.encloses(this)) {
      throw new ModelError(`invalid child: ${part.id}`);
    }
    this.childList.push(part);
    part.assignParent(this);
  }

  validateChildren(): void {
    for (const { id, kind } of this.requiredChildren) {
      const child = this.childList.find(item => item.id === id);
      if (!child || child.typeName !== kind || child.parent !== this) {
        throw new ModelError(`invalid ${this.typeName}#${this.id}: expected ${kind}#${id}`);
      }
    }
  }

  assertCanDetach(child: Shape): void {
    if (this.requiredChildren.some(part => part.id === child.id)) {
      throw new ModelError(`protected child: ${child.id}`);
    }
  }

  override asContainer(): ContainerShape {
    return this;
  }

  ownerLabel(): string {
    return this.label();
  }

  childCount(): number {
    return this.childList.length;
  }

  copyChildren(): readonly Shape[] {
    return this.childList.slice();
  }

  insertChild(shape: Shape, index: number): void {
    if (index < 0 || index > this.childList.length) {
      throw new Error("index out of range");
    }
    this.childList.splice(index, 0, shape);
  }

  removeChild(shape: Shape): void {
    const index = this.childList.indexOf(shape);
    if (index < 0) {
      throw new Error("shape is not a child of this parent");
    }
    this.childList.splice(index, 1);
  }

  replaceChildren(children: readonly Shape[]): void {
    this.childList.length = 0;
    this.childList.push(...children);
  }

  override move(dx: number, dy: number): void {
    for (const child of this.childList) {
      child.move(dx, dy);
    }
  }

  override captureFields(): FieldSnapshot {
    return { kind: this.typeName, ...this.appearanceSnapshot() };
  }

  override restoreFields(snapshot: FieldSnapshot): void {
    if (snapshot.kind !== this.typeName) {
      throw new Error("field snapshot does not match shape");
    }
    this.restoreAppearance(snapshot);
  }

  override writeSvg(indent: string): string {
    const attributes = [`id="${XmlText.escapeAttribute(this.id)}"`, ...this.appearanceAttributes()];
    if (this.typeName !== this.svgTag) {
      attributes.push(`data-kind="${XmlText.escapeAttribute(this.typeName)}"`);
    }
    const opening = `${indent}<g ${attributes.join(" ")}`;
    if (this.childList.length === 0) {
      return `${opening}/>`;
    }
    const inner = this.childList.map(child => child.writeSvg(`${indent}  `)).join("\n");
    return `${opening}>\n${inner}\n${indent}</g>`;
  }

  override assignParent(parent: Document | ContainerShape): void {
    super.assignParent(parent);
    for (const child of this.childList) {
      child.assignParent(this);
    }
  }

  override forEachChild(visit: (child: Shape) => void): void {
    for (const child of this.childList) {
      visit(child);
    }
  }

  override collectGroups(groups: ContainerShape[]): void {
    groups.push(this);
    for (const child of this.childList) {
      child.collectGroups(groups);
    }
  }

  protected override applyScale(factor: number): void {
    for (const child of this.childList) {
      child.scale(factor);
    }
  }

  protected override showLines(): string[] {
    return [`children=${this.childList.length}`, ...super.showLines()];
  }
}
