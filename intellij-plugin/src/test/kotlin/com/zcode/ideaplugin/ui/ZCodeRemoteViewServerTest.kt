package com.zcode.ideaplugin.ui

import com.zcode.ideaplugin.protocol.model.SessionInfo
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

/**
 * ZCodeRemoteViewServer 协议级测试（2.1.0）：token 鉴权 / H5 / sessions /
 * SSE 首 tick（任务列表 + 会话 digest）/ stop 关停。数据源用窄接口 fake。
 */
class ZCodeRemoteViewServerTest {

    private var server: ZCodeRemoteViewServer? = null

    @AfterEach
    fun tearDown() {
        server?.stop()
    }

    private val dispatched: ((String, (kotlinx.serialization.json.JsonObject) -> Unit) -> Unit) = { req, sink ->
        dispatchedCalls += req
        sink(kotlinx.serialization.json.buildJsonObject { put("op", "ok") })
    }

    private val dispatchedCalls = mutableListOf<String>()


    private val sent = mutableListOf<Pair<String, String>>()

    private val fakeProvider = RemoteViewDataProvider {
        object : RemoteViewDataProvider.Provider {
            override fun listSessions() = listOf(
                SessionInfo(sessionId = "sess_a", title = "修复登录", status = "running", updatedAt = 1700000000000),
                SessionInfo(sessionId = "sess_b", title = "写周报", status = "idle", updatedAt = 1700000000001),
            )

            override fun resumeSession(sessionId: String) {
                // fake：冷会话 resume 直接成功
            }

            override fun send(sessionId: String, text: String) {
                sent += sessionId to text
            }

            override fun messages(sessionId: String): JsonArray {
                if (sessionId != "sess_a") return buildJsonArray { }
                return buildJsonArray {
                    add(buildJsonObject {
                        put("info", buildJsonObject { put("role", "user") })
                        put("parts", buildJsonArray {
                            add(buildJsonObject { put("type", "text"); put("text", "帮我修复登录 bug") })
                        })
                    })
                    add(buildJsonObject {
                        put("info", buildJsonObject { put("role", "assistant") })
                        put("parts", buildJsonArray {
                            add(buildJsonObject { put("type", "reasoning"); put("text", "先看鉴权中间件，再查 token 刷新逻辑") })
                            add(buildJsonObject {
                                put("type", "tool"); put("tool", "TodoWrite")
                                put("state", buildJsonObject {
                                    put("status", "completed")
                                    put("input", buildJsonObject {
                                        put("todos", buildJsonArray {
                                            add(buildJsonObject { put("content", "定位失败原因"); put("status", "completed") })
                                            add(buildJsonObject { put("content", "修复 token 刷新"); put("status", "in_progress") })
                                            add(buildJsonObject { put("content", "补回归测试"); put("status", "pending") })
                                        })
                                    })
                                })
                            })
                            add(buildJsonObject {
                                put("type", "tool"); put("tool", "Agent")
                                put("state", buildJsonObject {
                                    put("status", "running")
                                    put("input", buildJsonObject { put("description", "搜索刷新调用点") })
                                })
                            })
                            add(buildJsonObject {
                                put("type", "tool"); put("tool", "Bash")
                                put("state", buildJsonObject {
                                    put("status", "completed")
                                    put("input", buildJsonObject { put("command", "npm test auth") })
                                })
                            })
                            add(buildJsonObject { put("type", "text"); put("text", "正在排查 AuthController") })
                        })
                    })
                }
            }
        }
    }

    /** 起服务并回传 (base, token) */
    private fun startServer(block: (String, String) -> Unit) {
        val s = ZCodeRemoteViewServer(clientProvider = fakeProvider, remoteDispatcher = dispatched)
        val url = s.start()
        assertNotNull(url, "server should start")
        server = s
        val base = url!!.substringBefore("?").removeSuffix("/").removeSuffix("/app")
        val token = url.substringAfter("t=")
        block(base, token)
    }

    private fun httpGet(url: String): Pair<Int, String> {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 3000
        conn.readTimeout = 3000
        val code = conn.responseCode
        val body = if (code in 200..299) conn.inputStream.bufferedReader().readText() else ""
        conn.disconnect()
        return code to body
    }

    /** 读 SSE 首条满足条件的 data 行 */
    private fun readSseLine(url: String, match: (String) -> Boolean): String? {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 3000
        conn.readTimeout = 10000
        if (conn.responseCode != 200) return null
        val reader = BufferedReader(InputStreamReader(conn.inputStream))
        val deadline = System.currentTimeMillis() + 8000
        try {
            while (System.currentTimeMillis() < deadline) {
                val l = reader.readLine() ?: break
                if (l.startsWith("data: ") && match(l)) return l
            }
        } finally {
            runCatching { conn.disconnect() }
        }
        return null
    }

    @Test
    fun `token 鉴权 - 错 token 401 对 token 200`() {
        startServer { base, token ->
            val (pageCode, page) = httpGet(base)
            assertEquals(200, pageCode)
            assertTrue(page.contains("ZaiGUI"), "H5 should render")
            assertTrue(page.contains("sendFromPhone"), "H5 should embed the composer (interactive)")
            val (badCode, _) = httpGet("$base/api/sessions?t=deadbeef")
            assertEquals(401, badCode)
            val (okCode, body) = httpGet("$base/api/sessions?t=$token")
            assertEquals(200, okCode)
            assertTrue(body.contains("修复登录"), "sessions payload should contain fake task")
        }
    }

    @Test
    fun `SSE 首 tick - 携带任务列表`() {
        startServer { base, token ->
            val line = readSseLine("$base/api/events?t=$token") { it.contains("写周报") }
            assertNotNull(line, "should receive first SSE tick with session list")
        }
    }

    @Test
    fun `open 会话后 digest 携带消息文本`() {
        startServer { base, token ->
            val conn = URL("$base/api/open?t=$token").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.outputStream.use { it.write("""{"sessionId":"sess_a"}""".toByteArray()) }
            assertEquals(200, conn.responseCode)
            conn.disconnect()
            val line = readSseLine("$base/api/events?t=$token") { it.contains("session") }
            assertNotNull(line, "should receive session digest tick")
            assertTrue(line!!.contains("正在排查"), "digest should carry assistant text")
        }
    }

    @Test
    fun `send 端点 - 受理并透传文本`() {
        startServer { base, token ->
            val conn = URL("$base/api/send?t=$token").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.outputStream.use { it.write("""{"sessionId":"sess_a","text":"手机端追加指令"}""".toByteArray()) }
            assertEquals(200, conn.responseCode)
            conn.disconnect()
            assertEquals(listOf("sess_a" to "手机端追加指令"), sent)
        }
    }

    @Test
    fun `send 端点 - 缺字段 400`() {
        startServer { base, token ->
            val conn = URL("$base/api/send?t=$token").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.outputStream.use { it.write("""{"sessionId":"sess_a"}""".toByteArray()) }
            assertEquals(400, conn.responseCode)
            conn.disconnect()
            assertTrue(sent.isEmpty(), "no send should happen on bad request")
        }
    }

    @Test
    fun `digest 端点 - 单会话摘要`() {
        startServer { base, token ->
            val (code, body) = httpGet("$base/api/digest?t=$token&session=sess_a")
            assertEquals(200, code)
            assertTrue(body.contains("正在排查"), "digest should carry text entry")
            assertTrue(body.contains("鉴权中间件"), "digest should carry reasoning entry")
            assertTrue(body.contains("npm test auth"), "digest should carry Bash tool label")
            assertTrue(body.contains("搜索刷新调用点"), "digest should carry Agent label")
            assertTrue(body.contains("定位失败原因"), "digest should carry todo items")
            assertTrue(body.contains(Regex("phase.*executing")), "running Agent should set phase=executing")
        }
    }

    @Test
    fun `bridge 端点 - 无 SSE 连接 503 且不触发 dispatcher`() {
        startServer { base, token ->
            val conn = URL("$base/api/bridge?t=$token").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.outputStream.use { it.write("""{"op":"listSessions"}""".toByteArray()) }
            assertEquals(503, conn.responseCode)
            conn.disconnect()
            assertTrue(dispatchedCalls.isEmpty(), "dispatcher should not fire without SSE sink")
        }
    }

    @Test
    fun `bridge 正路径 - SSE 连接后 POST 请求经 dispatcher 应答回推`() {
        startServer { base, token ->
            // 先开桥 SSE（注册 bridgeSink），读到 connected 行
            val sse = URL("$base/api/bridge-events?t=$token").openConnection() as HttpURLConnection
            sse.connectTimeout = 3000
            sse.readTimeout = 10000
            assertEquals(200, sse.responseCode)
            val reader = java.io.BufferedReader(java.io.InputStreamReader(sse.inputStream))
            val deadline = System.currentTimeMillis() + 5000
            while (System.currentTimeMillis() < deadline && reader.readLine()?.let { !it.startsWith(": connected") } != false) { }
            // POST 桥请求（fake dispatcher 立即 sink {op:ok}）
            val conn = URL("$base/api/bridge?t=$token").openConnection() as HttpURLConnection
            conn.requestMethod = "POST"
            conn.doOutput = true
            conn.outputStream.use { it.write("""{"op":"listSessions"}""".toByteArray()) }
            assertEquals(200, conn.responseCode)
            conn.disconnect()
            // SSE 读到应答
            val d2 = System.currentTimeMillis() + 5000
            var reply: String? = null
            while (System.currentTimeMillis() < d2) {
                val l = reader.readLine() ?: break
                if (l.startsWith("data: ")) { reply = l; break }
            }
            sse.disconnect()
            server!!.stop()
            assertNotNull(reply, "bridge SSE should receive dispatcher reply")
            assertTrue(reply!!.contains(Regex("op.*ok")), "reply should carry fake ok")
        }
    }

    @Test
    fun `stop 后端口关闭`() {
        startServer { base, _ ->
            server!!.stop()
            val conn = URL(base).openConnection() as HttpURLConnection
            conn.connectTimeout = 1500
            val threw = runCatching { conn.responseCode }.isFailure
            assertTrue(threw, "connection should fail after stop")
        }
    }
}
