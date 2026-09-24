package com.zcode.ideaplugin.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.nio.file.Path
import kotlin.io.path.exists
import kotlin.io.path.readText

/**
 * interaction/requestProviderRuntimeHeaders 的宿主侧应答解析器（真实现，2026-09-21
 * 按官方开源源码对齐语义）。
 *
 * 官方契约（foxland/ZCode）：
 * - 触发：CLI 在**账号绑定渠道**（zcode-plan 网关 / Coding Plan）模型请求前，经
 *   `provider-runtime-headers.ts` 端口向宿主发反向请求，params = `{requestId, sessionId,
 *   turnId?, workspace, modelSelection, providerId, accountAccess?, reason:"model-request"}`，
 *   等待上限 180s（超时 CLI 侧 -32022 并补发 interaction/providerRuntimeHeadersCancelled
 *   通知，宿主忽略即可）。
 * - 应答 schema（zcodeProviderRuntimeHeadersResponseSchema，按 headersApplied 判别）：
 *   - 成功：`{headersApplied:true, requestAuth:{apiKey?, headers?}}`——requestAuth 是
 *     **本次请求**的鉴权材料，合并重接语义（不依赖旧 Registry 已写入的状态）；
 *   - 失败：`{headersApplied:false, errorMessage?}`——CLI 在回合 prepare 阶段抛 -32031，
 *     errorMessage 原文进入 turn.failed detail。
 * - 官方宿主行为参照（zcodeAgentService）：有账号凭据解析器且请求带 accountAccess →
 *   自动应答成功；否则**快速失败**（不应答只会滞留到 180s 超时）。
 *
 * zcgui 策略：宿主无官方账号体系，能提供的是**用户渠道配置里的自定义 headers/apiKey**——
 * 按 CLI 代际取对应注册表（NEW/v2 与 OLD/v1 渠道空间互不接受，串查会命中陈旧键）：
 *  - v2（NEW 代）：`~/.zcode/v2/provider_config.json` 的 providerRules[].config
 *    （headers 键为手写容忍位，本插件编辑器 mergeRuleConfig 保序保留）；
 *  - v1（OLD 代）：`~/.zcode/v2/config.json` 的 provider.<id>.options（headers/apiKey，
 *    apiKey 受 ~/.zcgui 手填覆盖，与 RuntimeModels.build 同一优先级）。
 *  取到任一材料即回 headersApplied=true 并携带 requestAuth；取不到回
 *  [fallbackResponse]（既有兜底文案原样保留，失败根因可读）。zcode-plan 滑块门控渠道
 *  （[RuntimeModels.isCaptchaGatedBaseUrl]，所需 x-aliyun-captcha-verify-param 只能由
 *  人在官方客户端完成滑块获取）直接走兜底——声称 applied 但缺滑块头只会把失败推迟到
 *  HTTP 层且更难归因。
 */
internal object ProviderRuntimeHeadersResolver {

    private val json = Json { ignoreUnknownKeys = true }

    /** 既有兜底应答（headersApplied=false，errorMessage 与历史行为逐字一致） */
    fun fallbackResponse(): JsonObject = buildJsonObject {
        put("headersApplied", false)
        put("errorMessage", "host plugin cannot provide captcha verify param " +
            "(zcode-plan gateway requires human verification; switch to a non-zcode-plan model)")
    }

    /**
     * 按请求 params 解析应答。绝不抛异常（解析/读盘失败一律落兜底，保证 reader 侧
     * 派发路径零意外）；文件读取为本地小 JSON，量级同 Credentials.load。
     *
     * @param generation CLI 代际（与客户端其它方法同款分支）：NEW 只查 v2
     *   provider_config.json（v1 渠道不被 v2 registry 接受，命中也是陈旧键）；
     *   OLD 只查 v1 config.json（该代尚无 provider_config.json）
     */
    fun resolve(params: JsonObject, generation: ProtocolGeneration): JsonObject {
        val providerId = params["providerId"]?.jsonPrimitive?.jsonStringOrNull
            ?: params["modelSelection"]?.jsonObject?.get("providerId")?.jsonPrimitive?.jsonStringOrNull
            ?: return fallbackResponse()
        return try {
            val resolved = if (generation == ProtocolGeneration.NEW) {
                resolveV2(providerId)
            } else {
                resolveV1(providerId)
            }
            resolved ?: fallbackResponse()
        } catch (e: Exception) {
            println("[ProviderRuntimeHeaders] resolve failed (${e.javaClass.simpleName}): ${e.message}")
            fallbackResponse()
        }
    }

    /** v2 provider_config.json：rule.config.{headers, access.apiKey, api.baseUrl} */
    private fun resolveV2(providerId: String): JsonObject? {
        val path = providerConfigV2Path()
        if (!path.exists()) return null
        val rules = try {
            (json.parseToJsonElement(path.readText()).jsonObject["config"]?.jsonObject
                ?.get("providerConfigRules")?.jsonObject?.get("providerRules") as? JsonArray)
                ?.filterIsInstance<JsonObject>()
        } catch (e: Exception) {
            null
        } ?: return null
        val rule = rules.firstOrNull {
            it["providerId"]?.jsonPrimitive?.jsonStringOrNull == providerId
        } ?: return null
        if (rule["enabled"]?.jsonPrimitive?.jsonStringOrNull == "false") return null
        val config = rule["config"]?.jsonObject ?: return null
        if (isCaptchaGated(config["api"]?.jsonObject?.get("baseUrl"))) return null
        return buildApplied(
            headers = headersOf(config["headers"]),
            apiKey = config["access"]?.jsonObject?.get("apiKey")?.jsonPrimitive?.jsonStringOrNull,
        )
    }

    /** v1 config.json：provider.<id>.options.{headers, baseURL, apiKey}（apiKey 受手填覆盖） */
    private fun resolveV1(providerId: String): JsonObject? {
        val provider = try {
            val configPath = Credentials.defaultConfigPath()
            if (!configPath.exists()) return null
            json.parseToJsonElement(configPath.readText()).jsonObject["provider"]
                ?.jsonObject?.get(providerId)?.jsonObject
        } catch (e: Exception) {
            null
        } ?: return null
        val options = provider["options"]?.jsonObject ?: return null
        if (isCaptchaGated(options["baseURL"])) return null
        val apiKey = ZcGuiConfig.providerKeyOverrides()[providerId]?.takeIf { it.isNotBlank() }
            ?: options["apiKey"]?.jsonPrimitive?.jsonStringOrNull
        return buildApplied(headers = headersOf(options["headers"]), apiKey = apiKey)
    }

    /**
     * 自定义 headers 的两种手写形态（strict schema 收 record<string,string>，宿主侧
     * 对源文件宽容解析）：对象 {name:value} / 数组 [{name,value}]。空/异形返回空表。
     */
    private fun headersOf(element: kotlinx.serialization.json.JsonElement?): Map<String, String> {
        return when (element) {
            is JsonObject -> element.entries.mapNotNull { (k, v) ->
                v.jsonPrimitive.jsonStringOrNull?.takeIf { it.isNotBlank() }?.let { k to it }
            }
            is JsonArray -> element.mapNotNull { el ->
                val o = el as? JsonObject ?: return@mapNotNull null
                val name = o["name"]?.jsonPrimitive?.jsonStringOrNull?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
                val value = o["value"]?.jsonPrimitive?.jsonStringOrNull ?: return@mapNotNull null
                name to value
            }
            else -> emptyList<Pair<String, String>>()
        }.toMap()
    }

    /** 滑块门控渠道判定（委托 RuntimeModels，与模型列表过滤同一真源） */
    private fun isCaptchaGated(baseUrl: kotlinx.serialization.json.JsonElement?): Boolean =
        baseUrl?.jsonPrimitive?.jsonStringOrNull?.let { RuntimeModels.isCaptchaGatedBaseUrl(it) } == true

    /** 材料齐全才回 applied（至少一项），requestAuth 键序与官方 schema 一致 */
    private fun buildApplied(headers: Map<String, String>, apiKey: String?): JsonObject? {
        if (headers.isEmpty() && apiKey.isNullOrBlank()) return null
        return buildJsonObject {
            put("headersApplied", true)
            put("requestAuth", buildJsonObject {
                if (!apiKey.isNullOrBlank()) put("apiKey", apiKey)
                if (headers.isNotEmpty()) {
                    put("headers", buildJsonObject {
                        headers.forEach { (k, v) -> put(k, v) }
                    })
                }
            })
        }
    }

    private fun providerConfigV2Path(): Path = Path.of(
        System.getProperty("user.home"), ".zcode", "v2", "provider_config.json"
    )
}
