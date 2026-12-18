import type { Registration } from "../api";
import { ExtensionRegistry } from "../core/ExtensionRegistry";
import { registerDefaultShapes } from "./defaultShapes";
import { defaultCommands } from "./defaultCommands";
import { EditorSession } from "./EditorSession";

export class DefaultRuntime {
  private readonly registry = new ExtensionRegistry(defaultCommands);

  constructor() {
    const defaults = this.registry.beginRegistration();
    registerDefaultShapes(defaults.context);
    defaults.commit();
  }

  beginRegistration(): Registration {
    return this.registry.beginRegistration();
  }

  createSession(): EditorSession {
    return new EditorSession(this.registry.seal());
  }
}

export function createDefaultRuntime(): DefaultRuntime {
  return new DefaultRuntime();
}
