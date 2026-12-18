import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "node:test";
import { DirCommand } from "../../plugins/dir/DirCommand";
import type { DirectoryEntry, DirectoryReader } from "../../plugins/dir/DirectoryReader";
import { NodeDirectoryReader } from "../../plugins/dir/NodeDirectoryReader";

const query = { cwd: "/fixture/working directory", document: null };

it("dir sorts mixed entries by kind and name regardless of adapter order", () => {
  const entries: readonly DirectoryEntry[] = Object.freeze([
    { name: "z-file", isDirectory: false },
    { name: "plugins", isDirectory: true },
    { name: "..", isDirectory: true },
    { name: ".environment", isDirectory: false },
    { name: "a-file", isDirectory: false },
    { name: "docs", isDirectory: true },
    { name: ".", isDirectory: true },
    { name: "Assets", isDirectory: true },
    { name: ".config", isDirectory: true },
    { name: "line\nbreak\rcarriage", isDirectory: false },
    { name: "line\\nbreak\\rcarriage", isDirectory: false },
  ]);
  const expected = [
    "[DIR]  .config",
    "[DIR]  Assets",
    "[DIR]  docs",
    "[DIR]  plugins",
    "[FILE]  .environment",
    "[FILE]  a-file",
    "[FILE]  line\\nbreak\\rcarriage",
    "[FILE]  line\\\\nbreak\\\\rcarriage",
    "[FILE]  z-file",
  ].join("\n");

  const paths: string[] = [];
  for (const supplied of [entries, Object.freeze([...entries].reverse())]) {
    const reader: DirectoryReader = {
      read(directory) {
        paths.push(directory);
        return supplied;
      },
    };
    assert.equal(new DirCommand([], reader).execute(query), expected);
  }
  assert.deepEqual(paths, [query.cwd, query.cwd]);
});

it("dir reports an empty directory from an empty adapter result", () => {
  assert.equal(new DirCommand([], { read: () => [] }).execute(query), "(empty directory)");
});

it("dir makes control characters visible and distinct from literal escape sequences", () => {
  const names = ["ctrl\b\x1b\t", String.raw`ctrl\x08\x1b\x09`, "extended\x7f\x9b"];
  const command = new DirCommand([], {
    read: () => names.map(name => ({ name, isDirectory: false })),
  });

  assert.deepEqual(command.execute(query).split("\n"), [
    String.raw`[FILE]  ctrl\x08\x1b\x09`,
    String.raw`[FILE]  ctrl\\x08\\x1b\\x09`,
    String.raw`[FILE]  extended\x7f\x9b`,
  ]);
});

it("dir rejects extra arguments before consulting the adapter", () => {
  const command = new DirCommand(["extra"], {
    read: () => assert.fail("argument validation should not read the directory"),
  });
  assert.throws(() => command.assertUsage(), { name: "CommandError", message: "usage: dir" });
});

it("dir includes the requested directory in its adapter error", () => {
  const reader: DirectoryReader = {
    read() { throw new Error("injected failure"); },
  };
  assert.throws(() => new DirCommand([], reader).execute(query), {
    name: "CommandError",
    message: "cannot read directory: " + query.cwd,
  });
});

it("dir reads real direct entries, including hidden entries and links as files", t => {
  const cwd = mkdtempSync(path.join(tmpdir(), "plugin-dir-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const command = new DirCommand([], new NodeDirectoryReader());
  assert.equal(command.execute({ cwd, document: null }), "(empty directory)");

  mkdirSync(path.join(cwd, "docs"));
  mkdirSync(path.join(cwd, ".config"));
  writeFileSync(path.join(cwd, "docs", "nested.svg"), "");
  writeFileSync(path.join(cwd, ".environment"), "");
  writeFileSync(path.join(cwd, "demo.svg"), "");
  // Windows 普通用户可创建目录联接，Dirent 同样将其识别为链接。
  if (process.platform === "win32") {
    symlinkSync(path.join(cwd, "docs"), path.join(cwd, "docs-link"), "junction");
    symlinkSync(path.join(cwd, "missing"), path.join(cwd, "dangling-link"), "junction");
  } else {
    symlinkSync("docs", path.join(cwd, "docs-link"), "dir");
    symlinkSync("missing.svg", path.join(cwd, "dangling-link"), "file");
  }

  assert.equal(command.execute({ cwd, document: null }), [
    "[DIR]  .config",
    "[DIR]  docs",
    "[FILE]  .environment",
    "[FILE]  dangling-link",
    "[FILE]  demo.svg",
    "[FILE]  docs-link",
  ].join("\n"));
  const missing = path.join(cwd, "missing");
  assert.throws(
    () => command.execute({ cwd: missing, document: null }),
    { name: "CommandError", message: "cannot read directory: " + missing },
  );
});
