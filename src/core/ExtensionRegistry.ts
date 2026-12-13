import { DuplicateRegistrationError } from "../api/DuplicateRegistrationError";
import type { AttributeHandler, CommandDefinition, Registration, ShapeProvider, TreeDecorator } from "../api";
import type { Command as EditorCommand } from "../command/Command";
import { RegistrationBatch } from "./RegistrationBatch";

export type CommandEntry =
  | { readonly mode: "query"; readonly definition: CommandDefinition }
  | { readonly mode: "editor"; readonly definition: CommandDefinition<EditorCommand> };

export interface Extensions {
  readonly commands: ReadonlyMap<string, CommandEntry>;
  readonly shapes: ReadonlyMap<string, ShapeProvider>;
  readonly attributes: ReadonlyMap<string, AttributeHandler>;
  readonly decorators: ReadonlyMap<string, TreeDecorator>;
}

export class ExtensionRegistry {
  private current: Extensions;
  private closed = false;

  constructor(defaults: readonly CommandDefinition<EditorCommand>[] = []) {
    const commands = new Map<string, CommandEntry>();
    for (const definition of defaults) {
      if (commands.has(definition.name)) {
        throw new DuplicateRegistrationError("commands", definition.name);
      }
      commands.set(definition.name, { mode: "editor", definition });
    }
    this.current = { commands, shapes: new Map(), attributes: new Map(), decorators: new Map() };
  }

  get entries(): Extensions {
    return this.current;
  }

  beginRegistration(): Registration {
    this.assertOpen();
    return new RegistrationBatch(
      () => {
        this.assertOpen();
        return this.current;
      },
      next => {
        this.assertOpen();
        this.current = next;
      },
    );
  }

  seal(): Extensions {
    this.assertOpen();
    this.closed = true;
    return this.current;
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new Error("registration closed");
    }
  }
}
