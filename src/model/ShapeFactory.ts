import type { ShapeBuilder, ShapeProvider } from "../api";
import type { ContainerShape } from "./ContainerShape";
import type { ElementData } from "./ElementData";
import { ModelError } from "./ModelError";
import { Shape } from "./Shape";

export class ShapeFactory implements ShapeBuilder {
  constructor(private readonly providers: ReadonlyMap<string, ShapeProvider>) {}

  supports(type: string): boolean {
    return this.providers.has(type);
  }

  usage(type: string): string {
    return this.require(type).usage;
  }

  create(type: string, id: string, params: readonly string[]): Shape {
    const provider = this.require(type);
    return this.invoke(type, () => {
      const shape = provider.create(id, params, Object.freeze({ create: this.create.bind(this) }));
      this.check(shape, provider, type, id);
      this.checkSubtree(shape);
      return shape;
    });
  }

  validateChildren(container: ContainerShape): void {
    this.invoke(container.typeName, () => container.validateChildren());
  }

  creationMessage(shape: Shape): string {
    return this.invoke(shape.typeName, () => {
      const message = shape.describeCreation();
      if (!message || typeof message !== "string") {
        throw new Error("missing creation message");
      }
      return message;
    });
  }

  createFromElement(
    element: ElementData,
    id: string,
    normalize: (element: ElementData, consumed: ReadonlySet<string>) => ElementData = value => value,
  ): { shape: Shape; consumed: ReadonlySet<string> } {
    const marker = element.attribute("data-kind");
    // 只让显式声明了底层标签的提供者解释元数据。未知标记沿用原生元素的警告。
    const type = marker && this.providers.get(marker)?.svgTag === element.tag
      ? marker
      : element.tag;
    const provider = this.providers.get(type);
    if (!provider || (provider.svgTag && provider.svgTag !== element.tag)) {
      throw new ModelError(`unsupported element: ${element.tag}`);
    }
    return this.invoke(type, () => {
      const consumed = type === element.tag ? provider.consumed : new Set([...provider.consumed, "data-kind"]);
      const shape = provider.fromElement(normalize(element, consumed), id);
      this.check(shape, provider, type, id);
      shape.forEachChild(() => {
        throw new Error("fromElement must not create children");
      });
      return { shape, consumed };
    });
  }

  // 提供者可以直接构造嵌套部件。只验证 builder.create 的返回值会漏掉这些节点。
  private checkSubtree(shape: Shape): void {
    const container = shape.asContainer();
    if (!container) return;
    container.forEachChild(child => {
      this.check(child, this.require(child.typeName), child.typeName, child.id, container);
      this.checkSubtree(child);
    });
    container.validateChildren();
  }

  private check(
    shape: Shape, provider: ShapeProvider, type: string, id: string, parent: ContainerShape | null = null,
  ): void {
    if (!(shape instanceof Shape) || shape.id !== id || shape.parent !== parent ||
        shape.typeName !== type || shape.svgTag !== (provider.svgTag ?? type)) {
      throw new Error("inconsistent shape identity");
    }
  }

  private require(type: string): ShapeProvider {
    const provider = this.providers.get(type);
    if (!provider) {
      throw new ModelError(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    return provider;
  }

  private invoke<T>(type: string, action: () => T): T {
    try {
      return action();
    } catch (error) {
      if (error instanceof ModelError) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      throw new ModelError(`shape provider failed: ${type} (${reason})`);
    }
  }
}
