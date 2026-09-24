package com.zcode.ideaplugin.ui

import com.intellij.openapi.components.Service
import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.project.Project
import com.zcode.ideaplugin.protocol.model.SessionEvent
import com.zcode.ideaplugin.zCodeService
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * 后台任务统一注册表（0.3.8 Wave2-C，op5）：消费 legacy session/event 流里的
 * background_task_started / background_task_updated / background_task_completed，
 * 内存保留最近 [MAX_TASKS]=200 条，聚合给 webview「后台任务面板」。
 *
 * 聚合源（对齐任务契约）：
 * ① 事件流 background_task_*（本类，ZCodeServiceImpl 注册 global listener 分发进来）；
 * ② session/subagents 补充 agent 类（快照时对已知会话逐个查询，running 条目并入）；
 * ③ best-effort：v4/conversation/workflowRuns 补充 dynamic_workflow 类（v3 协议侧
 *   dynamic_workflow_run_progress 被 shouldExposeSessionEventToProtocol 剥离收不到
 *   事件，只能走权威投影查询；会话集为空/CLI 无 v4 面时静默跳过）。
 *
 * 官方 BackgroundTaskPayloadBase（contracts session.events.ts）：
 * `{taskId, toolCallId?, toolName?, taskKind?: "bash"|"subagent"|"workflow",
 *   childSessionId?, command?, description?, status: "running"|"completed"|"failed"|
 *   "timed_out"|"cancelled"|"spawn_error"|"lost", startedAt?, completedAt?, …}`。
 *
 * op 契约（webview W2-B，响应 op = 请求 op 回显）：
 *   backgroundTasksSnapshot {} → { op, tasks: [{taskId, kind: 'agent'|'bash'|'workflow'|
 *       'dynamic_workflow'|'monitor_mcp', title, status:'running'|'done'|'failed',
 *       startedAt?, sessionId?}] }
 *   backgroundTaskCancel {taskId, sessionId?} → { op, ok, message? }
 *       —— 有 sessionId 走 v4 cancelBackgroundWork（workId ≡ taskId）；无会话的
 *       本地 bash 任务返回 ok:false「不支持取消本地任务」（如实）。
 */
@Service(Service.Level.PROJECT)
class BackgroundTaskRegistry(private val project: Project) {

    companion object {
        private val log = Logger.getInstance(BackgroundTaskRegistry::class.java)

        /** 内存保留上限（最近 N 条，超出丢最旧——新 started 插头） */
        const val MAX_TASKS = 200

        /** 快照补查会话数上限（subagents/workflowRuns 逐会话 RPC，防风暴） */
        private const val MAX_PROBE_SESSIONS = 8

        fun getInstance(project: Project): BackgroundTaskRegistry =
            project.getService(BackgroundTaskRegistry::class.java)

        // ============ 纯映射（单测可直接覆盖） ============

        /** 官方 BackgroundTaskStatus → 面板三态：cancelled 是用户止损不算失败 */
        fun mapStatus(status: String): String = when (status) {
            "running" -> "running"
            "completed", "cancelled" -> "done"
            else -> "failed" // failed / timed_out / spawn_error / lost
        }

        /** taskKind/toolName → 面板 kind 词表 */
        fun mapKind(taskKind: String?, toolName: String?): String {
            taskKind?.let {
                return when (it) {
                    "subagent" -> "agent"
                    "bash" -> "bash"
                    "workflow" -> "workflow"
                    else -> it
                }
            }
            val tool = toolName ?: return "bash"
            return when {
                tool.contains("monitor", ignoreCase = true) -> "monitor_mcp"
                tool.contains("workflow", ignoreCase = true) -> "workflow"
                tool.contains("agent", ignoreCase = true) -> "agent"
                else -> "bash"
            }
        }

        /** 任务标题：description → command → toolName → taskId（截 120） */
        fun taskTitle(payload: JsonObject, taskId: String): String {
            val raw = payload["description"]?.jsonPrimitive?.contentOrNull
                ?: payload["command"]?.jsonPrimitive?.contentOrNull
                ?: payload["toolName"]?.jsonPrimitive?.contentOrNull
                ?: taskId
            return if (raw.length <= 120) raw else raw.take(120) + "…"
        }

        /** startedAt 宽容解析：epoch 毫秒数字或 ISO-8601 字符串，失败回 null */
        fun parseStartedAt(v: kotlinx.serialization.json.JsonElement?): Long? {
            val p = v as? JsonPrimitive ?: return null
            p.longOrNull?.let { return it }
            return try {
                java.time.Instant.parse(p.contentOrNull).toEpochMilli()
            } catch (_: Exception) {
                null
            }
        }

        private const val EV_STARTED = "background_task_started"
        private const val EV_UPDATED = "background_task_updated"
        private const val EV_COMPLETED = "background_task_completed"
    }

    /** 注册表条目（taskId 为键；sourceSessionId=事件归属会话，供取消路由） */
    data class Entry(
        val taskId: String,
        val kind: String,
        val title: String,
        val status: String,
        val startedAt: Long?,
        val sessionId: String?,
        /** childSessionId（subagent 类任务的子会话，展示优先于父会话） */
        val childSessionId: String?,
        val cancellable: Boolean,
        val updatedAt: Long,
    )

    private val tasks = java.util.concurrent.ConcurrentLinkedDeque<Entry>()

    /** 已见会话（subagents/workflowRuns 补查的目标集，最近优先） */
    private val seenSessions = LinkedHashSet<String>()

    // ============ 事件入口（global listener 分发，协议线程调用） ============

    fun onEvent(event: SessionEvent) {
        try {
            when (event.type) {
                EV_STARTED, EV_UPDATED, EV_COMPLETED -> onBackgroundTaskEvent(event)
            }
        } catch (e: Exception) {
            log.warn("[bg-tasks] event consume failed (${event.type}): ${e.message}")
        }
    }

    private fun onBackgroundTaskEvent(event: SessionEvent) {
        val p = event.payload
        val taskId = p["taskId"]?.jsonPrimitive?.contentOrNull ?: return
        if (event.sessionId.isNotBlank()) {
            synchronized(seenSessions) {
                seenSessions.remove(event.sessionId)
                seenSessions.add(event.sessionId)
            }
        }
        val status = when (event.type) {
            EV_COMPLETED -> p["status"]?.jsonPrimitive?.contentOrNull ?: "completed"
            else -> p["status"]?.jsonPrimitive?.contentOrNull ?: "running"
        }
        val existing = tasks.firstOrNull { it.taskId == taskId }
        val merged = Entry(
            taskId = taskId,
            kind = existing?.kind ?: mapKind(
                p["taskKind"]?.jsonPrimitive?.contentOrNull,
                p["toolName"]?.jsonPrimitive?.contentOrNull,
            ),
            title = if (event.type == EV_STARTED) taskTitle(p, taskId) else existing?.title ?: taskTitle(p, taskId),
            status = mapStatus(status),
            startedAt = existing?.startedAt ?: parseStartedAt(p["startedAt"]),
            sessionId = existing?.sessionId ?: event.sessionId.takeIf { it.isNotBlank() },
            childSessionId = p["childSessionId"]?.jsonPrimitive?.contentOrNull
                ?: existing?.childSessionId,
            cancellable = p["cancellable"]?.jsonPrimitive?.booleanOrNull ?: existing?.cancellable ?: true,
            updatedAt = System.currentTimeMillis(),
        )
        tasks.removeIf { it.taskId == taskId }
        tasks.addFirst(merged)
        // 上限裁剪：从最旧端移除（新任务在头部）
        var excess = tasks.size - MAX_TASKS
        if (excess > 0) {
            val drop = ArrayList<Entry>(excess)
            val oldest = tasks.descendingIterator()
            while (excess-- > 0 && oldest.hasNext()) drop.add(oldest.next())
            drop.forEach { victim -> tasks.remove(victim) }
        }
    }

    // ============ op=backgroundTasksSnapshot 应答 ============

    /**
     * 聚合快照：注册表（事件源）+ session/subagents 补充 agent 类 + workflowRuns
     * 补充 dynamic_workflow 类。补查逐会话 RPC 失败静默跳过（面板只少一类，不整页失败）。
     */
    fun snapshotResponse(): JsonObject {
        val byId = LinkedHashMap<String, Entry>()
        // 补查会话集：事件见过的会话 + 当前激活面板会话（最近优先，封顶）
        val probeSessions = synchronized(seenSessions) { seenSessions.toList().asReversed() }
            .toMutableList()
        project.zCodeService().getActivePanel()?.getCurrentSessionIdForPersist()?.let {
            if (it !in probeSessions) probeSessions.add(0, it)
        }
        val probes = probeSessions.take(MAX_PROBE_SESSIONS)
        val client = try {
            project.zCodeService().getClient()
        } catch (_: Exception) {
            null
        }
        if (client != null) {
            for (sid in probes) {
                supplementSubagents(client, sid, byId)
                supplementWorkflowRuns(client, sid, byId)
            }
        }
        tasks.forEach { if (it.taskId !in byId) byId[it.taskId] = it }
        return buildJsonObject {
            put("op", "backgroundTasksSnapshot")
            put("tasks", buildJsonArray {
                byId.values.take(MAX_TASKS).forEach { e ->
                    add(
                        buildJsonObject {
                            put("taskId", e.taskId)
                            put("kind", e.kind)
                            put("title", e.title)
                            put("status", e.status)
                            e.startedAt?.let { put("startedAt", it) }
                            (e.childSessionId ?: e.sessionId)?.takeIf { it.isNotBlank() }
                                ?.let { put("sessionId", it) }
                        }
                    )
                }
            })
        }
    }

    /** session/subagents running 条目 → agent 类任务（taskId=子会话 id） */
    private fun supplementSubagents(
        client: com.zcode.ideaplugin.protocol.ZCodeProtocolClient,
        sessionId: String,
        byId: MutableMap<String, Entry>,
    ) {
        try {
            val running = client.subagents(sessionId)["running"] as? JsonArray ?: return
            running.forEach { el ->
                val o = el as? JsonObject ?: return@forEach
                val child = o["childSessionId"]?.jsonPrimitive?.contentOrNull
                    ?: o["sessionId"]?.jsonPrimitive?.contentOrNull
                    ?: o["agentSessionId"]?.jsonPrimitive?.contentOrNull ?: return@forEach
                if (child in byId) return@forEach
                val name = o["name"]?.jsonPrimitive?.contentOrNull
                    ?: o["agentName"]?.jsonPrimitive?.contentOrNull
                    ?: o["description"]?.jsonPrimitive?.contentOrNull
                    ?: o["summary"]?.jsonPrimitive?.contentOrNull
                byId[child] = Entry(
                    taskId = child,
                    kind = "agent",
                    title = name ?: "subagent",
                    status = "running",
                    startedAt = parseStartedAt(o["startedAt"] ?: o["createdAt"]),
                    sessionId = sessionId,
                    childSessionId = child,
                    cancellable = true,
                    updatedAt = System.currentTimeMillis(),
                )
            }
        } catch (_: Exception) {
            // 老会话冷读失败（未激活/已删）属常态，静默
        }
    }

    /** v4 workflowRuns → dynamic_workflow 类任务（resumable/终态 run 不重复计入 running） */
    private fun supplementWorkflowRuns(
        client: com.zcode.ideaplugin.protocol.ZCodeProtocolClient,
        sessionId: String,
        byId: MutableMap<String, Entry>,
    ) {
        try {
            val runs = client.workflowRunsViaV4(sessionId, limit = 20)["runs"] as? JsonArray ?: return
            runs.forEach { el ->
                val o = el as? JsonObject ?: return@forEach
                val runId = o["runId"]?.jsonPrimitive?.contentOrNull ?: return@forEach
                if (runId in byId) return@forEach
                val rawStatus = o["status"]?.jsonPrimitive?.contentOrNull ?: return@forEach
                byId[runId] = Entry(
                    taskId = runId,
                    kind = "dynamic_workflow",
                    title = o["label"]?.jsonPrimitive?.contentOrNull ?: "workflow run",
                    status = mapStatus(rawStatus),
                    startedAt = parseStartedAt(o["updatedAt"]),
                    sessionId = sessionId,
                    childSessionId = null,
                    cancellable = rawStatus == "running",
                    updatedAt = System.currentTimeMillis(),
                )
            }
        } catch (_: Exception) {
            // CLI 无 v4 面（-32601）或会话冷读失败：动态工作流类静默缺席
        }
    }

    // ============ op=backgroundTaskCancel 应答 ============

    /**
     * 取消后台任务：sessionId+taskId → v4 cancelBackgroundWork（workId ≡ taskId ≡ runId）。
     * 无 sessionId（本地 bash 任务，CLI 未派发会话）如实回「不支持取消本地任务」。
     */
    fun cancelResponse(msg: JsonObject): JsonObject {
        val op = "backgroundTaskCancel"
        val taskId = msg["taskId"]?.jsonPrimitive?.contentOrNull
            ?: return buildJsonObject { put("op", op); put("ok", false); put("message", "缺少 taskId") }
        val sessionId = msg["sessionId"]?.jsonPrimitive?.contentOrNull
            ?: tasks.firstOrNull { it.taskId == taskId }?.let { it.childSessionId ?: it.sessionId }
        if (sessionId.isNullOrBlank()) {
            return buildJsonObject {
                put("op", op)
                put("ok", false)
                put("message", "不支持取消本地任务（无关联会话；请在对应终端/进程自行结束）")
            }
        }
        return try {
            val client = project.zCodeService().getClient()
            val result = client.cancelBackgroundWorkViaV4(sessionId, taskId)
            val fault = result["faultCode"]?.jsonPrimitive?.contentOrNull
            if (fault == null) {
                buildJsonObject { put("op", op); put("ok", true) }
            } else {
                buildJsonObject {
                    put("op", op)
                    put("ok", false)
                    put("message", "CLI 拒绝取消：$fault")
                }
            }
        } catch (e: Exception) {
            log.warn("[bg-tasks] cancel failed task=$taskId session=$sessionId: ${e.message}")
            buildJsonObject {
                put("op", op)
                put("ok", false)
                put("message", "取消请求失败：${e.message ?: e.javaClass.simpleName}")
            }
        }
    }

    /** 测试/诊断用快照 */
    internal fun entries(): List<Entry> = tasks.toList()
}
