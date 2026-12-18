import { TreeNode } from "./TreeNode";

export type RowSuffix = (id: string | null) => string;

interface TreeLine {
  readonly id: string | null;
  readonly prefix: string;
  readonly label: string;
  readonly detail: string;
}

export class TreeText {
  static render(root: TreeNode, suffix?: RowSuffix): string {
    const lines: TreeLine[] = [];
    this.collect(root, "", "", lines);
    return this.align(lines, suffix);
  }

  private static collect(
    node: TreeNode,
    linePrefix: string,
    childBase: string,
    lines: TreeLine[],
  ): void {
    lines.push({ id: node.id, prefix: linePrefix, label: node.label, detail: node.detail });
    node.children.forEach((child, index) => {
      const last = index === node.children.length - 1;
      const branch = last ? "└── " : "├── ";
      const nextBase = childBase + (last ? "    " : "│   ");
      this.collect(child, childBase + branch, nextBase, lines);
    });
  }

  // 列号只看 detail 非空的行：max(前缀长度 + 标签长度) + 2。
  private static align(lines: readonly TreeLine[], suffix?: RowSuffix): string {
    let width = 0;
    for (const line of lines) {
      if (line.detail !== "") {
        width = Math.max(width, line.prefix.length + line.label.length);
      }
    }
    const column = width + 2;
    return lines
      .map(line => {
        const heading = line.prefix + line.label;
        const body = line.detail === "" ? heading : heading.padEnd(column) + line.detail;
        return body + (suffix?.(line.id) ?? "");
      })
      .join("\n");
  }
}
