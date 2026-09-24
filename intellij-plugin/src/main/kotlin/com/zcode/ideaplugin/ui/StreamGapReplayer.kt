package com.zcode.ideaplugin.ui

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.Logger
import com.zcode.ideaplugin.protocol.ZCodeProtocolClient
import com.zcode.ideaplugin.protocol.model.SessionEvent
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * session/events 断线补发（0.3.8 Wave3-C）：legacy 事件流的迟到订阅自愈。
 *
 * 对齐 [com.zcode.ideaplugin.protocol.V4FrameMapper] 的自愈模式（v4 侧同型问题的
 * 既有解法是快照回放 + 合成 turn.started，见 mapSnapshot/mapFrame 的迟到订阅分支）；
 * 本类是 legacy 流的等价手段，接入点按 protocol-client replayEvents KDoc 的①②：
 * **resume 后 re-subscribe**（subscribe 建立前的 watermark 之后事件不可达）时，以本地
 * 记录的最后 seq 为 afterSeq 调 session/events 补拉缺口，解析为 SessionEvent 推给
 * 与实时流相同的消费出口（pushStreamEvent）。
 *
 * 如实保守的边界：
 * - **本地无 seq 记录就跳过不补拉**（首开/换新会话无水位，无从判定缺口起点）；
 * - 水位只记**legacy 空间**的 seq：v4 订阅会话（frame toSeq 合成序，另一套游标）、
 *   快照回放（deliveryKind 非空）、state.updated（revision 空间）、遥测合成回合
 *   （viaTelemetry，eventSeq 空间）一律不记，防跨空间水位污染导致补拉跳段；
 * - 补拉前按**当时的最新水位**过滤（seq 不大于水位即实时流已送达，跳过），推过的
 *   事件经同一出口回灌水位；剩余竞态窗口内的重复由消费方按 seq 幂等处理（KDoc ③）；
 * - 补拉失败只记日志跳过（会话重建/游标失效等形态下 -32004/超时均可能，无自愈价值）。
 *
 * 生命周期：面板持有、与面板同寿命；水位表跨 client 换代保留——服务端 seq 是
 * journal-backed 单调水位，重启后继续增长；若某实现重启归零，补拉结果为空即自然 no-op。
 */
class StreamGapReplayer(
    /** 会话当前是否走 v4 订阅（v4 帧合成 seq 不入 legacy 水位；由面板按 client 实时查） */
    private val isV4Subscribed: (sessionId: String) -> Boolean,
) {

    private val log = Logger.getInstance(StreamGapReplayer::class.java)

    /** sessionId → 已见过的最大 legacy seq（无键 = 无水位，补拉跳过） */
    private val lastSeq = java.util.concurrent.ConcurrentHashMap<String, Long>()

    /** 补拉进行中的会话（防同会话并发补拉重复推送） */
    private val inFlight = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    /** 单次补拉条数上限（与官方分页惯例同量级；缺口更大时消费方下次订阅再补） */
    private val pageLimit = 500

    /**
     * 实时流水位记录（pushStreamEvent 出口调用；见类注释的“只记 legacy 空间”过滤）。
     */
    fun record(event: SessionEvent) {
        if (event.seq <= 0L) return
        if (event.deliveryKind != null) return
        if (event.type == "state.updated") return
        if (event.payload["viaTelemetry"] != null) return
        if (isV4Subscribed(event.sessionId)) return
        lastSeq.merge(event.sessionId, event.seq) { a, b -> maxOf(a, b) }
    }

    /**
     * re-subscribe 成功后的缺口补拉（fire-and-forget，不阻塞订阅应答；线程池上执行，
     * 推送出口与实时流同一线程安全约定）。无水位/已在补拉 → 直接跳过。
     */
    fun replayGapAfterResubscribe(
        client: ZCodeProtocolClient,
        sessionId: String,
        push: (SessionEvent) -> Unit,
    ) {
        val watermark = lastSeq[sessionId] ?: return
        if (!inFlight.add(sessionId)) return
        ApplicationManager.getApplication().executeOnPooledThread {
            try {
                val events = client.replayEvents(sessionId, afterSeq = watermark, limit = pageLimit)
                var pushed = 0
                for (el in events) {
                    val obj = el as? JsonObject ?: continue
                    val ev = SessionEvent.fromNotification(obj)
                    // 动态水位：补拉期间实时流已送达（或已回灌）的事件跳过，防重复推送
                    val current = lastSeq[sessionId] ?: watermark
                    if (ev.seq <= current) continue
                    push(ev)
                    pushed++
                }
                if (pushed > 0) {
                    log.info("[gap-replay] $sessionId backfilled $pushed event(s) after seq=$watermark (late-subscribe self-heal)")
                }
            } catch (e: Exception) {
                // 保守跳过：会话未激活/游标失效/超时等形态无自愈价值，不打扰用户
                log.info("[gap-replay] $sessionId backfill skipped: ${e.message}")
            } finally {
                inFlight.remove(sessionId)
            }
        }
    }
}
