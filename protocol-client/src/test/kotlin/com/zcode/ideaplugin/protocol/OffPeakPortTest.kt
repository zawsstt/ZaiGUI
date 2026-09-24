package com.zcode.ideaplugin.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * OffPeakPort 类型与 wire 构造器回归——形状锚定官方 zcodeOffPeak*Schema
 * （foxland/ZCode packages/shared/src/zcode-protocol/index.ts，strict zod：
 * 多余字段会被 -32603 拒收，构造器不得发明字段；快照禁带 serverTicketId）。
 */
class OffPeakPortTest {

    @Test
    fun `create 参数解析（全字段与最小集）`() {
        val full = OffPeakCreateParams.fromJson(buildJsonObject {
            put("title", "夜间代码审查")
            put("prompt", "闲时跑一遍全量 lint")
            put("permissionMode", "yolo")
            put("model", "glm-4.7")
            put("thoughtLevel", "high")
            put("boundSessionId", "sess_abc")
        })
        assertEquals("夜间代码审查", full?.title)
        assertEquals("sess_abc", full?.boundSessionId)
        assertEquals("yolo", full?.permissionMode)

        // 官方最小集：仅 title/prompt 必填
        val minimal = OffPeakCreateParams.fromJson(buildJsonObject {
            put("title", "t"); put("prompt", "p")
        })
        assertNull(minimal?.permissionMode)
        assertNull(minimal?.boundSessionId)

        // 缺必填 → null（宿主按 client_validation 拒绝）
        assertNull(OffPeakCreateParams.fromJson(buildJsonObject { put("title", "t") }))
    }

    @Test
    fun `create 应答判别联合构造`() {
        val ok = OffPeakCreateResult.ok(
            OffPeakTaskSnapshot(
                offPeakTaskId = "opq_1", title = "夜间代码审查", status = "queued",
                queuePosition = 3, sessionId = "sess_abc", createdAt = 1788148526000L,
            )
        )
        assertEquals(true, ok["ok"]?.jsonPrimitive?.content?.toBoolean())
        val task = ok["task"]?.jsonObject
        assertEquals("opq_1", task?.get("offPeakTaskId")?.jsonPrimitive?.content)
        assertEquals(3, task?.get("queuePosition")?.jsonPrimitive?.content?.toInt())
        assertEquals("queued", task?.get("status")?.jsonPrimitive?.content)
        assertFalse(task!!.containsKey("serverTicketId"), "协议快照禁带 serverTicketId")

        val failure = OffPeakCreateResult.failure(
            OffPeakPort.FailureStage.TICKET_REQUEST,
            OffPeakPort.ErrorCategory.QUOTA_3103,
            "quota_exceeded",
        )
        assertEquals("false", failure["ok"]?.jsonPrimitive?.content)
        assertEquals("ticket_request", failure["failureStage"]?.jsonPrimitive?.content)
        assertEquals("quota_3103", failure["errorCategory"]?.jsonPrimitive?.content)
    }

    @Test
    fun `list 应答与快照 round-trip`() {
        val tasks = listOf(
            OffPeakTaskSnapshot("opq_1", "任务A", "completed", null, "sess_abc", 100L),
            OffPeakTaskSnapshot("opq_2", "任务B", "queued", 1, null, 200L),
        )
        val result = OffPeakListResult.ok(tasks)
        val rows = result["tasks"]?.jsonArray ?: error("tasks 缺失")
        assertEquals(2, rows.size)
        val parsed = OffPeakTaskSnapshot.fromJson(rows[0].jsonObject)
        assertEquals("opq_1", parsed?.offPeakTaskId)
        assertEquals("completed", parsed?.status)
        assertNull(parsed?.queuePosition, "queuePosition 缺省键解析为 null")
        // 未知行容忍（前向兼容：官方 additive 键不破坏解析）
        val extra = Json.parseToJsonElement(
            """{"offPeakTaskId":"opq_3","title":"C","status":"running","newField":true,"createdAt":300}"""
        ).jsonObject
        assertEquals("opq_3", OffPeakTaskSnapshot.fromJson(extra)?.offPeakTaskId)
    }

    @Test
    fun `终态判定与词表常量`() {
        assertTrue(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.COMPLETED))
        assertTrue(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.FAILED))
        assertTrue(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.CANCELLED))
        assertFalse(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.QUEUED))
        assertFalse(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.RUNNING))
        assertFalse(OffPeakPort.TaskStatus.isTerminal(OffPeakPort.TaskStatus.PAUSED))
        assertEquals(setOf("build", "edit", "plan", "yolo"), OffPeakPort.PermissionMode.ALL)
        assertEquals("offPeak/create", OffPeakPort.METHOD_CREATE)
        assertEquals("offPeak/list", OffPeakPort.METHOD_LIST)
    }
}
