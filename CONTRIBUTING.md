# 参与 Lab1 Phase 2

## 认领任务

1. 在 [Issues](https://github.com/Alive354656/SoftwareDevLab1/issues) 按组员编号找任务，在 Assignees 中选择自己。若暂时无法指派，可先留言认领。未分配给 CLI 插件组的工作按下表推进。
2. 先看任务的「现在可做」与「前置任务」。样例、测试替身和独立逻辑可以先准备。真正接入前，确认 `phase2` 已包含需要的接口及最小示例。
3. 在本人的功能分支上开发。下面以组员 3 的目录查询为例，其他任务换用自己的分支名。

```sh
git fetch origin --tags
git switch --no-track -c feat/plugin-dir origin/phase2
npm ci
```

| 组员 | 负责范围 | 评审与交接 |
|---|---|---|
| 1 | VS Code 文件标记与大纲 | 向 2 分享注册与回调观察，交付安装步骤和截图 |
| 2 | 内核、公共接口、事务、集成 | 内核 PR 优先请 5 评审，相关接口请 3、4 复核 |
| 3 | stats、dir、modified-star | 请 2 评审，与 4 约定树标签顺序 |
| 4 | box、fill、label、类型标签 | 请 2 评审，与 3 联调标签，与 5 验证读回和装配 |
| 5 | 双装配、回归、指标 | 请 2 评审，先提供回归输入和首版指标脚本 |
| 6 | dsh 插件 | 独立推进，交付需求、启动步骤和演示给 2 |

## 提交与评审

- 一次提交围绕一个能验证的变化，标题写清动作和范围，例如 `feat(dir): 按目录优先顺序列出工作目录`。保留阶段节点与接入提交。
- 在仓库根运行 `npm run typecheck` 和 `npm test`，核对新用例名称和总数。CLI 测试放在 `test/` 下，文件名以 `.test.ts` 结尾。如另设包或目录，同步配置类型检查和测试入口。VS Code 与 dsh 另附各自验证证据。
- 遵循 `phase2` 的 [AGENTS.md](https://github.com/Alive354656/SoftwareDevLab1/blob/phase2/AGENTS.md)，更新本人 `doc/phase2/成员/组员N.md`。设计变更先讨论 ADR。保留 `doc/实现计划.md` §9.3，帮助测试会读取原文。
- 用 `git push -u origin HEAD` 推送功能分支。创建 PR 时把 **base 选为 `phase2`**，正文写明关联的 Issue 编号、前置提交、实际结果和剩余风险。
- 按上表请求评审。解决讨论并等待 `CLI checks` 通过。如果目标分支有更新，先合并最新的 `origin/phase2` 到功能分支并重跑检查。使用 **Create a merge commit** 保留历史。合入后核对验收项，确认完成再关闭对应 Issue。

## 插件接入的提交边界

例如接入 `dir` 前，若命令分发尚不支持无文档查询，在 Issue 中给出最小反例，由 2 单独补充内核能力并先合入。插件通过公开接口工作。由 5 协调顶层装配和配置文件的改动顺序，2 复核范围。

从已有所需接口、尚无该插件包的提交出发，可分别保留两条演示分支的接入提交。两种方式都新增插件包，方式 A 只额外修改一个顶层装配文件，方式 B 只额外修改配置。测试、文档、依赖清单和锁文件的变化逐项说明。

提交 PR 时列出接入提交 C 及其父提交。用 `git diff --name-status C^ C` 核查范围，再用 `git ls-tree` 确认对照路径确实存在，排除新包后检查内核、加载器和既有插件。详见 [验收计划](https://github.com/Alive354656/SoftwareDevLab1/blob/phase2/doc/phase2/验收计划.md)。

过程节点用普通提交记录。保留 `final` 和 `submit`，由组员 2 统筹最终验收、`phase2` 合入 `main` 和 `p2` 标签。
