package com.zcode.ideaplugin.ui

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * 权限应答增强（0.3.8 Wave2-C，op7）：webview 的 askUserResponse 在权限审批分支
 * 新增 `scope: 'once'|'session'|'project'` 与 `denyReason?: string`，本类按官方
 * permission-options.ts（foxland/ZCode apps/zcode-cli/packages/bootstrap/src/
 * permission-options.ts）的应答结构落成 wire 应答——旧字段全部兼容（scope 缺省时
 * 行为与旧版完全一致，纯函数保证）。
 *
 * 官方应答结构（buildProtocolPermissionOptions / v4AnswerToPermissionResponse）：
 * - once：`{decision:"allow", reason:"Approved once"}`
 * - session：`{decision:"allow", reason:"Approved for this session"}`——**wire 上
 *   zcodePermissionResponseSchema 是 strict（只收 decision/reason/modifiedInput/
 *   permissionUpdates），会话语义由 broker 在应答侧合成 sessionPermissionUpdates
 *   （纯内存，绝不落项目规则）**。v3 反向 RPC 宿主不能带该字段（多一个字段就丢
 *   事件），因此会话记忆在宿主侧：[SessionAllowMemory]（本文件）按 (sessionId,
 *   toolName) 记住，后续同会话同工具的审批请求直接放行不再弹窗。
 * - project：`{decision:"allow", reason:"Approved for this project",
 *   permissionUpdates:[{type:"addRules", behavior:"allow", rules:[{toolName,
 *   ruleContent?}]}]}`——ruleContent 从工具 input 提取（官方
 *   PROJECT_RULE_INPUT_KEYS：command/url/file_path/path/pattern；无则按工具整体授权）。
 *   服务端选项已带 permissionUpdates（allow_project 选项 response）时原样优先。
 * - deny：reason = PERMISSION_DENIED_BY_USER_CONTENT（官方逐字），denyReason 非空时
 *   按 buildPermissionDeniedContent 追加用户反馈段（plan/workflow 反馈通道）。
 */
object ZCodePermissionAnswer {

    /** 官方 PERMISSION_DENIED_BY_USER_CONTENT（逐字，勿改——CLI 兼容层按语义消费） */
    const val PERMISSION_DENIED_BY_USER_CONTENT =
        "The user doesn't want to proceed with this tool use. The tool use was rejected " +
            "(eg. if it was a file edit, the new_string was NOT written to the file). " +
            "STOP what you are doing and wait for the user to tell you how to proceed."

    /** 官方 buildPermissionDeniedContent：拒绝 + 用户反馈段（provider-visible tool_result.content） */
    fun buildDeniedContent(feedback: String?): String {
        val trimmed = feedback?.trim()
        return if (trimmed.isNullOrEmpty()) {
            PERMISSION_DENIED_BY_USER_CONTENT
        } else {
            "$PERMISSION_DENIED_BY_USER_CONTENT To tell you how to proceed, the user said:\n$trimmed"
        }
    }

    /** 官方 PROJECT_RULE_INPUT_KEYS（ruleContentFromPermissionInput） */
    private val PROJECT_RULE_INPUT_KEYS = listOf("command", "url", "file_path", "path", "pattern")

    /**
     * 官方 ruleContentFromPermissionInput 同语义：字符串 input 直接作 ruleContent；
     * 对象 input 按 PROJECT_RULE_INPUT_KEYS 取第一个非空字符串字段。
     */
    fun ruleContentFromInput(input: JsonElement?): String? {
        if (input is JsonPrimitive && input.isString && input.content.trim().isNotEmpty()) {
            return input.content
        }
        val record = input as? JsonObject ?: return null
        for (key in PROJECT_RULE_INPUT_KEYS) {
            val value = (record[key] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
            if (!value.isNullOrBlank()) return value
        }
        return null
    }

    /** 官方 defaultPermissionUpdates / buildSessionPermissionUpdates 的规则 JSON 形态 */
    fun addRulesUpdate(toolName: String, ruleContent: String?): JsonArray = JsonArray(
        listOf(
            buildJsonObject {
                put("type", "addRules")
                put("behavior", "allow")
                put(
                    "rules",
                    JsonArray(
                        listOf(
                            buildJsonObject {
                                put("toolName", toolName)
                                ruleContent?.let { put("ruleContent", it) }
                            }
                        )
                    ),
                )
            }
        )
    )

    /**
     * 会话免确认应答（宿主侧已记忆后自动放行用；同 scope=session 的用户应答同形态）。
     * wire 严格不带 sessionPermissionUpdates（见类注释）。
     */
    fun sessionAllowedResult(): JsonObject = buildJsonObject {
        put("decision", "allow")
        put("reason", "Approved for this session")
    }

    /**
     * 对 buildPermissionResult 产出的基础应答应用 scope/denyReason 增强（纯函数）。
     *
     * @param base 旧链路应答（选中项 response 原样 / allow_once / deny 兜底）
     * @param scope once|session|project；null/其他值 = 不增强（旧版行为，一字不变）
     * @param denyReason 拒绝反馈（仅 decision=deny 时生效，进 reason）
     * @param toolName 工具名（project 规则构造用）
     * @param input 工具入参（ruleContent 提取用）
     */
    fun apply(
        base: JsonObject,
        scope: String?,
        denyReason: String?,
        toolName: String,
        input: JsonElement?,
    ): JsonObject {
        val decision = base["decision"]?.jsonPrimitive?.contentOrNull
        if (scope == null) {
            // 兼容路径：仅补 denyReason（旧 webview 产物不带 scope 也不带 denyReason，
            // denyReason=null 时返回 base 本体，保证「无 scope 行为与现在完全一致」）
            if (denyReason == null || decision != "deny") return base
            return base + ("reason" to JsonPrimitive(buildDeniedContent(denyReason)))
        }
        return when (scope) {
            "session" -> if (decision == "allow") {
                // 会话免确认：剥掉可能的 permissionUpdates（选择了 allow_project 选项又改
                // 会话作用域时，不能把项目级规则发给服务端）+ 官方固定 reason
                buildJsonObject {
                    put("decision", "allow")
                    put("reason", "Approved for this session")
                    base["modifiedInput"]?.let { put("modifiedInput", it) }
                }
            } else {
                withDenyReason(base, denyReason)
            }
            "project" -> if (decision == "allow") {
                val updates = (base["permissionUpdates"] as? JsonArray)
                    ?.takeIf { it.isNotEmpty() }
                    ?: addRulesUpdate(toolName, ruleContentFromInput(input))
                buildJsonObject {
                    put("decision", "allow")
                    put("reason", "Approved for this project")
                    base["modifiedInput"]?.let { put("modifiedInput", it) }
                    put("permissionUpdates", updates)
                }
            } else {
                withDenyReason(base, denyReason)
            }
            else -> if (denyReason != null && decision == "deny") {
                withDenyReason(base, denyReason)
            } else {
                base
            }
        }
    }

    private fun withDenyReason(base: JsonObject, denyReason: String?): JsonObject {
        if (denyReason == null) return base
        return base + ("reason" to JsonPrimitive(buildDeniedContent(denyReason)))
    }

    /** JsonObject + 键值（保留其余键；同键覆盖） */
    private operator fun JsonObject.plus(pair: Pair<String, JsonElement>): JsonObject = buildJsonObject {
        this@plus.forEach { (k, v) -> put(k, v) }
        put(pair.first, pair.second)
    }

    // ============ 会话免确认记忆（宿主侧 sessionPermissionUpdates 等价物） ============

    /**
     * (sessionId, toolName) 会话级免确认记忆：scope=session 应答时记入，后续
     * interaction/requestPermission 同会话同工具的请求由宿主直接放行（不再弹窗）。
     * 纯内存、随 IDE 进程消亡——官方 sessionPermissionUpdates 亦「纯内存，绝不落
     * 项目规则」；容量封顶防长会话泄漏式增长。
     */
    object SessionAllowMemory {
        private const val MAX_ENTRIES = 512

        private val allowed = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

        private fun key(sessionId: String, toolName: String) = "$sessionId\u0000$toolName"

        fun remember(sessionId: String?, toolName: String) {
            if (sessionId.isNullOrBlank() || toolName.isBlank()) return
            if (allowed.size >= MAX_ENTRIES) allowed.clear() // 粗粒度兜底（正常量级远不到）
            allowed.add(key(sessionId, toolName))
        }

        fun isAllowed(sessionId: String?, toolName: String): Boolean =
            !sessionId.isNullOrBlank() && allowed.contains(key(sessionId, toolName))

        fun clear() = allowed.clear()
    }
}
