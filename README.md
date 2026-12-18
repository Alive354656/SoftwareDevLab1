# SoftwareDevLab1 · SVG 编辑器

《高级软件开发技术》Lab1。[Phase 2 迭代报告](doc/README.md)包含 VS Code 文件标记与大纲、SVG 编辑器四个扩展点、插件装配和验收证据。CLI 保留原 19 条命令与六类图形，另提供 `stats`、`dir`、`box`、复合属性与两种树标签。

**复现入口**　[扩展安装与演示](vscode-extension/README.md) · [CLI 验收步骤](doc/phase2/验收计划.md) · [历史指标](docs/metrics/README.md) · [协作指南](CONTRIBUTING.md)

## CLI 任务认领

以下保留原分工与 Issue 记录。[验收记录](doc/phase2/验收计划.md#5-过程节点和指标)列出集成节点。

| 组员 | 可以先做 | 接入与联调 |
|---|---|---|
| 3 | [#4 目录适配器](https://github.com/Alive354656/SoftwareDevLab1/issues/4) 和 [#3 图形统计](https://github.com/Alive354656/SoftwareDevLab1/issues/3) 的替身测试可并行 | [#5 修改标记](https://github.com/Alive354656/SoftwareDevLab1/issues/5) 需要保存点和树行信息 |
| 4 | [#6 复合图形](https://github.com/Alive354656/SoftwareDevLab1/issues/6) 的正常及损坏 SVG 样例 | [#7 属性和类型标签](https://github.com/Alive354656/SoftwareDevLab1/issues/7) 可先用替身，接入时复用 #6 的结构 |
| 5 | 优先完成 [#8 回归基准与指标脚本](https://github.com/Alive354656/SoftwareDevLab1/issues/8)，并行准备 [#9 加载器](https://github.com/Alive354656/SoftwareDevLab1/issues/9) 的配置与故障用例 | [#10 联合验收](https://github.com/Alive354656/SoftwareDevLab1/issues/10) 按场景逐项接入 |

组员 2 在 `17b13c2` [交付内核](doc/phase2/内核交接.md)。六个插件包的[联合验收](doc/phase2/验收计划.md#3-会话回放的安排)同时检查命令、树行、撤销重做与保存结果。

## 运行编辑器

使用 Node.js 24 和 npm，在包含 `package.json` 的仓库根目录执行以下命令。

```sh
npm ci
npm run cli
```

上面的入口按代码表加载插件。`npm run cli -- --config plugins.config.json` 使用配置装配，`npm run cli -- --no-plugins` 只保留原有能力。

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
| [Phase 2 设计与验收](https://github.com/Alive354656/SoftwareDevLab1/blob/phase2/doc/README.md) | 架构、装配、验证结果和成员记录 |

## 分工与交付

组员 1 负责 VS Code，组员 2 负责 CLI 内核与集成，组员 3 负责查询命令和修改标记，组员 4 负责复合图形及属性，组员 5 负责装配、回归和指标，组员 6 负责 dsh。

[`final`](https://github.com/Alive354656/SoftwareDevLab1/tree/final) 固定 Phase 1 基线。日常 PR 合入 `phase2`，最终交付以 `main` 上的 `p2` 标签为准。
