package com.example.lynxcapacitormodule.angularlynx

import java.security.GeneralSecurityException
import java.util.Base64
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.KeyGenerator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test

/**
 * AngularLynx Android 原生能力套件 JVM 单元测试。
 * 覆盖模块注册清单完整性、SessionStorage、AES-GCM 安全存储加解密、错误信封与上下文清理注册表。
 */
class AngularLynxCapabilitiesTest {
    @Before
    fun resetSessionStore() {
        AngularLynxSessionStore.clear()
    }

    @Test
    fun registrarDeclaresAllExpectedAngularLynxModulesWithoutDuplicates() {
        val names = AngularLynxCapabilityRegistrar.REGISTERED_MODULE_NAMES
        val classMap = AngularLynxCapabilityRegistrar.moduleClassNames()

        assertEquals(34, names.size)
        assertEquals(names.size, names.toSet().size)
        assertEquals(names.toSet(), classMap.keys)

        val expectedRequired = listOf(
            "AngularLynxSecureStorage",
            "AngularLynxLocalStorage",
            "AngularLynxSessionStorage",
            "AngularLynxBluetooth",
            "AngularLynxNfc",
            "AngularLynxWifi",
            "AngularLynxGeolocation",
            "AngularLynxMotion",
            "AngularLynxPedometer",
            "AngularLynxBiometrics",
            "AngularLynxBarcodeScanner",
            "AngularLynxAudioPlayer",
            "AngularLynxAudioRecorder",
            "AngularLynxNetwork",
            "AngularLynxHaptics",
            "AngularLynxClipboard",
            "AngularLynxImagePicker",
            "AngularLynxPhotoLibrary",
            "AngularLynxFilePicker",
            "AngularLynxContacts",
            "AngularLynxContactPicker",
            "AngularLynxCalendar",
            "AngularLynxNotifications",
            "AngularLynxPush",
            "AngularLynxShare",
            "AngularLynxShareTarget",
            "AngularLynxLinking",
            "AngularLynxShortcuts",
            "AngularLynxWebAuth",
            "AngularLynxStoreReview",
            "AngularLynxTracking",
            "AngularLynxAppleSignIn",
            "AngularLynxGoogleSignIn",
            "AngularLynxPurchases",
        )
        expectedRequired.forEach { moduleName ->
            assertTrue("Missing registered module: $moduleName", moduleName in names)
            assertTrue(
                "Class FQN must live in angularlynx package for $moduleName",
                classMap[moduleName]!!.startsWith("com.example.lynxcapacitormodule.angularlynx."),
            )
        }
    }

    @Test
    fun sessionStorageSupportsCrudAndClear() {
        assertNull(AngularLynxSessionStore.getItem("token"))

        AngularLynxSessionStore.setItem("token", "abc-123")
        AngularLynxSessionStore.setItem("theme", "dark")
        assertEquals("abc-123", AngularLynxSessionStore.getItem("token"))
        assertEquals("dark", AngularLynxSessionStore.getItem("theme"))
        assertEquals(2, AngularLynxSessionStore.size())

        AngularLynxSessionStore.removeItem("token")
        assertNull(AngularLynxSessionStore.getItem("token"))
        assertEquals(1, AngularLynxSessionStore.size())

        AngularLynxSessionStore.clear()
        assertEquals(0, AngularLynxSessionStore.size())
        assertNull(AngularLynxSessionStore.getItem("theme"))
    }

    @Test
    fun secureStorageCipherEncryptsDecryptsAndDetectsAadOrTampering() {
        val generator = KeyGenerator.getInstance("AES").apply { init(256) }
        val key = generator.generateKey()

        val firstCiphertext = AngularLynxSecureStorageCipher.encrypt("auth.token", "secret-payload-你好", key)
        val secondCiphertext = AngularLynxSecureStorageCipher.encrypt("auth.token", "secret-payload-你好", key)
        assertNotEquals("Random GCM IV must produce distinct ciphertexts", firstCiphertext, secondCiphertext)

        val decrypted = AngularLynxSecureStorageCipher.decrypt("auth.token", firstCiphertext, key)
        assertEquals("secret-payload-你好", decrypted)

        // 关联数据（AAD = key）绑定防止密文跨 key 复用。
        try {
            AngularLynxSecureStorageCipher.decrypt("other.key", firstCiphertext, key)
            fail("Expected AEAD failure when decrypting with a different key")
        } catch (_: GeneralSecurityException) {
            // Expected
        }

        // 篡改密文字节必须触发认证失败。
        val raw = Base64.getDecoder().decode(firstCiphertext)
        raw[raw.lastIndex] = (raw[raw.lastIndex].toInt() xor 0xFF).toByte()
        val tampered = Base64.getEncoder().encodeToString(raw)
        try {
            AngularLynxSecureStorageCipher.decrypt("auth.token", tampered, key)
            fail("Expected AEAD failure for tampered ciphertext")
        } catch (_: GeneralSecurityException) {
            // Expected
        }

        // 截断密文必须抛出 IllegalArgumentException。
        val truncated = Base64.getEncoder().encodeToString(ByteArray(4))
        try {
            AngularLynxSecureStorageCipher.decrypt("auth.token", truncated, key)
            fail("Expected IllegalArgumentException for truncated payload")
        } catch (_: IllegalArgumentException) {
            // Expected
        }
    }

    @Test
    fun errorEnvelopesAndContextRegistryCleanupBehaveDeterministically() {
        val unsupported = AngularLynxBridge.errorMap("unsupported", "iOS only")
        assertEquals("unsupported", unsupported["error"])
        assertEquals("iOS only", unsupported["message"])

        val minimal = AngularLynxBridge.errorMap("unavailable")
        assertEquals("unavailable", minimal["error"])
        assertFalse(minimal.containsKey("message"))

        val contextKey = Any()
        val cleaned = AtomicInteger(0)
        val hook1: () -> Unit = { cleaned.incrementAndGet() }
        val hook2: () -> Unit = { cleaned.incrementAndGet() }

        AngularLynxContextRegistry.register(contextKey, hook1)
        AngularLynxContextRegistry.register(contextKey, hook2)
        assertEquals(2, AngularLynxContextRegistry.activeCount(contextKey))

        AngularLynxContextRegistry.destroyForContext(contextKey)
        assertEquals(2, cleaned.get())
        assertEquals(0, AngularLynxContextRegistry.activeCount(contextKey))

        // 重复销毁幂等，不重复触发清理回调。
        AngularLynxContextRegistry.destroyForContext(contextKey)
        assertEquals(2, cleaned.get())
    }
}
