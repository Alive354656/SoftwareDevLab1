# SoftwareDevLab1 · SVG 编辑器

《高级软件开发技术》Lab1。当前可运行的是 TypeScript 命令行编辑器，支持 19 条命令和六类 SVG 图形。Phase 2 将用插件扩展命令、图形、属性和树标签，并开展 VS Code 与 dsh 插件实践。

**参与开发**　从 [`phase2`](https://github.com/Alive354656/SoftwareDevLab1/tree/phase2) 拉出功能分支，先看 [协作指南](CONTRIBUTING.md) 和 [待认领任务](https://github.com/Alive354656/SoftwareDevLab1/issues?q=is%3Aissue%20is%3Aopen%20no%3Aassignee)。

## CLI 任务认领

打开对应 Issue，在 **Assignees** 中选择自己。先按「现在可做」准备独立用例，再按「前置任务与交接」核对接口提交。分支名见各 Issue。

| 组员 | 可以先做 | 接入与联调 |
|---|---|---|
| 3 | [#4 目录适配器](https://github.com/Alive354656/SoftwareDevLab1/issues/4) 和 [#3 图形统计](https://github.com/Alive354656/SoftwareDevLab1/issues/3) 的替身测试可并行 | [#5 修改标记](https://github.com/Alive354656/SoftwareDevLab1/issues/5) 需要保存点和树行信息 |
| 4 | [#6 复合图形](https://github.com/Alive354656/SoftwareDevLab1/issues/6) 的正常及损坏 SVG 样例 | [#7 属性和类型标签](https://github.com/Alive354656/SoftwareDevLab1/issues/7) 可先用替身，接入时复用 #6 的结构 |
| 5 | 优先完成 [#8 回归基准与指标脚本](https://github.com/Alive354656/SoftwareDevLab1/issues/8)，并行准备 [#9 加载器](https://github.com/Alive354656/SoftwareDevLab1/issues/9) 的配置与故障用例 | [#10 联合验收](https://github.com/Alive354656/SoftwareDevLab1/issues/10) 按场景逐项接入 |

组员 2 按[内核清单](doc/phase2/组员2任务清单.md)交付公共接口和最小示例。若缺少能力，请在对应 Issue 留下能复现问题的命令。组员 1 的 VS Code 与组员 6 的 dsh 可独立推进。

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
