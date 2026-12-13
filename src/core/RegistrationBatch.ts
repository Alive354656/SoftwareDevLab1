import { DuplicateRegistrationError } from "../api/DuplicateRegistrationError";
import type {
  AttributeHandler, PluginContext, Registration, RegistrationNames, ShapeProvider, TreeDecorator,
} from "../api";
import type { CommandEntry, Extensions } from "./ExtensionRegistry";

export class RegistrationBatch implements Registration {
  private readonly commands = new Map<string, CommandEntry>();
  private readonly shapes = new Map<string, ShapeProvider>();
  private readonly attributes = new Map<string, AttributeHandler>();
  private readonly decorators = new Map<string, TreeDecorator>();
  private state: "open" | "sealed" | "closed" = "open";
  private failure?: Error;
  readonly context: PluginContext;

  constructor(
    private readonly current: () => Extensions,
    private readonly publish: (entries: Extensions) => void,
  ) {
    // 权限留在批次对象上，插件只能持有这四个闭包。
    this.context = Object.freeze<PluginContext>({
      registerCommand: definition => {
        this.register<CommandEntry>("commands", this.commands, definition?.name, () => {
          const { name, syntax, description, needsDocument, create } = definition;
          if (typeof create !== "function" || typeof needsDocument !== "boolean" ||
              typeof syntax !== "string" || syntax.split(/\s/)[0] !== name ||
              typeof description !== "string" || /[\r\n]/.test(syntax + description)) {
            throw new Error(`invalid command: ${name}`);
          }
          return {
            mode: "query",
            definition: Object.freeze({ name, syntax, description, needsDocument, create: create.bind(definition) }),
          };
        });
      },
      registerShape: (name, provider) => this.register("shapes", this.shapes, name, () => {
        if (typeof provider.create !== "function" || typeof provider.fromElement !== "function" ||
            typeof provider.usage !== "string" || typeof provider.consumed?.has !== "function") {
          throw new Error(`invalid shape provider: ${name}`);
        }
        return provider;
      }),
      registerAttribute: (name, handler) => this.register("attributes", this.attributes, name, () => {
        if (typeof handler.handles !== "function" || typeof handler.apply !== "function") {
          throw new Error(`invalid attribute handler: ${name}`);
        }
        return handler;
      }),
      registerDecorator: (name, decorator) => this.register("decorators", this.decorators, name, () => {
        if (typeof decorator.decorate !== "function") {
          throw new Error(`invalid tree decorator: ${name}`);
        }
        return decorator;
      }),
    });
  }

  names(): RegistrationNames {
    this.assertActive();
    this.state = "sealed";
    return Object.freeze({
      commands: Object.freeze([...this.commands.keys()]),
      shapes: Object.freeze([...this.shapes.keys()]),
      attributes: Object.freeze([...this.attributes.keys()]),
      decorators: Object.freeze([...this.decorators.keys()]),
    });
  }

  commit(): void {
    const names = this.names();
    this.state = "closed";
    const old = this.current();
    // 另一个暂存批次可能先提交，发布前再查一次，避免覆盖它的注册。
    for (const category of Object.keys(names) as (keyof RegistrationNames)[]) {
      for (const name of names[category]) {
        if (old[category].has(name)) {
          throw new DuplicateRegistrationError(category, name);
        }
      }
    }
    this.publish({
      commands: new Map([...old.commands, ...this.commands]),
      shapes: new Map([...old.shapes, ...this.shapes]),
      attributes: new Map([...old.attributes, ...this.attributes]),
      decorators: new Map([...old.decorators, ...this.decorators]),
    });
  }

  discard(): void {
    this.state = "closed";
    this.commands.clear();
    this.shapes.clear();
    this.attributes.clear();
    this.decorators.clear();
  }

  private register<T>(category: keyof RegistrationNames, target: Map<string, T>, name: string, build: () => T): void {
    this.assertActive();
    if (this.state !== "open") {
      throw new Error("registration closed");
    }
    try {
      if (typeof name !== "string" || !name || /\s/.test(name)) {
        throw new Error(`invalid registration name: ${category}`);
      }
      if (target.has(name) || this.current()[category].has(name)) {
        throw new DuplicateRegistrationError(category, name);
      }
      target.set(name, build());
    } catch (error) {
      this.failure = error instanceof Error ? error : new Error(String(error));
      throw this.failure;
    }
  }

  private assertActive(): void {
    if (this.state === "closed") {
      throw new Error("registration closed");
    }
    if (this.failure) {
      throw this.failure;
    }
  }
}
