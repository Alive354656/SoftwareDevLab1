import type { DocumentView, TreeDecorator, TreeRow } from "../../src/api";

export class RecordingDecorator implements TreeDecorator {
  readonly events: string[] = [];
  readonly rows: TreeRow[] = [];
  baseline?: DocumentView;
  current?: DocumentView;

  onBaseline(view: DocumentView): void {
    this.events.push("baseline");
    this.baseline = this.current = view;
  }

  onChange(view: DocumentView): void {
    this.events.push("change");
    this.current = view;
  }

  decorate(row: TreeRow): string {
    this.rows.push(row);
    return row.isCanvas ? "[canvas]" : row.isContainer ? "[container]" : "";
  }
}
