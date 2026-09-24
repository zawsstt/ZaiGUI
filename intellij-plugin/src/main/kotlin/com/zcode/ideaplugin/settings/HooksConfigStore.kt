package com.zcode.ideaplugin.settings

import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * hooks 键专属读写：`<storageRoot>/cli/config.json` 的 `hooks` 键（与
 * [ZCodeCliConfigStore] 同一文件——其白名单**不含** hooks，本类是 hooks 键的唯一
 * 写入者，二者互不干扰）。
 *
 * 官方真源（foxland/ZCode packages/shared/src/workspace-hook-config.ts 的
 * workspaceHooksConfigSchema，strict）：
 * ```
 * hooks: {
 *   enabled?: boolean,
 *   timeoutMs?: number(positive),
 *   maxOutputBytes?: number(positive),
 *   events?: {
 *     SessionStart|UserPromptSubmit|PreToolUse|PermissionRequest|
 *     PostToolUse|PostToolUseFailure|Stop?: [ { matcher?: string, hooks: [
 *       { type:"command"|"process", command:string, enabled?, async?, shell?,
 *         args?, timeout?, timeoutMs?, statusMessage?, ...passthrough } ] } ]
 *   }
 * }
 * ```
 * 校验深度对齐官方 strict 面（顶层键封闭、events 七事件名、matcher 条目封闭、
 * hooks 数组条目 type/command 必备），hook 条目内部字段**原样透传**（官方即
 * passthrough，未来加字段不因插件侧过度校验被拒）。写入 null = 删除 hooks 键
 * （恢复 CLI 默认=无 hooks）；tmp + 原子 move 保其余键（同 ZCodeCliConfigStore 模式）。
 *
 * op 契约（webview W2-B，响应 op = 请求 op 回显）：
 *   hooksConfigRead  {} → { op, hooks: <官方 HooksConfig 形态|null> }
 *   hooksConfigWrite { hooks: <HooksConfig|null> } → { op, ok, error? }
 */
object HooksConfigStore {

    /** 官方 WORKSPACE_HOOK_EVENT_NAMES（workspace-hook-config.ts） */
    val EVENT_NAMES = setOf(
        "SessionStart", "UserPromptSubmit", "PreToolUse", "PermissionRequest",
        "PostToolUse", "PostToolUseFailure", "Stop",
    )

    /** 官方 workspaceHooksConfigSchema 顶层键（strict，封闭集） */
    private val TOP_LEVEL_KEYS = setOf("enabled", "timeoutMs", "maxOutputBytes", "events")

    /** 官方 workspaceHookMatcherConfigSchema 条目键（strict，封闭集） */
    private val MATCHER_KEYS = setOf("matcher", "hooks")

    private val LOCK = Any()

    private val prettyJson = Json { prettyPrint = true; prettyPrintIndent = "  " }

    /** config.json 路径与 ZCodeCliConfigStore 同源（dataBaseDir 感知） */
    fun configPath(): File = ZCodeCliConfigStore.configPath()

    // ============ op=hooksConfigRead 应答 ============

    /**
     * 读 hooks 键：`{ op:"hooksConfigRead", hooks: <值|null> }`。
     * 键缺失/文件缺失或损坏时 hooks=null（CLI 默认无 hooks）。
     */
    fun readResponse(): JsonObject = buildJsonObject {
        put("op", "hooksConfigRead")
        put("hooks", readHooksOrNull() ?: JsonNull)
    }

    // ============ op=hooksConfigWrite 应答 ============

    /**
     * 写 hooks 键：`{ hooks: <HooksConfig JSON|null> }` → `{ op, ok, error? }`。
     * hooks 非对象（除 null 外的标量/数组）与结构校验失败均拒绝（error 带首个
     * 违规点）；null 删除键。落盘原子替换保其余键。
     */
    fun writeResponse(msg: JsonObject): JsonObject {
        val op = "hooksConfigWrite"
        if (!msg.containsKey("hooks")) {
            return fail(op, "缺少 hooks 字段")
        }
        val hooks = msg["hooks"]!!
        if (hooks is JsonNull) {
            val written = synchronized(LOCK) { writeHooks(null) }
            return if (written) {
                buildJsonObject { put("op", op); put("ok", true) }
            } else {
                fail(op, "写入 config.json 失败（文件损坏或目录不可写）")
            }
        }
        if (hooks !is JsonObject) {
            return fail(op, "hooks 必须是对象（官方 HooksConfig 形态）或 null（删除）")
        }
        val violation = validate(hooks)
        if (violation != null) {
            return fail(op, "hooks 结构不符官方 schema：$violation")
        }
        val written = synchronized(LOCK) { writeHooks(hooks) }
        return if (written) {
            buildJsonObject { put("op", op); put("ok", true) }
        } else {
            fail(op, "写入 config.json 失败（文件损坏或目录不可写）")
        }
    }

    private fun fail(op: String, error: String): JsonObject = buildJsonObject {
        put("op", op)
        put("ok", false)
        put("error", error)
    }

    // ============ 结构校验（对齐官方 strict 面，hook 条目透传） ============

    /** 返回首个违规点描述；合法返回 null */
    internal fun validate(hooks: JsonObject): String? {
        for (key in hooks.keys) {
            if (key !in TOP_LEVEL_KEYS) return "顶层未知键 \"$key\"（官方 strict 只收 $TOP_LEVEL_KEYS）"
        }
        hooks["enabled"]?.let {
            if ((it as? JsonPrimitive)?.booleanOrNull == null) return "enabled 必须是布尔值"
        }
        for (numKey in listOf("timeoutMs", "maxOutputBytes")) {
            hooks[numKey]?.let {
                val v = (it as? JsonPrimitive)?.doubleOrNull ?: return "「$numKey 必须是正数」"
                if (v <= 0 || v.isNaN() || v.isInfinite()) return "$numKey 必须是正数"
            }
        }
        val events = hooks["events"] ?: return null
        if (events !is JsonObject) return "events 必须是对象"
        for ((event, list) in events) {
            if (event !in EVENT_NAMES) return "events 未知事件名 \"$event\"（官方只收 $EVENT_NAMES）"
            if (list !is kotlinx.serialization.json.JsonArray) return "events.$event 必须是数组"
            list.forEachIndexed { i, el ->
                val item = el as? JsonObject ?: return "events.$event[$i] 必须是对象（matcher 条目）"
                for (k in item.keys) {
                    if (k !in MATCHER_KEYS) return "events.$event[$i] 未知键 \"$k\"（matcher 条目只收 $MATCHER_KEYS）"
                }
                val inner = item["hooks"] ?: return "events.$event[$i] 缺少 hooks 数组"
                if (inner !is kotlinx.serialization.json.JsonArray || inner.isEmpty()) {
                    return "events.$event[$i].hooks 必须是非空数组"
                }
                inner.forEachIndexed { j, hookEl ->
                    val hook = hookEl as? JsonObject
                        ?: return "events.$event[$i].hooks[$j] 必须是对象"
                    val type = hook["type"]?.let { (it as? JsonPrimitive)?.content }
                    if (type != "command" && type != "process") {
                        return "events.$event[$i].hooks[$j].type 必须是 \"command\" 或 \"process\""
                    }
                    val command = hook["command"]?.let { (it as? JsonPrimitive)?.content }
                    if (command.isNullOrBlank()) {
                        return "events.$event[$i].hooks[$j] 缺少非空 command"
                    }
                }
            }
        }
        return null
    }

    // ============ 文件读写（原子，保其余键） ============

    /** hooks 键当前值（缺失/文件不可读返回 null） */
    private fun readHooksOrNull(): JsonObject? {
        return try {
            val f = configPath()
            if (!f.isFile) return null
            Json.parseToJsonElement(f.readText(Charsets.UTF_8)).jsonObject["hooks"] as? JsonObject
        } catch (_: Exception) {
            null
        }
    }

    /** 写/删 hooks 键（调用方持锁）；已存在但损坏的文件不覆盖（防清掉其余键） */
    private fun writeHooks(hooks: JsonObject?): Boolean {
        val file = configPath()
        val root: JsonObject = if (file.isFile) {
            try {
                Json.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject
            } catch (_: Exception) {
                return false
            }
        } else {
            JsonObject(emptyMap())
        }
        val next = buildJsonObject {
            root.forEach { (k, v) -> if (k != "hooks") put(k, v) }
            hooks?.let { put("hooks", it) }
        }
        return try {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeText(prettyJson.encodeToString(JsonObject.serializer(), next), Charsets.UTF_8)
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            true
        } catch (_: Exception) {
            false
        }
    }
}
