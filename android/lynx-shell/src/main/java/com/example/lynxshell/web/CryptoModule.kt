package com.example.lynxshell.web

import android.content.Context
import com.example.lynxshell.canvas.wordsFromBytes
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.JavaOnlyArray
import java.nio.ByteBuffer
import java.security.SecureRandom

/**
 * Native CSPRNG module behind `crypto.getRandomValues()` and `crypto.randomUUID()`.
 *
 * Lynx exposes no secure random source on either the main thread (PrimJS) or
 * background thread. This module fills up to [MAX_BYTES] bytes from Android's
 * [SecureRandom] and encodes them as 32-bit little-endian words with the
 * trailing byte length via [wordsFromBytes], matching the AngularLynx protocol.
 */
class CryptoModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    // Executed synchronously on the calling thread; SecureRandom is thread-safe.
    @LynxMethod
    fun getRandomValues(byteLength: Int): JavaOnlyArray = randomWords(byteLength)

    companion object {
        const val NAME = "AngularLynxCrypto"

        // Web Crypto getRandomValues() maximum single-call quota.
        const val MAX_BYTES = 65536

        // Shared system-seeded generator.
        private val secureRandom = SecureRandom()

        /** Generates [byteLength] (clamped to 0..MAX_BYTES) secure random bytes as 32-bit LE words. */
        internal fun randomWords(byteLength: Int): JavaOnlyArray {
            val clamped = byteLength.coerceIn(0, MAX_BYTES)
            val bytes = ByteArray(clamped)
            if (clamped > 0) {
                secureRandom.nextBytes(bytes)
            }
            return wordsFromBytes(ByteBuffer.wrap(bytes), bytes.size)
        }
    }
}
