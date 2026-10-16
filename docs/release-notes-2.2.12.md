## ZaiGUI 2.2.12 — 手机远控完整 GUI + 工作流卡官方 1:1 复刻

### 📱 手机远控（全新）

手机连同一 WiFi 扫码即用——打开的不是简化页，而是**整套插件界面**按手机屏幕自适应：会话流、工具卡、思考块、任务清单、子代理、输入区全部原样可用。

- **局域网直连**：Kotlin 侧内置 HTTP + SSE 桥（随机端口 + 一次性 token 即凭证），不依赖任何云端中继
- **双端实时双向联动**：手机发消息电脑同步显示；电脑生成中手机实时收流式输出；任一端新建 / 切换会话，另一端会话列表跟着刷新
- **连接状态可视化**：连接成功后电脑端手机图标下出现绿点（心跳入场动画），点开是「已连接」卡片——连接状态、已连接时长（秒表）、断开按钮
- **桌面二维码弹窗**：居中弹窗（修复此前掉出视口的问题），URL 一键复制
- **Ctrl/Cmd+Enter 换行**：输入框支持光标处插入换行，与 Shift+Enter 同行为

### ⚙️ 动态工作流运行卡片（官方样式 1:1 复刻）

对照官方 ZCode 客户端源码（`packages/ui/src/components/workflow-timeline/`）逐结构移植：

- **卡壳与表头**：与官方 WorkflowRunDigest 同构；种类词「工作流运行中」带官方扫光动画
- **阶段站台行**：灯四态词汇与官方一致——运行中橙色心跳（灯鼓到 1.12 倍、光环涨到 8px 淡尽）、完成绿、待办空环；站宽 168 / 站距 24 与官方设计画布同值；站头带完成分数（如 1/4）
- **子代理药丸**：官方瓦片脸（九色环按序取色 + 圆角方块 + 双胶囊眼）、状态标记（转圈 / 对勾 / 红叉）与弹入动画
- **产物条**：胶囊式展示，超出折为 +N

### 📐 手机端设置页适配

- **模型设置页**：双栏改单栏——渠道卡片恢复全宽横向阅读（此前被 224px 导航压到 119px，文字逐字竖排）
- **使用统计页**：活跃度四格改 2×2 横向网格；页头标题不再换行
- **设置导航**：去掉分组标签统一高度，消除上下交错
- **侧栏**：窄屏浮层抽屉（修复自动折叠死锁——历史会话此前点不开的根因）；动作行加边框与更大触控区域
- **修复**：暗色主题按钮不再渲染为白色块（UA buttonface）；i18n key 前缀修正（弹窗文案不再显示裸 key）；弹窗壳样式全局化（修复懒加载 chunk 未加载时弹窗塌成文档流）

### 安装

Settings → Plugins → ⚙ → Install Plugin from Disk → 选择 `ZaiGUI-2.2.12.zip` → 重启 IDE

*要求 JetBrains IDE 2024.1+（since-build 241），本机需已安装 ZCode CLI 并完成登录*

---

## ZaiGUI 2.2.12 — Complete phone remote GUI + 1:1 official workflow card

### 📱 Phone remote control (new)

Scan a QR on the same Wi-Fi and the **entire plugin UI** runs on your phone — session stream, tool cards, reasoning, task list, subagents, input bar, all fully functional.

- **Direct LAN link**: built-in HTTP + SSE bridge on the Kotlin side (random port + one-time token) — no cloud relay
- **Two-way live sync**: messages from the phone appear on the desktop; desktop streaming lands on the phone live; session list refreshes on both sides
- **Connection state**: a green dot appears under the desktop phone icon; click it for a "Connected" card (status, elapsed time, disconnect)
- **QR dialog**: centered (fixes the off-viewport rendering), copy-URL button
- **Ctrl/Cmd+Enter** inserts a newline in the input box

### ⚙️ Dynamic workflow run card (1:1 official replica)

Ported structure-by-structure from the official client source:

- Card shell and header mirror the official WorkflowRunDigest; the header verb scans with the official gradient animation
- Station lamps use the official four-state vocabulary (amber heartbeat when running, green done, hollow ring pending); station geometry matches the official design canvas
- Agent pills use the official tile-face avatar (nine-color ring + capsule eyes) with spin/check/cross marks
- Artifact pills collapse to +N

### 📐 Mobile settings adaptation

- Models page: two columns → one (channel cards back to full width)
- Usage page: 2×2 activity grid; title no longer wraps
- Settings nav drops group labels; sidebar becomes an overlay drawer
- Fixes: dark-theme buttons no longer white blocks; i18n key prefixes; modal styles globalized

### Install

Settings → Plugins → ⚙ → Install Plugin from Disk → pick `ZaiGUI-2.2.12.zip` → restart
