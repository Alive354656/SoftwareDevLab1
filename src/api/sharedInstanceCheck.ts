/**
 * tsx 可通过 import 和 require 两次求值同一公开类。仅对参与跨包判断的基类
 * 共用版本化的原型标记，具体子类仍按各自的原型链判断。
 */
export function sharedInstanceCheck(base: { readonly prototype: object }, name: string) {
  const marker = Symbol.for("svg-editor.api.v1." + name);
  Object.defineProperty(base.prototype, marker, { value: true });
  return function (this: typeof base, value: unknown): boolean {
    if (this !== base) return Function.prototype[Symbol.hasInstance].call(this, value);
    if (typeof value !== "object" || value === null) return false;
    const prototype: object | null = Object.getPrototypeOf(value);
    return prototype !== null && marker in prototype;
  };
}
