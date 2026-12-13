import { sharedInstanceCheck } from "../api/sharedInstanceCheck";

export class ModelError extends Error {
  static override readonly [Symbol.hasInstance] = sharedInstanceCheck(ModelError, "ModelError");

  constructor(message: string) {
    super(message);
    this.name = "ModelError";
  }
}
