import { readdirSync } from "node:fs";
import type { DirectoryEntry, DirectoryReader } from "./DirectoryReader";

export class NodeDirectoryReader implements DirectoryReader {
  read(directory: string): readonly DirectoryEntry[] {
    return readdirSync(directory, { withFileTypes: true }).map(entry => ({
      name: entry.name,
      isDirectory: entry.isDirectory(),
    }));
  }
}
