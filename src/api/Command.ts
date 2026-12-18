import type { DocumentView } from "./DocumentView";

export interface QueryContext {
  readonly cwd: string;
  readonly document: DocumentView | null;
}

/** 插件命令默认只读。内置编辑命令复用相同的校验、执行协议。 */
export interface Command<C = QueryContext, R = string> {
  assertUsage(): void;
  execute(context: C): R;
}

export interface CommandDefinition<T = Command> {
  readonly name: string;
  readonly syntax: string;
  readonly description: string;
  readonly needsDocument: boolean;
  create(args: readonly string[]): T;
}
