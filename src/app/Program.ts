import { Repl } from "../cli/Repl";
import { createDefaultRuntime } from "./DefaultRuntime";
import { PluginLoader } from "./PluginLoader";

export class Program {
  static async main(
    input: NodeJS.ReadableStream = process.stdin,
    output: NodeJS.WritableStream = process.stdout,
    args = process.argv.slice(2),
  ): Promise<void> {
    const runtime = createDefaultRuntime();
    const loader = new PluginLoader(runtime, line => output.write(line + "\n"));
    if (args[0] === "--config") {
      await loader.configure(args.length === 2 ? args[1] : "");
    } else {
      const { codePlugins } = await import("./codePlugins");
      const entries = args[0] === "--no-plugins" ? [] : codePlugins();
      await loader.load(entries, import.meta.url);
    }
    await new Repl(runtime.createSession(), input, output).run();
  }
}

void Program.main();
