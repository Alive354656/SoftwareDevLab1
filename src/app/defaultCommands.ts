import type { CommandDefinition } from "../api";
import { AddToCommand } from "../command/AddToCommand";
import { BackCommand } from "../command/BackCommand";
import { CanvasCommand } from "../command/CanvasCommand";
import type { Command } from "../command/Command";
import { CreateCommand } from "../command/CreateCommand";
import { DeleteCommand } from "../command/DeleteCommand";
import { FrontCommand } from "../command/FrontCommand";
import { GroupCommand } from "../command/GroupCommand";
import { HelpCommand } from "../command/HelpCommand";
import { InitCommand } from "../command/InitCommand";
import { MoveCommand } from "../command/MoveCommand";
import { ReadCommand } from "../command/ReadCommand";
import { RedoCommand } from "../command/RedoCommand";
import { SaveCommand } from "../command/SaveCommand";
import { ScaleCommand } from "../command/ScaleCommand";
import { SetCommand } from "../command/SetCommand";
import { ShowCommand } from "../command/ShowCommand";
import { TreeCommand } from "../command/TreeCommand";
import { UndoCommand } from "../command/UndoCommand";
import { UngroupCommand } from "../command/UngroupCommand";

type CommandConstructor = new (args: readonly string[]) => Command;

function builtin(
  Type: CommandConstructor,
  syntax: string,
  description: string,
  needsDocument = true,
): CommandDefinition<Command> {
  const name = syntax.split(" ")[0];
  return { name, syntax, description, needsDocument, create: args => new Type(args) };
}

export const defaultCommands: readonly CommandDefinition<Command>[] = [
  builtin(InitCommand, "init [w] [h]", "create a canvas (default 800x600)", false),
  builtin(ReadCommand, "read <file.svg>", "load an SVG file", false),
  builtin(SaveCommand, "save [file.svg]", "save the document"),
  builtin(CanvasCommand, "canvas [w] [h]", "show or resize the canvas"),
  builtin(CreateCommand, "create <type> <id> [params...] [in <id>]", "create a shape"),
  builtin(DeleteCommand, "delete <id>", "delete a shape"),
  builtin(MoveCommand, "move <id> <dx> <dy>", "move by a delta"),
  builtin(ScaleCommand, "scale <id> <factor>", "scale geometry by a positive factor"),
  builtin(SetCommand, "set <id> <attr> <value>", "set an attribute"),
  builtin(GroupCommand, "group <newGid> <id1> <id2>...", "group existing shapes"),
  builtin(UngroupCommand, "ungroup <gid>", "dissolve a nested group"),
  builtin(AddToCommand, "addto <gid> <id>", "move a shape into a group"),
  builtin(FrontCommand, "front <id>", "bring to front within the parent"),
  builtin(BackCommand, "back <id>", "send to back within the parent"),
  builtin(TreeCommand, "tree [id]", "print the structure tree"),
  builtin(ShowCommand, "show <id>", "print one shape"),
  builtin(HelpCommand, "help", "show this help", false),
  builtin(UndoCommand, "undo", "undo the last edit"),
  builtin(RedoCommand, "redo", "redo the last undone edit"),
];
