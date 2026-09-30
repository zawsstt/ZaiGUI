package com.zcode.ideaplugin.protocol

import java.security.MessageDigest
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * ZCode 凭证解密（2.2.1）：复刻 CLI credential-cipher.ts 的 enc:v1 方案，
 * 让插件能解出账号登录态（credentials.json）里的 monitor apiKey，用于
 * 套餐余量直连（quota/limit）。
 *
 * 算法（对齐 apps/zcode-cli/packages/adapters/src/auth/credential-cipher.ts）：
 * - AES-256-GCM；key = sha256(secret)；iv 12B；authTag 16B
 * - payload = base64url(iv) . base64url(tag) . base64url(cipher)
 * - secret 优先 env ZCODE_CREDENTIAL_SECRET；否则
 *   "zcode-credential-fallback:{nodePlatform}:{nodeHomedir}:{nodeUsername}"
 *   （Node 的 platform()/homedir()/userInfo().username——Windows 下 homedir
 *   为反斜杠形态 C:\Users\x，须与 Node 输出逐字一致）
 */
object ZCodeCredentialCipher {

    fun decrypt(value: String?, env: Map<String, String> = System.getenv()): String? {
        if (value == null) return null
        if (!value.startsWith("enc:v1:")) return value.takeIf { it.isNotBlank() }
        return runCatching {
            val secret = env["ZCODE_CREDENTIAL_SECRET"]?.trim()?.takeIf { it.isNotEmpty() }
                ?: "zcode-credential-fallback:${nodePlatform()}:${nodeHomedir()}:${nodeUsername()}"
            val key = MessageDigest.getInstance("SHA-256").digest(secret.toByteArray(Charsets.UTF_8))
            val parts = value.removePrefix("enc:v1:").split(".")
            if (parts.size != 3) return null
            val decoder = Base64.getUrlDecoder()
            val iv = decoder.decode(parts[0])
            val tag = decoder.decode(parts[1])
            val cipherBytes = decoder.decode(parts[2])
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
            // Node 的 GCM authTag 与密文分离；Java 拼接在密文尾部
            val payload = cipherBytes + tag
            String(c.doFinal(payload), Charsets.UTF_8).takeIf { it.isNotBlank() }
        }.getOrNull()
    }

    private fun nodePlatform(): String {
        val os = System.getProperty("os.name").lowercase()
        return when {
            os.contains("win") -> "win32"
            os.contains("mac") || os.contains("darwin") -> "darwin"
            else -> "linux"
        }
    }

    private fun nodeHomedir(): String = System.getProperty("user.home") ?: ""

    private fun nodeUsername(): String = System.getProperty("user.name") ?: "unknown"
}
