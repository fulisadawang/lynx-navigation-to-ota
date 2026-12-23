package com.example.lynxcapacitormodule.angularlynx

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import java.nio.charset.StandardCharsets
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * 纯 JDK AES-GCM 256-bit 加密/解密与序列化辅助器，支持关联数据（AAD = key）绑定，
 * 既用于 Android Keystore 持久化安全存储，也可在 JVM 单元测试中直接验证密文与篡改检测。
 */
object AngularLynxSecureStorageCipher {
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val IV_BYTES = 12
    const val TAG_BITS = 128

    fun encrypt(key: String, plaintext: String, secretKey: SecretKey): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey)
        cipher.updateAAD(key.toByteArray(StandardCharsets.UTF_8))
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(StandardCharsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return Base64.getEncoder().encodeToString(combined)
    }

    fun decrypt(key: String, encoded: String, secretKey: SecretKey): String {
        val combined = Base64.getDecoder().decode(encoded)
        if (combined.size <= IV_BYTES) {
            throw IllegalArgumentException("Encrypted payload is truncated")
        }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.DECRYPT_MODE,
            secretKey,
            GCMParameterSpec(TAG_BITS, combined, 0, IV_BYTES),
        )
        cipher.updateAAD(key.toByteArray(StandardCharsets.UTF_8))
        val plaintext = cipher.doFinal(combined, IV_BYTES, combined.size - IV_BYTES)
        return String(plaintext, StandardCharsets.UTF_8)
    }
}

/**
 * 进程级线程安全 SessionStorage 内存后端，可供模块与 JVM 单元测试直接复用。
 */
object AngularLynxSessionStore {
    private val map = ConcurrentHashMap<String, String>()

    fun getItem(key: String): String? = map[key]

    fun setItem(key: String, value: String) {
        map[key] = value
    }

    fun removeItem(key: String) {
        map.remove(key)
    }

    fun clear() {
        map.clear()
    }

    fun size(): Int = map.size
}

/**
 * Android Keystore AES/GCM/NoPadding 256-bit 加密存储模块 (`NativeModules.AngularLynxSecureStorage`)。
 * 密钥损坏或失效时安全重建密钥并清理不可解密条目，不崩溃。
 */
class AngularLynxSecureStorageModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    private val prefs: SharedPreferences by lazy {
        mContext.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)
    }

    @LynxMethod
    fun getItem(key: String, callback: Callback) = runSerialized(callback) {
        val stored = prefs.getString(key, null) ?: return@runSerialized emptyMap()
        try {
            val decrypted = AngularLynxSecureStorageCipher.decrypt(key, stored, obtainOrCreateKey())
            mapOf("value" to decrypted)
        } catch (error: Exception) {
            if (error is GeneralSecurityException || error is IllegalArgumentException) {
                prefs.edit().remove(key).commit()
                emptyMap()
            } else {
                throw error
            }
        }
    }

    @LynxMethod
    fun setItem(key: String, value: String, callback: Callback) = runSerialized(callback) {
        val encrypted = try {
            AngularLynxSecureStorageCipher.encrypt(key, value, obtainOrCreateKey())
        } catch (error: GeneralSecurityException) {
            // Keystore 密钥损坏或被系统重置时执行安全 rekey。
            deleteCorruptedKey()
            prefs.edit().clear().commit()
            AngularLynxSecureStorageCipher.encrypt(key, value, obtainOrCreateKey())
        }
        if (!prefs.edit().putString(key, encrypted).commit()) {
            throw IllegalStateException("Failed to persist secure value to SharedPreferences")
        }
        emptyMap()
    }

    @LynxMethod
    fun removeItem(key: String, callback: Callback) = runSerialized(callback) {
        if (!prefs.edit().remove(key).commit()) {
            throw IllegalStateException("Failed to remove secure value from SharedPreferences")
        }
        emptyMap()
    }

    @LynxMethod
    fun clear(callback: Callback) = runSerialized(callback) {
        if (!prefs.edit().clear().commit()) {
            throw IllegalStateException("Failed to clear secure storage")
        }
        emptyMap()
    }

    private fun runSerialized(callback: Callback, work: () -> Map<String, Any?>) {
        executor.execute {
            val payload = try {
                work()
            } catch (error: Exception) {
                AngularLynxBridge.errorMap("storage_error", error.message ?: error.toString())
            }
            AngularLynxBridge.respond(callback, payload)
        }
    }

    private fun obtainOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = runCatching {
            (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
        }.getOrNull()
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    private fun deleteCorruptedKey() {
        runCatching {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(KEY_ALIAS)) {
                keyStore.deleteEntry(KEY_ALIAS)
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxSecureStorage"
        const val PREFS_FILE = "angular_lynx_secure_storage"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "angular_lynx_secure_storage_aes256"
        private val executor = Executors.newSingleThreadExecutor()
    }
}

/**
 * 专用 SharedPreferences 本地存储模块 (`NativeModules.AngularLynxLocalStorage`)。
 */
class AngularLynxLocalStorageModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    private val prefs: SharedPreferences by lazy {
        mContext.applicationContext.getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE)
    }

    @LynxMethod
    fun getItem(key: String, callback: Callback) {
        executor.execute {
            val value = prefs.getString(key, null)
            AngularLynxBridge.respond(callback, if (value != null) mapOf("value" to value) else emptyMap())
        }
    }

    @LynxMethod
    fun setItem(key: String, value: String, callback: Callback) {
        executor.execute {
            val ok = prefs.edit().putString(key, value).commit()
            if (ok) AngularLynxBridge.respond(callback)
            else AngularLynxBridge.respondError(callback, "storage_error", "Failed to write local storage")
        }
    }

    @LynxMethod
    fun removeItem(key: String, callback: Callback) {
        executor.execute {
            val ok = prefs.edit().remove(key).commit()
            if (ok) AngularLynxBridge.respond(callback)
            else AngularLynxBridge.respondError(callback, "storage_error", "Failed to remove local storage item")
        }
    }

    @LynxMethod
    fun clear(callback: Callback) {
        executor.execute {
            val ok = prefs.edit().clear().commit()
            if (ok) AngularLynxBridge.respond(callback)
            else AngularLynxBridge.respondError(callback, "storage_error", "Failed to clear local storage")
        }
    }

    companion object {
        const val NAME = "AngularLynxLocalStorage"
        const val PREFS_FILE = "angular_lynx_local_storage"
        private val executor = Executors.newSingleThreadExecutor()
    }
}

/**
 * 进程级内存会话存储模块 (`NativeModules.AngularLynxSessionStorage`)。
 */
class AngularLynxSessionStorageModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun getItem(key: String, callback: Callback) {
        val value = AngularLynxSessionStore.getItem(key)
        AngularLynxBridge.respond(callback, if (value != null) mapOf("value" to value) else emptyMap())
    }

    @LynxMethod
    fun setItem(key: String, value: String, callback: Callback) {
        AngularLynxSessionStore.setItem(key, value)
        AngularLynxBridge.respond(callback)
    }

    @LynxMethod
    fun removeItem(key: String, callback: Callback) {
        AngularLynxSessionStore.removeItem(key)
        AngularLynxBridge.respond(callback)
    }

    @LynxMethod
    fun clear(callback: Callback) {
        AngularLynxSessionStore.clear()
        AngularLynxBridge.respond(callback)
    }

    companion object {
        const val NAME = "AngularLynxSessionStorage"
    }
}
