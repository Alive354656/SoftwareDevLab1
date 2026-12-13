import type { ShapeView } from "./DocumentView";

export interface AttributeEdit {
  readonly target: ShapeView;
  setField(id: string, name: string, value: string): void;
}

export interface AttributeResult {
  readonly forward: string;
  readonly backward: string;
}

export interface AttributeHandler {
  handles(target: ShapeView, attr: string): boolean;
  apply(edit: AttributeEdit, attr: string, value: string): AttributeResult;
}
