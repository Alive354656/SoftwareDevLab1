import type { AttributeHandler } from "./AttributeHandler";
import type { CommandDefinition } from "./Command";
import type { ShapeProvider } from "./ShapeProvider";
import type { TreeDecorator } from "./TreeDecorator";

export interface PluginContext {
  registerCommand(definition: CommandDefinition): void;
  registerShape(name: string, provider: ShapeProvider): void;
  registerDecorator(name: string, decorator: TreeDecorator): void;
  registerAttribute(name: string, handler: AttributeHandler): void;
}

export interface Plugin {
  activate(context: PluginContext, options?: unknown): void | Promise<void>;
}

export type RegistrationNames = Readonly<Record<
  "commands" | "shapes" | "attributes" | "decorators", readonly string[]
>>;

export interface Registration {
  readonly context: PluginContext;
  /** 首次读取后停止登记，保证清单校验和提交使用同一批条目。 */
  names(): RegistrationNames;
  commit(): void;
  discard(): void;
}
