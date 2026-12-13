# SoftwareDevLab1 · SVG 编辑器

《高级软件开发技术》Lab1。当前可运行的是 TypeScript 命令行编辑器，支持 19 条命令和六类 SVG 图形。Phase 2 将用插件扩展命令、图形、属性和树标签，并开展 VS Code 与 dsh 插件实践。

**参与开发**　从 [`phase2`](https://github.com/Alive354656/SoftwareDevLab1/tree/phase2) 拉出功能分支，先看 [协作指南](CONTRIBUTING.md) 和 [待认领任务](https://github.com/Alive354656/SoftwareDevLab1/issues?q=is%3Aissue%20is%3Aopen%20no%3Aassignee)。

## 运行编辑器

使用 Node.js 24 和 npm，在包含 `package.json` 的仓库根目录执行以下命令。

```sh
npm ci
npm run cli
```

看到 `svg>` 后依次输入以下命令，即可创建矩形、平移，再撤销这次平移。输入 `help` 查看完整命令，发送 EOF 退出。

```text
init 800 600
create rect r1 20 30 100 60 blue
move r1 10 0
undo
tree
```

## 检查与目录

| 入口 | 用途 |
|---|---|
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm test` | 运行 `test/` 下的 CLI 测试，包含各级子目录 |
| [src/](src/) | 会话、命令、图形模型、文件读写与终端输入 |
| [test/](test/) | 命令与会话测试、SVG 样例 |
| [doc/README.md](doc/README.md) | 当前分支的课程报告 |
| [Phase 2 设计与验收](https://github.com/Alive354656/SoftwareDevLab1/blob/phase2/doc/README.md) | 设计提案、验收计划和成员记录 |

## 分工与交付

组员 1 负责 VS Code，组员 2 负责 CLI 内核与集成，组员 3 负责查询命令和修改标记，组员 4 负责复合图形及属性，组员 5 负责装配、回归和指标，组员 6 负责 dsh。

[`final`](https://github.com/Alive354656/SoftwareDevLab1/tree/final) 固定 Phase 1 基线。日常 PR 合入 `phase2`，验收完成后再合入 `main` 并打 `p2` 标签。
