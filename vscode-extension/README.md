# Lab 2 第一部分 · VS Code 的 SVG 文件标记与大纲导航

在 Explorer 中找到带 `[]` 的 SVG 文件，打开后展开原生大纲，点击 `rect#start` 就能跳到矩形的源码。修改尚未保存时，大纲也会跟随当前文本更新。

[安装与演示](#2-安装与演示) · [异常与恢复](#23-未保存编辑与异常输入) · [测试证据](#6-测试与验证) · [架构演进](#7-从使用扩展点到设计扩展点) · [AI 协作日志](docs/development-log.md)

**A.3 阅读指引**　[第 3 节](#3-宿主与扩展的分工)说明宿主职责和注册过程，[第 4 节](#4-设计模式分析)对照两种设计模式，[第 5 节](#5-phase-1-复用评估)评估解析、模型和遍历的复用。

## 1. 从图形树到源码导航

Phase 1 的 `tree` 能回答“矩形属于哪个分组”。当文件有几百个元素时，还需要回答“它写在第几行”。第一部分沿用有序树，为每个节点增加指向当前文本的范围，把显示和跳转交给 VS Code。

开发前在 VS Code 1.105.1 的干净配置中观察原生行为。打开 Markdown，大纲显示三级标题，点击最深的 `Sample` 跳到第 7 行第 1 列。再打开[演示 SVG](examples/demo/example.svg) 时，编辑器识别出 XML，大纲却没有符号，文件列表也没有方括号标记。这个对照明确了扩展需要提供的两类数据，即文件标记和带位置的符号树。

## 2. 安装与演示

### 2.1 启动扩展

使用桌面版 VS Code 1.90 或更高版本、Node.js 22 或 24 和 npm。在包含 [package.json](package.json) 与 [调试配置](.vscode/launch.json) 的 `vscode-extension/` 目录运行以下命令。常规编译、调试和测试均可在本文件夹独立完成。

```sh
npm ci
npm run compile
```

用 VS Code 打开 **`vscode-extension/` 文件夹本身**，按 **F5**，选择“运行 SVG 扩展”。接下来的操作都在自动载入 [examples/demo](examples/demo/) 的扩展开发宿主新窗口中完成。

若看不到标记，请确认 `explorer.decorations.badges` 已开启。[示例工作区设置](examples/demo/.vscode/settings.json)让 `*.svg` 默认以文本打开。其他工作区若显示图片预览，可通过“重新打开编辑器的方式…”选择文本编辑器并设为默认。

<details>
<summary>可选操作 · 生成并安装 VSIX</summary>

```sh
npx --yes --package=@vscode/vsce@3.6.2 -- vsce package --no-rewrite-relative-links --allow-missing-repository --skip-license
```

在“扩展 → … → 从 VSIX 安装…”中选择生成的 `lab-svg-tools-0.1.0.vsix`，再打开示例文件夹。

</details>

### 2.2 一分钟演示

演示时关闭自动保存。下文的行号和列号均从 1 开始。

| 步骤 | 在开发宿主中的操作 | 应观察到的结果 |
| --- | --- | --- |
| A.1 文件标记 | 比较 `example.svg`、`notes.txt` 和目录 `folder.svg` | 只有 `example.svg` 右侧有 `[]`，文件名不变。 |
| A.2 大纲定位 | 打开 `example.svg`，在大纲中展开 `svg → g#flow`，点击 `rect#start` | 光标定位到第 3 行第 6 列。再展开 `g#labels`，无 id 的文字元素显示为 `text`。 |
| 未保存编辑 | 将第 3 行 `id="start"` 改为 `id="draft"`，保持未保存 | [大纲变成 `rect#draft`](docs/images/svg-outline-draft.png)，文件标签出现未保存圆点。 |
| 异常输入 | 删掉第 8 行 `</svg>` 最后的 `>`，等待大纲刷新 | 大纲清空，编辑器仍可操作。 |
| 恢复 | 按一次 ⌘Z，观察后再按一次。Windows 和 Linux 使用 Ctrl+Z。 | 第一次恢复 `rect#draft` 和 `text`，第二次恢复 `rect#start`。 |

![A.1 实机效果，Explorer 中仅 example.svg 一行显示方括号](docs/images/svg-badge.png)

![A.2 实机效果，原生大纲选中 rect#start，编辑器定位到第 3 行第 6 列](docs/images/svg-outline.png)

### 2.3 未保存编辑与异常输入

下图来自同一个开发宿主窗口。撤销删除时，磁盘上的矩形仍叫 `start`，大纲恢复的却是 `rect#draft`。这说明本次导航使用了尚未保存的文本。

| 删除 `>` 后 | 撤销一次后 |
| --- | --- |
| [![残缺 XML 使原生大纲清空](docs/images/svg-outline-incomplete.png)](docs/images/svg-outline-incomplete.png) | [![恢复闭合标签后，大纲重新出现 rect#draft 和 text](docs/images/svg-outline-recovered.png)](docs/images/svg-outline-recovered.png) |
| 第 8 行只剩 `</svg`，大纲提示找不到符号。 | 无需重启扩展，大纲重新显示修改后的层级。 |

## 3. 宿主与扩展的分工

### 3.1 激活、注册与回调

1. **激活**　[扩展清单](package.json#L14-L17)声明 `onStartupFinished` 和 `onLanguage:xml`。VS Code 可在启动完成或打开 XML 文档时调用 [`activate(context)`](src/extension.ts#L5-L12)，因此用户尚未打开 SVG 时也能看到文件标记。
2. **注册**　入口把文件装饰提供器交给 `window.registerFileDecorationProvider`，用 `languages.registerDocumentSymbolProvider` 为匹配 SVG 文件名的文档登记大纲提供器。两次注册返回的句柄和文件装饰提供器都进入 `context.subscriptions`，由宿主在停用扩展时释放。
3. **回调**　VS Code 决定何时请求数据、如何绘制和响应点击。插件按接口返回结果。这种由宿主掌握调用时机的关系称为控制反转。

![入口注册两个提供器，宿主随后独立查询文件装饰和文档符号](docs/activation.svg)

两种查询可以独立发生，图中仅示意一种顺序。[调用时序图源](docs/activation.puml) · [激活事件](https://code.visualstudio.com/api/references/activation-events)

### 3.2 模块与依赖

![入口组合两个提供器，大纲提供器依赖解析器，解析器只依赖 saxes](docs/architecture.svg)

[架构图源](docs/architecture.puml)中的箭头从使用方指向导入的模块。四个[源文件](src/)共七条 `import`，可执行 `grep -n '^import' src/*.ts` 核对。入口依赖 VS Code 和两个提供器。文件装饰提供器只依赖 VS Code，大纲提供器另依赖解析器。解析器只导入 `saxes`，能在普通 Node.js 环境下独立测试。

两次修改检验了这个划分。过滤外置盘上的 `._` 文件只改了文件装饰提供器。修复深层嵌套只改了大纲提供器的遍历。解析器的栈记录尚未闭合的标签，提供器的栈记录下一位兄弟的位置，两者分别维护自己的状态。

## 4. 设计模式分析

### 4.1 文件装饰与 Decorator、Adapter

**为什么 `example.svg` 有标记，`folder.svg` 没有？** Explorer 显示一行时，宿主调用 [`provideFileDecoration(uri)`](src/SvgDecorationProvider.ts#L13-L28)。两个名字都通过后缀检查。`workspace.fs.stat(uri)` 返回的类型中，只有前者包含 `FileType.File`。插件为它返回 `new FileDecoration('[]', 'SVG file')`，对目录返回 `undefined`。这次查询只读取元信息。

| 对照点 | 经典 Decorator（装饰器） | 经典对象 Adapter（适配器） | 本扩展的 `SvgDecorationProvider` |
| --- | --- | --- | --- |
| 接口 | 与原组件实现相同接口，可替代原组件。 | 实现调用方需要的目标接口。 | 实现宿主定义的 [`FileDecorationProvider`](https://code.visualstudio.com/api/references/vscode-api#FileDecorationProvider)。Explorer 始终掌握文件行。 |
| 对象组合 | 持有被包装的组件。 | 持有接口不同的已有对象。 | 持有文件监听器和事件发送器。查询时使用 `workspace.fs`，没有包装文件行或已有的标记服务。 |
| 调用关系 | 转发同一操作，并在前后附加行为。 | 将请求转给已有对象，转换参数或结果。 | 筛选文件名，把 `FileStat.type` 和规则转换为装饰结果。Explorer 把结果附在文件行上。 |

**装饰效果**由宿主组合出来，插件没有转发文件行的绘制操作。**适配工作**发生在文件系统元数据与显示约定之间。文件系统只报告属性，是否跳过 `._`、显示什么文字都由插件决定。`FileDecoration` 是一次查询的结果对象。

[文件监听器与事件发送器](src/SvgDecorationProvider.ts#L3-L11)负责刷新通知。创建或删除匹配项时，插件通过 `onDidChangeFileDecorations` 发出受影响的 URI，宿主可据此重新查询。

### 4.2 大纲提供器与 Adapter

[`SvgOutlineProvider`](src/SvgOutlineProvider.ts)更贴近经典对象 Adapter。它实现 `DocumentSymbolProvider`，持有 [`SvgOutlineParser`](src/SvgOutlineParser.ts)。宿主调用 `provideDocumentSymbols(document)` 时，提供器用 `document.getText()` 取得当前文本，调用 `parse`，再将元素树转换为嵌套的 [`DocumentSymbol`](https://code.visualstudio.com/api/references/vscode-api#DocumentSymbol)。

以[演示文件第 3 行](examples/demo/example.svg#L3)的 `rect#start` 为例。按 LF 换行计算，下表为从零开始、左闭右开的 UTF-16 偏移，提供器用 `document.positionAt` 转换为宿主的行列范围。

| 交给 VS Code 的信息 | 对应内容 | 用途 |
| --- | --- | --- |
| `children` | `rect#start` 属于 `g#flow` | 展开时保留父子关系和兄弟顺序。 |
| `range` | `[85, 151)` | 覆盖从 `<` 到 `/>` 的完整矩形元素。 |
| `selectionRange` | `[86, 90)` | 仅选中 `rect`。四个空格和 `<` 之后是 `r`，所以点击跳到第 3 行第 6 列。 |

插件无需编写点击处理函数。XML 暂时不完整时，解析器返回空数组。下一次请求会重新解析当前文本。

## 5. Phase 1 复用评估

以小组 [Phase 1 的 `final`（`46fe81a`）](https://github.com/Alive354656/SoftwareDevLab1/tree/46fe81a4e35544cc4bea74e367e0e157513b6cbc) 为基线。[`TreeCommand`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/command/TreeCommand.ts#L12-L17) 请求文档渲染图形树。**项目直接复用了两份样例，沿用了有序树和先序遍历的思路。** 源码定位需要额外的信息，以下三个环节分别评估。

| 环节 | Phase 1 的输出 | 第一部分的选择与代价 |
| --- | --- | --- |
| 解析 | [`SvgReader.read`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/io/SvgReader.ts#L40-L53) 可接收字符串，确定画布、构造可编辑图形并[补足 id](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/io/SvgReader.ts#L166-L190)。 | 虽然可以传入未保存的文本，导入过程会引入合成名称。改用 `saxes` 的开闭标签事件，保留原有标签、可选 id 和起止偏移。需要单独维护解析依赖与错误恢复测试。 |
| 模型 | [`ElementData`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/ElementData.ts#L6-L20) 保存属性、文本和子节点，[`TreeNode`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/TreeNode.ts) 保存显示信息。两者都缺完整的源码范围。 | [`OutlineElement`](src/SvgOutlineParser.ts#L3-L9) 保留有序子节点并增加范围。它只够展示与导航，缺少几何编辑与保存所需的状态。 |
| 遍历 | [`Document.renderTree`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/Document.ts#L208-L215) 构造显示树，[`TreeText.collect`](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/TreeText.ts#L9-L29) 先父后子，按序递归并排成缩进文本。 | 保留先序和兄弟顺序，用显式栈直接生成符号树。每层记录下一位兄弟的位置，避免从缩进反推层级。除输入和输出外，树高为 `h` 时需要 `O(h)` 的栈空间。 |

### 5.1 同一输入的两种用途

前两份样例从小组 `final` 原样取出，后两份是补充的最小输入。[CLI 联测](test/runCross.cjs)核对原样例字节与命令输出，[宿主查询](test/host/crossProject.ts)核对标签和位置。

| 输入 | Phase 1 的操作与结果 | VS Code 原生大纲 |
| --- | --- | --- |
| [minimal.svg](test/fixtures/minimal.svg) | `tree` 按顺序显示起点、连线、终点。 | `g#flow` 下依次是 `rect#start`、`line#edge`、`rect#end`。矩形在第 4 行第 6 列，比演示文件多一行 XML 声明。 |
| [other.svg](test/fixtures/other.svg#L3) | 无 id 的矩形得到 `rect1`，执行 `move rect1 10 0` 后横坐标变为 10。 | 保留 `rect`，标签名位于第 3 行第 4 列。同名节点可通过各自的范围定位。 |
| [no-size.svg](test/fixtures/no-size.svg) | 无法确定画布尺寸，拒绝导入。 | 展开 `svg → g#flow → text`，定位到第 1 行第 55 列。 |
| [path.svg](test/fixtures/path.svg) | 该版本不支持路径图形，拒绝导入。 | `path#route` 位于第 1 行第 65 列。 |

[Phase 1 寻址要求](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/phase_cli_1.md#L142-L149)规定读入时补名并警告。[组内导入规则](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/doc/实现计划.md#L630-L645)要求确认画布尺寸和可编辑的图形类型。两次拒绝后仍能查到原文档中横坐标为 10 的矩形。大纲能定位标签，用户就可以修正源文件，CLI 则要保证成功导入的对象支持后续操作。

若将来需要在图形与源码之间双向同步，可在构造图形前抽取公共解析层。这会要求中间节点同时保留原始名称、属性、文本与位置，还要区分输入暂时残缺和导入失败。当前先共享样例与顺序检查，分别维护两套转换。

## 6. 测试与验证

### 6.1 常规测试

完成安装后在本目录执行以下命令。2026-12-17 的复测环境为 macOS arm64、Node.js 24.24.0、VS Code 1.105.1。

```sh
npm test
npm run test:host
```

| 入口 | 已记录结果 | 检查内容 |
| --- | --- | --- |
| `npm test` | 6 项通过 | 3 项[解析器测试](test/parseOutline.test.ts)检查嵌套、无 id、注释、CDATA、CRLF、多行标签、UTF-16 偏移及错误恢复。3 项[固定样例测试](test/crossProject.test.ts)验证顺序、导入边界和组合图形。 |
| `npm run test:host` | 7 组通过 | [宿主测试](test/host/index.ts)含 1 组标记查询、5 组原生大纲查询和 1 组直接调用大纲提供器的深层测试。原生查询覆盖嵌套与定位、未保存编辑、残缺恢复、文件类型和 500 层分组。 |

[宿主启动器](test/runHost.cjs)使用临时工作区和配置。首次运行默认下载 VS Code 1.105.1。已有同版本桌面应用时可将 `VSCODE_EXECUTABLE_PATH` 指向可执行文件。

**A.1 的 11 个输入**　[文件装饰测试](test/host/index.ts#L53-L108)直接调用提供器。有标记时同时断言 `badge = '[]'` 和 `tooltip = 'SVG file'`，无标记时要求整个结果为 `undefined`。

| 测试输入 | 查询结果 |
| --- | --- |
| 内容完全相同的 `outline.svg`、`notes.txt` | 仅 `outline.svg` 有标记。查询前后，两个文件的字节和工作区顶层名称列表均未变。 |
| 目录 `folder.svg`、不存在的 `missing.svg` | 均无标记，分别覆盖类型不符与查询失败。 |
| `._example.svg`、`._folder.svg`、`._logo.SVG` | 三个文件都含合法 SVG，均因保留前缀被跳过。 |
| `.hidden.svg`、`icon._backup.svg`、`._assets/icon.svg`、`ICON.SVG` | 均有标记，覆盖普通隐藏文件、中间字符、父目录和大写扩展名。 |

### 6.2 少一行注册会发生什么

在独立临时副本中每次只省略一处注册。扩展均已激活，测试在 VS Code 1.105.1 内完成。下列对照单独记录，不计入常规 7 组。

| 省略的注册 | 两个副本中直接调用的结果 | 完整副本的宿主查询 | 省略注册后的宿主查询 |
| --- | --- | --- | --- |
| [文件装饰](src/extension.ts#L9) | 都只给 `outline.svg` 返回标记。 | 刷新 Explorer 时，`outline.svg`、`notes.txt` 和目录 `folder.svg` 均触发回调。 | 观察 4.5 秒，三个条目均未触发回调。 |
| [大纲](src/extension.ts#L10) | 都能得到 `rect#start`，纯测试也都通过 6 项。 | `vscode.executeDocumentSymbolProvider` 得到 1 个根，矩形选区为 `[86, 90)`。 | 原生命令得到 0 个根。 |

直接调用能检查计算，宿主查询能发现遗漏注册，实际绘制和点击效果见[演示截图](#22-一分钟演示)。手动刷新对照没有单独验证监听器的自动刷新。

### 6.3 跨项目联测

这组测试用于完成插件后回看小组 CLI 的演进。使用 Node.js 24、Git、`tar` 和桌面环境运行 `npm run test:cross`。脚本默认临时克隆小组仓库并安装锁定依赖。已有包含两个提交的本地克隆时，可执行 `npm run test:cross -- /path/to/SoftwareDevLab1`。两种方式都读取固定提交，结束后清理临时目录。本次记录使用本地克隆。

- [CLI 检查](test/runCross.cjs) **4 组通过**。Phase 1 与[第二部分 `45e2dbe`](https://github.com/Alive354656/SoftwareDevLab1/tree/45e2dbe638de107e7721fd78777075b325a2e1c6)关闭可选插件后，对第 5.1 节四份输入的整段输出相同。其余检查比较两种装配、单独关掉标签以及普通组和缺失部件的处理。
- [原生大纲查询](test/host/crossProject.ts) **3 组通过**。共查 9 份文件，包括上述四份、组合图形原件、三份实际导出和一份缺失部件的输入。具体结果见[第 7.2 节](#72-同一个-box-为什么会有不同表现)。

### 6.4 已知局限

- **文件名**　所有平台都按最后一段文件名过滤 `._`。合法的 `._logo.svg` 会失去标记，仍可查询大纲。[前缀过滤实机对照](docs/images/svg-badge-appledouble.jpg)
- **深度**　直接调用提供器能生成 10,000 层符号树。额外探测中，本机原生命令能返回 2,000 层，在 3,000 和 10,000 层没有返回大纲。宿主自身仍可能递归，插件未强制截断树。
- **XML 实体**　样本中含 `DOCTYPE` 声明的文件可以正常解析。若实际引用未注册的内部自定义实体，大纲可能清空。四组本地样本中，深层修正前后 1,021 份输入的结果一致，其中 9 份均返回空数组。[样本与边界记录](docs/development-log.md#2026-12-13--样本与基线)

## 7. 从使用扩展点到设计扩展点

### 7.1 回看架构变化

在 VS Code 里，Explorer 掌握整行显示，插件贡献一个标记。回看第二部分，新增一个标签也可以让插件只计算一段后缀。宿主依次查询插件，再把结果合入原行。这样，新增标签时就能保留 `TreeText` 的排版逻辑。

![从 Phase 1 直接渲染到 VS Code 请求标记，再到 CLI 请求行尾标签](docs/host-comparison.svg)

图中三段调用各自在所属程序内发生。[调用对照图源](docs/host-comparison.puml) · [Phase 1 架构图](docs/cli-before.svg)与[图源](docs/cli-before.puml) · [第二部分架构图](docs/cli-after.svg)与[图源](docs/cli-after.puml)

| Phase 1 原有做法 | 第二部分开放的能力 | 宿主保留的职责 |
| --- | --- | --- |
| [命令表](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/command/CommandRegistry.ts#L25-L55)列出已知命令。 | `registerCommand` 登记命令。`dir` 通过 [NodeDirectoryReader](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/plugins/dir/NodeDirectoryReader.ts) 把目录项转换为命令所需的名称与类型。 | 解析参数，分发 `stats` 与 `dir` 等命令。 |
| [图形工厂](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/model/ShapeFactory.ts#L18-L40)直接列出图形类型。 | [ShapeProvider](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/api/ShapeProvider.ts) 提供 `box` 构造与读回。 | 保证父子关系、唯一 id 和文档一致性。 |
| [SetCommand](https://github.com/Alive354656/SoftwareDevLab1/blob/46fe81a4e35544cc4bea74e367e0e157513b6cbc/src/command/SetCommand.ts#L19-L32)调用图形属性方法。 | [属性处理器](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/plugins/box-attributes/BoxAttributes.ts#L8-L22)把 `label` 修改交给内部文字。 | 选择处理器、保留原有属性规则和撤销历史。 |
| `TreeText` 生成整行。 | [BoxTagPlugin](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/plugins/box-tag/BoxTagPlugin.ts) 通过 `TreeDecorator` 贡献 `(box)`。 | [按登记顺序查询](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/core/TreeDecorations.ts#L29-L54)并[合并标签](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/model/TreeText.ts#L43-L49)，保留基础行。 |

**为什么生命周期不同？** VS Code 可以按事件激活扩展，随后随编辑反复请求符号。CLI 需要让一次会话中的编辑、撤销和重做使用同一组规则，因而在[创建会话时封闭注册表](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/app/DefaultRuntime.ts#L12-L21)。[PluginLoader](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/app/PluginLoader.ts#L115-L142) 通过 [PluginContext](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/api/PluginContext.ts#L6-L26) 收集本次激活的登记，校验通过才整批生效。失败时丢弃本批注册，插件自行写出的文件不在回滚范围内。[失败与后续注册的测试](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/test/loader.test.ts#L31-L57)

### 7.2 同一个 box 为什么会有不同表现

[样例第 4 行](test/fixtures/group4-box.svg#L4)写的是 `<g id="n1" data-kind="box">`。大纲按源码显示 `g#n1`。CLI 结合 `data-kind` 和[已登记的提供器](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/src/model/ShapeFactory.ts#L42-L64)恢复可编辑的组合图形。树行上的 `(box)` 则由另一插件决定。

联测读入文件，查询 `tree n1`，执行 `set n1 label "Revised"`，再依次撤销、重做和保存。只关闭 `box-tag` 时，其余插件与顺序保持原样。

| CLI 装配 | 读入后 | 修改标题后 | 撤销后 |
| --- | --- | --- | --- |
| 代码或配置装配，插件齐全 | `g#n1 (box)` | `g#n1 (box) *` | `g#n1 (box)` |
| 仅关闭 `box-tag` | `g#n1` | `g#n1 *` | `g#n1` |
| 关闭所有可选插件 | `g#n1` | 作为普通组读入，拒绝 `label` | 没有可撤销的标题修改 |

后两行初始显示相同，编辑能力却不同。代码装配、配置装配和仅关闭标签时，三份导出文件逐字节一致。大纲在原件与三份导出中都能定位分组（第 4 行第 6 列）和标题（第 6 行第 8 列）。原件标题为“开始”，导出为 `Revised`。

再移除必需的 `text#n1-label`，XML 仍完整。大纲能定位剩下的矩形，便于修复源码。CLI 按[读回策略](https://github.com/Alive354656/SoftwareDevLab1/blob/45e2dbe638de107e7721fd78777075b325a2e1c6/doc/phase2/设计决策.md#L52-L64)拒绝替换当前文档，旧文档的 `rect#start` 仍可查询。

**这次实践给框架设计的启发**　先观察宿主已经处理了哪些事，再定义插件应返回的最小结果。VS Code 需要精确的源码位置，CLI 编辑还需要完整部件与操作历史。分别撤掉大纲注册和树标签插件，就能检验哪些连接不可缺少、哪些显示行为可以独立变化。

## 8. AI 协作记录

[开发与 AI 协作日志](docs/development-log.md)按时间记录初版方案、人工选择、AI 建议和复测。两次关键审查分别用合法的 `._logo.svg` 确认前缀过滤的代价，用空装饰对象和缺失提示文字检验测试能否发现错误。
