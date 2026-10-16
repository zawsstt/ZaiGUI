<div align="center">

# ZaiGUI

<img src="logo/zaigui-logo.png?v=2" width="120" height="120" alt="ZaiGUI" />

**简体中文** · [English](README.en.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

</div>

**ZaiGUI** 把 [ZCode](https://zcode.z.ai/cn) 编码助手带进 JetBrains IDE：不切终端、不离开编辑器，会话、对话、模型与任务管理都在一个工具窗口里完成，AI 的 browser-use 还能直接驱动插件内嵌浏览器干活。

ZaiGUI 是开源项目 **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)**（csuftt，MIT）的**私人增强版**：在 zcgui 主干之上紧跟 ZCode 官方开源节奏，融合官方宿主能力（插件市场、hooks、后台任务、动态工作流等），以独立插件身份发布，可与原插件并存。

> 🙏 致谢谱系：**[CC GUI（jetbrains-cc-gui）](https://github.com/zhukunpenglinyutong/jetbrains-cc-gui)**（MIT，UI 设计源头：整体布局、状态面板、输入区交互、主题体系，文件类型图标亦提取自该项目，感谢 [zhukunpenglinyutong](https://github.com/zhukunpenglinyutong)）→ **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)**（csuftt，MIT，本项目直接上游与主体实现来源）→ ZaiGUI。感谢一路开源的作者们。

> 社区第三方插件，与 ZCode / Z.ai 官方无关。使用前需本机安装 ZCode CLI 并完成登录。
>
> 私人维护的增强版本，更新节奏随缘；通用改进建议向上游 zcgui 提交 PR，惠及更多用户。

## 安装

- **Marketplace**：IDE 的 Settings → Plugins → Marketplace 搜索 **ZaiGUI** 安装（与原 ZC GUI 插件相互独立，可并存；日常使用建议只启用一个，避免双插件同时驱动会话）；
- **手动安装**：从 [GitHub Release](https://github.com/zawsstt/ZaiGUI/releases) 下载 `ZaiGUI-<版本>.zip`，Settings → Plugins → ⚙ → Install Plugin from Disk 选择该 zip。

## 为什么做这个项目

我是 zcgui（ZC GUI）+ ZCode 组合的长期用户——在 IDE 侧栏里管理 AI 会话、看流式输出、追工具调用，不用切终端，工作流非常顺手。ZCode 官方开源之后，官方宿主的诸多能力（插件市场、hooks、动态工作流……）都摆在了协议面上；与其等上游排期，不如自己动手——ZaiGUI 就是在 zcgui 主干上紧跟官方开源节奏的私人增强版。

其实在 IDE 里用 CLI 型 AI 工具的别扭是共通的，无论哪家的 CLI：

- **切终端丢上下文**：ALT+F12 切到终端敲命令，AI 在干活，你却在滚动日志里翻它到底做了什么
- **会话管理割裂**：想翻历史会话、并行推进几个任务，只能去翻 CLI 的本地存储
- **运行时控制缺位**：切模型、调思考深度、看上下文余量和额度，每次都要记命令行参数

这个项目的目标只有一个：**让你在写代码的地方，就能用上 ZCode 的核心能力**。打开工具窗口，多标签各管一个任务，流式对话实时呈现，子代理在干什么、任务清单进展到哪、改了哪些文件，一目了然。

## 功能一览

**手机远控（2.2.12 新增）** — 手机连同一 WiFi 扫码即用：打开的不是简化页，而是**整套插件界面**按手机屏幕自适应——会话流、工具卡、思考块、任务清单、子代理、输入区全部原样可用。电脑端点顶栏手机图标出二维码，扫描后手机与电脑**实时双向联动**：手机发消息电脑同步显示，电脑生成中手机实时收流式输出，任一端新建 / 切换会话另一端会话列表跟着刷新；连接成功后电脑端手机图标下出现绿点，点开是「已连接」卡片（连接状态、已连接时长、断开按钮）。实现走局域网直连（Kotlin 侧随机端口 HTTP + SSE 桥），不依赖任何云端中继，URL 含一次性 token 即凭证。另：输入框支持 **Ctrl/Cmd+Enter 换行**（结构化输出用），与 Shift+Enter 同行为

**官方能力融合（1.0.0 新增）** — 插件市场面板（浏览 / 安装 / 更新 / 启停 ZCode CLI 插件）、hooks 管理与信任审核（7 事件分组、首次使用人工审核 fail-closed、运行过程可视化）、后台任务统一面板（后台 bash / 工作流 / 子代理 / 监控一族聚合，可统一取消）、off-peak 闲时队列宿主化、动态工作流 DWF（运行时间线与恢复、保存的工作流管理、创建 / 修订专门审批视图、运行中提问转人工；**2.2.12 起消息流内嵌运行卡片与官方客户端同构**——阶段心跳灯、子代理瓦片脸药丸、产物条，1:1 复刻官方 WorkflowRunDigest）、权限应答增强（一次 / 本会话 / 本项目三档放行 + 拒绝理由）、高级设置页（20 项官方配置键白名单读写）、agents 设置官方语义对齐（双 scope / 保留名 / 项目级剥权 / 全字段 / 状态双向）；协议面与官方开源真源 105 个方法全量对拍，长会话断线重连自动补发不再丢事件

**对话** — 流式输出（思考过程 / 正文 / 工具调用实时渲染）、Markdown / Mermaid / 代码高亮、思考耗时统计、消息排队（生成中回车自动排队，排队卡片可立即发送 / 删除 / 引导插队——不打断生成，AI 在回合中途收到指令调整方向，被引导消息带 ⚡ 徽标）、最后一轮用户消息可编辑重发（修改后自动回退该轮重新生成）、会话内定时发送（预设时间 + 提示词到点自动执行，支持指定模型 / 新会话执行，任务列表跨会话管理）、Ctrl+F 会话内搜索（大小写 / 整词 / 正则）、消息锚点导航（用户消息圆点定位 + hover 预览）

**多任务** — 多标签页并行会话（每标签独立上下文互不串扰）、重启 IDE 自动恢复、会话列表 / 重命名（支持 AI 根据最近对话重新起标题）/ 搜索 / 批量多选删除、不常用会话归档收起（支持自动归档）、任意历史回复一键分叉新会话（任务执行中也可）

**过程可视** — 任务清单（TodoWrite）实时进度、子代理（Agent）面板与执行过程 / 最终报告弹窗、文件改动统计（点击在编辑器打开、行内 diff 前后对比）、AskUserQuestion 交互弹窗（底部停靠可最小化、默认一直等待回答、回合结束可回看当时的问答）、计划模式（ExitPlanMode）审批弹窗

**目标模式** — `/goal` 设定长目标后自动多轮推进：每轮工作结束服务端独立校验一次（时间线分隔卡显示通过与否与下一步行动），未通过自动续跑直至目标达成；右上角目标卡实时显示轮次 / 用时 / 校验中状态，支持暂停 / 恢复 / 换目标 / 二次确认清除，目标与轮次进度跨重启恢复

**内嵌浏览器** — Header 一键在聊天区右侧展开浏览器分栏：多 tab（全局共享、跨会话沿用）、后退 / 前进 / 刷新 / 地址栏 / 自由尺寸（DevTools 设备工具栏形态的虚拟屏）/ DevTools / 外部打开，浏览器控制台（CDP）支持清理站点数据与概览查看；插件作为宿主实现 browser-use 反向协议，AI 无需任何配置即可驱动这方浏览器导航、截图、执行 JS、跑 playwright 定位器与 CUA 鼠标键盘操作

**运行时控制** — 模型下拉切换（内置渠道跟随 ZCode 客户端当前生效渠道，下拉内可手动刷新）、权限模式（build / edit / plan / yolo）与思考级别（随模型动态）调整，待命态（未建会话）可预选、建会话即生效；上下文容量圆环（含用量构成与缓存命中）、5 小时 / 每周额度查询

**设置中心** — 七页签：基础（主题 / 字体 / 语言 / 自定义配色 + 环境路径）、模型（内置渠道以 ZCode 客户端配置为准、只展示当前生效渠道并标注命中方式（客户端选中 / 兜底生效），内置渠道支持自定义 API Key——团队套餐从 bigmodel 开放平台拿项目 key 填入即走团队额度，卡片显示当前实际计费的 key（默认脱敏、可看全部）与来源，未配置时给出计费提醒；第三方供应商可启停；路径跟随数据目录迁移，新增 / 删除引导前往 Zcode 配置并可一键打开配置文件）、用量（应用用量：本地会话统计，覆盖第三方模型，7 天 / 30 天 / 全部区间；GLM 套餐用量：额度卡片 + 模型 / 工具用量曲线与明细表，标注查询凭证来源渠道与所用 key（脱敏））、记忆（AGENTS.md 指令记忆 + 自动记忆，缺失可创建）、技能（全局 / 项目 / 插件三来源扫描，行内启用禁用）、MCP（服务器清单 / 工具列表 / 连接日志）、其他（输入历史补全开关与历史记录管理）

**环境检测** — 启动自检 Node.js（≥18）/ ZCode CLI / 登录凭证三件套，异常时顶栏提醒条逐项给出修复入口与重新检测（凭证缺失不阻断启动，仅提示补配）；路径可手动配置，留空自动探测

**IDE 集成** — 项目视图 / 编辑器标签右键发送文件、编辑器右键发送选中代码到输入框（Ctrl+Alt+K）、复制选区引用（路径 + 行号）；文件、记忆、技能、MCP 配置均可一键在编辑器打开

**输入增强** — `@` 引用文件（chip + 补全，粘贴绝对路径或从系统拖入文件自动转 chip）、`/` 调用技能、长文本粘贴折叠、输入历史回溯与前缀幽灵补全（Tab 采纳）

**多语言** — 简体中文 / English / 日本語 / 한국어 / 繁體中文，跟随 IDE 界面语言自动切换

## 界面预览

（以下均为 ZaiGUI 实拍界面，开发模式 + mock 演示数据，与 IDE 内渲染完全一致）

**手机远控（2.2.12）— 同一 WiFi 扫码，整套界面在手机上跑**

| 手机主界面：三栏壳自适应 | 侧栏抽屉：浮动覆盖层 |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-mobile-main.png?v=1" width="280" alt="手机主界面" /> | <img src="docs/screenshots/zaigui-mobile-sidebar.png?v=1" width="280" alt="手机侧栏" /> |
| **手机对话：流式输出 / 工具卡 / 输入区** | **手机设置·模型页：单栏全宽卡片** |
| <img src="docs/screenshots/zaigui-mobile-chat.png?v=1" width="280" alt="手机对话" /> | <img src="docs/screenshots/zaigui-mobile-models.png?v=1" width="280" alt="手机模型页" /> |
| **手机设置·使用统计：2×2 活动度网格** | **手机设置导航：无分组标签等高横滑** |
| <img src="docs/screenshots/zaigui-mobile-usage.png?v=1" width="280" alt="手机使用统计" /> | <img src="docs/screenshots/zaigui-mobile-settings-nav.png?v=1" width="280" alt="手机设置导航" /> |

**电脑端二维码弹窗（顶栏手机图标 → 扫码连接）**

| <img src="docs/screenshots/zaigui-remote-dialog.png?v=1" width="880" alt="手机远控弹窗" /> |
| :---: |

**动态工作流运行卡片（2.2.12，官方客户端样式 1:1 复刻）**

| 消息流内嵌运行卡：阶段心跳灯 + 连接轨 + 子代理瓦片脸药丸 |
| :---: |
| <img src="docs/screenshots/zaigui-workflow-card.png?v=1" width="880" alt="工作流运行卡" /> |

**对话与子代理**

| 主会话：流式输出 / 工具调用卡 / 任务清单 | 子代理详情弹窗：任务指令 / 工具调用 / 完整转录 |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-main.png?v=6" width="420" alt="主会话" /> | <img src="docs/screenshots/zaigui-subagent.png?v=6" width="420" alt="子代理详情" /> |
| **历史会话（搜索 / 重命名 / 批量删除）** | **欢迎页（待命态可预选模式与思考级别）** |
| <img src="docs/screenshots/zaigui-history.png?v=6" width="420" alt="历史会话" /> | <img src="docs/screenshots/zaigui-welcome.png?v=6" width="420" alt="欢迎页" /> |

**审批与后台任务（1.0.0 权限应答增强）**

| 计划审批（ExitPlanMode）：计划全文 + 批准 / 拒绝反馈 | 工具执行审批：仅本次 / 本会话记住 / 本项目记住 + 拒绝理由 |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-plan-approval.png?v=6" width="420" alt="计划审批" /> | <img src="docs/screenshots/zaigui-permission.png?v=6" width="420" alt="工具执行审批" /> |
| **后台任务统一面板：agent / bash / workflow / dynamic_workflow / monitor_mcp 聚合，可取消（1.0.0）** | |
| <img src="docs/screenshots/zaigui-bgtasks.png?v=6" width="880" alt="后台任务" /> | |

**输入增强**

| `@` 引用文件（chip 化 + 补全） | `/` 技能调用补全 |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-input-at.png?v=6" width="420" alt="@ 文件补全" /> | <img src="docs/screenshots/zaigui-input-slash.png?v=6" width="420" alt="/ 技能补全" /> |

**设置中心（1.0.0 新增五个页签：插件市场 / Hooks / 闲时任务 / 工作流 / 高级配置）**

| 基础设置（主题 / 字体 / 语言 / 环境） | 模型管理（内置渠道 + 第三方启停） |
| :---: | :---: |
| <img src="docs/screenshots/zaigui-settings-basic.png?v=6" width="420" alt="基础设置" /> | <img src="docs/screenshots/zaigui-settings-models.png?v=6" width="420" alt="模型管理" /> |
| **插件市场：浏览 / 安装 / 更新 / 启停（1.0.0）** | **Hooks：7 事件可视 + 信任审核（1.0.0）** |
| <img src="docs/screenshots/zaigui-settings-market.png?v=6" width="420" alt="插件市场" /> | <img src="docs/screenshots/zaigui-settings-hooks.png?v=6" width="420" alt="Hooks" /> |
| **高级配置：20 项官方 ConfigKey 白名单读写（1.0.0）** | **闲时任务 off-peak 队列（1.0.0）** |
| <img src="docs/screenshots/zaigui-settings-advanced.png?v=6" width="420" alt="高级配置" /> | <img src="docs/screenshots/zaigui-settings-offpeak.png?v=6" width="420" alt="闲时任务" /> |
| **工作流：saved workflows 管理，script + mermaid（1.0.0）** | **子代理编辑器：官方语义全字段对齐（1.0.0）** |
| <img src="docs/screenshots/zaigui-settings-workflows.png?v=6" width="420" alt="工作流" /> | <img src="docs/screenshots/zaigui-settings-agents.png?v=6" width="420" alt="子代理" /> |
| **用量查询** | **记忆** |
| <img src="docs/screenshots/zaigui-settings-usage.png?v=6" width="420" alt="用量查询" /> | <img src="docs/screenshots/zaigui-settings-memory.png?v=6" width="420" alt="记忆" /> |
| **技能（三来源扫描与启用管理）** | **MCP（服务器 / 工具 / 日志）** |
| <img src="docs/screenshots/zaigui-settings-skills.png?v=6" width="420" alt="技能" /> | <img src="docs/screenshots/zaigui-settings-mcp.png?v=6" width="420" alt="MCP" /> |
| **浏览器（browser-use 宿主配置）** | |
| <img src="docs/screenshots/zaigui-settings-browser.png?v=6" width="880" alt="浏览器" /> | |

## 从源码构建

```bash
# 一键清理 + 重建（推荐）：
#   清 Gradle 构建目录 + webview 缓存 → 双产物构建（多文件+sourcemap / singlefile fallback）→ buildPlugin
#   产物：intellij-plugin/build/distributions/ZaiGUI-<版本>.zip（IDE 内离线安装）
./build.sh               # 完整清理 + 重建
./build.sh --skip-clean  # 跳过清理，仅增量构建

# 或分步执行：
cd webview && npm install && npm run build && npm run build:single && cd ..
./gradlew :intellij-plugin:buildPlugin

# 或启动沙箱 IDE 直接体验
./gradlew :intellij-plugin:runIde
```

前端可脱离 IDE 独立开发（自动切换 mock 数据源）：`cd webview && npm run dev`

生产模式下插件会用内置 HttpServer（127.0.0.1 随机端口）serve 多文件产物——webview 拥有真实 origin 与 sourcemap，DevTools 中可直接看 TS/TSX 源码断点；server 启动失败时自动降级 singlefile 单文件加载。

## 远程开发（JetBrains Gateway / WSL）

支持 JetBrains Gateway 远程开发（SSH 远程主机 / WSL2），插件只装在**后端** IDE：

- 在 JetBrains Client 的 Settings → Plugins 中对 ZaiGUI 选「在后端安装」，或从磁盘安装时选择后端；**前端（Client 侧）不要装副本**——双端同时安装会使面板落到前端实例，文件补全与发送功能失效（须卸载前端副本、仅保留后端安装才能恢复），参见 [issue #6](https://github.com/csuftt/zcode-jetbrains-plugin/issues/6)。
- 远程机需要具备运行条件：Node.js ≥ 18、ZCode CLI（按标准路径安装会被自动发现，如 `/opt/ZCode/app/resources/glm/zcode.cjs`；也可在插件设置 → 基础设置 → 环境中手动指定路径）与登录凭证（`~/.zcode/v2/`）。
- 已知限制：AI 浏览器工具（browser-use）依赖的 CEF 调试通道跑在前端本机，远程开发下不可用；插件已做静默降级，不再显示误报横幅。

## 工作原理

插件以子进程方式启动 ZCode 的 app-server（`node zcode.cjs app-server`），通过 stdin/stdout 上的 JSON-RPC 驱动会话；事件流按会话分发、节流批量推入 JCEF，前端 reducer 增量归约为消息树与任务 / 子代理 / 文件改动等派生状态。插件同时充当宿主，实现 app-server 下行的 browser-use 宿主协议（`interaction/browserList` / `browserExecute` 反向请求），把 AI 的浏览器工具落到内嵌 JCEF 浏览器上执行。

```mermaid
graph LR
    UI[webview React UI] <-->|"JCEF 桥（事件 16ms 批量合并）"| Plugin[Intellij 插件<br/>多标签 + JS 桥 + 内嵌浏览器]
    Plugin --> Client[protocol-client<br/>JSON-RPC 客户端]
    Client <-->|"stdio"| CLI[ZCode app-server]
    CLI --> API[Z.ai / GLM API]
    CLI -.->|"browser-use 反向请求"| Plugin
```

对 app-server 协议面（RPC 方法清单、V4 会话协议、反向请求、事件流、错误码）的整理见 [docs/zcode-appserver-protocol.md](docs/zcode-appserver-protocol.md)。


## 致谢

- **[CC GUI (jetbrains-cc-gui)](https://github.com/zhukunpenglinyutong/jetbrains-cc-gui)**（[zhukunpenglinyutong](https://github.com/zhukunpenglinyutong)，MIT）— UI 设计源头：整体布局、状态面板、输入区交互、主题体系，文件类型图标亦提取自该项目
- **[zcgui](https://github.com/csuftt/zcode-jetbrains-plugin)**（[csuftt](https://github.com/csuftt)，MIT）— 本项目直接上游与主体实现来源
- **[codicon](https://microsoft.github.io/vscode-codicons/)**（MIT）— 界面图标
- **[ZCode](https://zcode.z.ai/cn)** — 本插件对接的 AI 编码服务

## 免责声明

本项目为基于 zcgui 的个人开源项目（上游谱系 CC GUI → zcgui → ZaiGUI，均 MIT），非 ZCode / Z.ai 官方产品；"ZCode"、"Zai" 名称与图标版权归其所有者所有。使用产生的费用与额度消耗由你的 ZCode 账号承担，请遵守 ZCode 服务条款。协议实现基于对 CLI app-server 接口的分析与官方开源仓库的对拍，随官方版本升级可能需要适配。

## License

[MIT](LICENSE)
