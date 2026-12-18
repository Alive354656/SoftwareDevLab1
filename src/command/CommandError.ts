import { sharedInstanceCheck } from "../api/sharedInstanceCheck";

export class CommandError extends Error {
  static override readonly [Symbol.hasInstance] = sharedInstanceCheck(CommandError, "CommandError");

  constructor(message: string) {
    super(message);
    this.name = "CommandError";
  }
}
