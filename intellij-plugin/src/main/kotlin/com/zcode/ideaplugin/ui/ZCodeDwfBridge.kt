package com.zcode.ideaplugin.ui

import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.project.Project
import com.zcode.ideaplugin.zCodeService
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * 动态工作流 DWF 桥（0.3.8 Wave3-C，P2）：webview op → protocol-client W2-A/W3-A 封装转发。
 *
 * 数据面只做转发与判别联合的 ok/message 分流，**不重塑**官方载荷：
 * - run 查询族经 v4 只读方法（journal-backed，重启后仍可见；resumable 由 CLI 算好，
 *   UI 不得自行推导）；
 * - saved 管理族经 workflows 前缀方法（工作区参数恒 project.basePath；scope 可选，
 *   缺省 project）；
 * - 恢复经 v4/command resumeWorkflowRun（拒绝以 faultCode 回 ACK，非 JSON-RPC error）。
 *
 * op 契约（webview W3-B 按此实现，响应 op = 请求 op 回显；失败路径 message 带 CLI
 * 错误原文——requireOk 抛的 ZCodeProtocolException message 含 code 与服务端错误文本）：
 *   dwfRunsQuery    { sessionId, limit? }                → { op, ok, runs:[官方投影原样], message? }
 *   dwfRunEvents    { sessionId, runId, afterSequence?, limit? } → { op, ok, events:[...], message? }
 *   dwfSavedList    { scope? }                           → { op, ok, workflows:[官方原样], message? }
 *   dwfSavedGet     { id, scope? }                       → { op, ok, workflow:{...含 script 正文}, message? }
 *   dwfSavedRename  { id, name?, description?, scope? }  → { op, ok, message? }
 *   dwfSavedDelete  { id, scope? }                       → { op, ok, message? }
 *   dwfSavedMove    { id }                               → { op, ok, message? }
 *   dwfResume       { sessionId, runId, name? }          → { op, ok, message? }
 *
 * 另承载两处审批/输入链路的数据面标记（ZCodeServiceImpl 调用，纯函数）：
 * - [workflowApprovalExtras]：CreateWorkflow/AmendWorkflow 权限请求附加
 *   `workflow:{title?,description?,mermaid?,script?}` + `noAlwaysAllow:true`；
 * - [isWorkflowQuestionRequest]：ResolveWorkflowQuestion 形态的 requestUserInput
 *   附加 `workflowQuestion:true`。
 */
object ZCodeDwfBridge {

    private val log = Logger.getInstance(ZCodeDwfBridge::class.java)

    /** 官方工具名（contracts/src/tools/create-workflow.ts / amend-workflow.ts） */
    private const val CREATE_WORKFLOW_TOOL = "CreateWorkflow"
    private const val AMEND_WORKFLOW_TOOL = "AmendWorkflow"

    /** 官方升级问题标志字段（contracts/src/tools/resolve-workflow-question.ts）：qid 前缀 `dwfq-` */
    private const val WORKFLOW_QID_PREFIX = "dwfq-"
    private const val RESOLVE_WORKFLOW_QUESTION_TOOL = "ResolveWorkflowQuestion"

    // ============ run 查询族（v4 只读） ============

    /** op=dwfRunsQuery — 会话内 dwf run 枚举（v4/conversation/workflowRuns，投影原样透传） */
    fun runsQueryResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfRunsQuery"
        val sessionId = msg["sessionId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 sessionId")
        val limit = msg["limit"]?.jsonPrimitive?.intOrNull
        return try {
            val result = project.zCodeService().getClient().workflowRunsViaV4(sessionId, limit)
            buildJsonObject {
                put("op", op)
                put("ok", true)
                put("runs", result["runs"]?.jsonArray ?: JsonArray(emptyList()))
            }
        } catch (e: Exception) {
            log.warn("[dwf] runsQuery failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    /** op=dwfRunEvents — run 事件日志分页（afterSequence 游标单调，原样透传 + hasMore） */
    fun runEventsResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfRunEvents"
        val sessionId = msg["sessionId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 sessionId")
        val runId = msg["runId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 runId")
        val afterSequence = msg["afterSequence"]?.jsonPrimitive?.longOrNull
        val limit = msg["limit"]?.jsonPrimitive?.intOrNull
        return try {
            val result = project.zCodeService().getClient()
                .workflowRunEventsViaV4(sessionId, runId, afterSequence, limit)
            buildJsonObject {
                put("op", op)
                put("ok", true)
                put("events", result["events"]?.jsonArray ?: JsonArray(emptyList()))
                // hasMore 官方字段原样带出（缺省不发，前端按无更多处理）
                result["hasMore"]?.let { put("hasMore", it) }
            }
        } catch (e: Exception) {
            log.warn("[dwf] runEvents failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    // ============ saved workflow 管理族（workflows 前缀方法） ============

    /** op=dwfSavedList — 清单（workflows/list 官方三字段全透传：workflows/invalid/dir） */
    fun savedListResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfSavedList"
        return try {
            val result = project.zCodeService().getClient()
                .listWorkflows(workspacePath(project), scopeOf(msg))
            buildJsonObject {
                put("op", op)
                put("ok", true)
                put("workflows", result["workflows"]?.jsonArray ?: JsonArray(emptyList()))
                result["invalid"]?.let { put("invalid", it) }
                result["dir"]?.let { put("dir", it) }
            }
        } catch (e: Exception) {
            log.warn("[dwf] savedList failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    /** op=dwfSavedGet — 单个工作流全文（官方判别联合：ok=true 整体作为 workflow 回传） */
    fun savedGetResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfSavedGet"
        val name = msg["id"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 id")
        return try {
            val result = project.zCodeService().getClient()
                .getWorkflow(workspacePath(project), name, scopeOf(msg))
            if (result["ok"]?.jsonPrimitive?.contentOrNull == "true") {
                buildJsonObject {
                    put("op", op)
                    put("ok", true)
                    put("workflow", result)
                }
            } else {
                simpleResult(op, false, failureText(result))
            }
        } catch (e: Exception) {
            log.warn("[dwf] savedGet failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    /**
     * op=dwfSavedRename — 改写 frontmatter（workflows/updateMeta，meta 整体替换）。
     *
     * 官方 meta.description 必填非空 → 先 getWorkflow 读回现有 meta（whenToUse/args 保真），
     * 仅覆盖调用方给的 description 再整写。`name` 仅当与 id 不同时是重命名请求——官方
     * 协议无 workflows/rename（name 是文件身份，改不了），如实拒绝并说明出路。
     */
    fun savedRenameResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfSavedRename"
        val name = msg["id"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 id")
        val newName = msg["name"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        val description = msg["description"]?.jsonPrimitive?.contentOrNull
        if (newName != null && newName != name) {
            return simpleResult(op, false, "CLI 工作流协议不支持重命名（name 是文件身份）；如需改名请删除后以新名保存")
        }
        val client = project.zCodeService().getClient()
        val scope = scopeOf(msg)
        return try {
            // 读-改-写同一次调用内完成（官方 updateSavedWorkflowMetaOp 同款纪律，无三方合并）
            val current = client.getWorkflow(workspacePath(project), name, scope)
            if (current["ok"]?.jsonPrimitive?.contentOrNull != "true") {
                return simpleResult(op, false, failureText(current))
            }
            val existingMeta = current["meta"] as? JsonObject ?: JsonObject(emptyMap())
            val effectiveDescription = description
                ?: existingMeta["description"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                ?: return simpleResult(op, false, "官方 meta.description 必填非空：请求与现有文件均无描述，无法落盘")
            val meta = buildJsonObject {
                put("description", effectiveDescription)
                existingMeta["whenToUse"]?.let { put("whenToUse", it) }
                existingMeta["args"]?.let { put("args", it) }
            }
            val result = client.updateWorkflowMeta(workspacePath(project), name, meta, scope)
            if (result["ok"]?.jsonPrimitive?.contentOrNull == "true") {
                simpleResult(op, true, "已更新 $name 的描述" + (result["path"]?.jsonPrimitive?.contentOrNull?.let { "（$it）" } ?: ""))
            } else {
                simpleResult(op, false, failureText(result))
            }
        } catch (e: Exception) {
            log.warn("[dwf] savedRename failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    /** op=dwfSavedDelete — 删除文件（不可逆，单发） */
    fun savedDeleteResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfSavedDelete"
        val name = msg["id"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 id")
        return try {
            val result = project.zCodeService().getClient()
                .deleteWorkflow(workspacePath(project), name, scopeOf(msg))
            if (result["ok"]?.jsonPrimitive?.contentOrNull == "true") {
                simpleResult(op, true, "已删除 $name" + (result["path"]?.jsonPrimitive?.contentOrNull?.let { "（$it）" } ?: ""))
            } else {
                simpleResult(op, false, failureText(result))
            }
        } catch (e: Exception) {
            log.warn("[dwf] savedDelete failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    /** op=dwfSavedMove — 全局档搬回项目（只此一向；官方 workflows/move） */
    fun savedMoveResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfSavedMove"
        val name = msg["id"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 id")
        return try {
            val result = project.zCodeService().getClient()
                .moveWorkflowToProject(workspacePath(project), name)
            if (result["ok"]?.jsonPrimitive?.contentOrNull == "true") {
                val from = result["from"]?.jsonPrimitive?.contentOrNull
                val to = result["to"]?.jsonPrimitive?.contentOrNull
                simpleResult(op, true, "已移回项目" + if (from != null && to != null) "（$from → $to）" else "")
            } else {
                simpleResult(op, false, failureText(result))
            }
        } catch (e: Exception) {
            log.warn("[dwf] savedMove failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    // ============ 恢复（v4 command） ============

    /**
     * op=dwfResume — 恢复已取消/被进程死亡打断的 run（v4/command resumeWorkflowRun）。
     * 拒绝以 fault.command.workflowRunResumeRejected.<reason> 回 ACK（not_resumable /
     * superseded / …），faultCode + ack.message 原样带回；可恢复集判定用 dwfRunsQuery
     * 的 resumable 字段（CLI 权威）。
     */
    fun resumeResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "dwfResume"
        val sessionId = msg["sessionId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 sessionId")
        val runId = msg["runId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 runId")
        val name = msg["name"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        return try {
            val result = project.zCodeService().getClient()
                .resumeWorkflowRunViaV4(sessionId, runId, name)
            val fault = result["faultCode"]?.jsonPrimitive?.contentOrNull
            if (fault == null) {
                simpleResult(op, true, "已提交恢复（run $runId）")
            } else {
                val detail = result["message"]?.jsonPrimitive?.contentOrNull
                simpleResult(op, false, "CLI 拒绝恢复：$fault" + (detail?.let { "：$it" } ?: ""))
            }
        } catch (e: Exception) {
            log.warn("[dwf] resume failed: ${e.message}")
            simpleResult(op, false, cliError(e))
        }
    }

    // ============ 审批/输入链路的数据面标记（ZCodeServiceImpl 调用） ============

    /**
     * CreateWorkflow/AmendWorkflow 权限请求的附加载荷（官方形态见
     * bootstrap/src/zcode-protocol/interaction-broker.ts + permission-options.ts）：
     *
     * - 两工具均 `alwaysAsk:true` + `askOptions:{allowAlways:"session"}`；legacy v3 反向
     *   RPC 上 toLegacyPermissionOptionsPolicy 把它裁成 no-always-allow——options 只剩
     *   allow_once/deny。`noAlwaysAllow:true` 是这个形态的显式标记，webview 据此隐藏
     *   “记住本次选择”（数据面只标记，不改变应答构建）。
     * - `workflow` 预览字段从请求 input **宽容提取**（官方 create-workflow.ts 入参：
     *   `name`→title、`script`→script；description/mermaid 官方入参不存在，在场才带）。
     *   webview 据此渲染脚本预览；解析不出来时对象为空壳，不影响审批语义。
     *
     * @return 附加字段集（workflow + noAlwaysAllow）；非 workflow 工具返回 null
     */
    fun workflowApprovalExtras(toolName: String, input: JsonElement?): JsonObject? {
        if (toolName != CREATE_WORKFLOW_TOOL && toolName != AMEND_WORKFLOW_TOOL) return null
        val obj = input as? JsonObject
        val workflow = buildJsonObject {
            stringField(obj, "name", "title")?.let { put("title", it) }
            stringField(obj, "description")?.let { put("description", it) }
            stringField(obj, "mermaid")?.let { put("mermaid", it) }
            stringField(obj, "script")?.let { put("script", it) }
        }
        return buildJsonObject {
            put("workflow", workflow)
            put("noAlwaysAllow", true)
        }
    }

    /**
     * ResolveWorkflowQuestion 形态判定（run 内 ask 转人工，走 requestUserInput）。
     *
     * 官方语义（core/src/tool/handlers/resolve-workflow-question.ts）：升级问题以
     * `question_id`（qid 形如 `dwfq-...`）为标志字段；主代理转人工用的仍是普通
     * AskUserQuestion 通道（broker 只按 toolName 分流，无专用 kind）。因此宽容三路：
     * 1. toolName / schema.toolName 直接是 ResolveWorkflowQuestion（CLI 直发形态，预留）；
     * 2. input 带 question_id/qid 且值为 `dwfq-` 前缀；
     * 3. 问题文本 / prompt 里出现 `dwfq-` 标记（主代理转述时带入的 qid）。
     */
    fun isWorkflowQuestionRequest(toolName: String, params: JsonObject): Boolean {
        if (toolName == RESOLVE_WORKFLOW_QUESTION_TOOL) return true
        val schemaTool = (params["schema"] as? JsonObject)
            ?.get("toolName")?.jsonPrimitive?.contentOrNull
        if (schemaTool == RESOLVE_WORKFLOW_QUESTION_TOOL) return true
        if (hasWorkflowQid(params["input"])) return true
        params["prompt"]?.jsonPrimitive?.contentOrNull?.let {
            if (it.contains(WORKFLOW_QID_PREFIX)) return true
        }
        (params["questions"] as? JsonArray)?.forEach { q ->
            (q as? JsonObject)?.get("question")?.jsonPrimitive?.contentOrNull?.let {
                if (it.contains(WORKFLOW_QID_PREFIX)) return true
            }
        }
        return false
    }

    /** input 里的 qid 标志字段（官方字段名 question_id；qid 为宽容别名） */
    private fun hasWorkflowQid(input: JsonElement?): Boolean {
        val obj = input as? JsonObject ?: return false
        for (key in listOf("question_id", "qid")) {
            obj[key]?.jsonPrimitive?.contentOrNull?.let {
                if (it.startsWith(WORKFLOW_QID_PREFIX)) return true
            }
        }
        return false
    }

    // ============ 公共小件 ============

    /** workflows 前缀方法的工作区参数恒 project.basePath（本桥 op 契约不带工作区字段） */
    private fun workspacePath(project: Project): String = project.basePath ?: ""

    /** scope 可选透传（缺省 null = 官方默认 project；global 扫 ~/.zcode/workflows/） */
    private fun scopeOf(msg: JsonObject): String? =
        msg["scope"]?.jsonPrimitive?.contentOrNull?.takeIf { it == "global" || it == "project" }

    /** 按别名序取首个非空字符串字段（宽容提取用） */
    private fun stringField(obj: JsonObject?, vararg keys: String): String? {
        obj ?: return null
        for (key in keys) {
            obj[key]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }?.let { return it }
        }
        return null
    }

    /** workflows 前缀方法的判别联合失败分支 → 可读文本（reason 必带，detail/path 原文附注） */
    private fun failureText(result: JsonObject): String {
        val reason = result["reason"]?.jsonPrimitive?.contentOrNull ?: "unknown"
        val detail = result["detail"]?.jsonPrimitive?.contentOrNull
            ?: result["path"]?.jsonPrimitive?.contentOrNull
        return "CLI 拒绝：$reason" + (detail?.let { "（$it）" } ?: "")
    }

    /** 协议异常原文（ZCodeProtocolException message 自带 [code] 与服务端文本） */
    private fun cliError(e: Exception): String =
        "CLI 错误：${e.message ?: e.javaClass.simpleName}"

    private fun simpleResult(op: String, ok: Boolean, message: String?): JsonObject = buildJsonObject {
        put("op", op)
        put("ok", ok)
        message?.let { put("message", it) }
    }
}
