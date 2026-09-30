package com.zcode.ideaplugin.protocol

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.io.File

/**
 * ZCodeCredentialCipher 测试（2.2.1）：
 * - 纯文本/空值语义
 * - 本机真实凭证解密（存在才跑；不打印明文——只断言解出非空且长度像 API Key）
 */
class ZCodeCredentialCipherTest {

    @Test
    fun `非 enc 值原样返回`() {
        assertEquals("plain-key", ZCodeCredentialCipher.decrypt("plain-key"))
        assertNull(ZCodeCredentialCipher.decrypt(null))
        assertNull(ZCodeCredentialCipher.decrypt(""))
    }

    @Test
    fun `本机账号凭证可解密（存在时）`() {
        val f = File(System.getProperty("user.home"), ".zcode/v2/credentials.json")
        if (!f.exists()) return // 机器无账号登录态则跳过
        val entries = kotlin.runCatching {
            val text = f.readText()
            // 轻量 JSON 键值提取（避免引 kotlinx 依赖到本测试模块）
            Regex("\"([^\"]*coding-plan[^\"]*api-key[^\"]*)\"\\s*:\\s*\"([^\"]+)\"")
                .find(text)?.groupValues?.get(2)
        }.getOrNull() ?: return
        val plain = ZCodeCredentialCipher.decrypt(entries, emptyMap())
        assertNotNull(plain, "enc:v1 凭证应能解出（密钥派生须与 CLI 一致）")
        check(plain!!.length in 16..128) { "解出长度异常: ${plain.length}" }
    }
}
