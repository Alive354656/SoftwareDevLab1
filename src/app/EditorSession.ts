import path from "node:path";
import { TreeDecorations, type DocumentEvent } from "../core/TreeDecorations";
import { AttributeDispatcher } from "../core/AttributeDispatcher";
import { ShapeFactory } from "../model/ShapeFactory";
import type { CommandDefinition } from "../api";
import type { Extensions } from "../core/ExtensionRegistry";
import { DocumentSnapshot } from "../core/DocumentSnapshot";
import { CommandLineParser } from "../cli/CommandLineParser";
import { LineSyntaxError } from "../cli/LineSyntaxError";
import { CommandError } from "../command/CommandError";
import { CommandHistory } from "../command/CommandHistory";
import { CommandRegistry } from "../command/CommandRegistry";
import type { EditorContext } from "../command/EditorContext";
import { Document } from "../model/Document";
import { ModelError } from "../model/ModelError";

export class EditorSession implements EditorContext {
  private documentValue: Document | null = null;
  filePath: string | null = null;

  private readonly parser = new CommandLineParser();
  private readonly registry: CommandRegistry;
  private readonly history = new CommandHistory();

  readonly tree: TreeDecorations;
  readonly attributes: AttributeDispatcher;
  readonly shapes: ShapeFactory;

  constructor(extensions: Extensions) {
    this.tree = new TreeDecorations(extensions.decorators);
    this.attributes = new AttributeDispatcher(extensions.attributes);
    this.shapes = new ShapeFactory(extensions.shapes);
    this.registry = new CommandRegistry(extensions.commands);
  }

  get help(): string {
    return this.registry.help;
  }

  get document(): Document | null {
    return this.documentValue;
  }

  get undoDepth(): number {
    return this.history.undoDepth;
  }

  get redoDepth(): number {
    return this.history.redoDepth;
  }

  get historyLocked(): boolean {
    return this.history.locked;
  }

  executeLine(line: string): string[] {
    try {
      const parsed = this.parser.parse(line);
      if (parsed === null) {
        return [];
      }
      const entry = this.registry.resolve(parsed.name);
      if (entry.definition.needsDocument && this.documentValue === null) {
        throw new CommandError("no document. use 'init' or 'read' first");
      }
      if (entry.mode === "query") {
        return [this.query(entry.definition, parsed.args)];
      }
      const command = entry.definition.create(parsed.args);
      command.assertUsage();
      if (command.meta === "undo") {
        return [this.history.undo(), ...this.notify("change")];
      }
      if (command.meta === "redo") {
        return [this.history.redo(this), ...this.notify("change")];
      }
      const result = command.execute(this);
      this.history.apply(result.effect, command);
      const event = result.effect === "record" ? "change" : result.event;
      return [...result.warnings, result.message, ...this.notify(event)];
    } catch (error) {
      if (
        error instanceof CommandError ||
        error instanceof ModelError ||
        error instanceof LineSyntaxError
      ) {
        return [`error: ${error.message}`];
      }
      throw error;
    }
  }

  private notify(event?: DocumentEvent): string[] {
    return event && this.document ? this.tree.notify(this.document, event) : [];
  }

  private query(definition: CommandDefinition, args: readonly string[]): string {
    try {
      const query = definition.create(args);
      query.assertUsage();
      const result = query.execute(Object.freeze({
        cwd: process.cwd(),
        document: this.document && new DocumentSnapshot(this.document),
      }));
      if (typeof result !== "string") {
        throw new Error("expected text");
      }
      return result;
    } catch (error) {
      if (error instanceof CommandError) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      throw new CommandError(`command failed: ${definition.name} (${reason})`);
    }
  }

  replaceDocument(document: Document, filePath: string | null): void {
    this.documentValue = document;
    this.filePath = filePath;
  }

  setFilePath(filePath: string | null): void {
    this.filePath = filePath;
  }

  resolvePath(input: string): string {
    return path.resolve(process.cwd(), input);
  }
}
