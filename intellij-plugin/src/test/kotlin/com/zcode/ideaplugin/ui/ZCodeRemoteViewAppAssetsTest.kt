package com.zcode.ideaplugin.ui

import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.HttpURLConnection
import java.net.URL

/**
 * /app 完整 GUI 资源完整性测试（2.2.1）：
 * 请求 /app 的 index.html → 解析所有 <script src> / <link href> → 逐个请求 → 全部 200。
 * 这是手机端"空白页"的守护测试：任何资源 404 都会导致白屏。
 */
class ZCodeRemoteViewAppAssetsTest {

    private var server: ZCodeRemoteViewServer? = null

    @AfterEach
    fun tearDown() {
        server?.stop()
    }

    private fun httpGet(url: String): Pair<Int, String> {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 3000
        conn.readTimeout = 5000
        val code = conn.responseCode
        val body = if (code in 200..299) conn.inputStream.bufferedReader().readText() else ""
        conn.disconnect()
        return code to body
    }

    @Test
    fun `app 页面所有引用资源可达 - 无 404`() {
        val s = ZCodeRemoteViewServer(clientProvider = RemoteViewDataProvider { object : RemoteViewDataProvider.Provider {
            override fun listSessions() = emptyList<com.zcode.ideaplugin.protocol.model.SessionInfo>()
            override fun resumeSession(sessionId: String) {}
            override fun messages(sessionId: String) = buildJsonArray { }
            override fun send(sessionId: String, text: String) {}
        } })
        val url = s.start() ?: throw AssertionError("server start failed")
        server = s
        val base = url.substringBefore("?").removeSuffix("/").removeSuffix("/app")

        // 1. 拉 index.html
        val (pageCode, html) = httpGet("$base/app")
        assertEquals(200, pageCode, "/app should serve index.html")
        assertTrue(html.contains("<div id=\"root\""), "should be the webview index.html")

        // 2. 解析所有资源引用
        val resourcePaths = Regex("(?:src|href)=\"(/[^\"]+\\.js|/[^\"]+\\.css)\"")
            .findAll(html)
            .map { it.groupValues[1] }
            .toList()
        assertTrue(resourcePaths.isNotEmpty(), "index.html should reference at least one JS/CSS asset, got: ${html.take(500)}")

        // 3. 逐个请求验证
        val failures = mutableListOf<String>()
        for (path in resourcePaths) {
            val (code, _) = httpGet("$base$path")
            if (code != 200) failures += "$path → $code"
        }
        assertTrue(failures.isEmpty(), "Referenced assets must all return 200. Failures: $failures")
    }

    @Test
    fun `bridge adapter injected in index html`() {
        val s = ZCodeRemoteViewServer(clientProvider = RemoteViewDataProvider { object : RemoteViewDataProvider.Provider {
            override fun listSessions() = emptyList<com.zcode.ideaplugin.protocol.model.SessionInfo>()
            override fun resumeSession(sessionId: String) {}
            override fun messages(sessionId: String) = buildJsonArray { }
            override fun send(sessionId: String, text: String) {}
        } })
        val url = s.start() ?: throw AssertionError("server start failed")
        server = s
        val base = url.substringBefore("?").removeSuffix("/").removeSuffix("/app")
        val (_, html) = httpGet("$base/app")
        assertTrue(html.contains("__ZCODE_CEF_QUERY__"), "bridge adapter should be injected")
        assertTrue(html.contains("EventSource"), "SSE bridge should be present")
    }
}
