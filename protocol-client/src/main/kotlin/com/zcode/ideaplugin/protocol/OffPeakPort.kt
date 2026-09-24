package com.zcode.ideaplugin.protocol

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Off-Peak（闲时任务）反向协议类型定义——offPeak/create | offPeak/list（CLI→宿主请求）。
 *
 * 官方真源（foxland/ZCode）：
 * - `packages/shared/src/zcode-protocol/index.ts`：zcodeOffPeakCreateParamsSchema /
 *   zcodeOffPeakCreateResultSchema / zcodeOffPeakListResultSchema /
 *   zcodeOffPeakTaskSnapshotSchema（strict zod，字段名即 wire 契约）
 * - `apps/zcode-cli/packages/bootstrap/src/zcode-protocol/offpeak-port.ts`：CLI 侧
 *   守卫语义（防闲时轮递归创建 / 一会话一未终态任务，查询失败 fail-closed）
 *
 * 宿主化模式（对齐 automationRequestHandler → ZCodeScheduledMessageService 的已验证
 * 先例，见 docs/protocol-alignment.md §三）：
 * 1. 宿主实现任务存储与闲时派发调度（到点以 `session/send` 携带
 *    `{offPeakTaskId, offPeakRunType:"init"|"resume"}` 派发绑定会话）；
 * 2. ZCodeProtocolClient.handleServerRequest 增设 offPeak/create 与 offPeak/list 分派
 *    （当前未分派，落 -32601——模型 OffPeakCreate 工具报错；接线时复用 automation 分支的
 *    reverseRequestExecutor 异步模式，禁止卡 reader 线程）；
 * 3. 应答一律异步：create 失败也**必须**应答 failure 分类（不应答会让 CLI 挂到超时）；
 * 4. workspace 由 CLI 从当前 session 注入端注入、boundSessionId 由 CLI 端口填入，
 *    宿主侧**不消费也不回填**这两者；协议快照不暴露 serverTicketId（跨边界禁带）。
 *
 * 本文件 0.3.8 Wave2-A 仅落类型与 wire 构造器（供 intellij-plugin 侧宿主实现），
 * 不含 handler。
 */
object OffPeakPort {

    /** 反向方法名（handleServerRequest 分派键） */
    const val METHOD_CREATE = "offPeak/create"
    const val METHOD_LIST = "offPeak/list"

    /** permissionMode 产品四档（zcodeOffPeakPermissionModeSchema；缺省解析在宿主：yolo / allowed_models 末位 / 最高推理档） */
    object PermissionMode {
        const val BUILD = "build"
        const val EDIT = "edit"
        const val PLAN = "plan"
        const val YOLO = "yolo"
        val ALL = setOf(BUILD, EDIT, PLAN, YOLO)
    }

    /** 任务状态词表（zcodeOffPeakTaskSnapshotSchema.status） */
    object TaskStatus {
        const val QUEUED = "queued"
        const val PAUSED = "paused"
        const val RUNNING = "running"
        const val COMPLETED = "completed"
        const val FAILED = "failed"
        const val CANCELLED = "cancelled"

        /** 终态判定（CLI 端口绑定守卫同款：终态后同会话可再建新任务） */
        fun isTerminal(status: String): Boolean =
            status == COMPLETED || status == FAILED || status == CANCELLED
    }

    /** create 失败阶段（zcodeOffPeakCreateResultSchema 判别联合的 failure 分支） */
    object FailureStage {
        const val CLIENT_VALIDATION = "client_validation"
        const val TICKET_REQUEST = "ticket_request"
        const val LOCAL_PERSIST = "local_persist"
    }

    /** create 失败分类（错误不降级为字符串，CLI 侧 handler 按分类翻译文案） */
    object ErrorCategory {
        const val CLIENT_VALIDATION = "client_validation"
        const val ELIGIBILITY_3101 = "eligibility_3101"
        const val QUOTA_3103 = "quota_3103"
        const val NETWORK = "network"
        const val INVALID_RESPONSE = "invalid_response"
        const val LOCAL_PERSIST = "local_persist"
        const val UNKNOWN = "unknown"

        /** 模型白名单预校失败复用 client_validation 分类 + 固定 errorCode（官方约定） */
        const val ERROR_CODE_MODEL_NOT_ALLOWED = "model_not_allowed"
    }
}

/**
 * offPeak/create 请求参数（CLI→宿主）。
 *
 * 官方 zcodeOffPeakCreateParamsSchema（strict）：`{title, prompt, permissionMode?,
 * model?, thoughtLevel?, boundSessionId?}`——title/prompt 必填非空；boundSessionId
 * 是 CLI 端口填入的会话绑定（对齐 automation/create 的 targetTaskId），宿主按它
 * 做"一会话一未终态任务"守卫与到点派发（resume 本会话执行）。
 */
data class OffPeakCreateParams(
    val title: String,
    val prompt: String,
    val permissionMode: String? = null,
    val model: String? = null,
    val thoughtLevel: String? = null,
    val boundSessionId: String? = null,
) {
    companion object {
        /** 从反向请求 params 解析（形状不符回 null，宿主按 client_validation 拒绝） */
        fun fromJson(params: JsonObject): OffPeakCreateParams? {
            return try {
                OffPeakCreateParams(
                    title = params["title"]?.jsonPrimitive?.content ?: return null,
                    prompt = params["prompt"]?.jsonPrimitive?.content ?: return null,
                    permissionMode = params["permissionMode"]?.jsonPrimitive?.content,
                    model = params["model"]?.jsonPrimitive?.content,
                    thoughtLevel = params["thoughtLevel"]?.jsonPrimitive?.content,
                    boundSessionId = params["boundSessionId"]?.jsonPrimitive?.content,
                )
            } catch (e: Exception) {
                null
            }
        }
    }
}

/**
 * 任务快照（协议最小字段面，create 成功返回与 list 行共用）。
 *
 * 官方 zcodeOffPeakTaskSnapshotSchema（strict）：`{offPeakTaskId, title, status,
 * queuePosition?, sessionId?, createdAt}`——queuePosition 正整数（仅 queued 态有
 * 意义）；sessionId = 绑定会话（未绑定时可缺省）。不携带 serverTicketId。
 */
data class OffPeakTaskSnapshot(
    val offPeakTaskId: String,
    val title: String,
    val status: String,
    val queuePosition: Int? = null,
    val sessionId: String? = null,
    val createdAt: Long,
) {
    fun toJson(): JsonObject = buildJsonObject {
        put("offPeakTaskId", offPeakTaskId)
        put("title", title)
        put("status", status)
        queuePosition?.let { put("queuePosition", it) }
        sessionId?.let { put("sessionId", it) }
        put("createdAt", createdAt)
    }

    companion object {
        /** 从 list 应答行解析（宿主侧缓存/展示用；形状不符回 null） */
        fun fromJson(obj: JsonObject): OffPeakTaskSnapshot? {
            return try {
                OffPeakTaskSnapshot(
                    offPeakTaskId = obj["offPeakTaskId"]?.jsonPrimitive?.content ?: return null,
                    title = obj["title"]?.jsonPrimitive?.content ?: return null,
                    status = obj["status"]?.jsonPrimitive?.content ?: return null,
                    queuePosition = obj["queuePosition"]?.jsonPrimitive?.longOrNull?.toInt(),
                    sessionId = obj["sessionId"]?.jsonPrimitive?.content,
                    createdAt = obj["createdAt"]?.jsonPrimitive?.longOrNull ?: 0L,
                )
            } catch (e: Exception) {
                null
            }
        }
    }
}

/**
 * offPeak/create 应答构造器（判别联合：ok=true 携带 task / ok=false 携带失败分类）。
 * 官方 zcodeOffPeakCreateResultSchema——失败分类必须原样透传（CLI handler 按分类
 * 翻译给模型），禁止降级为 message 字符串。
 */
object OffPeakCreateResult {
    /** 成功应答：`{ok:true, task:<snapshot>}` */
    fun ok(task: OffPeakTaskSnapshot): JsonObject = buildJsonObject {
        put("ok", true)
        put("task", task.toJson())
    }

    /** 失败应答：`{ok:false, failureStage, errorCategory, errorCode}` */
    fun failure(failureStage: String, errorCategory: String, errorCode: String): JsonObject = buildJsonObject {
        put("ok", false)
        put("failureStage", failureStage)
        put("errorCategory", errorCategory)
        put("errorCode", errorCode)
    }
}

/**
 * offPeak/list 应答构造器：`{tasks:[<snapshot>...]}`（zcodeOffPeakListResultSchema；
 * 请求参数为空对象 `{}`——CLI 端口做绑定守卫检查时读最小快照的 sessionId/status）。
 */
object OffPeakListResult {
    fun ok(tasks: List<OffPeakTaskSnapshot>): JsonObject = buildJsonObject {
        put("tasks", JsonArray(tasks.map { it.toJson() }))
    }
}
