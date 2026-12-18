import type { RegistrationNames } from "./PluginContext";
import { sharedInstanceCheck } from "./sharedInstanceCheck";

/** 宿主可据此区分重复登记和普通激活失败，无需匹配异常文本。 */
export class DuplicateRegistrationError extends Error {
  static override readonly [Symbol.hasInstance] =
    sharedInstanceCheck(DuplicateRegistrationError, "DuplicateRegistrationError");

  constructor(readonly category: keyof RegistrationNames, readonly registrationName: string) {
    super(`duplicate registration: ${category}/${registrationName}`);
    this.name = "DuplicateRegistrationError";
  }
}
