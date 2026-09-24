package com.zcode.ideaplugin.settings

import com.zcode.ideaplugin.protocol.Credentials
import java.io.File
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/**
 * ZCode CLI 配置文件读写：`<storageRoot>/cli/config.json`（默认 `~/.zcode/cli/config.json`，
 * storageRoot 经 [Credentials.storageRoot] dataBaseDir 感知）。
 *
 * 官方 ConfigKey 单一真源（contracts/src/config/index.ts 的 ConfigKey 表）在插件侧的
 * 白名单子集：设置页只允许写以下键，其余键（hooks/plugins/mcp 等）由后续能力各自的
 * store 负责，本类一律拒绝，防误写破坏 CLI 运行时配置：
 *   permission.mode / allowedTools / disallowedTools / autoApproveHighRisk /
 *   allowMediumRiskInAuto
 *   toolConcurrency.maxConcurrency
 *   features.compact / rewind / subagent / memory / skill / mcp
 *   skills.enabled / includeInstructions / metadataBudget / roots
 *   memory.use
 *   ui.locale / theme
 *   logging.level
 *
 * 键为点分路径（`a.b` = 根下 a 对象的 b 字段）。写入只改目标叶子键，沿途与同层其余
 * 键原样保留（skills 节点还混有按路径的技能禁用条目，SkillScanner 与本类互不干扰）。
 * 写入为 tmp + 原子 move（与 ZCodeClientSettingStore 同模式）；updates 值为 null =
 * 删除该叶子键（恢复 CLI 默认）。
 *
 * 官方 schema 参考（DefaultRuntimeConfig）：permission.mode ∈ plan|build|edit|yolo|auto、
 * logging.level ∈ debug|info|warn|error、ui.locale ∈ en-US|zh-CN|auto、
 * ui.theme ∈ dark|light|auto；越界值按类型不符拒绝。
 */
object ZCodeCliConfigStore {

    /** 白名单键的值类型（类型不符的写入被拒，防把 config.json 写坏） */
    private enum class ValueType(val label: String) {
        STRING("string"),
        BOOLEAN("boolean"),
        POSITIVE_INT("positiveInt"),
        STRING_LIST("stringArray"),
        MODE("plan|build|edit|yolo|auto"),
        LOG_LEVEL("debug|info|warn|error"),
        LOCALE("en-US|zh-CN|auto"),
        THEME("dark|light|auto"),
    }

    /** 白名单（有序，readResponse 的 values 按此顺序输出全部键） */
    private val WHITELIST: LinkedHashMap<String, ValueType> = linkedMapOf(
        "permission.mode" to ValueType.MODE,
        "permission.allowedTools" to ValueType.STRING_LIST,
        "permission.disallowedTools" to ValueType.STRING_LIST,
        "permission.autoApproveHighRisk" to ValueType.BOOLEAN,
        "permission.allowMediumRiskInAuto" to ValueType.BOOLEAN,
        "toolConcurrency.maxConcurrency" to ValueType.POSITIVE_INT,
        "features.compact" to ValueType.BOOLEAN,
        "features.rewind" to ValueType.BOOLEAN,
        "features.subagent" to ValueType.BOOLEAN,
        "features.memory" to ValueType.BOOLEAN,
        "features.skill" to ValueType.BOOLEAN,
        "features.mcp" to ValueType.BOOLEAN,
        "skills.enabled" to ValueType.BOOLEAN,
        "skills.includeInstructions" to ValueType.BOOLEAN,
        "skills.metadataBudget" to ValueType.POSITIVE_INT,
        "skills.roots" to ValueType.STRING_LIST,
        "memory.use" to ValueType.BOOLEAN,
        "ui.locale" to ValueType.LOCALE,
        "ui.theme" to ValueType.THEME,
        "logging.level" to ValueType.LOG_LEVEL,
    )

    private val LOCK = Any()

    private val prettyJson = Json { prettyPrint = true; prettyPrintIndent = "  " }

    /** config.json 路径（dataBaseDir 感知：`<dataBaseDir>/.zcode/cli/config.json`） */
    fun configPath(): File = File(Credentials.storageRoot().toFile(), "cli/config.json")

    // ============ op=zcodeConfigRead 应答 ============

    /**
     * 读全部白名单键：`{ op:"zcodeConfigRead", values:{ "<key>": <JSON值|null>, ... } }`。
     * 缺失键值为 null（CLI 按 DefaultRuntimeConfig 补默认），文件缺失/损坏时全 null。
     */
    fun readResponse(): JsonObject = buildJsonObject {
        put("op", "zcodeConfigRead")
        val root = readRootOrNull()
        put("values", buildJsonObject {
            WHITELIST.forEach { (key, _) ->
                put(key, root?.let { nestedGet(it, key) } ?: JsonNull)
            }
        })
    }

    // ============ op=zcodeConfigWrite 应答 ============

    /**
     * 白名单写入：`{ updates: { "<key>": <JSON值|null> } }` →
     * `{ op:"zcodeConfigWrite", ok, applied:[key], rejected:[key] }`。
     * 非白名单键 / 类型不符 / 中途节点被非对象占用的键被拒并列入 rejected；
     * 全部通过且落盘成功 ok=true（有拒绝即 ok=false，通过的部分仍已写入）。
     */
    fun writeResponse(updates: JsonObject): JsonObject {
        val applied = ArrayList<String>()
        val rejected = ArrayList<String>()
        val accepted = LinkedHashMap<String, JsonElement?>()
        for ((key, value) in updates) {
            val type = WHITELIST[key]
            if (type == null) {
                rejected.add(key)
                continue
            }
            if (value is JsonNull) {
                accepted[key] = null // 删除键 = 恢复默认
                continue
            }
            if (!typeMatches(type, value)) {
                rejected.add(key)
                continue
            }
            accepted[key] = value
        }
        if (accepted.isEmpty()) {
            return buildJsonObject {
                put("op", "zcodeConfigWrite")
                put("ok", false)
                put("applied", JsonArray(applied.map { JsonPrimitive(it) }))
                put("rejected", JsonArray(rejected.map { JsonPrimitive(it) }))
                if (rejected.isEmpty()) put("error", "缺少可写入的键")
            }
        }
        val written = synchronized(LOCK) { writeAccepted(accepted, applied, rejected) }
        return buildJsonObject {
            put("op", "zcodeConfigWrite")
            put("ok", written && rejected.isEmpty())
            put("applied", JsonArray(applied.map { JsonPrimitive(it) }))
            put("rejected", JsonArray(rejected.map { JsonPrimitive(it) }))
            if (!written) put("error", "写入 config.json 失败（文件损坏或目录不可写）")
        }
    }

    /** 逐键嵌套写入 + 原子落盘（调用方持锁）；冲突键（中途节点非对象）补进 rejected */
    private fun writeAccepted(
        accepted: Map<String, JsonElement?>,
        applied: MutableList<String>,
        rejected: MutableList<String>,
    ): Boolean {
        val file = configPath()
        val exists = file.isFile
        val root: JsonObject = if (exists) {
            try {
                Json.parseToJsonElement(file.readText(Charsets.UTF_8)).jsonObject
            } catch (e: Exception) {
                return false // 已存在但损坏：不覆盖，防清掉其余键
            }
        } else {
            JsonObject(emptyMap())
        }
        var current = root
        for ((key, value) in accepted) {
            if (value == null && nestedGet(current, key) == null) {
                applied.add(key) // 幂等删除：键本就不存在，不动文件也不留空父对象
                continue
            }
            val next = nestedSet(current, key, value)
            if (next == null) {
                rejected.add(key) // 中途节点被非对象占用，无损写入不可能
                continue
            }
            current = next
            applied.add(key)
        }
        if (applied.isEmpty()) return true // 无键实际落盘（全被冲突拒绝），rejected 由应答带回
        return try {
            file.parentFile?.mkdirs()
            val tmp = File(file.parentFile, file.name + ".tmp")
            tmp.writeText(prettyJson.encodeToString(JsonObject.serializer(), current), Charsets.UTF_8)
            Files.move(tmp.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
            true
        } catch (_: Exception) {
            false
        }
    }

    // ============ 嵌套路径读写 ============

    /** `a.b` → root.a.b；任一层缺失/类型不符返回 null */
    private fun nestedGet(root: JsonObject, key: String): JsonElement? {
        val parts = key.split('.')
        var node: JsonElement = root
        for (i in parts.indices) {
            val obj = node as? JsonObject ?: return null
            val value = obj[parts[i]] ?: return null
            node = value
        }
        return node
    }

    /**
     * `a.b` 写入 root 副本（沿途对象按需创建，同层其余键保留；value=null 删除叶子键）。
     * 中途节点被非对象占用返回 null（调用方按 rejected 处理）。
     */
    private fun nestedSet(root: JsonObject, key: String, value: JsonElement?): JsonObject? {
        val parts = key.split('.')
        fun setIn(obj: JsonObject, depth: Int): JsonObject? {
            val name = parts[depth]
            if (depth == parts.size - 1) {
                return buildJsonObject {
                    obj.forEach { (k, v) -> if (k != name) put(k, v) }
                    value?.let { put(name, it) } // null = 删除
                }
            }
            val child = obj[name]
            val childObj = when {
                child == null -> JsonObject(emptyMap())
                child is JsonObject -> child
                else -> return null // 占用的是标量/数组：不能无损下钻
            }
            val newChild = setIn(childObj, depth + 1) ?: return null
            return buildJsonObject {
                obj.forEach { (k, v) -> if (k != name) put(k, v) }
                put(name, newChild)
            }
        }
        return setIn(root, 0)
    }

    // ============ 类型校验 ============

    private fun typeMatches(type: ValueType, value: JsonElement): Boolean = when (type) {
        ValueType.STRING -> value is JsonPrimitive && value.isString
        ValueType.BOOLEAN -> value is JsonPrimitive && value.booleanOrNull != null
        ValueType.POSITIVE_INT -> value is JsonPrimitive && (value.intOrNull ?: 0) > 0
        ValueType.STRING_LIST -> value is JsonArray && value.all { it is JsonPrimitive && it.isString }
        ValueType.MODE -> value is JsonPrimitive && value.isString &&
            value.content in setOf("plan", "build", "edit", "yolo", "auto")
        ValueType.LOG_LEVEL -> value is JsonPrimitive && value.isString &&
            value.content in setOf("debug", "info", "warn", "error")
        ValueType.LOCALE -> value is JsonPrimitive && value.isString &&
            value.content in setOf("en-US", "zh-CN", "auto")
        ValueType.THEME -> value is JsonPrimitive && value.isString &&
            value.content in setOf("dark", "light", "auto")
    }

    /** config.json 根对象（缺失/损坏返回 null） */
    private fun readRootOrNull(): JsonObject? = try {
        val f = configPath()
        if (f.isFile) Json.parseToJsonElement(f.readText(Charsets.UTF_8)).jsonObject else null
    } catch (_: Exception) {
        null
    }
}
