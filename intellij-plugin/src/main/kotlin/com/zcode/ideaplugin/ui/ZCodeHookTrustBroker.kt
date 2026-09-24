package com.zcode.ideaplugin.ui

import com.intellij.openapi.diagnostic.Logger
import com.intellij.openapi.project.Project
import com.zcode.ideaplugin.zCodeService
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * 工作区 hooks 信任审核应答（workspace_hook_review_requested 事件的宿主落点，0.3.8 Wave2-C）。
 *
 * 官方语义（foxland/ZCode）：
 * - 事件载荷 `{request: <workspaceHookReviewRequestPayload>}`——request 携带
 *   bundleDigest（sha256，64 hex）与逐条 reviewItem，**v4 投影不逐条携带
 *   hookDeclarationDigest**（digest 只在 CLI 快照内，经 reviewItemId 映射）；
 *   workspace 引用以 workspaceIdentity/workspaceLabel 形态出现（zcodeWorkspaceRefSchema
 *   的 {workspacePath, workspaceKey…} 是 trustGrant 请求侧形态，事件侧不同源）。
 * - 授权写 = `workspace/hooks/trustGrant`（`{workspace, bundleDigest,
 *   hookDeclarationDigest}`，每次钉一份声明 digest）；**fail-closed**：宿主提取
 *   不到 digest 就不许授权（官方「可信 Host 只能提交 Settings 看到的精确
 *   bundle/declaration」），拒绝路径无对应写方法——本地记录即可。
 * - 拒绝语义是「保持未信任」（hooks 不执行），不是撤销。
 *
 * op 契约（webview W2-B，响应 op = 请求 op 回显）：
 *   hooksTrustGrant { request: <事件 payload 的 request 原对象>, grant: bool }
 *                     → { op, ok, message? }
 *
 * 宽容解析（跨 wire 形态防脆断）：workspace 取 request.workspace.{workspacePath|path} →
 * request.workspacePath → request.workspaceIdentity（官方=canonical path）→
 * request.sourceFiles[0].path 的目录 → project.basePath 兜底；hookDeclarationDigest 取
 * request.hookDeclarationDigest → request.items[*].hookDeclarationDigest（去重逐份授权）
 * → request.hookDeclarationDigests[*]。grant=true 但提取不到 digest/授权被 CLI 拒绝时
 * ok=false（message 带原因）；grant=false 恒 ok=true（本地记录拒绝，无 wire 动作）。
 */
object ZCodeHookTrustBroker {

    private val log = Logger.getInstance(ZCodeHookTrustBroker::class.java)

    /** sha256 hex（官方 workspaceHookSha256DigestSchema） */
    private val SHA256_RE = Regex("^[a-f0-9]{64}$")

    /**
     * 已拒绝的审核（bundleDigest 集合，内存级）：同 bundle 再触发审核事件时前端
     * 可据此直接呈「已拒绝」态。进程生命周期内有效（官方拒绝本就无持久语义）。
     */
    private val deniedBundles = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    /** op=hooksTrustGrant 入口（ZCodeToolWindowPanel 分发，pooled thread 调用） */
    fun handleTrustGrant(project: Project, msg: JsonObject): JsonObject {
        val op = "hooksTrustGrant"
        val request = msg["request"] as? JsonObject
            ?: return response(op, ok = false, message = "缺少 request 字段（workspace_hook_review_requested 事件的 request 原对象）")
        val grant = msg["grant"]?.jsonPrimitive?.let {
            it.booleanOrNull ?: (it.contentOrNull == "true")
        } ?: false
        val bundleDigest = request["bundleDigest"]?.jsonPrimitive?.contentOrNull?.takeIf { SHA256_RE.matches(it) }

        if (!grant) {
            bundleDigest?.let { deniedBundles.add(it) }
            log.info("[hooks-trust] user denied hook review bundle=${bundleDigest ?: "?"}")
            return response(op, ok = true, message = "已拒绝：该工作区 hooks 保持未信任（不会执行）")
        }

        if (bundleDigest == null) {
            return response(op, ok = false, message = "request 缺少合法的 bundleDigest（sha256），拒绝授权（fail-closed）")
        }
        val digests = extractDeclarationDigests(request)
        if (digests.isEmpty()) {
            return response(
                op, ok = false,
                message = "request 未携带 hookDeclarationDigest（官方 v4 投影不透出逐条 digest），无法安全授权；请在官方客户端完成该 bundle 的信任",
            )
        }
        val workspacePath = extractWorkspacePath(request) ?: project.basePath
        if (workspacePath.isNullOrBlank()) {
            return response(op, ok = false, message = "无法确定 workspace 路径（request 无 workspace 字段且项目无 basePath）")
        }
        deniedBundles.remove(bundleDigest)
        return try {
            val client = project.zCodeService().getClient()
            // 官方 grant 一次钉一份声明 digest：多份（多个 hook 条目）逐份授权，
            // 任一份被拒即整体失败（部分授权会让同 bundle 的其余条目仍 blocked）
            val rejected = ArrayList<String>()
            for (digest in digests) {
                val result = client.trustWorkspaceHooks(workspacePath, bundleDigest, digest)
                val accepted = result["accepted"]?.jsonPrimitive?.let {
                    it.booleanOrNull ?: (it.contentOrNull == "true")
                } == true
                if (!accepted) {
                    rejected.add(result["reasonCode"]?.jsonPrimitive?.contentOrNull ?: "unknown")
                }
            }
            if (rejected.isEmpty()) {
                log.info("[hooks-trust] granted workspace=$workspacePath bundle=$bundleDigest declarations=${digests.size}")
                response(op, ok = true, message = "已信任该工作区 hooks 声明（${digests.size} 份）")
            } else {
                log.warn("[hooks-trust] grant rejected by CLI: $rejected (bundle=$bundleDigest)")
                response(op, ok = false, message = "CLI 拒绝授权：${rejected.joinToString(", ")}")
            }
        } catch (e: Exception) {
            log.warn("[hooks-trust] trustGrant RPC failed: ${e.message}")
            response(op, ok = false, message = "授权请求失败：${e.message ?: e.javaClass.simpleName}")
        }
    }

    /** 该 bundle 是否已被用户拒绝过（前端审核卡初始态用） */
    fun isDenied(bundleDigest: String): Boolean = bundleDigest in deniedBundles

    // ============ 宽容提取（纯函数） ============

    /**
     * workspace 路径提取：request.workspace.{workspacePath|path} → request.workspacePath
     * → request.workspaceIdentity（官方=canonical path）→ sourceFiles[0].path 的父目录。
     * 全部缺失返回 null（调用方回退 project.basePath）。
     */
    internal fun extractWorkspacePath(request: JsonObject): String? {
        (request["workspace"] as? JsonObject)?.let { ws ->
            (ws["workspacePath"] ?: ws["path"])?.jsonPrimitive?.contentOrNull?.trim()?.let { return it }
        }
        request["workspacePath"]?.jsonPrimitive?.contentOrNull?.trim()?.let { return it }
        request["workspaceIdentity"]?.jsonPrimitive?.contentOrNull?.trim()?.let { return it }
        (request["sourceFiles"] as? kotlinx.serialization.json.JsonArray)
            ?.firstOrNull()
            ?.let { (it as? JsonObject)?.get("path")?.jsonPrimitive?.contentOrNull?.trim() }
            ?.let { return java.io.File(it).parent ?: it }
        return null
    }

    /** 声明 digest 提取（去重保序）：顶层单值 → items 逐条 → 顶层数组 */
    internal fun extractDeclarationDigests(request: JsonObject): List<String> {
        val out = LinkedHashSet<String>()
        request["hookDeclarationDigest"]?.jsonPrimitive?.contentOrNull
            ?.takeIf { SHA256_RE.matches(it) }?.let { out.add(it) }
        (request["items"] as? kotlinx.serialization.json.JsonArray)?.forEach { el ->
            (el as? JsonObject)?.get("hookDeclarationDigest")?.jsonPrimitive?.contentOrNull
                ?.takeIf { SHA256_RE.matches(it) }?.let { out.add(it) }
        }
        (request["hookDeclarationDigests"] as? kotlinx.serialization.json.JsonArray)?.forEach { el ->
            el.jsonPrimitive.contentOrNull?.takeIf { SHA256_RE.matches(it) }?.let { out.add(it) }
        }
        return out.toList()
    }

    private fun response(op: String, ok: Boolean, message: String?): JsonObject = buildJsonObject {
        put("op", op)
        put("ok", ok)
        message?.let { put("message", it) }
    }
}
