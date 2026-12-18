export interface DirectoryEntry {
  readonly name: string;
  readonly isDirectory: boolean;
}

export interface DirectoryReader {
  read(directory: string): readonly DirectoryEntry[];
}
