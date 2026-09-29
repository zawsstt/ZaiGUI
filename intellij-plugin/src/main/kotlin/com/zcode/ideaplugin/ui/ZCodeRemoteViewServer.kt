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
) {
    private val log = Logger.getInstance("ZCodePlugin")
    private var server: HttpServer? = null
    private var port: Int = -1
    private val token: String = List(24) { "0123456789abcdef"[SecureRandom().nextInt(16)] }.joinToString("")
    private val json = Json { encodeDefaults = false }

    /** SSE 会话级状态：手机端当前选中的会话 */
    @Volatile
    private var selectedSessionId: String? = null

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

    fun isRunning(): Boolean = server != null

    /** 手机可访问的 URL（局域网 IPv4 + token）；无局域网地址时回退 127.0.0.1（仅本机调试用） */
    fun publicUrl(): String? {
        if (port <= 0) return null
        val ip = lanIpv4() ?: "127.0.0.1"
        return "http://$ip:$port/?t=$token"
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
            path == "/" || path.startsWith("/index") -> {
                // H5 页面本身可无 token 加载（token 在 URL 里）；数据接口全部校验
                respondHtml(ex, PAGE_HTML)
            }
            qToken != token -> {
                respond(ex, 401, "application/json", """{"error":"invalid token"}""")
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
        while (server != null && ticks < 60 * 30) { // 最长 30 分钟自动收尾（手机刷新页面即重连）
            val payload = buildJsonObject {
                put("type", "tick")
                put("sessions", sessionsJson())
                selectedSessionId?.let { sid -> put("session", sessionDigest(sid)) }
            }.toString()
            out.write("data: $payload\n\n".toByteArray())
            out.flush()
            Thread.sleep(3000)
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

    /** 选中会话进度摘要：resume（冷会话）+ 读消息，取最近 20 条文本段（user/assistant），只读 */
    private fun sessionDigest(sessionId: String): JsonObject {
        val client = runCatching { clientProvider.invoke() }.getOrNull()
            ?: return buildJsonObject { put("error", "app-server not ready") }
        return try {
            runCatching { client.resumeSession(sessionId) }
            val msgs: JsonArray = client.messages(sessionId)
            val rows = buildJsonArray {
                val all = msgs.map { it.jsonObject }
                for (m in all.takeLast(20)) {
                    val info = m["info"]?.jsonObject ?: continue
                    val role = info["role"]?.jsonPrimitive?.contentOrNull ?: continue
                    val parts = m["parts"]?.jsonArray ?: continue
                    val texts = parts.mapNotNull { p ->
                        val po = p.jsonObject
                        val type = po["type"]?.jsonPrimitive?.contentOrNull
                        if (type == "text") po["text"]?.jsonPrimitive?.contentOrNull else null
                    }.filter { it.isNotBlank() }
                    if (texts.isEmpty()) continue
                    add(buildJsonObject {
                        put("role", role)
                        put("text", texts.joinToString("\n").take(600))
                    })
                }
            }
            buildJsonObject {
                put("sessionId", sessionId)
                put("messages", rows)
            }
        } catch (e: Exception) {
            buildJsonObject { put("error", e.message ?: "read failed") }
        }
    }

    private fun respond(ex: HttpExchange, code: Int, contentType: String, body: String) {
        val bytes = body.toByteArray()
        ex.responseHeaders.add("Content-Type", contentType)
        ex.sendResponseHeaders(code, bytes.size.toLong())
        ex.responseBody.use { it.write(bytes) }
        ex.close()
    }

    private fun respondHtml(ex: HttpExchange, html: String) {
        respond(ex, 200, "text/html; charset=utf-8", html)
    }

    // ============ 内嵌移动端 H5（只读进度：任务列表 + 会话流，3s SSE 刷新） ============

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
  body { background:var(--bg); color:var(--fg); font:14px/1.5 -apple-system,'PingFang SC','Microsoft YaHei',sans-serif; padding-bottom:40px; }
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
    (d.messages||[]).forEach(function(m){ html += '<div class="msg '+m.role+'"><div class="r">'+(m.role==='user'?'我':'ZCode')+'</div>'+esc(m.text)+'</div>'; });
    if(!(d.messages||[]).length && !d.error){ html += '<div class="tip">暂无文本内容</div>'; }
    main.innerHTML = html;
  }

  function esc(s){ var d=document.createElement('div'); d.textContent=s||''; return d.innerHTML; }
  window.closeSession = function(){ openSession=null; fetch('/api/stop?'+qs,{method:'POST'}); };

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
