package com.zcode.ideaplugin.ui

import com.intellij.openapi.diagnostic.Logger
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import com.zcode.ideaplugin.protocol.model.SessionInfo
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.security.SecureRandom
import java.util.concurrent.Executors

/** 数据源窄接口（可测性：不绑 ZCodeProtocolClient 具体类，fake 实现三方法即可） */
fun interface RemoteViewDataProvider {
    fun invoke(): Provider

    interface Provider {
        fun listSessions(): List<SessionInfo>
        fun resumeSession(sessionId: String)
        fun messages(sessionId: String): JsonArray
        /** 手机端发送消息（会话需已 resume；回复经 SSE digest 回显） */
        fun send(sessionId: String, text: String)
    }
}

/**
 * 手机远控查看服务（2.1.0：官方 Remote Control 的局域网直连替代）
 *
 * 官方扫码远控 = 手机 H5 + z.ai 云端 relay（鉴权/配对/转发，未开源）+ 桌面
 * relay_bridge host（未开源）——云中继依赖，不可原样移植。官方架构把 relay
 * 设计为无业务状态的纯转发层（AGENTS.md:64），本服务即按同一思路用本地
 * HTTP+SSE 替代云中继：
 *
 * - 绑 0.0.0.0 随机端口（局域网内手机可访问），URL 带一次性随机 token（24 hex）
 * - GET /          → 内嵌移动端 H5（任务列表 + 会话实时进度流，只读）
 * - GET /api/sessions → 任务列表 JSON（title/status/updatedAt/goal）
 * - POST /api/open → 选中会话（服务端 resume + 建 SSE 推流）
 * - GET /api/events → SSE：3s tick 推任务列表 + 选中会话最近消息摘要
 *
 * 安全边界：token 每次启动重新生成（URL 即凭证）；会话消息只读（手机端
 * 无写路径）；stop() 即关服务。数据源 = 既有 protocolClient（listSessions /
 * resumeSession / messages），冷会话 resume 后可读（与 IDE 端读消息同语义）。
 */
class ZCodeRemoteViewServer(
    private val clientProvider: RemoteViewDataProvider,
    /** 完整 GUI 桥（2.2.0）：把 webview op 请求转给激活 Panel 的 when(op) 分发 */
    private val remoteDispatcher: ((request: String, sink: (JsonObject) -> Unit) -> Unit)? = null,
    /** 桥连接状态回调（2.2.4）：手机 GUI 桥 SSE 连上/断开时触发（connected, connectedAtEpochMs）。
     *  双端绿勾 + 已连接卡片的数据源；fail-soft，回调异常不影响服务本身 */
    private val onBridgeConnectionChanged: ((connected: Boolean, connectedAt: Long) -> Unit)? = null,
) {
    private val log = Logger.getInstance("ZCodePlugin")
    private var server: HttpServer? = null
    private var port: Int = -1
    private val token: String = List(24) { "0123456789abcdef"[SecureRandom().nextInt(16)] }.joinToString("")
    private val json = Json { encodeDefaults = false }

    /** SSE 会话级状态：手机端当前选中的会话 */
    @Volatile
    private var selectedSessionId: String? = null

    /** 完整 GUI 模式的下行通道：SSE 连接的桥应答 sink（单手机连接，后连覆盖先连） */
    @Volatile
    private var bridgeSink: ((JsonObject) -> Unit)? = null

    /** 手机 GUI 桥当前连接状态 + 连接时刻（已连接卡片的展示数据源） */
    @Volatile
    var isBridgeConnected: Boolean = false
        private set

    @Volatile
    var bridgeConnectedAt: Long = 0
        private set

    fun start(): String? {
        if (server != null) return publicUrl()
        return try {
            val s = HttpServer.create(InetSocketAddress("0.0.0.0", 0), 0)
            s.createContext("/") { ex -> safely(ex) { handle(it) } }
            s.executor = Executors.newCachedThreadPool { r -> Thread(r, "zcode-remoteview-http").apply { isDaemon = true } }
            s.start()
            server = s
            port = s.address.port
            log.info("[remote-view] listening on 0.0.0.0:$port (token=***${token.takeLast(4)})")
            publicUrl()
        } catch (e: Exception) {
            log.warn("[remote-view] start failed: ${e.message}")
            server = null
            port = -1
            null
        }
    }

    fun stop() {
        try {
            server?.stop(0)
        } catch (_: Exception) {
        }
        server = null
        port = -1
        selectedSessionId = null
        log.info("[remote-view] stopped")
    }

    /** IDE 侧推送镜像到手机完整 GUI（bridgeSink 在场时；异步 fire-soft） */
    fun mirror(msg: JsonObject) {
        val sink = bridgeSink ?: return
        Thread({
            runCatching { sink(msg) }
        }, "zcode-remoteview-mirror").apply { isDaemon = true }.start()
    }

    fun isRunning(): Boolean = server != null

    /** 手机可访问的 URL（局域网 IPv4 + token）；无局域网地址时回退 127.0.0.1（仅本机调试用） */
    fun publicUrl(): String? {
        if (port <= 0) return null
        val ip = lanIpv4() ?: "127.0.0.1"
        return "http://$ip:$port/app?t=$token"
    }

    private fun lanIpv4(): String? {
        return try {
            NetworkInterface.getNetworkInterfaces().asSequence()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { it.inetAddresses.asSequence() }
                .firstOrNull { it is java.net.Inet4Address && !it.isLoopbackAddress }
                ?.hostAddress
        } catch (_: Exception) {
            null
        }
    }

    private fun safely(ex: HttpExchange, body: (HttpExchange) -> Unit) {
        try {
            body(ex)
        } catch (e: Exception) {
            log.warn("[remote-view] handler error: ${e.message}")
            runCatching {
                ex.sendResponseHeaders(500, 0)
                ex.close()
            }
        }
    }

    private fun handle(ex: HttpExchange) {
        val path = ex.requestURI.path
        val query = ex.requestURI.rawQuery ?: ""
        val qToken = Regex("t=([a-f0-9]+)").find(query)?.groupValues?.get(1)
        when {
            // ===== 完整 GUI 模式（2.2.0）：serve 插件 webview 静态产物 + 桥适配注入 =====
            path == "/app" || path == "/app/index.html" -> {
                serveWebviewAsset(ex, "webview/index.html", injectBridge = true)
            }
            path.startsWith("/app/assets/") -> {
                serveWebviewAsset(ex, "webview" + path.removePrefix("/app"), injectBridge = false)
            }
            // index.html 内引用的是绝对路径 /assets/*（vite base '/'），手机从 /app 进入时
            // 请求不带 /app 前缀——无此路由则 JS/CSS 全 404 白屏（2.2.1 修复）
            path.startsWith("/assets/") -> {
                serveWebviewAsset(ex, "webview$path", injectBridge = false)
            }
            path == "/" || path.startsWith("/index") -> {
                // 轻量 H5 页面本身可无 token 加载（token 在 URL 里）；数据接口全部校验
                respondHtml(ex, PAGE_HTML)
            }
            qToken != token -> {
                respond(ex, 401, "application/json", """{"error":"invalid token"}""")
            }
            path == "/api/bridge" && ex.requestMethod == "POST" -> {
                // 完整 GUI 桥：webview op 请求 → Panel when(op) 分发 → 应答镜像到手机 SSE
                val body = ex.requestBody.readBytes().decodeToString()
                val dispatcher = remoteDispatcher
                val sink = bridgeSink
                when {
                    dispatcher == null -> respond(ex, 501, "application/json", """{"error":"no active panel"}""")
                    sink == null -> respond(ex, 503, "application/json", """{"error":"no bridge SSE connection"}""")
                    else -> {
                        dispatcher(body) { msg -> runCatching { sink(msg) } }
                        respond(ex, 200, "application/json", """{"ok":true}""")
                    }
                }
            }
            path == "/api/bridge-events" -> {
                // 完整 GUI 桥下行通道（应答推送；心跳保活）
                bridgeSseLoop(ex)
            }
            path == "/api/sessions" -> {
                respond(ex, 200, "application/json", sessionsJson().toString())
            }
            path == "/api/open" -> {
                val body = ex.requestBody.readBytes().decodeToString()
                val sid = Regex("\"sessionId\"\\s*:\\s*\"([^\"]+)\"").find(body)?.groupValues?.get(1)
                if (sid.isNullOrBlank()) {
                    respond(ex, 400, "application/json", """{"error":"missing sessionId"}""")
                } else {
                    selectedSessionId = sid
                    respond(ex, 200, "application/json", """{"ok":true}""")
                }
            }
            path == "/api/events" -> {
                sseLoop(ex)
            }
            path == "/api/stop" -> {
                // 手机端主动断开：仅断 SSE 选择，不关服务（服务关停在 IDE 侧）
                selectedSessionId = null
                respond(ex, 200, "application/json", """{"ok":true}""")
            }
            path == "/api/send" && ex.requestMethod == "POST" -> {
                // 手机端发消息（交互版远控）：resume（冷会话）→ send；受理即应答，
                // 助手回复经 SSE digest 回显（手机端发送后还会主动拉 /api/digest 加速）
                val body = ex.requestBody.readBytes().decodeToString()
                val sid = Regex("\"sessionId\"\\s*:\\s*\"([^\"]+)\"").find(body)?.groupValues?.get(1)
                val text = Regex("\"text\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").find(body)
                    ?.groupValues?.get(1)
                    ?.replace("\\\\n", "\n")?.replace("\\\\\"", "\"")?.replace("\\\\\\\\", "\\\\")
                when {
                    sid.isNullOrBlank() || text.isNullOrBlank() ->
                        respond(ex, 400, "application/json", """{"error":"missing sessionId/text"}""")
                    else -> {
                        val r = runCatching {
                            val client = clientProvider.invoke()
                            client.resumeSession(sid)
                            client.send(sid, text)
                        }
                        if (r.isSuccess) respond(ex, 200, "application/json", """{"ok":true}""")
                        else respond(ex, 502, "application/json", """{"error":"${r.exceptionOrNull()?.message ?: "send failed"}"}""")
                    }
                }
            }
            path == "/api/digest" -> {
                // 单会话摘要快照（手机端发送消息后主动拉取加速回显，不等 3s tick）
                val sid = Regex("session=([A-Za-z0-9_\\-]+)").find(query)?.groupValues?.get(1)
                if (sid.isNullOrBlank()) respond(ex, 400, "application/json", """{"error":"missing session"}""")
                else respond(ex, 200, "application/json", sessionDigest(sid).toString())
            }
            else -> respond(ex, 404, "text/plain", "not found")
        }
    }

    /** SSE 推流：3s tick——任务列表快照 + 选中会话最近消息摘要；客户端断开即止 */
    private fun sseLoop(ex: HttpExchange) {
        ex.responseHeaders.add("Content-Type", "text/event-stream; charset=utf-8")
        ex.responseHeaders.add("Cache-Control", "no-store")
        ex.sendResponseHeaders(200, 0)
        val out = ex.responseBody
        var ticks = 0
        while (server != null && ticks < 90 * 30) { // 1s tick，最长 30 分钟自动收尾（手机刷新页面即重连）
            val payload = buildJsonObject {
                put("type", "tick")
                put("sessions", sessionsJson())
                selectedSessionId?.let { sid -> put("session", sessionDigest(sid)) }
            }.toString()
            out.write("data: $payload\n\n".toByteArray())
            out.flush()
            Thread.sleep(1000)
            ticks++
        }
        runCatching { ex.close() }
    }

    /** 任务列表（只读投影：标题/状态/时间/goal 标） */
    private fun sessionsJson(): JsonArray {
        val client = runCatching { clientProvider.invoke() }.getOrNull() ?: return buildJsonArray { }
        val list = runCatching { client.listSessions() }.getOrNull() ?: return buildJsonArray { }
        return buildJsonArray {
            for (s in list) {
                add(buildJsonObject {
                    put("sessionId", s.sessionId)
                    put("title", s.title.ifBlank { s.sessionId.take(12) })
                    put("status", s.status)
                    put("updatedAt", s.updatedAt)
                    put("goal", s.goalTarget)
                })
            }
        }
    }

    /**
     * 选中会话结构化投影（2.1.2：缩小版会话流，替代纯文本摘要）：
     * - 条目 kind：text（用户/助手文本）/ reasoning（思考）/ tool（工具步骤，
     *   label 按工具语义化：Bash=命令、Read/Write/Edit=文件名、Agent=子代理描述、
     *   TodoWrite=任务清单带 todos 数组）
     * - phase：executing（有 pending/running 工具）/ thinking（运行中但无活动工具）/
     *   idle；todo 为最后一次 TodoWrite 的清单快照（顶层快捷引用）
     * - 最近 40 条条目，text 截 600 字、reasoning 截 200 字
     */
    private fun sessionDigest(sessionId: String): JsonObject {
        val client = runCatching { clientProvider.invoke() }.getOrNull()
            ?: return buildJsonObject { put("error", "app-server not ready") }
        return try {
            runCatching { client.resumeSession(sessionId) }
            val msgs: JsonArray = client.messages(sessionId)
            val entries = mutableListOf<JsonObject>()
            var lastTodos: JsonArray? = null
            var hasActiveTool = false
            for (m in msgs.map { it.jsonObject }.takeLast(24)) {
                val info = m["info"]?.jsonObject ?: continue
                val role = info["role"]?.jsonPrimitive?.contentOrNull ?: continue
                val parts = m["parts"]?.jsonArray ?: continue
                for (p in parts) {
                    val po = p.jsonObject
                    when (po["type"]?.jsonPrimitive?.contentOrNull) {
                        "text" -> {
                            val text = po["text"]?.jsonPrimitive?.contentOrNull?.trim()
                            if (!text.isNullOrEmpty()) {
                                entries += buildJsonObject {
                                    put("kind", "text")
                                    put("role", role)
                                    put("text", text.take(600))
                                }
                            }
                        }
                        "reasoning" -> {
                            val text = po["text"]?.jsonPrimitive?.contentOrNull?.trim()
                            if (!text.isNullOrEmpty()) {
                                entries += buildJsonObject {
                                    put("kind", "reasoning")
                                    put("text", text.take(200))
                                }
                            }
                        }
                        "tool" -> {
                            val tool = po["tool"]?.jsonPrimitive?.contentOrNull ?: "?"
                            val state = po["state"]?.jsonObject
                            val status = state?.get("status")?.jsonPrimitive?.contentOrNull ?: "completed"
                            if (status == "pending" || status == "running") hasActiveTool = true
                            val input = state?.get("input") as? JsonObject
                            val entry = buildJsonObject {
                                put("kind", "tool")
                                put("tool", tool)
                                put("status", status)
                                put("label", toolLabel(tool, input))
                                // TodoWrite：清单条目快照（content/status）
                                if (tool == "TodoWrite" && input != null) {
                                    val todos = buildJsonArray {
                                        (input["todos"] as? JsonArray)?.forEach { t ->
                                            val to = t.jsonObject
                                            add(buildJsonObject {
                                                put("content", to["content"]?.jsonPrimitive?.contentOrNull ?: "")
                                                put("status", to["status"]?.jsonPrimitive?.contentOrNull ?: "pending")
                                            })
                                        }
                                    }
                                    lastTodos = todos
                                    put("todos", todos)
                                }
                            }
                            entries += entry
                        }
                    }
                }
            }
            // phase：执行中（活动工具）> 思考中（最后一条消息是 assistant 且会话在跑）> 空闲
            val lastRole = msgs.lastOrNull()?.jsonObject?.get("info")?.jsonObject?.get("role")?.jsonPrimitive?.contentOrNull
            val phase = when {
                hasActiveTool -> "executing"
                lastRole == "assistant" && msgs.lastOrNull()?.jsonObject?.get("parts")?.jsonArray
                    ?.any { it.jsonObject["type"]?.jsonPrimitive?.contentOrNull == "text" } != true -> "thinking"
                else -> "idle"
            }
            buildJsonObject {
                put("sessionId", sessionId)
                put("phase", phase)
                put("entries", buildJsonArray { entries.takeLast(40).forEach { add(it) } })
                lastTodos?.let { put("todo", it) }
            }
        } catch (e: Exception) {
            buildJsonObject { put("error", e.message ?: "read failed") }
        }
    }

    /** 工具步骤的可读标签（手机端一行摘要） */
    private fun toolLabel(tool: String, input: JsonObject?): String {
        val p = input ?: return tool
        fun s(k: String): String? = p[k]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
        return when (tool) {
            "Bash" -> s("command")?.lineSequence()?.first()?.take(60) ?: tool
            "Read" -> s("file_path")?.substringAfterLast('/') ?: tool
            "Write", "Edit" -> s("file_path")?.substringAfterLast('/') ?: tool
            "Grep" -> s("pattern")?.take(30) ?: tool
            "Glob" -> s("pattern")?.take(30) ?: tool
            "Agent", "Task" -> s("description")?.take(50) ?: tool
            "TodoWrite" -> "任务清单"
            "WebSearch" -> s("query")?.take(40) ?: tool
            "WebFetch" -> s("url")?.take(40) ?: tool
            else -> tool
        }
    }

    private fun respond(ex: HttpExchange, code: Int, contentType: String, body: String) {
        val bytes = body.toByteArray()
        ex.responseHeaders.add("Content-Type", contentType)
        ex.sendResponseHeaders(code, bytes.size.toLong())
        ex.responseBody.use { it.write(bytes) }
        ex.close()
    }

    // ============ 完整 GUI 模式（2.2.0）：serve 插件 webview + HTTP 桥 ============

    /** classpath 静态资源（路径穿越防护同 ZCodeWebviewServer；html 注入桥适配器） */
    private fun serveWebviewAsset(ex: HttpExchange, resourcePath: String, injectBridge: Boolean) {
        if (resourcePath.contains("..")) {
            respond(ex, 400, "text/plain", "bad path")
            return
        }
        val res = javaClass.getResourceAsStream("/$resourcePath") ?: run {
            respond(ex, 404, "text/plain", "not found: $resourcePath")
            return
        }
        val bytes = res.use { it.readBytes() }
        if (injectBridge) {
            // BRIDGE_ADAPTER_JS 自身是完整 IIFE（已带分号结尾），直接嵌入即可；
            // 旧写法 "(${BRIDGE_ADAPTER_JS})()" 双包裹产出 "((…)();)()" 语法错误脚本，
            // 首屏 script 解析失败 → __ZCODE_CEF_QUERY__ 未注册 → React 探测不到桥
            // 整页回退 mock（手机端"模型列表为空/假会话"的根因，2026-10-15 实测复现）
            val html = bytes.decodeToString().replace(
                "<head>",
                "<head>\n<script>${BRIDGE_ADAPTER_JS}</script>",
            )
            respond(ex, 200, "text/html; charset=utf-8", html)
        } else {
            val mime = when {
                resourcePath.endsWith(".js") -> "application/javascript"
                resourcePath.endsWith(".css") -> "text/css"
                resourcePath.endsWith(".svg") -> "image/svg+xml"
                resourcePath.endsWith(".woff2") -> "font/woff2"
                else -> "application/octet-stream"
            }
            ex.responseHeaders.add("Content-Type", mime)
            ex.responseHeaders.add("Cache-Control", "no-store")
            ex.sendResponseHeaders(200, bytes.size.toLong())
            ex.responseBody.use { it.write(bytes) }
            ex.close()
        }
    }

    /** 桥专用 SSE 下行：Panel 应答回传 → 手机 zcodeBridge.onMessage；断连即注销 sink */
    private fun bridgeSseLoop(ex: HttpExchange) {
        ex.responseHeaders.add("Content-Type", "text/event-stream; charset=utf-8")
        ex.responseHeaders.add("Cache-Control", "no-store")
        ex.sendResponseHeaders(200, 0)
        val out = ex.responseBody
        out.write(": connected\n\n".toByteArray())
        out.flush()
        val sink: (JsonObject) -> Unit = { msg ->
            runCatching {
                synchronized(out) {
                    out.write("data: ${Json.encodeToString(JsonObject.serializer(), msg)}\n\n".toByteArray())
                    out.flush()
                }
            }
        }
        bridgeSink = sink
        // 2.2.4 连接状态：置位 + 回调（双端绿勾/卡片数据源）
        isBridgeConnected = true
        bridgeConnectedAt = System.currentTimeMillis()
        runCatching { onBridgeConnectionChanged?.invoke(true, bridgeConnectedAt) }
        // 心跳保活：sink 失效（手机关页）时 write 抛异常 → 退出并注销
        try {
            while (server != null) {
                Thread.sleep(5000)
                synchronized(out) {
                    out.write(": ping\n\n".toByteArray())
                    out.flush()
                }
            }
        } catch (_: Exception) {
        } finally {
            if (bridgeSink === sink) bridgeSink = null
            if (isBridgeConnected) {
                isBridgeConnected = false
                runCatching { onBridgeConnectionChanged?.invoke(false, bridgeConnectedAt) }
            }
            runCatching { ex.close() }
        }
    }

    private fun respondHtml(ex: HttpExchange, html: String) {
        respond(ex, 200, "text/html; charset=utf-8", html)
    }

    /** 完整 GUI 桥适配器：webview 的 __ZCODE_CEF_QUERY__ → HTTP；Java 推送 → zcodeBridge.onMessage */
    private val BRIDGE_ADAPTER_JS: String = """
(function () {
  var m = location.search.match(/[?&]t=([a-f0-9]+)/);
  var TOKEN = m ? m[1] : '';
  window.__ZCODE_CEF_QUERY__ = function (q) {
    try {
      fetch('/api/bridge?t=' + TOKEN, { method: 'POST', body: q.request })
        .then(function (r) { if (!r.ok) return r.text().then(function (t) { throw new Error(t); }); })
        .catch(function (e) { if (q.onFailure) q.onFailure(String(e)); });
    } catch (e) { if (q.onFailure) q.onFailure(String(e)); }
  };
  // 下行：Panel 应答/推送 → window.zcodeBridge.onMessage（bridge.ts 期望的入口）
  var es = new EventSource('/api/bridge-events?t=' + TOKEN);
  es.onmessage = function (ev) {
    try {
      var obj = JSON.parse(ev.data);
      if (window.zcodeBridge && window.zcodeBridge.onMessage) window.zcodeBridge.onMessage(obj);
    } catch (e) { console.error('[remote-bridge] parse failed', e); }
  };
})();
""";

    // ============ 内嵌移动端 H5（轻量版：任务列表 + 会话流，1s SSE 刷新） ============

    private val PAGE_HTML: String = """
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>ZaiGUI · 工作进度</title>
<style>
  :root { --bg:#161616; --panel:#202020; --card:#2b2b2b; --fg:#d4d4d4; --subtle:#8f8f8c; --border:#363636; --accent:#ec8b33; --ok:#46bf72; }
  * { box-sizing:border-box; margin:0; padding:0; -webkit-tap-highlight-color:transparent; }
  body { background:var(--bg); color:var(--fg); font:14px/1.5 -apple-system,'PingFang SC','Microsoft YaHei',sans-serif; padding-bottom:96px; }
  #composer { position:fixed; left:0; right:0; bottom:0; z-index:20; display:flex; gap:8px; padding:10px 12px calc(10px + env(safe-area-inset-bottom)); background:var(--panel); border-top:1px solid var(--border); }
  #composer textarea { flex:1; min-width:0; resize:none; background:var(--card); border:1px solid var(--border); border-radius:10px; padding:9px 12px; color:var(--fg); font:inherit; line-height:1.4; max-height:96px; outline:none; }
  #composer textarea:focus { border-color:var(--accent); }
  #composer textarea:disabled { opacity:.5; }
  #composer button { flex-shrink:0; align-self:flex-end; height:38px; padding:0 16px; border:none; border-radius:10px; background:var(--accent); color:#fff; font-size:14px; font-weight:500; }
  #composer button:disabled { opacity:.5; }
  header { position:sticky; top:0; z-index:10; background:var(--panel); border-bottom:1px solid var(--border); padding:14px 16px; display:flex; align-items:center; gap:8px; }
  header h1 { font-size:16px; font-weight:600; flex:1; }
  header .dot { width:8px; height:8px; border-radius:99px; background:var(--ok); }
  header .dot.off { background:#777; }
  main { padding:12px; max-width:640px; margin:0 auto; }
  .tip { color:var(--subtle); font-size:12px; text-align:center; padding:24px 0; }
  .task { background:var(--card); border-radius:12px; padding:12px 14px; margin-bottom:8px; display:flex; align-items:center; gap:10px; }
  .task:active { opacity:.7; }
  .task .t { flex:1; min-width:0; }
  .task .title { font-weight:500; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .task .meta { color:var(--subtle); font-size:12px; margin-top:2px; display:flex; gap:8px; }
  .task .st { font-size:12px; color:var(--subtle); flex-shrink:0; }
  .task .st.run { color:var(--accent); }
  .back { color:var(--accent); font-size:14px; padding:10px 4px; display:inline-block; }
  .msg { background:var(--card); border-radius:12px; padding:10px 14px; margin-bottom:8px; font-size:13px; white-space:pre-wrap; word-break:break-word; }
  .msg.user { background:#243a5c; }
  .msg .r { font-size:11px; color:var(--subtle); margin-bottom:4px; }
  .err { color:var(--accent); font-size:12px; padding:8px 0; }
  /* phase 徽标（执行中/思考中） */
  .phase { display:flex; align-items:center; gap:8px; font-size:12px; padding:6px 12px; margin-bottom:8px; border-radius:10px; background:var(--card); }
  .phase.run { color:var(--accent); }
  .phase.think { color:#a78bfa; }
  .spin-dot { width:8px; height:8px; border-radius:99px; background:currentColor; animation:pulse 1s ease-in-out infinite; }
  @keyframes pulse { 0%,100%{opacity:.3} 50%{opacity:1} }
  /* 任务清单卡 */
  .todo-card { background:var(--card); border-radius:12px; padding:10px 14px; margin-bottom:10px; }
  .todo-head { font-size:12px; font-weight:600; color:var(--fg); margin-bottom:6px; }
  .todo-item { display:flex; gap:8px; font-size:12px; padding:3px 0; color:var(--fg); }
  .todo-item.done { color:var(--subtle); text-decoration:line-through; }
  .todo-ic { flex-shrink:0; width:16px; text-align:center; color:var(--subtle); }
  .todo-ic.now { color:var(--accent); }
  /* 思考行 */
  .reasoning { display:flex; gap:8px; align-items:baseline; font-size:12px; color:var(--subtle); padding:2px 4px; margin-bottom:4px; }
  .rg-text { font-style:italic; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  /* 工具步骤行 */
  .toolrow { display:flex; align-items:center; gap:8px; font-size:12px; padding:4px 4px 4px 10px; margin-bottom:3px; border-left:2px solid var(--border); color:var(--fg); font-family:ui-monospace,Consolas,monospace; }
  .tr-st { flex-shrink:0; width:14px; text-align:center; }
  .tr-st.ok { color:var(--ok); }
  .tr-st.bad { color:#ff5c5c; }
  .tr-st.run { color:var(--accent); animation:pulse 1s infinite; }
  .tr-ic { flex-shrink:0; font-size:11px; }
  .tr-label { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
</head>
<body>
<header><span class="dot off" id="dot"></span><h1 id="title">ZaiGUI 工作进度</h1></header>
<main id="main"><div class="tip">连接中…</div></main>
<script>
(function(){
  var token = new URLSearchParams(location.search).get('t') || (location.hash.match(/t=([a-f0-9]+)/)||[])[1];
  var qs = 't=' + encodeURIComponent(token || '');
  var main = document.getElementById('main');
  var dot = document.getElementById('dot');
  var title = document.getElementById('title');
  var openSession = null;

  function rel(ms){ if(!ms) return ''; var d=Date.now()-ms; if(d<60e3) return '刚刚'; if(d<3600e3) return Math.floor(d/60e3)+' 分钟前'; if(d<86400e3) return Math.floor(d/3600e3)+' 小时前'; return Math.floor(d/86400e3)+' 天前'; }

  function renderList(sessions){
    title.textContent = 'ZaiGUI 工作进度';
    if(!sessions.length){ main.innerHTML = '<div class="tip">暂无任务</div>'; return; }
    main.innerHTML = sessions.map(function(s){
      return '<div class="task" data-id="'+s.sessionId+'"><div class="t"><div class="title">'+esc(s.title)+'</div><div class="meta"><span>'+rel(s.updatedAt)+'</span>'+(s.goal?'<span>Goal</span>':'')+'</div></div><span class="st '+(s.status==='running'?'run':'')+'">'+(s.status==='running'?'运行中':'空闲')+'</span></div>';
    }).join('');
    Array.prototype.forEach.call(main.querySelectorAll('.task'), function(el){
      el.onclick = function(){ open(el.getAttribute('data-id')); };
    });
  }

  function renderSession(d){
    title.textContent = '会话进度';
    var html = '<span class="back" onclick="closeSession()">← 返回任务列表</span>';
    if(d.error){ html += '<div class="err">'+esc(d.error)+'</div>'; }
    // phase 徽标（executing=执行中 / thinking=思考中 / idle）
    if(d.phase){
      var ph = d.phase === 'executing' ? '执行中' : (d.phase === 'thinking' ? '思考中' : '');
      if(ph) html += '<div class="phase '+(d.phase==='executing'?'run':'think')+'"><span class="spin-dot"></span>'+ph+'</div>';
    }
    // 顶层任务清单卡（最后一次 TodoWrite 快照）
    if(d.todo && d.todo.length){
      var done = d.todo.filter(function(t){ return t.status === 'completed'; }).length;
      html += '<div class="todo-card"><div class="todo-head">任务清单 '+done+'/'+d.todo.length+'</div>';
      d.todo.forEach(function(t){
        var ic = t.status === 'completed' ? '✓' : (t.status === 'in_progress' ? '→' : '○');
        html += '<div class="todo-item '+(t.status==='completed'?'done':'')+'"><span class="todo-ic '+(t.status==='in_progress'?'now':'')+'">'+ic+'</span>'+esc(t.content)+'</div>';
      });
      html += '</div>';
    }
    // 结构化条目流（text/reasoning/tool）
    (d.entries||[]).forEach(function(e){
      if(e.kind === 'text'){
        html += '<div class="msg '+(e.role==='user'?'user':'ai')+'"><div class="r">'+(e.role==='user'?'我':'ZCode')+'</div>'+esc(e.text)+'</div>';
      } else if(e.kind === 'reasoning'){
        html += '<div class="reasoning"><span class="rg-icon">💭</span><span class="rg-text">'+esc(e.text.slice(0,80))+(e.text.length>80?'…':'')+'</span></div>';
      } else if(e.kind === 'tool'){
        var st = e.status === 'completed' ? '✓' : (e.status === 'error' ? '✗' : '⟳');
        var stCls = e.status === 'completed' ? 'ok' : (e.status === 'error' ? 'bad' : 'run');
        var icon = toolIcon(e.tool);
        html += '<div class="toolrow"><span class="tr-st '+stCls+'">'+st+'</span><span class="tr-ic">'+icon+'</span><span class="tr-label">'+esc(e.label)+'</span></div>';
      }
    });
    if(!(d.entries||[]).length && !d.error){ html += '<div class="tip">暂无内容</div>'; }
    main.innerHTML = html;
    // 会话页底部输入条（交互版：发送消息，回复经 SSE/加速轮询回显）
    if(!document.getElementById('composer')){
      var c = document.createElement('div');
      c.id = 'composer';
      c.innerHTML = '<textarea id="composer-input" rows="1" placeholder="发送消息给 ZCode…"></textarea><button id="composer-send">发送</button>';
      document.body.appendChild(c);
      document.getElementById('composer-send').onclick = sendFromPhone;
      document.getElementById('composer-input').addEventListener('keydown', function(e){
        if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); sendFromPhone(); }
      });
    }
    var ci = document.getElementById('composer-input');
    if(ci && !ci.disabled && ci.value === '') ci.focus();
  }

  function hideComposer(){
    var c = document.getElementById('composer');
    if(c) c.remove();
  }

  // 发送：受理后 500ms×14 次快速拉 digest 加速回显（不等 3s tick）
  function sendFromPhone(){
    var input = document.getElementById('composer-input');
    var btn = document.getElementById('composer-send');
    var text = (input.value || '').trim();
    if(!text || !openSession || input.disabled) return;
    input.disabled = true; btn.disabled = true; btn.textContent = '…';
    fetch('/api/send?'+qs, {method:'POST', body: JSON.stringify({sessionId: openSession, text: text})})
      .then(function(r){ return r.json(); })
      .then(function(d){
        input.value = '';
        if(d.error){ input.placeholder = '发送失败：' + d.error; }
        var n = 0;
        var timer = setInterval(function(){
          n++;
          fetch('/api/digest?'+qs+'&session='+encodeURIComponent(openSession))
            .then(function(r){ return r.json(); })
            .then(function(dg){ if(!dg.error) renderSession(dg); })
            .catch(function(){});
          if(n >= 14) clearInterval(timer);
        }, 500);
      })
      .catch(function(){ input.placeholder = '网络错误'; })
      .finally(function(){ input.disabled = false; btn.disabled = false; btn.textContent = '发送'; input.focus(); });
  }

  function toolIcon(tool){
    var m = { Bash:'$', Read:'📄', Write:'✏️', Edit:'✏️', Grep:'🔍', Glob:'🗂', Agent:'🤖', Task:'🤖', TodoWrite:'📋', WebSearch:'🌐', WebFetch:'🌐' };
    return m[tool] || '🔧';
  }

  function esc(s){ var d=document.createElement('div'); d.textContent=s||''; return d.innerHTML; }
  window.closeSession = function(){ openSession=null; hideComposer(); fetch('/api/stop?'+qs,{method:'POST'}); };

  function open(sid){
    openSession = sid;
    main.innerHTML = '<div class="tip">打开会话…</div>';
    fetch('/api/open?'+qs,{method:'POST',body:JSON.stringify({sessionId:sid})}).catch(function(){});
  }

  var es = new EventSource('/api/events?'+qs);
  es.onopen = function(){ dot.classList.remove('off'); };
  es.onerror = function(){ dot.classList.add('off'); };
  es.onmessage = function(ev){
    try{
      var d = JSON.parse(ev.data);
      if(openSession){ renderSession(d.session && d.session.sessionId===openSession ? d.session : {messages:[],error:'连接中…'}); }
      else { renderList(d.sessions||[]); }
    }catch(e){}
  };
})();
</script>
</body>
</html>
"""
}
