package com.zcode.ideaplugin.ui

import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.project.Project
import com.zcode.ideaplugin.zCodeService
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * 插件市场面板桥（0.3.8 Wave2-C，op1/op2）：plugins 方法族的 webview op 落点，
 * 全部经 protocol-client 的 W2-A 封装转发（installPlugin/uninstallPlugin/updatePlugin/
 * setPluginEnabled/configurePlugin/pluginOverview）。
 *
 * 官方 plugins/overview（zcodePluginsOverviewResultSchema，四合一）：
 * `{marketplaces:[{id,name,source,pluginCount,…}], availablePlugins:[{id,name,marketplace,
 *   version?,installed,…}], installedPlugins:[{id,name,marketplace,version?,enabled,scope,…}],
 *   restorableBuiltins:[…], diagnostics:[…], capability:{supported,reason?}}`。
 *
 * op 契约（webview W2-B，响应 op = 请求 op 回显）：
 *   pluginMarketList   {} → { op, ok, plugins:[{id,name,description,version?,enabled,
 *       installed,marketplace?,category?}], marketplaces:[{name,url?}], message? }
 *       （installed 在前 available 未装在后，restorableBuiltins 并入 available 段；
 *        capability.supported=false 时 ok=false + message=reason，面板整体降级）
 *   pluginMarketInstall   {pluginId, marketplace?, version?} → { op, ok, message? }
 *   pluginMarketUninstall {pluginId}                      → { op, ok, message? }
 *   pluginMarketUpdate    {pluginId}                      → { op, ok, message? }
 *   pluginMarketSetEnabled{pluginId, enabled}             → { op, ok, message? }
 *   pluginMarketConfigure {pluginId, configJson}          → { op, ok, message? }
 *
 * 注：官方 plugins/install 无 version 参数（恒装最新），version 字段当前忽略（CLI 错误
 * 原文/message 如实带回）。失败 message 带 CLI 错误原文（requireOk 抛的 ZCodeProtocolException
 * message 含 code 与服务端错误文本）。
 */
object ZCodePluginMarketBridge {

    private val log = Logger.getInstance(ZCodePluginMarketBridge::class.java)

    // ============ op=pluginMarketList ============

    fun listResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketList"
        val workspace = workspacePath(project, msg)
        return try {
            val overview = project.zCodeService().getClient().pluginOverview(workspace)
            val supported = overview["capability"]?.let { it as? JsonObject }
                ?.get("supported")?.jsonPrimitive?.contentOrNull != "false"
            if (!supported) {
                val reason = overview["capability"]?.let { it as? JsonObject }
                    ?.get("reason")?.jsonPrimitive?.contentOrNull
                return buildJsonObject {
                    put("op", op)
                    put("ok", false)
                    put("plugins", JsonArray(emptyList()))
                    put("marketplaces", JsonArray(emptyList()))
                    put("message", "CLI 不支持插件能力${reason?.let { "：$it" } ?: ""}")
                }
            }
            val installed = overview["installedPlugins"]?.jsonArray ?: JsonArray(emptyList())
            val available = overview["availablePlugins"]?.jsonArray ?: JsonArray(emptyList())
            val restorable = overview["restorableBuiltins"]?.jsonArray ?: JsonArray(emptyList())
            val byId = LinkedHashMap<String, JsonObject>()
            installed.forEach { el -> (el as? JsonObject)?.let { mapPlugin(it, installed = true)?.let { m -> byId[m["id"]!!.jsonPrimitive.content] = m } } }
            (available + restorable).forEach { el ->
                (el as? JsonObject)?.let { p ->
                    val m = mapPlugin(p, installed = false) ?: return@let
                    val id = m["id"]!!.jsonPrimitive.content
                    if (id !in byId) byId[id] = m
                }
            }
            buildJsonObject {
                put("op", op)
                put("ok", true)
                put("plugins", JsonArray(byId.values.toList()))
                put("marketplaces", mapMarketplaces(overview["marketplaces"]?.jsonArray))
            }
        } catch (e: Exception) {
            log.warn("[plugin-market] overview failed: ${e.message}")
            buildJsonObject {
                put("op", op)
                put("ok", false)
                put("plugins", JsonArray(emptyList()))
                put("marketplaces", JsonArray(emptyList()))
                put("message", "插件市场读取失败：${e.message ?: e.javaClass.simpleName}")
            }
        }
    }

    /** installedPlugins / availablePlugins / restorableBuiltins 条目 → 面板插件条目 */
    private fun mapPlugin(p: JsonObject, installed: Boolean): JsonObject? {
        val id = p["id"]?.jsonPrimitive?.contentOrNull ?: p["name"]?.jsonPrimitive?.contentOrNull ?: return null
        val name = p["name"]?.jsonPrimitive?.contentOrNull ?: id
        val listing = p["listing"] as? JsonObject
        return buildJsonObject {
            put("id", id)
            put("name", name)
            put("description", p["description"]?.jsonPrimitive?.contentOrNull ?: "")
            put("installed", installed)
            put("enabled", if (installed) p["enabled"]?.jsonPrimitive?.contentOrNull != "false" else true)
            p["version"]?.jsonPrimitive?.contentOrNull?.let { put("version", it) }
            p["marketplace"]?.jsonPrimitive?.contentOrNull?.let { put("marketplace", it) }
            listing?.get("category")?.jsonPrimitive?.contentOrNull?.let { put("category", it) }
        }
    }

    /** marketplace summary → {name, url?}（url 从 source 对象的 url/path/git 字段宽容提取） */
    private fun mapMarketplaces(marketplaces: JsonArray?): JsonArray = buildJsonArray {
        marketplaces?.forEach { el ->
            val m = el as? JsonObject ?: return@forEach
            val name = m["name"]?.jsonPrimitive?.contentOrNull
                ?: m["id"]?.jsonPrimitive?.contentOrNull ?: return@forEach
            add(
                buildJsonObject {
                    put("name", name)
                    extractUrl(m["source"] as? JsonObject)?.let { put("url", it) }
                }
            )
        }
    }

    private fun extractUrl(source: JsonObject?): String? {
        source ?: return null
        for (key in listOf("url", "git", "path", "source")) {
            source[key]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }?.let { return it }
        }
        return null
    }

    // ============ 变更类 op（统一 {ok, message?}） ============

    fun installResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketInstall"
        val pluginId = msg["pluginId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 pluginId")
        var marketplace = msg["marketplace"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        val workspace = workspacePath(project, msg)
        if (marketplace == null) {
            // installPlugin 的 marketplace 必填：请求未带时从 overview 反查该插件的归属市场
            marketplace = resolveMarketplace(project, workspace, pluginId)
                ?: return simpleResult(op, false, "缺少 marketplace 且无法从插件清单反查归属市场")
        }
        return runMutation(op) {
            val result = project.zCodeService().getClient()
                .installPlugin(workspace, pluginId, marketplace)
            "已安装 $pluginId" + diagnosticsSuffix(result)
        }
    }

    fun uninstallResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketUninstall"
        val pluginId = msg["pluginId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 pluginId")
        val workspace = workspacePath(project, msg)
        return runMutation(op) {
            val result = project.zCodeService().getClient()
                .uninstallPlugin(workspace, pluginId = pluginId)
            "已卸载 $pluginId" + diagnosticsSuffix(result)
        }
    }

    fun updateResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketUpdate"
        val pluginId = msg["pluginId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 pluginId")
        val workspace = workspacePath(project, msg)
        return runMutation(op) {
            val result = project.zCodeService().getClient()
                .updatePlugin(workspace, pluginId = pluginId)
            "已更新 $pluginId" + diagnosticsSuffix(result)
        }
    }

    fun setEnabledResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketSetEnabled"
        val pluginId = msg["pluginId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 pluginId")
        val enabled = msg["enabled"]?.jsonPrimitive?.let {
            it.booleanOrNull ?: (it.contentOrNull == "true")
        } ?: return simpleResult(op, false, "缺少 enabled")
        val workspace = workspacePath(project, msg)
        return runMutation(op) {
            project.zCodeService().getClient()
                .setPluginEnabled(workspace, pluginId, enabled)
            "已${if (enabled) "启用" else "停用"} $pluginId"
        }
    }

    fun configureResponse(project: Project, msg: JsonObject): JsonObject {
        val op = "pluginMarketConfigure"
        val pluginId = msg["pluginId"]?.jsonPrimitive?.contentOrNull
            ?: return simpleResult(op, false, "缺少 pluginId")
        val configJson = msg["configJson"]
            ?: return simpleResult(op, false, "缺少 configJson")
        val options: JsonObject = when (configJson) {
            is JsonObject -> configJson
            is JsonPrimitive -> try {
                Json.parseToJsonElement(configJson.content).jsonObject
            } catch (e: Exception) {
                return simpleResult(op, false, "configJson 不是合法的 JSON 对象：${e.message}")
            }
            else -> return simpleResult(op, false, "configJson 必须是 JSON 对象或其字符串形态")
        }
        val workspace = workspacePath(project, msg)
        return runMutation(op) {
            val result = project.zCodeService().getClient()
                .configurePlugin(workspace, pluginId, options)
            "已应用 $pluginId 配置" + diagnosticsSuffix(result)
        }
    }

    // ============ 公共小件 ============

    private fun workspacePath(project: Project, msg: JsonObject): String =
        msg["workspacePath"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
            ?: project.basePath ?: ""

    /** 从 overview 反查插件归属市场（installed → available → restorable） */
    private fun resolveMarketplace(project: Project, workspace: String, pluginId: String): String? {
        val overview = try {
            project.zCodeService().getClient().pluginOverview(workspace)
        } catch (_: Exception) {
            return null
        }
        for (key in listOf("installedPlugins", "availablePlugins", "restorableBuiltins")) {
            (overview[key] as? JsonArray ?: continue).forEach { el ->
                val p = el as? JsonObject ?: return@forEach
                if (p["id"]?.jsonPrimitive?.contentOrNull == pluginId) {
                    return p["marketplace"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                }
            }
        }
        return null
    }

    /** diagnostics 数组 → 提示后缀（warning 级原文并带，保 CLI 语义） */
    private fun diagnosticsSuffix(result: JsonObject): String {
        val diags = result["diagnostics"] as? JsonArray ?: return ""
        val texts = diags.mapNotNull { (it as? JsonObject)?.get("message")?.jsonPrimitive?.contentOrNull }
        return if (texts.isEmpty()) "" else "（${texts.joinToString("; ")}）"
    }

    private fun runMutation(op: String, body: () -> String): JsonObject = try {
        simpleResult(op, true, body())
    } catch (e: Exception) {
        log.warn("[plugin-market] $op failed: ${e.message}")
        simpleResult(op, false, "CLI 错误：${e.message ?: e.javaClass.simpleName}")
    }

    private fun simpleResult(op: String, ok: Boolean, message: String?): JsonObject = buildJsonObject {
        put("op", op)
        put("ok", ok)
        message?.let { put("message", it) }
    }
}
