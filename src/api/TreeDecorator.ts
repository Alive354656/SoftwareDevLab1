import type { DocumentView, ShapeView } from "./DocumentView";

export type TreeRow =
  | { readonly isCanvas: true; readonly width: number; readonly height: number }
  | ({ readonly isCanvas: false } & ShapeView);

/** 同步回调。通知在命令提交后按注册顺序执行，下一条 tree 立即读取新状态。 */
export interface TreeDecorator {
  onBaseline?(view: DocumentView): void;
  onChange?(view: DocumentView): void;
  decorate(row: TreeRow): string;
}
