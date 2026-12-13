import { Repl } from "../cli/Repl";
import { createDefaultRuntime } from "./DefaultRuntime";

export class Program {
  static main(
    input: NodeJS.ReadableStream = process.stdin,
    output: NodeJS.WritableStream = process.stdout,
  ): void {
    const session = createDefaultRuntime().createSession();
    void new Repl(session, input, output).run();
  }
}

Program.main();
