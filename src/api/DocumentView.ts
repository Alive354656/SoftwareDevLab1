export interface ShapeView {
  readonly id: string;
  readonly kind: string;
  readonly tag: string;
  readonly isContainer: boolean;
  readonly parentId: string | null;
  readonly children: readonly ShapeView[];
  readonly fields: Readonly<Record<string, string | number | undefined>>;
}

export interface DocumentView {
  readonly width: number;
  readonly height: number;
  readonly roots: readonly ShapeView[];
  /** 从第一个根图形开始的文档先序，画布本身不在序列中。 */
  walk(): Iterable<ShapeView>;
  find(id: string): ShapeView | undefined;
}
