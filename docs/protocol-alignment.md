# zcgui × 官方 ZCode 协议面对拍（v3 74 + v4 31）

> 2026-09-21 ｜ 官方真源：本地 clone `foxland/ZCode` 的 `packages/shared/src/zcode-protocol/index.ts`（`zcodeProtocolMethods`，74 词）与 `packages/shared/src/zcode-protocol-v4/transport.ts`（`V4_METHODS`，31 词）——已 vendor 为 `protocol-client/src/main/resources/zcode/protocol-methods.json`（含来源与刷新方法）。
> zcgui 现状快照：`protocol-client/src/main/kotlin/` 全量 grep `request(`/`requestWithRetry(` 直呼 40 处、去重 26 个方法（另 `awaitReady` 裸发 1 处 `session/list` 探针）；反向应答按 `handleServerRequest` 分支盘点。ZC-GUI v0.3.8 开发快照（feature/0.3.8）。
> 逆向文档 [`zcode-appserver-protocol.md`](zcode-appserver-protocol.md) 的 ⬜/✅ 标注以本文为准重新对齐。

**状态分类**：

| 状态 | 含义 |
|---|---|
| ✅ 已实现 | protocol-client 有专属 Kotlin 封装且产品链路在用 |
| 🔁 已封装可直调 | 无专属方法，但调用形态与已验证封装**同构**（一次 request + 参数透传），新增只是模板代码，无需协议调研 |
| ⬜ 未封装（纯转发即可） | 完全未接；接入不需要状态机，但参数 schema 未在 zcgui 真机验证过，须对照官方源构造 |
| 🔧 宿主侧须实现（反向RPC） | CLI→宿主请求，需要宿主业务实现（存储/调度/审核），不是转发能解决的 |
| 🏛 官方宿主专属 | 语义绑定官方桌面宿主的账号/凭据体系，第三方宿主无对应物（硬接只会得到空结果或错误） |

---

## 一、v3 方法表对拍（zcodeProtocolMethods，74）

### 1.1 session/*（官方 21 词 + 1 表外词）

| 官方方法 | zcgui 现状 | 状态 |
|---|---|---|
| `session/create` | `createSession()`：workspace 归一原生分隔符 + mode | ✅ 已实现 |
| `session/resume` | `resume()`（带 workspace）/`resumeSession()`（轻量） | ✅ 已实现 |
| `session/list` | `listSessions()`：双形态并集 + db.sqlite 补查 fork/goal；`awaitReady` 探针复用 | ✅ 已实现 |
| `session/subagents` | `subagents()`（endedLimit=50，重试） | ✅ 已实现 |
| `session/read` | `contextUsage()`/`readSettings()`/`readGoalState()` 三提取器（重试） | ✅ 已实现 |
| `session/messages` | `messages()` | ✅ 已实现 |
| `session/events` | **0.3.8 新增** `replayEvents(sessionId, afterSeq?, limit?)`（断线补发，见文末接入说明） | ✅ 已实现 |
| `session/subscribe` | `subscribe()`（deliveryKind + afterSeq + 快照；NEW 代附挂 v4 标题订阅） | ✅ 已实现 |
| `session/send` | `send()`：按代 runtimeModel/modelSelection，-32031 带模型重试 + CLI resume 兜底 | ✅ 已实现 |
| `session/stop` | `stop()`：仅作 V4 stop 的 -32601 回退兜底（0.16.5 legacy stop 失效回归） | ✅ 已实现（兜底路径） |
| `session/cancelBackgroundTask` | `cancelBackgroundTask()` | ✅ 已实现 |
| `session/goal` | `goal()`（set/replace/pause/resume/clear/show） | ✅ 已实现 |
| `session/close` | `closeSession()`（resume→close→直删 db） | ✅ 已实现 |
| `session/setModel` | `setModel()`（按代 model 对象 + runtimeModel 仅 OLD） | ✅ 已实现 |
| `session/setThoughtLevel` | `setThoughtLevel()`（重试×3） | ✅ 已实现 |
| `session/setMode` | `setMode()`（plan mode 进出） | ✅ 已实现 |
| `session/fork` | 官方标 @deprecated（host 链已删，wire 兼容保留，CLI op 仍活）；zcgui 走 `forkAssistantViaV4()`（v4/command）。**0.3.8 W4-A** `forkSession()` 薄封装补齐协议面（target 判别联合四形态 + expectedRevision；产品链路仍走 v4） | ✅ 已实现（deprecated 词，诊断保留） |
| `session/compact` | **0.3.8 Wave2-A** `compactSession(sessionId, instructions?, inputId?, expectedRevision?)`（官方 result 带 compact.state accepted/already_running，异步执行；v4 command `compact` 信封同构备用） | ✅ 已实现 |
| `session/debug` | **0.3.8 W4-A** `debugSession()`（rounds≤200/network≤100 有界诊断快照：模型请求轮次/网络事件/缓存命中） | ✅ 已实现 |
| `session/usage` | `usage()`（重试）。官方标 @deprecated：host 已改走 `v4/conversation/usage` | ✅ 已实现（官方拟移除，见漂移节） |
| `session/requestRuntimePreferences` | 反向：`runtimePreferencesResponder` 自动应答（见 §三） | ✅ 已实现（反向） |
| — `session/updateRuntimeModelConfig`（zcgui 调用） | `setRuntimeModelConfig()` 在调——**官方表无此词**（见漂移节） | ⚠️ 表外词 |

### 1.2 workspace/* 与 provider/*（官方 10 词 + 1 表外词）

| 官方方法 | zcgui 现状 | 状态 |
|---|---|---|
| `workspace/generateText` | `generateText()`：按代 modelRef/selection + maxOutputTokens（润色/标题快速通道） | ✅ 已实现 |
| `workspace/cancelGenerateText` | **0.3.8 W4-A** `cancelGenerateText(operationId)`（op 配对件；调用侧须在 generateText 发起时同步下发 operationId 才可配对取消——现有 `generateText()` 未带） | ✅ 已实现 |
| `workspace/readPresentation` | **0.3.8 W4-A** `readWorkspacePresentation()`（勘误：返回实为 `{workspace, mode, slashCommands}` 轻量首读，非模型目录/providers/设置，见文末变更记录） | ✅ 已实现 |
| `workspace/hooks/trustGrant` | 无。**方向注意**：这是宿主→CLI 的授信写入（宿主在设置页审核 hooks 后调用记录信任），非反向 RPC；配套官方 v4 hello 能力位 `workspaceHookReview` | 🔧 宿主侧须实现（hooks 审核链，fail-closed） |
| `workspace/updateInteractionPreferences` | **0.3.8 W4-A** `updateInteractionPreferences()`（preferences:{askUserQuestionAutoResolutionEnabled} → 回 snoozedInteractionCount） | ✅ 已实现 |
| `workspace/updateModelIoPreferences` | **0.3.8 W4-A** `updateModelIoPreferences()`（preferences:{fullRetentionEnabled} → 回 updatedSessionCount） | ✅ 已实现 |
| `workspace/updateOffPeakToolPolicy` | **0.3.8 W4-A** `updateOffPeakToolPolicy()`（off-peak 工具面灰度门禁同步；旧 CLI -32601 由调用方降级忽略，官方 host 同款容错） | ✅ 已实现 |
| `workspace/updateDynamicWorkflowPolicy` | **0.3.8 W4-A** `updateDynamicWorkflowPolicy()`（DWF 灰度门禁同步，同上模式） | ✅ 已实现 |
| `provider/updateAccountConfig` | 无（官方账号渠道配置写入，绑定官方登录体系） | 🏛 官方宿主专属 |
| `provider/testModelConnectivity` | **0.3.8 W4-A** `testModelConnectivity()`（设置页"测试连接"协议面；模型字段按代 selection/modelRef 分支，失败走 JSON-RPC error 由 requireOk 抛出） | ✅ 已实现 |
| — `workspace/upsertModelProvider`（zcgui 调用） | `upsertModelProvider()` 在调（OLD 代自愈注册）——**官方开源表已无此词**（v2 移除，改 provider_config.json 文件承载） | ⚠️ 表外词 |

### 1.3 MCP / 插件 / 技能 / 工作流（官方 26 词）

| 官方方法 | zcgui 现状 | 状态 |
|---|---|---|
| `mcp/list` | `listMcpServers()`/`rawMcpList()`（status 重试、connect 单次；插件 MCP 显式传参） | ✅ 已实现 |
| `plugins/list` | `listPlugins()`（宿主内置 MCP 条目来源） | ✅ 已实现 |
| `plugins/referenceCatalog` / `plugins/referenceCatalogWithCategory` | **0.3.8 Wave2-A** `pluginReferenceCatalog()` / `pluginReferenceCatalogWithCategory()`（WithCategory 条目额外带 category） | ✅ 已实现 |
| `plugins/resolveSuggestedReference` | **0.3.8 Wave2-A** `resolveSuggestedPluginReference()`（clientMode/deliveryKind 固定 desktop-continuous；status 可操作时保证携带 marketplace+pluginName） | ✅ 已实现 |
| `plugins/setEnabled` | **0.3.8 Wave2-A** `setPluginEnabled()` | ✅ 已实现 |
| `plugins/overview` | **0.3.8 Wave2-A** `pluginOverview()`（市场面板一次读四合一） | ✅ 已实现 |
| `plugins/marketplace/add` / `remove` / `update` | **0.3.8 Wave2-A** `addPluginMarketplace()` / `removePluginMarketplace()` / `updatePluginMarketplace()` | ✅ 已实现 |
| `plugins/install` / `uninstall` / `update` / `cancelOperation` / `restoreBuiltin` | **0.3.8 Wave2-A** `installPlugin()` / `uninstallPlugin()` / `updatePlugin()` / `cancelPluginOperation()` / `restoreBuiltinPlugin()` | ✅ 已实现 |
| `plugins/configure` / `resetConfig` / `validate` / `describe` | **0.3.8 Wave2-A** `configurePlugin()` / `resetPluginConfig()` / `validatePlugin()` / `describePlugin()` | ✅ 已实现 |
| `skills/referenceCatalog` | **0.3.8 Wave2-A** `skillsReferenceCatalog()`（替代纯磁盘扫描的目录来源） | ✅ 已实现 |
| `workflows/list` / `get` / `updateMeta` / `delete` / `runs` / `move` | **0.3.8 Wave2-A** `listWorkflows()` / `getWorkflow()` / `updateWorkflowMeta()` / `deleteWorkflow()` / `workflowRuns()` / `moveWorkflowToProject()`（saved workflow 管理面，P2 DWF 第一步就位） | ✅ 已实现 |

（本节官方 26 词 = mcp 1 + plugins 18 + skills 1 + workflows 6；0.3.8 Wave2-A 后全节 ✅——plugins 未封装 17 词 + skills 1 + workflows 6 已批量落薄封装）

### 1.4 automation / offPeak / 用量 / 杂项（官方 10 词 + 1 通知）

| 官方方法 | zcgui 现状 | 状态 |
|---|---|---|
| `automation/create·update·checkTaskBinding·list·delete` | 反向：`automationRequestHandler` → `ZCodeScheduledMessageService`（宿主化调度，见 §三） | ✅ 已实现（反向） |
| `offPeak/create` / `offPeak/list` | 反向：未接（落 -32601；模型 OffPeakCreate 工具报错）。官方语义：宿主持任务存储与闲时派发，递归/绑定守卫在 CLI 侧（offpeak-port.ts） | 🔧 宿主侧须实现（**0.3.8 Wave2-A 类型已备**：protocol-client `OffPeakPort.kt` 落全参数/应答构造器与状态词表，handler 接线待 P1，复制 automation 分支模式即可） |
| `usage/stats` | `usageStats()`（range 重试）。官方标 @deprecated：host 已改走 `v4/usage/stats` | ✅ 已实现（官方拟移除） |
| `process/childProcesses` | **0.3.8 W4-A** `childProcesses()`（MCP 子进程 pid+归属回报；僵尸子树事后诊断面） | ✅ 已实现 |
| `runtime/capabilities` | **0.3.8 W4-A** `runtimeCapabilities()`（勘误：方向是宿主→CLI 探测 CLI 运行时能力，非"宿主能力上报"——宿主上报走 v4 hello capabilities 位，见文末变更记录；independentPlanState 可缺席，按 === true 判定） | ✅ 已实现 |
| `computer-use/operation-event` | CLI→宿主**通知**（CUA 操作事件流）；未消费，走未知通知忽略路径，无害 | ➖ 通知未消费 |

---

## 二、v4 方法表对拍（V4_METHODS，31）

| 官方方法 | zcgui 现状 | 状态 |
|---|---|---|
| `v4/command` | 八个 type 在用：`stop`（`stopForegroundViaV4`）/ `sendText guide`（`steerViaV4`）/ `deleteQueueItem`（CAS 三步重试）/ `renameSession` / `forkAssistant`（rowsRange+CAS）/ `editUserQuery` / **0.3.8 Wave2-A** `cancelBackgroundWork`（`cancelBackgroundWorkViaV4`，workId≡runId，免 CAS）/ `resumeWorkflowRun`（`resumeWorkflowRunViaV4`）。⚠️ 对拍勘误：官方命令集**无 interruptWorkflowRun 一词**——打断/恢复 run 的准确词即 cancelBackgroundWork + resumeWorkflowRun（zcode-protocol-v4/command.ts）。其余 17 个 command type（createSession、sendText queue、compact、queue 编辑族、switchModelConfig、goal pause/resume、deleteSession、startSavedWorkflow、amendWorkflowRunSettings 等）信封与 CAS 模式已验证，加 payload 即用 | ✅ 已实现（8/25 type） |
| `v4/conversation/subscribe` | `subscribeConversationV4()`（子会话实时流）+ 标题订阅 + `tempV4Subscribe()`（fork/edit 取 logEpoch） | ✅ 已实现 |
| `v4/conversation/unsubscribe` | `unsubscribeConversationV4()`（三件套 best-effort） | ✅ 已实现 |
| `v4/conversation/rowsRange` | fork/edit 链路内分页（beforeRowId 翻页） | ✅ 已实现 |
| `v4/conversation/resync` | 无（同订阅三件套 + base 水位，订阅族同构） | 🔁 已封装可直调 |
| `v4/controller/subscribe·resync·unsubscribe` | 无（controller topic；开源 CLI 侧未见 dispatch，远程/中继面保留词） | 🔁 已封装可直调 |
| `v4/connection/flow` | 无（饱和/排空背压信号，desktop-continuous 场景可选） | 🔁 已封装可直调 |
| `v4/commands/query` | 无（命令状态查询，与 command 同门面） | 🔁 已封装可直调 |
| `v4/conversation/plans` | 无（当前有效分支的终态 ExitPlanMode 目录，只读） | 🔁 已封装可直调 |
| `v4/conversation/fileChanges` / `fileRewindPreview` | 无（v4 权威文件变更统计 / 回退预览） | 🔁 已封装可直调 |
| `v4/conversation/backgroundBashOutput` | 无（后台 bash 有界输出查询，后台任务面板配套） | 🔁 已封装可直调 |
| `v4/conversation/workflowRunEvents·workflowRuns·workflowRunArtifacts` | **0.3.8 Wave2-A** `workflowRunEventsViaV4()`（journal sequence 游标）/ `workflowRunsViaV4()`（resumable 由 CLI 算好）/ `workflowRunArtifactsViaV4()`（全部版本元数据） | ✅ 已实现 |
| `v4/conversation/workflowRunArtifactData·workflowRunArtifactRead·workflowRunWorkspace·workflowRunNodeResult` | 无（DWF 详情页按需取数 4 件：看板条目分页/产物字节/工作区 transcript/节点正文） | 🔁 已封装可直调 |
| `v4/usage/stats` / `v4/conversation/usage` | **0.3.8 Wave2-A** `usageStatsViaV4()` / `conversationUsageViaV4()`（旧词 deprecated 后的接替者，返回与旧词同形可平移调用点） | ✅ 已实现 |
| `v4/attachment/read` / `v4/conversation/attachmentRead` / `attachmentStat` / `attachmentPreviewSource` | 无（已发送附件预览查询族，分页 offset/limit 同构） | 🔁 已封装可直调 |
| `v4/attachment/begin·chunk·commit·abort` | **0.3.8 W4-A** `attachmentBeginViaV4()` / `attachmentChunkViaV4()` / `attachmentCommitViaV4()` / `attachmentAbortViaV4()` + 事务驱动 `uploadAttachmentViaV4()`（begin→chunk 循环→commit→失败 best-effort abort；uploadId 幂等键、≤512KiB/块解码后、≤64 块、≤20MiB、sha256 全量 checksum、nextChunkIndex 断点续传、begin 幂等重入 committed 直返 ref） | ✅ 已实现 |

通知通道（不在方法表，供参照）：`v4/conversation/frame`（✅ V4FrameMapper 映射回 legacy 事件；**0.3.8 Wave2-A 补洞**：hookInvocation 行 → `hook_run_*`、state.updated patch.queue/pendingInteractions(workspaceHookReview)/workspaceHookAdmission → `queue_auto_drain_changed`/`workspace_hook_review_requested`/`workspace_hook_admission_updated`——v4 子会话流与主会话事件语义对齐）、`v4/telemetry/event`（✅ NEW 代 turn.terminal 终态合成）、`v4/telemetry/local-ttft`、`v4/cua/permission-observation`（未消费，无害忽略）。

---

## 三、反向 RPC 专节（CLI→宿主请求，宿主必须应答）

铁律：一律异步应答（reader 线程阻塞 = 全通道停摆）；无法处理回 JSON-RPC error 或协议允许的降级值，不应答会让 CLI 挂到自身超时（providerRuntimeHeaders 为 180s，requestRuntimePreferences 为 15s）。

| 反向方法 | 官方语义（源码定位） | zcgui 现状 | 状态 |
|---|---|---|---|
| `session/requestRuntimePreferences` | 会话运行时偏好（memory/nativeSearch/askUser 自动应答/modelContextBudgetStrategy）；15s 超时阻塞会话生命周期 | `runtimePreferencesResponder` 自动应答（默认 SAFE_DEFAULT，宿主注入真实配置） | ✅ 已实现 |
| `interaction/requestPermission` | 工具授权审批（default 模式变更前询问）；不答 → 工具按拒绝处理 | `permissionRequestHandler`（弹窗审批 + DISCARD 哨兵改发 error） | ✅ 已实现 |
| `interaction/requestUserInput` | AskUserQuestion 用户提问 | `userInputRequestHandler`（异步弹窗，超时/异常 decline） | ✅ 已实现 |
| `interaction/requestProviderRuntimeHeaders` | 账号绑定渠道模型请求前的**本次请求鉴权材料**：成功 `{headersApplied:true, requestAuth:{apiKey?, headers?}}`（合并重接语义），失败 `{headersApplied:false, errorMessage?}` → CLI 抛 -32031 原文进 turn.failed；CLI 侧 180s 超时（-32022）并补发 `interaction/providerRuntimeHeadersCancelled` 通知（忽略即可）。源码：`bootstrap/src/zcode-protocol/provider-runtime-headers.ts` + `services/src/zcode-agent/zcodeAgentService.ts`（官方宿主：有账号解析器且带 accountAccess 自动应答，否则**快速失败**不空等） | **0.3.8 真实现**：`ProviderRuntimeHeadersResolver`——按代从 v2 provider_config.json / v1 config.json 解析自定义 headers + apiKey，取到回 applied；取不到/zcode-plan 滑块门控渠道回既有兜底 `{headersApplied:false, errorMessage:…}`（行为不变） | ✅ 已实现（0.3.8 升级） |
| `interaction/requestOfficialMcpAuthHeaders` | 官方 Server MCP 的身份头中继（Coding Plan 凭证解析，host 自动应答、零 UI） | 未接（-32601；zcgui 无官方 Server MCP 消费场景） | 🏛 官方宿主专属 |
| `interaction/browserList` | 宿主浏览器枚举（browser-use） | `browserListHandler`（JCEF 宿主；未注册回空列表降级） | ✅ 已实现 |
| `interaction/browserExecute` | 宿主浏览器命令执行 | `browserExecuteHandler`（CDP/内置浏览器执行） | ✅ 已实现 |
| `automation/create·update·checkTaskBinding·list·delete` | 定时任务宿主化：app-server 无调度器，存储+到点触发全在宿主；CLI 侧防递归/绑定守卫（automation-port.ts），checkTaskBinding 未实现时 CLI 容错回退 automation/list | `automationRequestHandler` → `ZCodeScheduledMessageService`（宿主化已验证，off-peak 可复制此模式） | ✅ 已实现 |
| `offPeak/create` / `offPeak/list` | 闲时队列宿主化（与 automation 兄弟族）：会话内 OffPeakCreate 工具经 CLI 守卫（防闲时轮递归创建、一会话一未终态任务）落到宿主；宿主到点以 `session/send {offPeakTaskId, offPeakRunType}` 派发。源码：`bootstrap/src/zcode-protocol/offpeak-port.ts` | 未接（-32601，模型工具报错）；**0.3.8 Wave2-A 类型已备**（protocol-client `OffPeakPort.kt`：参数解析 + ok/failure 判别联合构造器 + 状态词表，handler 接线复制 automation 分支） | 🔧 宿主侧须实现（P1） |

**宿主职责调用（方向为宿主→CLI，与反向 RPC 同为"宿主须做"）**：`workspace/hooks/trustGrant`——hooks 信任审核的授信写入（用户在宿主 UI 审核声明后由宿主调用记录）；配套 v4 `clientHello.capabilities.workspaceHookReviewUi` 能力位协商。安全红线（评估文档 §五）：首次使用必须人工审核，fail-closed，绝不默认放行。

---

## 四、漂移与表外词

1. **zcgui 在调、官方表没有的词**（vendor diff 的主要输出形态）：
   - `workspace/upsertModelProvider`——v1 代自愈注册在用；v2 已移除（改 provider_config.json 文件承载），官方开源表已删。OLD 代保留、NEW 代死路径（strict 拒收）。
   - `session/updateRuntimeModelConfig`——`setRuntimeModelConfig()` 在调；官方表无此词（逆向 spec 时代的词，疑似从未在官方开源面存在）。建议标记废弃，链路收敛到 setModel。
2. **官方标 @deprecated 的在用词**（升级断供风险点）：`session/stop`（已收敛 v4 stop，zcgui 仅兜底）、`session/cancelBackgroundTask`（已收敛 v4 cancelBackgroundWork，0.3.8 Wave2-A 已封装 `cancelBackgroundWorkViaV4`）、`session/fork`（zcgui 已走 v4）、`usage/stats` + `session/usage`（host 已改 v4 双查询——0.3.8 Wave2-A 已封装 `usageStatsViaV4`/`conversationUsageViaV4` 接替者，调用点替换待 W2-C）、`session/send`（主路径已收敛 v4 sendText，仅附件回退分支保留——zcgui 附件上传未来走 v4 attachment 族时的迁移提示）。
3. **v4/controller/**\* 三词在开源 CLI bootstrap 无 dispatch case（远程/中继面保留词），接入前先探针。
4. `computer-use/operation-event` 是 CLI→宿主通知（非请求，无须应答）；`interaction/providerRuntimeHeadersCancelled` 同为通知，当前忽略路径即正确行为。
5. 官方通知词表（`zcodeProtocolNotifications` + `V4_NOTIFICATIONS`）不在本次 vendor 范围（方法表 JSON 只收请求/双向词）；需要时另行 vendor。

---

## 五、统计

| 维度 | 数量 |
|---|---|
| 官方方法总数 | **105**（v3 74 + v4 31） |
| ✅ 已实现 | **81**（v3 正向 57 + v3 反向应答 11 + v4 13；含 0.3.8 Wave2-A 新增：plugins 17 + skills 1 + workflows 6 + session/compact + v4 usage 双查询 + v4 DWF 查询 3 + v4 command 2 type；含 0.3.8 W4-A 新增：v3 残余 11 词 + v4 attachment 事务 4 词） |
| 🔁 已封装可直调 | **18**（v4 查询/订阅族；DWF 详情页 4 词拆出单列） |
| ⬜ 未封装（纯转发即可） | **0**（0.3.8 W4-A 清零；官方宿主专属 2 词维持不封装，见下） |
| 🔧 宿主侧须实现 | **3**（offPeak/create、offPeak/list（类型已备 OffPeakPort.kt）、workspace/hooks/trustGrant†） |
| 🏛 官方宿主专属 | **2**（provider/updateAccountConfig、interaction/requestOfficialMcpAuthHeaders——语义绑定官方账号/凭据体系，第三方宿主无对应物，不封装即正确行为） |
| ➖ 通知未消费（无害） | 1（computer-use/operation-event） |

† trustGrant 方向为宿主→CLI 的授信写入，与反向 RPC 同归"宿主职责"。

v4/command 命令类型面：25 type 中已用 8（stop / sendText-guide / deleteQueueItem / renameSession / forkAssistant / editUserQuery / cancelBackgroundWork / resumeWorkflowRun），其余 17 个为已封装可直调（信封 + CAS 重试模式已验证）。

---

## 六、最值得下一步封装（按价值/成本排序）

> 2026-09-22 更新：1–4、6–7 已由 0.3.8 Wave2-A / W4-A 落地（protocol-client 封装就位，intellij-plugin/webview 调用点接线见各子任务）。

1. ~~**`v4/usage/stats` + `v4/conversation/usage``**~~ ✅ 已封装（`usageStatsViaV4`/`conversationUsageViaV4`，旧词断供风险的平移目标就位——调用点替换待 W2-C）。
2. ~~**`session/compact`**~~ ✅ 已封装（`compactSession`，v4 command `compact` 信封备用）。
3. ~~**`plugins/*` 市场族（17 词）**~~ ✅ 已封装（P1 插件市场面板数据面全量就位）。
4. ~~**`skills/referenceCatalog`**~~ ✅ 已封装（技能设置的协议查询面就位）。
5. **`v4/conversation/plans`**——plan mode 目录只读查询，前端已有 PLAN 徽标与 ExitPlanMode 审批，补历史 plan 回看。成本：低。
6. ~~**`workspace/cancelGenerateText`**~~ ✅ 已封装（W4-A `cancelGenerateText`——注意接线时须让 `generateText()` 发起侧同步携带 operationId 才可配对取消）。
7. ~~**`process/childProcesses`**~~ ✅ 已封装（W4-A `childProcesses`）。
8. **宿主侧 `offPeak/create|list` 接线**——类型与 wire 构造器已备（`OffPeakPort.kt`），复制 `ZCodeScheduledMessageService` 的已验证宿主化模式接 handleServerRequest 分派即可；注意 `workspace/updateOffPeakToolPolicy` 灰度门禁同步与 `session/send {offPeakTaskId}` 派发契约。成本：中。
9. **`workspace/hooks/trustGrant` + hooks 审核链**——P1-2；fail-closed 红线，UI 审核后才授信（v4 帧侧的 hook_run_*/审核事件投影已由 Wave2-A V4FrameMapper 补齐）。成本：中。

---

## 七、变更记录

- **2026-09-22（W4-A 对拍收尾）**：⬜ 未封装 15 词清零——v3 残余 11 词（session/fork、session/debug、workspace/cancelGenerateText、workspace/readPresentation、workspace/updateInteractionPreferences、workspace/updateModelIoPreferences、workspace/updateOffPeakToolPolicy、workspace/updateDynamicWorkflowPolicy、provider/testModelConnectivity、process/childProcesses、runtime/capabilities）+ v4 attachment 事务 4 词（begin/chunk/commit/abort，另附事务驱动 `uploadAttachmentViaV4`），薄封装落 `ZCodeProtocolClient.kt`，回归测试 `ProtocolSurfaceCompletionTest.kt`（假 app-server：参数帧逐字断言 + attachment 全链路 sha256 校验）。**勘误两处**：① `workspace/readPresentation` 返回实为 `{workspace, mode, slashCommands}`（zcodeWorkspacePresentationSchema），原行"模型目录/providers/设置"描述有误；② `runtime/capabilities` 方向是宿主→CLI 请求、CLI 应答自身运行时能力（CLI handler 固定回 `{independentPlanState:true}`），原行"宿主能力上报"混淆了 v4 hello 的 capabilities 位（那才是宿主上报面）。官方宿主专属 2 词（provider/updateAccountConfig、interaction/requestOfficialMcpAuthHeaders）维持不封装。统计：✅ 66→81，⬜ 15→0。

---

*维护约定：官方每次 release 后重提 `foxland/ZCode` 两表 → 与 `protocol-methods.json` diff（新增 = 封装机会；消失 = 检查 §四 deprecated 词的断供风险）→ 更新本文对拍列与统计。*
