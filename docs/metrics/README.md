# SVG 编辑器历史指标

由 [metrics.mjs](../../scripts/metrics.mjs) 从 Git 生成。[history.json](history.json) 保存两端提交、逐文件明细与未合并的分类。[接入差异](assembly.json)单独核查。

在完整克隆中用 Node.js 24 安装锁定依赖，运行 `npm run metrics -- final p2`。标签发布前用候选源码提交代替 p2，复核方法见[验收记录](../../doc/phase2/验收计划.md#5-过程节点和指标)。

| 范围 | 基线行数 | 目标行数 | 基线圈复杂度 | 目标圈复杂度 | 圈复杂度增量 |
|---|---:|---:|---:|---:|---:|
| 内核 | 1322 | 2047 | 336 | 572 | +236 |
| 装配处 | 12 | 255 | 1 | 66 | +65 |
| 插件合计 | 1717 | 1846 | 411 | 460 | +49 |
| **CLI 合计** | 3051 | 4148 | 748 | 1098 | +350 |
| 插件明细 · 内置 | 1717 | 1589 | 411 | 372 | -39 |
| 插件明细 · 可选 | 0 | 257 | 0 | 88 | +88 |
| VS Code（单列） | 0 | 124 | 0 | 23 | +23 |

仅计 TS / TSX 非空行，包含注释，排除声明、测试、依赖与构建产物。插件两行明细只用于拆分，不重复计入 CLI。

使用 TypeScript 5.9.3 的语法树。每个有函数体的函数、if、循环、三元表达式、非默认 case、catch、逻辑与、逻辑或和空值合并各计 1。此口径用于两版静态对比。

## 文件职责

两版均按职责分类。旧工厂与注册表含具体分支，作为通用分发入口计入内核。内置命令和六类图形归入插件，便于在目录未迁移的情况下比较。

### 内核

会话、解析、命令历史、公共契约、注册事务、文档模型与 SVG 读写。

| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |
|---|---:|---:|
| `src/api/AttributeHandler.ts` | — | 13 / 0 |
| `src/api/Command.ts` | — | 17 / 0 |
| `src/api/DocumentView.ts` | — | 17 / 0 |
| `src/api/DuplicateRegistrationError.ts` | — | 11 / 1 |
| `src/api/PluginContext.ts` | — | 23 / 0 |
| `src/api/ShapeProvider.ts` | — | 15 / 0 |
| `src/api/TreeDecorator.ts` | — | 10 / 0 |
| `src/api/index.ts` | — | 14 / 0 |
| `src/api/sharedInstanceCheck.ts` | — | 14 / 6 |
| `src/app/EditorSession.ts` | 69 / 17 | 115 / 30 |
| `src/cli/CommandLineParser.ts` | 57 / 20 | 57 / 20 |
| `src/cli/LineSyntaxError.ts` | 6 / 1 | 6 / 1 |
| `src/cli/ParsedLine.ts` | 6 / 1 | 6 / 1 |
| `src/cli/Repl.ts` | 37 / 9 | 37 / 9 |
| `src/command/Command.ts` | 20 / 5 | 19 / 4 |
| `src/command/CommandError.ts` | 6 / 1 | 8 / 1 |
| `src/command/CommandHistory.ts` | 70 / 15 | 70 / 15 |
| `src/command/CommandRegistry.ts` | 54 / 2 | 16 / 5 |
| `src/command/EditorContext.ts` | 15 / 2 | 22 / 2 |
| `src/command/FieldCommand.ts` | — | 59 / 14 |
| `src/command/HelpText.ts` | 28 / 1 | 10 / 2 |
| `src/core/AttributeDispatcher.ts` | — | 64 / 27 |
| `src/core/DocumentSnapshot.ts` | — | 40 / 8 |
| `src/core/ExtensionRegistry.ts` | — | 53 / 10 |
| `src/core/RegistrationBatch.ts` | — | 117 / 40 |
| `src/core/TreeDecorations.ts` | — | 67 / 27 |
| `src/io/SvgReader.ts` | 228 / 68 | 227 / 69 |
| `src/io/SvgWriter.ts` | 27 / 4 | 27 / 4 |
| `src/model/ContainerShape.ts` | — | 119 / 45 |
| `src/model/Document.ts` | 275 / 81 | 296 / 88 |
| `src/model/ElementData.ts` | 20 / 4 | 20 / 4 |
| `src/model/ModelError.ts` | 6 / 1 | 8 / 1 |
| `src/model/NumberText.ts` | 24 / 8 | 24 / 8 |
| `src/model/Shape.ts` | 250 / 74 | 267 / 79 |
| `src/model/ShapeFactory.ts` | 59 / 9 | 93 / 37 |
| `src/model/TreeNode.ts` | 7 / 1 | 8 / 1 |
| `src/model/TreeText.ts` | 46 / 10 | 46 / 11 |
| `src/model/XmlText.ts` | 12 / 2 | 12 / 2 |

### 装配处

启动、内置实现登记、代码表、配置解析及逐包加载。

| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |
|---|---:|---:|
| `src/app/DefaultRuntime.ts` | — | 22 / 4 |
| `src/app/PluginLoader.ts` | — | 132 / 53 |
| `src/app/Program.ts` | 12 / 1 | 22 / 5 |
| `src/app/codePlugins.ts` | — | 12 / 1 |
| `src/app/defaultCommands.ts` | — | 52 / 2 |
| `src/app/defaultShapes.ts` | — | 15 / 1 |

### 内置插件

具体编辑命令、查询命令及原有图形实现。

| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |
|---|---:|---:|
| `src/command/AddToCommand.ts` | 68 / 18 | 69 / 19 |
| `src/command/BackCommand.ts` | 49 / 12 | 52 / 13 |
| `src/command/CanvasCommand.ts` | 36 / 10 | 37 / 10 |
| `src/command/CreateCommand.ts` | 99 / 24 | 98 / 24 |
| `src/command/DeleteCommand.ts` | 55 / 13 | 56 / 14 |
| `src/command/FrontCommand.ts` | 51 / 12 | 54 / 13 |
| `src/command/GroupCommand.ts` | 89 / 25 | 98 / 28 |
| `src/command/HelpCommand.ts` | 21 / 4 | 17 / 3 |
| `src/command/InitCommand.ts` | 33 / 12 | 31 / 11 |
| `src/command/MoveCommand.ts` | 41 / 9 | 19 / 3 |
| `src/command/ReadCommand.ts` | 31 / 6 | 29 / 5 |
| `src/command/RedoCommand.ts` | 10 / 2 | 10 / 2 |
| `src/command/SaveCommand.ts` | 33 / 10 | 34 / 10 |
| `src/command/ScaleCommand.ts` | 43 / 9 | 20 / 3 |
| `src/command/SetCommand.ts` | 46 / 11 | 27 / 6 |
| `src/command/ShowCommand.ts` | 18 / 4 | 18 / 4 |
| `src/command/TreeCommand.ts` | 16 / 4 | 16 / 3 |
| `src/command/UndoCommand.ts` | 10 / 2 | 10 / 2 |
| `src/command/UngroupCommand.ts` | 70 / 17 | 76 / 19 |
| `src/model/Circle.ts` | 147 / 33 | 147 / 33 |
| `src/model/Ellipse.ts` | 166 / 37 | 166 / 37 |
| `src/model/Group.ts` | 105 / 32 | 25 / 5 |
| `src/model/Line.ts` | 167 / 37 | 167 / 37 |
| `src/model/Rect.ts` | 166 / 37 | 166 / 37 |
| `src/model/Text.ts` | 147 / 31 | 147 / 31 |

### 可选插件

独立注册命令、目录适配器、复合图形、属性处理和树标签。

| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |
|---|---:|---:|
| `plugins/box-attributes/BoxAttributes.ts` | — | 26 / 11 |
| `plugins/box-attributes/BoxAttributesPlugin.ts` | — | 7 / 1 |
| `plugins/box-tag/BoxTagPlugin.ts` | — | 9 / 4 |
| `plugins/box/Box.ts` | — | 38 / 6 |
| `plugins/box/BoxPlugin.ts` | — | 7 / 1 |
| `plugins/dir/DirCommand.ts` | — | 38 / 16 |
| `plugins/dir/DirPlugin.ts` | — | 16 / 3 |
| `plugins/dir/DirectoryReader.ts` | — | 7 / 0 |
| `plugins/dir/NodeDirectoryReader.ts` | — | 10 / 2 |
| `plugins/modified-star/ModifiedStarDecorator.ts` | — | 51 / 32 |
| `plugins/modified-star/ModifiedStarPlugin.ts` | — | 7 / 1 |
| `plugins/stats/StatsCommand.ts` | — | 28 / 9 |
| `plugins/stats/StatsPlugin.ts` | — | 13 / 2 |

### VS Code

激活、文件装饰、源码解析与大纲定位。

| 源文件 | 基线行数 / 圈复杂度 | 目标行数 / 圈复杂度 |
|---|---:|---:|
| `vscode-extension/src/SvgDecorationProvider.ts` | — | 30 / 9 |
| `vscode-extension/src/SvgOutlineParser.ts` | — | 47 / 6 |
| `vscode-extension/src/SvgOutlineProvider.ts` | — | 36 / 7 |
| `vscode-extension/src/extension.ts` | — | 11 / 1 |
