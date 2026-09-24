package com.zcode.ideaplugin.protocol

import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlin.io.path.readText
import kotlin.io.path.writeText

/**
 * 0.3.8 W4-A 对拍收尾回归（⬜ 未封装清零批次）——假 app-server 驱动，无真实 CLI：
 *
 * 1. v3 薄封装 11 词的参数帧逐字断言（fake 回显 method+params，官方 strict zod 下
 *    多一字段/错一字段都会被 -32603 拒收，这里在客户端侧先行拦截）。
 * 2. v4 attachment 事务族：uploadAttachmentViaV4 全链路（begin→chunk 循环→commit，
 *    fake 服务端真算 sha256 校验 checksum 与块完整性）、零字节附件、超限拒绝、
 *    chunk 应答不推进时中止事务（abort 落 fake 日志）。
 */
class ProtocolSurfaceCompletionTest {

    @TempDir
    lateinit var tempDir: Path

    // 正斜杠路径：JsonObject.toString() 不转义 "/"（反斜杠会被转义成 "\\"，回显比对失真）
    private val workspacePath = "D:/ws/demo"

    /**
     * 假服务：v4 attachment 四词实现真事务语义（commit 侧 sha256 全量校验）；其余
     * 方法回显 `{echo:{method,params}}`；session/list 供 start() 就绪探测。日志落
     * [logPath]（commit-ok/abort 事件），供中止路径断言。
     */
    private fun fakeServerJs(logPath: String): String = """
        if (process.argv[2] === "--version") { console.log("0.16.5"); process.exit(0); }
        const fs = require("fs");
        const crypto = require("crypto");
        const LOG = ${'"'}$logPath${'"'};
        const uploads = new Map();
        function log(line) { fs.appendFileSync(LOG, line + "\n"); }
        let buf = "";
        process.stdin.setEncoding("utf8");
        process.stdin.on("data", (d) => {
            buf += d;
            let i;
            while ((i = buf.indexOf("\n")) >= 0) {
                const line = buf.slice(0, i);
                buf = buf.slice(i + 1);
                if (!line.trim()) continue;
                let m;
                try { m = JSON.parse(line); } catch { continue; }
                if (m && m.id !== undefined && m.method) respond(m);
            }
        });
        function write(obj) { process.stdout.write(JSON.stringify(obj) + "\n"); }
        function fail(m, msg) { write({ id: m.id, error: { code: -32603, message: msg } }); }
        function respond(m) {
            const p = m.params || {};
            if (m.method === "v4/attachment/begin") {
                if ((p.totalBytes === 0) !== (p.totalChunks === 0)) return fail(m, "zero-byte upload must declare zero chunks");
                if (!/^sha256:[0-9a-f]{64}$/.test(p.checksum || "")) return fail(m, "bad checksum shape");
                if (!/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(p.uploadId || "")) return fail(m, "bad uploadId");
                uploads.set(p.uploadId, { meta: p, chunks: new Map() });
                return write({ id: m.id, result: { uploadId: p.uploadId, state: "staging", nextChunkIndex: 0 } });
            }
            if (m.method === "v4/attachment/chunk") {
                const u = uploads.get(p.uploadId);
                if (!u) return fail(m, "unknown upload");
                const decoded = Buffer.from(p.dataBase64, "base64");
                if (decoded.length > 512 * 1024) return fail(m, "chunk exceeds decoded byte limit");
                u.chunks.set(p.chunkIndex, decoded);
                if (u.meta.fileName === "stall.txt" && p.chunkIndex === 1) {
                    // 模拟坏服务端：nextChunkIndex 不推进（驱动器应检测并中止事务）
                    return write({ id: m.id, result: { uploadId: p.uploadId, nextChunkIndex: p.chunkIndex } });
                }
                return write({ id: m.id, result: { uploadId: p.uploadId, nextChunkIndex: p.chunkIndex + 1 } });
            }
            if (m.method === "v4/attachment/commit") {
                const u = uploads.get(p.uploadId);
                if (!u) return fail(m, "unknown upload");
                const total = u.meta.totalChunks;
                for (let k = 0; k < total; k++) {
                    if (!u.chunks.has(k)) return fail(m, "missing chunk " + k);
                }
                const joined = Buffer.concat([...Array(total).keys()].map((k) => u.chunks.get(k)));
                const sum = "sha256:" + crypto.createHash("sha256").update(joined).digest("hex");
                if (sum !== u.meta.checksum) return fail(m, "checksum mismatch");
                log("commit-ok:" + p.uploadId);
                return write({ id: m.id, result: { ref: "ref-" + p.uploadId } });
            }
            if (m.method === "v4/attachment/abort") {
                uploads.delete(p.uploadId);
                log("abort:" + p.uploadId);
                return write({ id: m.id, result: {} });
            }
            if (m.method === "session/list") return write({ id: m.id, result: { sessions: [] } });
            return write({ id: m.id, result: { echo: { method: m.method, params: p } } });
        }
    """.trimIndent()

    private fun startFake(name: String): ZCodeProtocolClient {
        val logPath = tempDir.resolve("fake-$name.log")
        val script = tempDir.resolve("fake-$name.cjs").also { it.writeText(fakeServerJs(logPath.toString().replace("\\", "\\\\"))) }
        return ZCodeProtocolClient.start(
            zcodePath = script,
            credentials = ZCodeCredentials("test-model", "http://127.0.0.1:9", "test-key"),
            readyTimeoutMs = 30_000,
        )
    }

    /** 回显断言：fake 把 method+params 原样回给 result.echo，与期望帧逐字比对 */
    private fun assertEcho(result: kotlinx.serialization.json.JsonObject, expectedMethod: String, expectedParamsJson: String) {
        val echo = result["echo"]!!.jsonObject
        assertEquals(expectedMethod, echo["method"]!!.jsonPrimitive.content, "method 应为 $expectedMethod")
        assertEquals(expectedParamsJson, echo["params"]!!.jsonObject.toString(), "params 帧应逐字一致")
    }

    @Test
    fun `v3 薄封装 - 参数帧与官方 schema 逐字对齐`() {
        startFake("v3-echo").use { client ->
            assertEcho(
                client.runtimeCapabilities(timeoutMs = 5000), "runtime/capabilities", "{}",
            )
            assertEcho(
                client.childProcesses(timeoutMs = 5000), "process/childProcesses", "{}",
            )
            assertEcho(
                client.cancelGenerateText("op-1", timeoutMs = 5000),
                "workspace/cancelGenerateText", """{"operationId":"op-1"}""",
            )
            assertEcho(
                client.readWorkspacePresentation(workspacePath, timeoutMs = 5000),
                "workspace/readPresentation",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"}}""",
            )
            assertEcho(
                client.updateInteractionPreferences(workspacePath, false, timeoutMs = 5000),
                "workspace/updateInteractionPreferences",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"},""" +
                    """"preferences":{"askUserQuestionAutoResolutionEnabled":false}}""",
            )
            assertEcho(
                client.updateModelIoPreferences(workspacePath, true, timeoutMs = 5000),
                "workspace/updateModelIoPreferences",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"},""" +
                    """"preferences":{"fullRetentionEnabled":true}}""",
            )
            assertEcho(
                client.updateOffPeakToolPolicy(workspacePath, true, timeoutMs = 5000),
                "workspace/updateOffPeakToolPolicy",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"},"enabled":true}""",
            )
            assertEcho(
                client.updateDynamicWorkflowPolicy(workspacePath, false, timeoutMs = 5000),
                "workspace/updateDynamicWorkflowPolicy",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"},"enabled":false}""",
            )
            // 假 .cjs 无 NEW 标记 → OLD 代走 modelRef 裸引用（同 generateText 分代约定）
            assertEcho(
                client.testModelConnectivity(workspacePath, "custom-provider", "glm-5.3", timeoutMs = 5000),
                "provider/testModelConnectivity",
                """{"workspace":{"workspacePath":"$workspacePath","workspaceKey":"$workspacePath"},""" +
                    """"modelRef":{"providerId":"custom-provider","modelId":"glm-5.3"}}""",
            )
            assertEcho(
                client.debugSession("s-1", timeoutMs = 5000), "session/debug", """{"sessionId":"s-1"}""",
            )
            assertEcho(
                client.forkSession(
                    "s-1",
                    target = kotlinx.serialization.json.buildJsonObject {
                        put("kind", "message"); put("messageId", "m-9")
                    },
                    expectedRevision = 7,
                    timeoutMs = 5000,
                ),
                "session/fork",
                """{"sessionId":"s-1","target":{"kind":"message","messageId":"m-9"},"expectedRevision":7}""",
            )
        }
    }

    @Test
    fun `attachment 事务 - 1_5MiB 分 3 块上传 commit 端 sha256 校验通过`() {
        startFake("att-happy").use { client ->
            val bytes = ByteArray(512 * 1024 * 3) { (it % 251).toByte() } // 恰好 3 块 × 512KiB
            val ref = client.uploadAttachmentViaV4("s-1", "demo.bin", "application/octet-stream", bytes, timeoutMs = 10_000)
            assertTrue(ref.startsWith("ref-att-"), "ref 应为 fake 服务端按 uploadId 签发: $ref")
            val log = tempDir.resolve("fake-att-happy.log").readText()
            assertTrue(log.contains("commit-ok:att-"), "fake 服务端应完成 checksum/块完整性校验并提交")
        }
    }

    @Test
    fun `attachment 事务 - 零字节附件合法 零块直提 commit`() {
        startFake("att-empty").use { client ->
            val ref = client.uploadAttachmentViaV4("s-1", "empty.txt", "text/plain", ByteArray(0), timeoutMs = 10_000)
            assertTrue(ref.startsWith("ref-att-"), "零字节上传应经 begin(零块)→commit 直接拿 ref: $ref")
            val log = tempDir.resolve("fake-att-empty.log").readText()
            assertContains(log, "commit-ok:att-")
        }
    }

    @Test
    fun `attachment 事务 - 超 20MiB 上限入口即拒 不发任何请求`() {
        startFake("att-oversize").use { client ->
            val e = assertFailsWith<IllegalArgumentException> {
                client.uploadAttachmentViaV4("s-1", "big.bin", "application/octet-stream", ByteArray(ZCodeProtocolClient.ATTACHMENT_MAX_BYTES + 1), timeoutMs = 10_000)
            }
            assertTrue(e.message.orEmpty().contains("attachmentMaxBytes"), "应引用官方上限常量: ${e.message}")
        }
    }

    @Test
    fun `attachment 事务 - chunk 应答不推进时中止并 abort 暂存`() {
        startFake("att-stall").use { client ->
            val e = assertFailsWith<ZCodeProtocolException> {
                client.uploadAttachmentViaV4("s-1", "stall.txt", "text/plain", ByteArray(30) { (it % 7).toByte() }, chunkBytes = 10, timeoutMs = 10_000)
            }
            assertTrue(e.message.orEmpty().contains("nextChunkIndex 未推进"), "应识别坏应答而非死循环: ${e.message}")
            val log = tempDir.resolve("fake-att-stall.log").readText()
            assertTrue(log.contains("abort:att-"), "失败路径应 best-effort abort 释放服务端暂存")
        }
    }
}
