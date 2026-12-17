# Lab1 · 从 SVG 命令行编辑器到插件框架

**Phase 2 设计初稿 · 2026-12-13**　[项目仓库](https://github.com/Alive354656/SoftwareDevLab1) · [Phase 1 原报告](phase1/README.md) · [Phase 1 实现计划](实现计划.md)

本报告关注一个可验证的问题。给编辑器增加一类带标题的图形后，为什么创建、读回、属性修改、撤销和树形显示可以各自扩展？我们将用实际调用关系、接入提交差异和同一组会话的输出检验设计。当前可核实的是 Phase 1，以下 Phase 2 架构、模式选择和测试预期仍待实现验证。

| 阅读入口 | 内容 |
|---|---|
| [组员 2 工作清单](phase2/组员2任务清单.md) | 基线、内核重构顺序、分工和 PR 交接条件 |
| [架构决策记录](phase2/设计决策.md) | 属性事务、读回、修改标记、注册校验的方案与代价 |
| [验收计划](phase2/验收计划.md) | 测试边界、装配对比、差异审查、指标和过程提交 |
| [智能体协作报告](phase2/智能体协作.md) | 六位成员的模块分析、核查记录和共同经验 |

## 1. VS Code 怎样扩展同一个 SVG 文件的两种视图

**第一部分 A.3**　[扩展源码](../vscode-extension/src/) · [模块依赖图](../vscode-extension/docs/architecture.svg) · [调用时序图](../vscode-extension/docs/activation.svg) · [组员 1 协作记录](phase2/成员/组员1.md)

在 VS Code 1.105.1 的干净配置中，Markdown 大纲已经支持按层级展开和点击跳转。打开[示例 SVG](../vscode-extension/examples/demo/example.svg) 时，编辑器能识别 XML，大纲却没有符号。我们沿用宿主的界面和导航能力，分别提供文件标记和带源码位置的符号树。

### 1.1 宿主与扩展如何协作

VS Code 在启动完成或打开 XML 文档时可按[扩展清单](../vscode-extension/package.json#L14-L17)激活插件。[`activate(context)`](../vscode-extension/src/extension.ts#L5-L12) 登记两个提供器，并将注册句柄与文件装饰提供器交给 `context.subscriptions` 管理。注册后，宿主决定何时查询、怎样绘制和如何响应点击。这体现了控制反转。

| 功能与注册入口 | 宿主回调与插件返回值 |
| --- | --- |
| 文件标记 · `window.registerFileDecorationProvider` | Explorer 显示文件行时，宿主调用 [`provideFileDecoration(uri)`](../vscode-extension/src/SvgDecorationProvider.ts#L13-L28)。插件筛选文件名，用 `workspace.fs.stat` 排除目录，符合条件时返回带 `[]` 的 `FileDecoration`，其余返回 `undefined`。 |
| 原生大纲 · `languages.registerDocumentSymbolProvider` | 宿主调用 [`provideDocumentSymbols(document)`](../vscode-extension/src/SvgOutlineProvider.ts#L8-L38)。插件从 `document.getText()` 读取当前编辑内容，返回嵌套的 `DocumentSymbol`。`range` 覆盖整个元素，点击时按 `selectionRange` 定位到开始标签名。 |

### 1.2 文件装饰与 Decorator、Adapter 的关系

**Decorator**　经典装饰器与被包装组件实现同一接口，持有原组件并转发操作。这里 `SvgDecorationProvider` 实现的是 `FileDecorationProvider`，拿到的是 URI。Explorer 持有文件行并将标记附在行上。插件持有的[文件监听器和事件发送器](../vscode-extension/src/SvgDecorationProvider.ts#L3-L11)只在创建、删除匹配项时通知宿主重新查询，不参与绘制。

**Adapter**　经典对象适配器实现调用方需要的接口，将请求转交给接口不同的已有对象。文件提供器把文件名和 `FileStat.type` 转换为宿主需要的装饰结果，承担适配职责，也自行决定标记规则。`FileDecoration` 只是返回数据。大纲提供器更接近经典对象适配器，它持有[解析器](../vscode-extension/src/SvgOutlineParser.ts)，将元素树的 UTF-16 偏移换算为宿主需要的行列范围。

### 1.3 Phase 1 的解析、模型与遍历能复用到哪里

我们直接复用小组 `final`（`46fe81a`）的 [minimal.svg](../vscode-extension/test/fixtures/minimal.svg) 和 [other.svg](../vscode-extension/test/fixtures/other.svg)。后者第 3 行的矩形没有 id，CLI 为寻址补名 `rect1`，大纲显示原文中的 `rect`，依靠第 3 行第 4 列的标签名定位。

| 环节 | Phase 1 的能力与限制 | 扩展的选择 |
| --- | --- | --- |
| 解析 | [`SvgReader.read`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/io/SvgReader.ts#L40-L53) 可接收字符串，但导入时会确定画布并补足 id。 | 从编辑缓冲区读取 XML 事件，保留原名和偏移。输入残缺时返回空大纲，下次请求重新解析。 |
| 模型 | [`ElementData`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/ElementData.ts#L6-L13) 和 [`TreeNode`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/TreeNode.ts) 都有有序子节点，缺少完整源码范围。 | [`OutlineElement`](../vscode-extension/src/SvgOutlineParser.ts#L3-L9) 沿用有序树，增加起止偏移，只保存展示与导航所需的信息。 |
| 遍历 | [`TreeText.collect`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/TreeText.ts#L9-L29) 先访问父节点，再按顺序递归访问子节点，最终排成文本。 | 保留先序和兄弟顺序，用显式栈直接构造符号树，避免深层分组耗尽插件调用栈。 |

### 1.4 启动与一分钟演示

使用桌面版 VS Code 1.90 或更高版本、Node.js 22 或 24 和 npm。从小组仓库根目录执行以下命令。

```sh
cd vscode-extension
npm ci
npm run compile
```

用 VS Code 打开 **`vscode-extension/` 文件夹本身**，按 **F5** 选择“运行 SVG 扩展”。[调试配置](../vscode-extension/.vscode/launch.json)会在新窗口载入 `examples/demo`。关闭自动保存，按下表核对实机效果。行列均从 1 开始。

| A.1 · Explorer 文件标记 | A.2 · Outline 层级与跳转 |
| --- | --- |
| [![只有 example.svg 带方括号标记](../vscode-extension/docs/images/svg-badge.png)](../vscode-extension/docs/images/svg-badge.png) | [![点击 rect#start 后定位到第 3 行第 6 列](../vscode-extension/docs/images/svg-outline.png)](../vscode-extension/docs/images/svg-outline.png) |
| `example.svg` 旁显示 `[]`，`notes.txt` 和目录 `folder.svg` 没有标记，文件名和内容保持不变。 | 打开 `example.svg`，展开 `svg → g#flow`，点击 `rect#start` 跳到第 3 行第 6 列。`g#labels` 下的无 id 元素显示为 `text`。 |

**未保存编辑与异常恢复**　将第 3 行的 `id="start"` 改为 `id="draft"`，大纲[更新为 `rect#draft`](../vscode-extension/docs/images/svg-outline-draft.png)。删去第 8 行 `</svg>` 的 `>`，[大纲清空](../vscode-extension/docs/images/svg-outline-incomplete.png)，编辑器仍可操作。撤销删除后，[`rect#draft` 和 `text` 恢复](../vscode-extension/docs/images/svg-outline-recovered.png)，说明大纲使用当前缓冲区。

**验证范围**　在扩展目录运行 `npm test` 和 `npm run test:host`，分别通过 6 项纯测试和 7 组宿主检查。[文件标记测试](../vscode-extension/test/host/index.ts#L53-L108)直接查询提供器，注册是否生效另用[临时副本对照](../vscode-extension/README.md#L168-L177)验证。为过滤 macOS 元数据，插件跳过以 `._` 开头的文件名，合法的 [`._logo.svg`](../vscode-extension/docs/images/svg-badge-appledouble.jpg) 也会失去标记。

## 2. SVG 编辑器的模块与依赖

### 2.1 Phase 1 的实际结构

Phase 1 将 19 条命令的执行、六种图形的操作、文件读写和终端输入分开。图中箭头表示源码依赖，省略模块内部调用。基线为 `final`（`46fe81a`）。

```plantuml
@startuml
left to right direction
skinparam componentStyle rectangle
[app] as App
[cli] as CLI
[command] as Cmd
[io] as IO
[model] as Model
App --> CLI
App --> Cmd
App --> Model
Cmd --> IO
Cmd --> Model
IO --> Model
@enduml
```

`Program.main` 将 `EditorSession` 传给 `Repl`。运行时 REPL 会调用会话，但它依赖的是 CLI 自己声明的 `LineSource`。因此图中没有 `cli → app`。这一区别也适用于插件，内核可以调用插件对象，同时只在源码中依赖自己定义的接口。

| 变化场景 | Phase 1 的实际调用位置 | 扩展时遇到的限制 |
|---|---|---|
| 新命令 | `CommandRegistry.create` 查静态表，`HelpCommand.execute` 读取 `HelpText.body` | 注册与帮助各维护一份信息，可能遗漏其中一处 |
| 新图形 | `CreateCommand.execute` 和 `SvgReader.loadShape` 各自使用 `ShapeFactory` | 只改创建路径会导致保存后读不回同一类型 |
| 新属性语义 | `SetCommand.execute` 调用 `Shape.setAttribute`，随后查询目标自身的 `assignmentText` | 修改子文本时，容器自身可能没有可回显的字段 |
| 新树标签 | `Document.renderTree` 经 `TreeNode` 交给 `TreeText.align` | 当前行只有标签、详情和子节点，靠解析显示字符串来识别逻辑类型很脆弱 |

### 2.2 Phase 2 的目标结构

拟将“选择实现”集中在宿主，将“如何使用能力”留在内核。图中是拟定职责，落地后按实际目录和 import 复核。虚线所示的接口实现关系在此合并为对公开 API 的依赖。

```plantuml
@startuml
left to right direction
skinparam componentStyle rectangle
package "宿主" {
  [启动与代码装配] as Boot
  [配置解析与模块加载] as Loader
  [统一激活与清单校验] as Activate
}
package "内核" {
  [会话、注册表与历史] as Kernel
  [公开领域抽象与四个扩展点] as API
}
[内置命令与六类图形] as Builtin
[可选插件] as Plugins
Boot --> Kernel
Boot --> Builtin
Boot --> Plugins : 方式 A
Boot --> Loader : 方式 B
Boot --> Activate
Loader --> Activate
Activate --> API
Kernel --> API
Builtin ..> API
Plugins ..> API
@enduml
```

| 模块 | 拟承担的职责 | 依赖边界 |
|---|---|---|
| 内核公开接口 | 图形与文档视图、受控编辑、四个扩展点、注册上下文 | 不导入宿主和具体实现 |
| 内核运行逻辑 | 会话、分发、注册状态、文档一致性、事务、历史与树渲染 | 通过接口调用已登记对象，不枚举插件名 |
| 内置实现 | 提供原有命令和图形的默认装配能力 | 通过公开接口接入，保留原命令文案与行为 |
| 可选插件 | 统计、目录查询、复合图形、属性语义、行尾标签 | 只使用公开领域抽象和扩展点，独立测试 |
| 宿主 | 选择入口、解析配置、创建实例、校验清单、提交或放弃注册 | 代码装配可直接引用实现，通用加载器不硬编码插件 |

### 2.3 扩展点清单

表中位置均为 **Phase 1 的改造入口**，供评审时定位。Phase 2 完成后需替换为真实调用文件与函数、实现类、准确报错和对应测试。下列错误策略是提案，课程指定的原文优先。

| 扩展点与职责 | 当前定位 | 拟接入实现 | 禁用可选实现时 | 契约被违反时 |
|---|---|---|---|---|
| `Command` 提供命令、帮助和参数规则 | `src/app/EditorSession.ts` 的 `executeLine`，`src/command/HelpCommand.ts` 的 `execute` | 19 条原有命令、独立的 `stats` 与 `dir` | 保留内置帮助，未注册命令报 `error: unknown command: <name>` | 重名拒绝当前插件，参数错误按命令用法报错 |
| `ShapeProvider` 创建和读回图形 | `src/command/CreateCommand.ts` 的 `execute`，`src/io/SvgReader.ts` 的 `loadShape` | rect、circle、ellipse、line、text、g 和可选 box | 六类照常工作，未知类型创建报错，未识别的复合分组按 g 读回 | 重复 id 拒绝，已识别但结构损坏的复合图形拟拒绝整次读入 |
| `AttributeHandler` 定义具体属性的修改 | `src/command/SetCommand.ts` 的 `execute` | box 的 fill、label | 未命中沿用白名单，未知属性报 `error: unknown attribute: <attr>` | 多重命中拟拒绝，执行异常整体恢复并报告错误 |
| `TreeDecorator` 为树行附加标签 | `src/model/Document.ts` 的 `renderTree`，`src/model/TreeText.ts` 的 `align` | modified-star、(box) | 原树文本逐字节不变 | 重名拒绝，非法返回值拟报出装饰器名并终止本次显示，不改变文档 |

### 2.4 设计模式是否真正解决问题

**Command 与快照。** 假设 `set n1 label "开始"` 改变内部文字，紧接着另一个校验失败。仅让命令不入栈，已写入的文字仍可能留在文档里。拟把修改和结果校验包在同一事务中，成功才记一笔历史，失败恢复原值。用带有旧 redo 的反例检验是否真的回滚。快照的代价随涉及的子树增大。

**Composite 与封装。** `box` 既能像普通容器一样移动，又必须保留必要部件。若命令逐个判断类型，新增复合图形就需要重复修改各命令。拟在容器的公开操作中表达结构限制，统一覆盖删除、移出、重新编组和解散。实际效果由 [组员 4](phase2/成员/组员4.md) 的嵌套、错误读入和结构保护用例验证。

**Adapter 与目录访问。** `dir` 是客户端，目录读取接口是目标接口，Node 文件系统是被适配者，适配器负责转换目录项和失败信息。命令处理排序与输出。通过同一个接口替换为内存数据可测排序和异常，但仍需真实临时目录确认当前路径、隐藏项和符号链接行为。实际类名、策略与结果见 [组员 3](phase2/成员/组员3.md)。

**装饰与开闭原则。** 标签按顺序为已对齐的树行附加信息。若实现为提供标签的对象序列，它与逐层包裹同接口对象的经典 Decorator 有结构差异。评价扩展性要看第二个标签接入时渲染器和既有插件的差异，也要测禁用标签后每个空格是否保留。

### 2.5 两种装配与注册失败

方式 A 由顶层装配代码显式选择插件实例。方式 B 由 `--config plugins.config.json` 指定配置文件。示意配置中的路径仅用于说明格式，尚无可运行插件。

```json
{
  "plugins": [
    { "module": "./plugins/tree-star" },
    { "module": "@svgframe/plugin-shape-box", "enabled": false }
  ]
}
```

`plugins` 按数组顺序处理。相对路径以配置文件目录为准，包名交给运行环境解析。`enabled: false` 完全跳过，`options` 拟作为激活参数传递。插件包通过 `package.json` 的 `contributes` 声明 `shapes`、`commands`、`decorators`、`attributes` 四类名称列表，缺省为空。

两种方式共用暂存、清单对比和提交逻辑，失败只撤销当前插件的注册。与编辑失败恢复文档的事务分开。加载器错误处理和两种方式的一致性由 [组员 5](phase2/成员/组员5.md) 验证。

### 2.6 决策与效果的核验

[四项 ADR 提案](phase2/设计决策.md) 分别讨论属性事务、复合图形降级、修改标记与祖先传播、注册校验时机。最终评价将结合三个互补证据。

1. 原会话对照 `final`，排除重构改变外部行为。
2. 用插件接入提交相对其父提交的差异检查修改范围，并复核依赖方向。
3. 从 Git 历史生成 `docs/metrics/`，比较内核、装配处、插件的代码规模与圈复杂度，说明复杂度实际由谁承担。当前尚无 Phase 2 测量结果。

## 3. dsh 插件的需求与演示

选题尚未确定。[组员 6 的报告](phase2/成员/组员6.md) 将记录目标用户、当前操作的困难、可观察的成功条件、调研取舍和扩展方式。演示在相同输入下对照启用前后的操作与结果，并保留一次异常恢复的证据。此部分独立于 SVG 编辑器的指标。

## 4. 与智能体协作的经验

整理资料时，智能体检查了源码对文档的引用，确认 `test/session.test.ts` 会直接读取 `doc/实现计划.md` 第 9.3 节。因而保留原文件，单独归档旧报告。这个检查也影响回归设计。若帮助文本和期望输出都从同一个新注册表生成，漏注册命令可能同时从两边消失。

搭建 CI 时，组员 2 的智能体在临时副本新增一个子目录测试，原命令成功退出却漏掉了全部 64 项旧测试。修正路径模式后，新旧用例共 65 项一起通过。实际提交未包含临时测试，[远端检查](https://github.com/Alive354656/SoftwareDevLab1/actions/runs/49061009287) 通过了原有 64 项。插件测试分目录后，评审要核查实际执行的用例。

[共享协作报告](phase2/智能体协作.md) 汇集六名成员的案例。后续按建议依据、核查方式、取舍和实际影响提炼代表性记录，注明谁执行了验证以及证据在哪里。Phase 1 已有修订保留在历史报告中。
