import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { helpFromPlan } from "./helpFromPlan";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

describe("cli", () => {
  it("matches final's raw output for canvas, ordering and nested group edits", () => {
    // 补齐 §6、§6.1 版本 A 和 help 之外的七条命令。回显取自 final。
    const steps = [
      ["init", "canvas 800x600 created"],
      ["canvas", "canvas 800x600"],
      ["canvas 640 480", "canvas resized to 640x480"],
      ["create g scene", "g#scene created"],
      ["create g marks in scene", "g#marks created in g#scene"],
      ["create ellipse e 6 8 2 4 in marks", "ellipse#e created in g#marks"],
      ["create rect r 1 2 3 4", "rect#r created"],
      ["addto marks r", "rect#r added to g#marks"],
      ["scale e 2", "ellipse#e scaled by 2"],
      ["front e", "ellipse#e brought to front"],
      ["back e", "ellipse#e sent to back"],
      ["show e", "ellipse#e  parent=g#marks\n  cx=12 cy=16 rx=4 ry=8"],
      ["ungroup marks", "g#marks ungrouped"],
      [
        "tree scene",
        "g#scene\n├── ellipse#e  cx=12 cy=16 rx=4 ry=8\n└── rect#r     x=1 y=2 w=3 h=4",
      ],
    ] as const;
    const result = spawnSync(process.execPath, ["--import", "tsx", "src/app/Program.ts", "--config", "test/fixtures/empty-plugins.json"], {
      cwd: root,
      input: steps.map(([command]) => command + "\n").join(""),
      timeout: 20000,
    });
    if (result.error) {
      throw result.error;
    }
    assert.equal(result.status, 0, result.stderr.toString());
    assert.equal(result.stderr.length, 0, result.stderr.toString());
    const expected =
      "svg-editor 0.1 — type 'help' for commands\n\nsvg> " +
      steps.map(([, reply]) => "\n" + reply + "\nsvg> ").join("");
    assert.deepEqual(result.stdout, Buffer.from(expected));
  });

  it("prints the banner and answers the shell script", { timeout: 20000 }, async () => {
    const child = spawn(process.execPath, ["--import", "tsx", "src/app/Program.ts", "--config", "test/fixtures/empty-plugins.json"], {
      cwd: root,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));
    child.stdin.write(
      ["help", "# comment", "", "move c1 30 0", "exit", 'create text t 10 20 "oops', ""].join(
        "\n",
      ),
    );
    child.stdin.end();
    const [code] = (await once(child, "close")) as [number | null];
    const stdout = Buffer.concat(stdoutChunks).toString("utf8");
    const stderr = Buffer.concat(stderrChunks).toString("utf8");

    assert.equal(code, 0, stderr);
    assert.match(stdout, /svg-editor 0\.1 — type 'help' for commands\n\n/);
    assert.match(stdout, /svg> \ninit \[w\] \[h\]/);
    assert.equal(stdout.includes("svg> svg>"), false);
    assert.ok(stdout.includes(helpFromPlan()), stdout);
    assert.ok(stdout.includes("error: no document. use 'init' or 'read' first"));
    assert.ok(stdout.includes("error: unknown command: exit"));
    assert.ok(stdout.includes("error: unclosed quote"));
    assert.equal(stdout.includes("# comment"), false);
    assert.equal(stderr.includes("error:"), false, stderr);
  });
});
