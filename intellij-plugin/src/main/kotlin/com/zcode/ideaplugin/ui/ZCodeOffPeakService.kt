package com.zcode.ideaplugin.ui

import com.intellij.ide.util.PropertiesComponent
import com.intellij.openapi.Disposable
import com.intellij.openapi.components.Service
import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.zcode.ideaplugin.protocol.OffPeakCreateResult
import com.zcode.ideaplugin.protocol.OffPeakListResult
import com.zcode.ideaplugin.protocol.OffPeakPort
import com.zcode.ideaplugin.protocol.OffPeakTaskSnapshot
import com.zcode.ideaplugin.protocol.model.PermissionMode
import com.zcode.ideaplugin.protocol.model.Workspace
import com.zcode.ideaplugin.zCodeService
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Off-Peak（闲时任务）宿主化服务（0.3.8 Wave2-C，op6）。
 *
 * 复制 [ZCodeScheduledMessageService] 的存储+调度+到点分派模式（PropertiesComponent
 * 持久化、单线程 sweep、墙钟判定抗睡眠），差异点按官方 offpeak-port.ts 语义：
 * - 任务模型：`{prompt, schedule?, status: queued→running→completed|failed}`——
 *   一次性，无人值守执行（官方 off-peak 即「闲时无人值守跑 prompt」）；schedule
 *   缺省 = 下一个闲时窗口起点（本地 [DEFAULT_OFFPEAK_HOUR] 点，额度低谷惯例）。
 * - 会话策略：官方「会话内创建绑定当前会话，派发时 resume 本会话执行」——
 *   boundSessionId 存在即 resume+send；无绑定（webview 手工建/反向请求无会话上下文）
 *   按官方缺省解析（yolo 模式新会话）headless 执行，完成通知 + 打开会话标签。
 * - 绑定守卫（官方 OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR 同语义）：一会话一未终态
 *   任务，任务终结后可再建。递归防护（activeOffPeakTaskId）是 CLI 侧会话运行态，
 *   宿主不可见——不在本层实现（见类尾「协议缺口」注记）。
 *
 * **协议缺口注记**：ZCodeProtocolClient.handleServerRequest 尚未分派
 * offPeak/create|offPeak/list（落 -32601），protocol-client 归 W2-A/W2-C 主控所有，
 * 本文件只备好 [handleOffPeakRequest]（签名对齐 automationRequestHandler 模式），
 * protocol-client 补挂钩点后在 ZCodeServiceImpl 注册即通。
 *
 * op 契约（webview W2-B，响应 op = 请求 op 回显）：
 *   offPeakList   {} → { op, items:[{id,prompt,schedule?,nextRunAt?,status}] }
 *   offPeakCreate {prompt, schedule?} → { op, ok, message? }
 */
@Service(Service.Level.PROJECT)
class ZCodeOffPeakService(private val project: Project) : Disposable {

    companion object {
        private val log = Logger.getInstance(ZCodeOffPeakService::class.java)

        /** PropertiesComponent 存储 key（project 级，JSON 数组） */
        const val STORAGE_KEY = "zcode.offPeakTasks.v1"

        /** sweep 周期（对齐 ZCodeScheduledMessageService；墙钟判定抗睡眠） */
        private const val SWEEP_PERIOD_MS = 20_000L

        /** schedule 缺省时的闲时窗口起点（本地时区每日 2 点=额度低谷惯例） */
        const val DEFAULT_OFFPEAK_HOUR = 2

        /** 已终态条目在 list 应答里的保留上限（新插头，超出丢最旧） */
        private const val HISTORY_MAX = 20

        fun getInstance(project: Project): ZCodeOffPeakService =
            project.getService(ZCodeOffPeakService::class.java)

        // ============ 纯逻辑（单测直接覆盖） ============

        /**
         * schedule 宽容解析（→ 触发时刻 epoch ms）：
         * - ISO-8601（含 ISO_LOCAL "yyyy-MM-dd'T'HH:mm[:ss]"）；
         * - epoch 毫秒纯数字串；
         * - "HH:mm"（今日已过取明日）/"yyyy-MM-dd HH:mm"（本地时区）。
         * 空/非法回 null（调用方按缺省窗口处理或报错）。
         */
        fun parseSchedule(raw: String?, now: Long): Long? {
            val s = raw?.trim().takeUnless { it.isNullOrBlank() } ?: return null
            s.toLongOrNull()?.let { return it }
            val zone = ZoneId.systemDefault()
            runCatching { return Instant.parse(s).toEpochMilli() }
            for (pattern in listOf("yyyy-MM-dd'T'HH:mm[:ss]", "yyyy-MM-dd HH:mm")) {
                runCatching {
                    val f = DateTimeFormatter.ofPattern(pattern)
                    return LocalDateTime.parse(s, f).atZone(zone).toInstant().toEpochMilli()
                }
            }
            runCatching {
                val hm = LocalTime.parse(s, DateTimeFormatter.ofPattern("HH:mm"))
                var date = LocalDate.now(zone)
                if (!date.atTime(hm).atZone(zone).toInstant().toEpochMilli().let { it > now }) {
                    date = date.plusDays(1)
                }
                return date.atTime(hm).atZone(zone).toInstant().toEpochMilli()
            }
            return null
        }

        /** schedule 缺省时下一个闲时窗口起点（本地时区 [DEFAULT_OFFPEAK_HOUR] 点；今日未到取今日） */
        fun defaultFireAt(now: Long): Long {
            val zone = ZoneId.systemDefault()
            var date = LocalDate.now(zone)
            var at = date.atTime(DEFAULT_OFFPEAK_HOUR, 0).atZone(zone).toInstant().toEpochMilli()
            if (at <= now) {
                date = date.plusDays(1)
                at = date.atTime(DEFAULT_OFFPEAK_HOUR, 0).atZone(zone).toInstant().toEpochMilli()
            }
            return at
        }

        fun itemsToJson(list: List<Item>): JsonArray = buildJsonArray {
            list.forEach { t ->
                add(
                    buildJsonObject {
                        put("id", t.id)
                        put("prompt", t.prompt)
                        put("sessionId", t.sessionId)
                        put("workspacePath", t.workspacePath)
                        put("fireAt", t.fireAt)
                        put("status", t.status)
                        put("createdAt", t.createdAt)
                        t.title?.let { put("title", it) }
                        t.scheduleRaw?.let { put("schedule", it) }
                    }
                )
            }
        }

        fun parseItems(raw: String?): List<Item> {
            if (raw.isNullOrBlank()) return emptyList()
            return try {
                Json.parseToJsonElement(raw).jsonArray.mapNotNull { el ->
                    val o = el as? JsonObject ?: return@mapNotNull null
                    val id = o["id"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                    val prompt = o["prompt"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                    Item(
                        id = id,
                        prompt = prompt,
                        sessionId = o["sessionId"]?.jsonPrimitive?.contentOrNull ?: "",
                        workspacePath = o["workspacePath"]?.jsonPrimitive?.contentOrNull ?: "",
                        fireAt = o["fireAt"]?.jsonPrimitive?.longOrNull ?: 0L,
                        status = o["status"]?.jsonPrimitive?.contentOrNull ?: Item.STATUS_QUEUED,
                        createdAt = o["createdAt"]?.jsonPrimitive?.longOrNull ?: 0L,
                        title = o["title"]?.jsonPrimitive?.contentOrNull,
                        scheduleRaw = o["schedule"]?.jsonPrimitive?.contentOrNull,
                    )
                }
            } catch (_: Exception) {
                emptyList()
            }
        }
    }

    /** 闲时任务（一次性；终态保留作历史，超 [HISTORY_MAX] 淘汰最旧） */
    data class Item(
        val id: String,
        val prompt: String,
        /** 绑定会话（官方 boundSessionId；空 = headless 新会话执行） */
        val sessionId: String,
        val workspacePath: String,
        val fireAt: Long,
        /** queued | running | completed | failed（官方词表子集，cancelled 经 cancel 转终态语义） */
        val status: String,
        val createdAt: Long,
        val title: String? = null,
        /** 用户原始 schedule 输入（展示回显用） */
        val scheduleRaw: String? = null,
    ) {
        companion object {
            const val STATUS_QUEUED = "queued"
            const val STATUS_RUNNING = "running"
            const val STATUS_COMPLETED = "completed"
            const val STATUS_FAILED = "failed"
        }
    }

    private val items = CopyOnWriteArrayList<Item>()

    private val executor = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "ZCode-OffPeak-Sweep").apply { isDaemon = true }
    }

    init {
        loadFromStorage()
        Disposer.register(this) { executor.shutdownNow() }
        executor.scheduleWithFixedDelay({ sweepSafely() }, SWEEP_PERIOD_MS / 2, SWEEP_PERIOD_MS, TimeUnit.MILLISECONDS)
        log.info("[off-peak] service initialized, tasks=${items.size}")
    }

    // ============ webview op 入口（ZCodeToolWindowPanel 分发，pooled thread） ============

    /** op:offPeakList——`{items:[{id,prompt,schedule?,nextRunAt?,status}]}`（未终态在前） */
    fun listResponse(): JsonObject = buildJsonObject {
        put("op", "offPeakList")
        put("items", buildJsonArray {
            items.sortedWith(compareBy({ terminalRank(it.status) }, { it.fireAt })).forEach { t ->
                add(
                    buildJsonObject {
                        put("id", t.id)
                        put("prompt", t.prompt)
                        t.scheduleRaw?.let { put("schedule", it) }
                        put("nextRunAt", t.fireAt)
                        put("status", t.status)
                    }
                )
            }
        })
    }

    private fun terminalRank(status: String): Int =
        if (status == Item.STATUS_QUEUED || status == Item.STATUS_RUNNING) 0 else 1

    /** op:offPeakCreate——`{prompt, schedule?}` → `{ok, message?}` */
    fun createResponse(msg: JsonObject): JsonObject {
        val op = "offPeakCreate"
        val prompt = msg["prompt"]?.jsonPrimitive?.contentOrNull?.trim()
        if (prompt.isNullOrEmpty()) {
            return buildJsonObject { put("op", op); put("ok", false); put("message", "缺少 prompt") }
        }
        val scheduleRaw = msg["schedule"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() }
        val now = System.currentTimeMillis()
        val fireAt = if (scheduleRaw != null) {
            parseSchedule(scheduleRaw, now) ?: return buildJsonObject {
                put("op", op); put("ok", false)
                put("message", "schedule 无法解析（支持 ISO 日期时间 / epoch 毫秒 / HH:mm / yyyy-MM-dd HH:mm）")
            }
        } else {
            defaultFireAt(now)
        }
        val sessionId = msg["sessionId"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() } ?: ""
        if (sessionId.isNotBlank() && hasPendingForSession(sessionId)) {
            return buildJsonObject {
                put("op", op); put("ok", false)
                put("message", "该会话已有未完成的闲时任务，等它结束（或先取消）后再创建")
            }
        }
        val item = Item(
            id = "offpeak_${now}_${(100..999).random()}",
            prompt = prompt,
            sessionId = sessionId,
            workspacePath = msg["workspacePath"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                ?: project.basePath ?: "",
            fireAt = maxOf(fireAt, now + 10_000),
            status = Item.STATUS_QUEUED,
            createdAt = now,
            title = msg["title"]?.jsonPrimitive?.contentOrNull?.trim()?.takeIf { it.isNotEmpty() },
            scheduleRaw = scheduleRaw,
        )
        items.add(0, item)
        trimHistory()
        persist()
        log.info("[off-peak] created id=${item.id} fireAt=${item.fireAt} session=${item.sessionId.ifBlank { "<headless>" }}")
        return buildJsonObject { put("op", op); put("ok", true) }
    }

    /** 该会话是否已有未终态任务（官方绑定守卫同语义） */
    private fun hasPendingForSession(sessionId: String): Boolean =
        items.any { it.sessionId == sessionId && (it.status == Item.STATUS_QUEUED || it.status == Item.STATUS_RUNNING) }

    /** Item → 官方协议快照（offPeak/create 应答与 list 行共用，字段面严格对齐 strict zod） */
    private fun itemToSnapshot(t: Item): OffPeakTaskSnapshot = OffPeakTaskSnapshot(
        offPeakTaskId = t.id,
        title = t.title ?: t.prompt.lineSequence().firstOrNull()?.take(24) ?: t.id,
        status = t.status,
        queuePosition = if (t.status == Item.STATUS_QUEUED) queuePosition(t) else null,
        sessionId = t.sessionId.takeIf { it.isNotBlank() },
        createdAt = t.createdAt,
    )

    private fun queuePosition(t: Item): Int =
        1 + items.count { it.status == Item.STATUS_QUEUED && it.fireAt < t.fireAt }

    // ============ automation/* 同族的宿主反向请求入口 ============
    //
    // ⚠ 当前 ZCodeProtocolClient.handleServerRequest 未分派 offPeak/create|offPeak/list
    // （-32601），本入口暂由测试/主控补挂钩点后接线；签名与 automationRequestHandler
    // 一致：反向请求线程调用（本地存储读写 + 到点才发 RPC，勿在 EDT）。

    /**
     * offPeak/create | offPeak/list 统一入口。
     * create 业务拒绝回 [OffPeakCreateResult.failure]（client_validation 分类，模型可见），
     * 不抛异常——不应答会让 CLI 挂到超时。
     */
    fun handleOffPeakRequest(method: String, params: JsonObject): JsonObject = when (method) {
        OffPeakPort.METHOD_CREATE -> handleReverseCreate(params)
        OffPeakPort.METHOD_LIST -> OffPeakListResult.ok(items.map { itemToSnapshot(it) })
        else -> OffPeakCreateResult.failure(
            OffPeakPort.FailureStage.CLIENT_VALIDATION,
            OffPeakPort.ErrorCategory.CLIENT_VALIDATION,
            "未实现的 offPeak 方法: $method",
        )
    }

    private fun handleReverseCreate(params: JsonObject): JsonObject {
        val parsed = com.zcode.ideaplugin.protocol.OffPeakCreateParams.fromJson(params)
            ?: return OffPeakCreateResult.failure(
                OffPeakPort.FailureStage.CLIENT_VALIDATION,
                OffPeakPort.ErrorCategory.CLIENT_VALIDATION,
                "invalid_params",
            )
        val boundSessionId = parsed.boundSessionId?.takeIf { it.isNotBlank() }
        // 绑定守卫：本会话已有未终态闲时任务（官方 OFF_PEAK_CREATE_IN_BOUND_SESSION_ERROR）
        if (boundSessionId != null && hasPendingForSession(boundSessionId)) {
            return OffPeakCreateResult.failure(
                OffPeakPort.FailureStage.CLIENT_VALIDATION,
                OffPeakPort.ErrorCategory.CLIENT_VALIDATION,
                "in_bound_session",
            )
        }
        val now = System.currentTimeMillis()
        val item = Item(
            id = "offpeak_${now}_${(100..999).random()}",
            prompt = parsed.prompt,
            sessionId = boundSessionId ?: "",
            workspacePath = project.basePath ?: "",
            fireAt = defaultFireAt(now),
            status = Item.STATUS_QUEUED,
            createdAt = now,
            title = parsed.title.takeIf { it.isNotBlank() },
        )
        items.add(0, item)
        trimHistory()
        persist()
        log.info("[off-peak] created via AI id=${item.id} session=${item.sessionId.ifBlank { "<headless>" }}")
        return OffPeakCreateResult.ok(itemToSnapshot(item))
    }

    // ============ 扫描与分派 ============

    private fun sweepSafely() {
        try {
            sweep(System.currentTimeMillis())
        } catch (e: Exception) {
            log.warn("[off-peak] sweep failed: ${e.message}")
        }
    }

    internal fun sweep(now: Long) {
        items.filter { it.status == Item.STATUS_QUEUED && it.fireAt <= now }.forEach { dispatch(it) }
    }

    /**
     * 到点分派（无人值守）：绑定会话 → resume + send；无绑定 → yolo 新会话 headless
     * send（官方缺省解析：yolo / 会话模型）。send 成功即 completed（回合由 CLI 自跑，
     * 无人值守语义不跟踪 turn 终态——失败重试一次默认模型后仍败记 failed）。
     * 派发前置 running 态防 sweep 重入；任何异常记 failed 不再重试（避免风暴）。
     */
    private fun dispatch(item: Item) {
        if (!markRunning(item.id)) return
        val sent = try {
            val client = project.zCodeService().getClient()
            val sid = if (item.sessionId.isNotBlank()) {
                try {
                    client.send(item.sessionId, item.prompt, item.workspacePath)
                } catch (e: com.zcode.ideaplugin.protocol.ZCodeProtocolException) {
                    val cold = e.message?.contains("-32004") == true ||
                        e.message?.contains("Session is not active", ignoreCase = true) == true
                    if (cold) {
                        client.resume(item.sessionId, Workspace(item.workspacePath))
                        client.send(item.sessionId, item.prompt, item.workspacePath)
                    } else {
                        throw e
                    }
                }
                item.sessionId
            } else {
                val sid = client.createSession(Workspace(item.workspacePath), PermissionMode.YOLO)
                client.send(sid, item.prompt, item.workspacePath)
                sid
            }
            sid
        } catch (e: Exception) {
            log.warn("[off-peak] dispatch failed id=${item.id}: ${e.message}")
            null
        }
        if (sent != null) {
            settle(item.id, Item.STATUS_COMPLETED)
            ZCodeNotifyService.notifyScheduledFired(project, sent, item.prompt)
            openSessionTabOnEdt(sent)
            log.info("[off-peak] dispatched id=${item.id} session=$sent")
        } else {
            settle(item.id, Item.STATUS_FAILED)
        }
    }

    /** CAS 式置 running（失败=已被并发路径处理，跳过） */
    private fun markRunning(id: String): Boolean {
        val idx = items.indexOfFirst { it.id == id && it.status == Item.STATUS_QUEUED }
        if (idx < 0) return false
        items[idx] = items[idx].copy(status = Item.STATUS_RUNNING)
        persist()
        return true
    }

    private fun settle(id: String, status: String) {
        val idx = items.indexOfFirst { it.id == id }
        if (idx < 0) return
        items[idx] = items[idx].copy(status = status)
        trimHistory()
        persist()
    }

    /** 终态历史裁剪（未终态永不裁） */
    private fun trimHistory() {
        val terminal = items.filter { it.status != Item.STATUS_QUEUED && it.status != Item.STATUS_RUNNING }
        if (terminal.size > HISTORY_MAX) {
            val doomed = terminal.sortedBy { it.createdAt }.take(terminal.size - HISTORY_MAX).map { it.id }.toSet()
            items.removeIf { it.id in doomed }
        }
    }

    private fun openSessionTabOnEdt(sessionId: String) {
        com.intellij.openapi.application.ApplicationManager.getApplication().invokeLater {
            if (project.isDisposed) return@invokeLater
            try {
                ZCodeToolWindowFactory.openSessionTab(project, sessionId)
            } catch (e: Exception) {
                log.warn("[off-peak] open session tab failed: ${e.message}")
            }
        }
    }

    // ============ 存储与广播 ============

    private fun persist() {
        try {
            PropertiesComponent.getInstance(project)
                .setValue(STORAGE_KEY, Json.encodeToString(JsonArray.serializer(), itemsToJson(items)))
        } catch (e: Exception) {
            log.warn("[off-peak] persist failed: ${e.message}")
        }
    }

    private fun loadFromStorage() {
        try {
            val raw = PropertiesComponent.getInstance(project).getValue(STORAGE_KEY) ?: return
            items.addAll(parseItems(raw).map {
                // 重启恢复：running 悬挂（dispatch 中进程死）回落 queued 重派
                if (it.status == Item.STATUS_RUNNING) it.copy(status = Item.STATUS_QUEUED) else it
            })
        } catch (e: Exception) {
            log.warn("[off-peak] load failed: ${e.message}")
        }
    }

    /** 测试/诊断用快照 */
    internal fun snapshot(): List<Item> = items.toList()

    override fun dispose() {
        // executor 关闭在 init 里 Disposer.register（保证先于服务字段回收）
    }
}
