# Lab1 · 从 SVG 命令行编辑器到插件框架

**Phase 2 迭代报告 · 2026-12-18**　[项目仓库](https://github.com/Alive354656/SoftwareDevLab1) · [Phase 1 原报告](phase1/README.md) · [Phase 1 实现计划](实现计划.md)

执行 `set n1 label "开始"` 后，CLI 只改 `box` 的文字。再执行 `undo`，一次就能恢复标题和保存点标记。这个例子把三项责任分开了。属性插件选择部件，内核维护事务和历史，树标签根据已提交的内容计算后缀。下文用真实调用位置、插件接入差异和会话回放检验这种分工。

| 阅读入口 | 内容 |
|---|---|
| [组员 2 工作清单](phase2/组员2任务清单.md) | 基线、内核重构顺序、分工和 PR 交接条件 |
| [架构决策记录](phase2/设计决策.md) | 属性事务、读回、修改标记、注册校验的方案与代价 |
| [验收计划](phase2/验收计划.md) | 测试边界、装配对比、差异审查、指标和过程提交 |
| [智能体协作报告](phase2/智能体协作.md) | 成员的模块分析、核查记录和共同经验 |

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
[app · Program / EditorSession] as App
[cli] as CLI
[command · CommandRegistry / 具体命令] as Cmd
[io] as IO
[model · ShapeFactory / 具体图形] as Model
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

### 2.2 Phase 2 的依赖方向

用户输入 `create box n1 120 100 160 60 "开始"` 时，[CreateCommand.execute](../src/command/CreateCommand.ts) 按名称查询当前会话的图形表。读取同一份 SVG 时，[SvgReader.loadShape](../src/io/SvgReader.ts) 也经由该表选择提供者。原来共享的工厂直接引用六类图形，现在只有[默认装配](../src/app/defaultShapes.ts)列出这六类。新增 `box` 所需的类型、模板与校验留在插件里。

实线表示源码引用（含类型），虚线表示运行时加载。按职责分组，省略组内依赖。`src/app/EditorSession.ts` 属于内核，同目录其余文件负责装配。`src/command/` 和 `src/model/` 都包含内置实现与通用逻辑。

```plantuml
@startuml
left to right direction
skinparam componentStyle rectangle
package "宿主 · src/app" {
  [Program] as Boot
  [codePlugins] as A
  [PluginLoader] as Loader
  [DefaultRuntime / defaultCommands / defaultShapes] as Defaults
}
package "内核" {
  [EditorSession / cli / core / command / io / model] as Kernel
  [公开接口与领域类型 · src/api] as API
}
[19 个内置命令与六类图形] as Builtin
[可选插件 · plugins] as Plugins
Boot --> A
Boot --> Loader
Boot --> Defaults
Boot --> Kernel
A --> Loader : PluginEntry
A --> Plugins : 编译期入口类型
A --> API : Plugin
Defaults --> Builtin
Defaults --> Kernel
Defaults --> API
Loader --> Defaults : 注册批次
Loader --> API
Loader ..> Plugins : 按包入口加载
Kernel --> API
API --> Kernel : 导出领域基类
Builtin --> Kernel
Builtin --> API
Plugins --> API
@enduml
```

[Program.main](../src/app/Program.ts) 选择代码表或配置文件，[DefaultRuntime](../src/app/DefaultRuntime.ts) 先建立内置能力，所有可选插件处理完毕才封闭注册表并创建会话。`src/api/index.ts` 重新导出 `Shape`、`ContainerShape` 等领域基类，插件只使用这个公开入口。内核通过接口回调插件，不需要导入插件类。内置编辑命令仍可使用内部编辑上下文，公开命令扩展目前仅支持查询。

### 2.3 扩展点清单

[PluginContext](../src/api/PluginContext.ts) 提供四种登记方法。[RegistrationBatch](../src/core/RegistrationBatch.ts) 检查名称、方法和元数据，拒绝同类重名。下表区分成功登记后的调用错误与 §2.5 的装入错误。

| 接口与职责 | 调用文件与函数 | 已登记实现 | 禁用可选实现后 | 违反契约时的回显 |
|---|---|---|---|---|
| [Command](../src/api/Command.ts) · 参数校验、执行与帮助 | [EditorSession.executeLine / query](../src/app/EditorSession.ts) 经 [CommandRegistry.resolve](../src/command/CommandRegistry.ts) 找到定义，调用 `create`、`assertUsage` 和 `execute`。[HelpCommand.execute](../src/command/HelpCommand.ts) 读取同一表的 `help` | [19 个内置命令](../src/app/defaultCommands.ts)、[StatsCommand](../plugins/stats/StatsCommand.ts)、[DirCommand](../plugins/dir/DirCommand.ts) | 帮助移除对应行，执行返回 `error: unknown command: <name>` | 参数错误如 `error: usage: stats`。查询未返回字符串则 `error: command failed: <name> (expected text)` |
| [ShapeProvider](../src/api/ShapeProvider.ts) · 创建、读回和部件约束 | [ShapeFactory.create / createFromElement](../src/model/ShapeFactory.ts) 分别调用 `create` 和 `fromElement`。[SvgReader.loadShape](../src/io/SvgReader.ts) 在子节点齐备后调用 `validateChildren` | [Rect、Circle、Ellipse、Line、Text、Group](../src/app/defaultShapes.ts) 与 [Box](../plugins/box/Box.ts) 的静态方法 | `error: unknown shape type: box (is the plugin loaded?)`。已有文件按普通 `g` 读取，再保存会丢失类型标记 | 身份不符报 `error: shape provider failed: <type> (inconsistent shape identity)`。缺标题如 `error: invalid box#n1: expected text#n1-label`，拒绝全文件 |
| [AttributeHandler](../src/api/AttributeHandler.ts) · 匹配属性并修改目标子树 | [SetCommand.change](../src/command/SetCommand.ts) 调用 [AttributeDispatcher.apply](../src/core/AttributeDispatcher.ts)，收集 `handles` 命中后执行一次 `apply` | [BoxAttributes](../plugins/box-attributes/BoxAttributes.ts) 登记为 `box-attributes`，处理 `fill`、`label` | 零命中沿用原白名单，未知属性报 `error: unknown attribute: <attr>` | 多重命中报 `error: conflicting attribute handlers: <names>`。执行失败回滚并报 `error: attribute handler failed: <name> (<reason>)` |
| [TreeDecorator](../src/api/TreeDecorator.ts) · 每行后缀与保存点通知 | [TreeCommand.execute](../src/command/TreeCommand.ts) 调用 [TreeDecorations.render / suffix](../src/core/TreeDecorations.ts)，[TreeText.align](../src/model/TreeText.ts) 对齐后回调。`EditorSession.notify` 经 `TreeDecorations.notify` 发布基准或变化 | [BoxTagPlugin](../plugins/box-tag/BoxTagPlugin.ts) 登记 `box-tag`，返回 `(box)`。[ModifiedStarDecorator](../plugins/modified-star/ModifiedStarDecorator.ts) 登记 `modified-star`，返回 `*` | 可逐个关闭。全部关闭直接运行 `Document.renderTree`，保留原空格与换行 | 换行或首尾空白报 `error: tree decorator failed: <name> (invalid label)`，结束本次显示。提交后的观察者失败单独报告，其余观察者继续 |

### 2.4 设计取舍与验证

**命令与历史。** `undo → stats → dir → redo` 最后仍能重做。查询只获得进程工作目录和冻结的文档快照，`stats` 从画布子节点开始先序遍历，容器单计，叶子按类型首次出现顺序累加。代价是已有文档时连 `dir` 也要建立整树视图。[查询测试](../test/plugins/dir-session.test.ts) 同时检查读取成功、失败和旧重做机会。

**属性与快照。** `set n1 label "开始"` 按派生 id 定位 `n1-label`，经受控写口改 `text`。若先写后报错，仅阻止入栈会留下部分修改。[FieldCommand.execute / rollback](../src/command/FieldCommand.ts) 保存目标子树前后字段，成功才记录一次，撤销、重做直接恢复快照，避免再次执行插件。开销随子树增大，无法撤销外部副作用。多重命中在写入前拒绝，避免注册顺序暗中决定语义。[ADR-01](phase2/设计决策.md#adr-01一次属性修改的边界) · [部分写入故障](../test/box/attributes.test.ts)

**组合与结构。** `delete n1-label` 会破坏复合图形。[ContainerShape](../src/model/ContainerShape.ts) 统一保护必需子节点，`Box` 声明直接子节点 `<id>-rect` 和 `<id>-label`。移动与嵌套复用递归逻辑，删除或移出部件返回 `error: protected child: <id>`。创建时校验离线子树，读取时只接受文件中的实际部件，避免模板补件掩盖损坏。重复 id、缺件或类型不符时保留原文档。[ADR-02](phase2/设计决策.md#adr-02复合图形怎样读回) · [往返与降级测试](../test/box/box.test.ts)

**目录适配器。** 执行 `dir` 前无需 `init`，命令始终读取进程工作目录。[DirCommand](../plugins/dir/DirCommand.ts) 是客户端，依赖目标接口 [DirectoryReader.read](../plugins/dir/DirectoryReader.ts)。[NodeDirectoryReader](../plugins/dir/NodeDirectoryReader.ts) 是对象适配器，将被适配的 Node `readdirSync` 返回的 `Dirent` 转为名称和目录标识。命令保留隐藏项，目录在前，组内按原名升序，只列直接子项。符号链接和其他特殊项显示为 `[FILE]`，不跟随目标。空目录显示 `(empty directory)`，失败报 `error: cannot read directory: <path>`。替身可控制输入排列和异常，真实临时目录另验证链接与隐藏项。[两类测试](../test/plugins/dir-unit.test.ts)

**树行装饰与开闭原则。** `tree n1` 可以显示 `g#n1 (box) *`。宿主按注册顺序组合后缀，两个提供者各自接收同一行上下文，未逐层包装同接口对象。星号实例持有最近成功初始化、读入或保存时的基准，按 SVG 精度比较数值，新建即标记，变化传播到祖先和画布，撤销回基准即清除。内容比较需要保留快照并重新遍历。两个标签的接入均未修改渲染器，关闭一个不影响另一个。[ADR-03](phase2/设计决策.md#adr-03怎样判断和排列树标签) · [状态机](../test/plugins/modified-star.test.ts) · [双标签组合](../test/integration.test.ts)

### 2.5 两种装配与注册失败

在完整克隆的仓库根使用 Node.js 24 和 `npm ci`。以下命令每次启动一个独立会话，发送 EOF 退出。

| 入口 | 运行命令 | 决定插件集合的位置 |
|---|---|---|
| A 代码装配 | `npm run cli` | [codePlugins.ts](../src/app/codePlugins.ts) 显式写包和顺序，修改此文件增减插件 |
| B 配置装配 | `npm run cli -- --config plugins.config.json` | [plugins.config.json](../plugins.config.json) 选择已安装的包，无需修改运行源码 |
| 原有能力 | `npm run cli -- --no-plugins` 或 `npm run cli -- --config test/fixtures/empty-plugins.json` | 两者均仅启用 19 条命令和六种图形 |

在仓库根另存以下 JSON，启动 B 时将 `--config` 后的路径换成该文件。`dir` 可用，`stats` 不出现在帮助中。

```json
{
  "plugins": [
    { "module": "./plugins/dir", "options": {} },
    { "module": "./plugins/stats", "enabled": false }
  ]
}
```

`plugins` 为有序数组。`module` 是非空路径或包名，B 的相对路径从配置目录起算，A 的相对路径从装配模块起算，包名按 Node 解析条件定位。`enabled: false` 跳过整项，`options` 原样作为 `activate(context, options)` 的第二个参数，缺省为 `undefined`。各包通过 `package.json` 指定 `name`、`main` 和 `contributes`。例如 [box-tag 清单](../plugins/box-tag/package.json) 声明 `{"decorators":["box-tag"]}`。`commands`、`shapes`、`attributes`、`decorators` 均为名称数组，缺省按空处理。

[PluginLoader.configure / load](../src/app/PluginLoader.ts) 在 B 先检查整份配置，两种入口随后共用逐包解析、构造默认导出类、等待激活、比对清单和提交的流程。`names()` 封闭暂存区，只有各类注册名集合一致且无冲突才 `commit()`。出错时丢弃本批，保留已成功插件并继续下一项。代价是提交需复制注册表，插件自身的外部副作用无法回滚。[ADR-04](phase2/设计决策.md#adr-04一个插件何时对系统可见) · [加载器测试](../test/loader.test.ts)

| 故障 | 实际输出格式 |
|---|---|
| 找不到顶层入口 | `error: plugin not found: <module>` |
| 缺少默认导出 | `error: plugin has no default export: <module>` |
| 清单不符 | `error: plugin manifest mismatch: <name> (declared: …, registered: …)` |
| 求值、依赖、构造或激活失败 | `error: plugin failed to activate: <name> (<reason>)` |
| 同类注册重名 | `error: duplicate registration: <category>/<name>` |
| 配置语法或结构无效 | `error: invalid plugin config`，整份配置放弃，保留内置能力 |

### 2.6 从接入差异到交付验证

**插件接入。** [八次接入差异](../docs/metrics/assembly.json)中，逐一排除且仅排除新包后，A 只修改 `src/app/codePlugins.ts`，B 只修改 `plugins.config.json`。内核、既有插件、通用加载器和依赖元数据均无变化。演示版 A 曾直接导入类文件。若插件包改了 `main`，旧类仍存在，A 会静默使用旧实现。集成版改为按包解析，两个入口都能跟随新 `main`，也都会对缺失默认导出报错并继续加载后续插件。[入口反例](../test/integration.test.ts) · [父提交、后续修正与过程节点](phase2/验收计划.md#4-如何证明新增插件没有改动内核)

**代码装配的类型检查。** 方式 A 在同一个 `codePlugins.ts` 内维护 `CodePath` 和运行顺序。`typeof import` 让 TypeScript 检查包入口是否默认导出可无参构造的 `Plugin`，编译后不会提前执行插件代码。增加插件需同时更新类型表和装配数组。集成测试将 `stats` 的 `main` 改指需要参数的新类，确认类型检查失败。方式 B 从配置读取路径，继续在运行时检查，任意外部包的实际行为仍需通过激活与清单比对验证。

**实测边界。** 组员 2 在 `012bec1` 的干净副本通过 150 项 CLI 测试。加入包入口类型回归后，151 项通过，其中 15 项集成测试另以严格拒绝模式复跑。`npm run replay` 在相同工作目录重建初态，四组纯内置会话的输出和两份 SVG 与 `final` 逐字节一致。启用六个包后，两种装配的复合图形会话和新增命令会话输出一致，另核对保存文件与固定目录列表。[回放方法](phase2/验收计划.md#3-会话回放的安排)

兼容性有一个已知边界。在 `init` 后执行 `create rect "" 0 0 1 1`，`final` 接受空 id，集成版关闭全部插件仍返回 `error: shape id must not be blank`。旧行为会使重开时补出的 id 与派生部件失配，因此保留拒绝规则。读取外部 SVG 时仍为无名图形补 id。四组基准结果只适用于所测输入。

**复杂度去了哪里。** [按三类汇总的指标与文件职责](../docs/metrics/README.md)由脚本从 Git 历史生成。[内核](../src/core/)增加注册事务、视图和失败恢复，贡献了最大的圈复杂度增量。装配处承担模块解析和错误隔离，其中 [PluginLoader](../src/app/PluginLoader.ts) 占装配复杂度的大部分。`2e498bf` 为代码表增加类型声明后，装配代码行数上升，运行分支数不变。部分具体命令的分支减少，但内核和装配的增量更大。开闭原则的实际收益体现在后续接入无需再改内核，整体圈复杂度仍然上升。静态指标不能说明运行速度或缺陷率。VS Code 单列，未并入 CLI。

## 3. dsh 插件的需求与演示

选题尚未确定。[组员 6 的报告](phase2/成员/组员6.md) 将记录目标用户、当前操作的困难、可观察的成功条件、调研取舍和扩展方式。演示在相同输入下对照启用前后的操作与结果，并保留一次异常恢复的证据。此部分独立于 SVG 编辑器的指标。

## 4. 与智能体协作的经验

一次评审中，智能体先比较 `undo` 与 `redo` 栈深。注入第二次摘取异常后，两个数字都没变，首个对象却已脱离原父节点。组员 2 随后在[回归测试](../test/contracts/composite.test.ts)中比较原对象、顺序、SVG、通知和实际重做结果。类似地，组员 5 让两种装配都多生成一个目录项，两份输出仍完全一致。现在[回放脚本](../scripts/replay.mjs)还要逐次核对两次 `dir` 的完整列表。

这两例给出了相同的检查方法。先找出能够让原断言通过的错误实现，再引入独立的预期结果。[共享协作报告](phase2/智能体协作.md)还列出宿主注册、浮点精度、部件寻址和各成员的复核证据。
