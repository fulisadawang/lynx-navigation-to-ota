package com.example.lynxshell.web

import android.util.Base64
import com.aloka.lynx.LynxHost
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.react.bridge.ReadableMap
import com.lynx.react.bridge.ReadableType
import com.lynx.tasm.behavior.LynxContext
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.HttpUrl
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Chunk-by-chunk HTTP streaming native module (`AngularLynxHttpStream`) backed
 * by OkHttp.
 *
 * Emits `angularLynxHttpStream` global events on the owning [LynxContext]:
 * - `{ id, type: "head", status, statusText, url, redirected, headers }`
 * - `{ id, type: "chunk", base64 }` (up to 16 KiB per read)
 * - `{ id, type: "end" }`
 * - `{ id, type: "error", message }`
 *
 * Tracks live instances per [LynxContext] so [destroyForContext] and [destroy]
 * cancel all in-flight streaming requests cleanly when a LynxView tears down.
 */
class HttpStreamModule : LynxContextModule {
    constructor(context: LynxContext) : this(context, null)
    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerInstance(context, this)
    }

    private class StreamHandle(val call: Call) {
        val canceled = AtomicBoolean(false)
    }

    // Dynamically delegates to Cookies.store so disk initialization order never strands an old jar.
    private val dynamicCookieJar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            Cookies.store.saveFromResponse(url, cookies)
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> =
            Cookies.store.loadForRequest(url)
    }

    private val client: OkHttpClient by lazy {
        val baseBuilder = LynxHost.okHttpClientFactory()?.create()?.newBuilder() ?: OkHttpClient.Builder()
        baseBuilder
            .connectTimeout(CONNECT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .cookieJar(dynamicCookieJar)
            .build()
    }

    private val streams = ConcurrentHashMap<Int, StreamHandle>()
    private val destroyed = AtomicBoolean(false)

    @LynxMethod
    fun start(
        id: Int,
        url: String,
        method: String,
        headers: ReadableMap?,
        bodyText: String?,
        bodyBase64: String?,
    ) {
        if (destroyed.get()) return
        cancel(id)

        val upperMethod = method.trim().ifEmpty { "GET" }.uppercase()
        val request = try {
            buildRequest(url, upperMethod, headers, bodyText, bodyBase64)
        } catch (error: Throwable) {
            emitError(id, error.message ?: error.toString())
            return
        }

        val call = client.newCall(request)
        val handle = StreamHandle(call)
        streams[id] = handle

        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                streams.remove(id, handle)
                if (handle.canceled.get() || destroyed.get()) return
                emitError(id, e.message ?: e.toString())
            }

            override fun onResponse(call: Call, response: Response) {
                try {
                    response.use { resp ->
                        if (handle.canceled.get() || destroyed.get()) return

                        val headersMap = JavaOnlyMap()
                        resp.headers.toMultimap().forEach { (key, values) ->
                            headersMap.putString(key.lowercase(), values.joinToString(", "))
                        }
                        emitEvent(
                            JavaOnlyMap().apply {
                                putInt("id", id)
                                putString("type", "head")
                                putInt("status", resp.code)
                                putString("statusText", resp.message)
                                putString("url", resp.request.url.toString())
                                putBoolean("redirected", resp.priorResponse != null)
                                putMap("headers", headersMap)
                            },
                        )

                        val body = resp.body
                        if (body != null) {
                            val source = body.source()
                            val buffer = ByteArray(CHUNK_SIZE_BYTES)
                            while (!handle.canceled.get() && !destroyed.get()) {
                                val read = source.read(buffer)
                                if (read == -1) break
                                if (read > 0) {
                                    emitEvent(
                                        JavaOnlyMap().apply {
                                            putInt("id", id)
                                            putString("type", "chunk")
                                            putString(
                                                "base64",
                                                Base64.encodeToString(buffer, 0, read, Base64.NO_WRAP),
                                            )
                                        },
                                    )
                                }
                            }
                        }

                        val removed = streams.remove(id, handle)
                        if (removed && !handle.canceled.get() && !destroyed.get()) {
                            emitEvent(
                                JavaOnlyMap().apply {
                                    putInt("id", id)
                                    putString("type", "end")
                                },
                            )
                        }
                    }
                } catch (error: Throwable) {
                    streams.remove(id, handle)
                    if (handle.canceled.get() || destroyed.get()) return
                    emitError(id, error.message ?: error.toString())
                }
            }
        })
    }

    @LynxMethod
    fun cancel(id: Int) {
        val handle = streams.remove(id) ?: return
        handle.canceled.set(true)
        handle.call.cancel()
    }

    override fun destroy() {
        destroyed.set(true)
        unregisterInstance(mLynxContext, this)
        val snapshot = streams.values.toList()
        streams.clear()
        snapshot.forEach { handle ->
            handle.canceled.set(true)
            handle.call.cancel()
        }
        super.destroy()
    }

    private fun buildRequest(
        url: String,
        upperMethod: String,
        headers: ReadableMap?,
        bodyText: String?,
        bodyBase64: String?,
    ): Request {
        val builder = Request.Builder().url(url)
        var contentTypeHeader: String? = null
        if (headers != null) {
            val iterator = headers.keySetIterator()
            while (iterator.hasNextKey()) {
                val key = iterator.nextKey()
                val value = readHeaderValue(headers, key) ?: continue
                if (key.equals("Content-Type", ignoreCase = true)) {
                    contentTypeHeader = value
                }
                builder.addHeader(key, value)
            }
        }
        val mediaType = contentTypeHeader?.toMediaTypeOrNull()
        val requestBody: RequestBody? = when {
            upperMethod in METHODS_FORBIDDING_BODY -> null
            bodyBase64 != null -> {
                val bytes = Base64.decode(bodyBase64, Base64.DEFAULT)
                bytes.toRequestBody(mediaType, 0, bytes.size)
            }
            bodyText != null -> {
                val bytes = bodyText.toByteArray(Charsets.UTF_8)
                bytes.toRequestBody(mediaType, 0, bytes.size)
            }
            upperMethod in METHODS_REQUIRING_BODY -> ByteArray(0).toRequestBody(mediaType, 0, 0)
            else -> null
        }
        return builder.method(upperMethod, requestBody).build()
    }

    private fun readHeaderValue(map: ReadableMap, key: String): String? = when (map.getType(key)) {
        ReadableType.String -> map.getString(key)
        ReadableType.Int -> map.getInt(key).toString()
        ReadableType.Long -> map.getLong(key).toString()
        ReadableType.Number -> map.getDouble(key).toString()
        ReadableType.Boolean -> map.getBoolean(key).toString()
        else -> null
    }

    private fun emitError(id: Int, message: String) {
        emitEvent(
            JavaOnlyMap().apply {
                putInt("id", id)
                putString("type", "error")
                putString("message", message)
            },
        )
    }

    private fun emitEvent(payload: JavaOnlyMap) {
        if (destroyed.get()) return
        mLynxContext?.sendGlobalEvent(
            EVENT,
            JavaOnlyArray().apply { pushMap(payload) },
        )
    }

    companion object {
        const val NAME = "AngularLynxHttpStream"
        internal const val EVENT = "angularLynxHttpStream"
        private const val CONNECT_TIMEOUT_SECONDS = 30L
        private const val CHUNK_SIZE_BYTES = 16 * 1024
        private val METHODS_FORBIDDING_BODY = setOf("GET", "HEAD")
        private val METHODS_REQUIRING_BODY = setOf("POST", "PUT", "PATCH", "PROPPATCH", "REPORT")

        private val instancesLock = Any()
        private val instancesByContext =
            WeakHashMap<LynxContext, MutableSet<HttpStreamModule>>()

        private fun registerInstance(context: LynxContext?, module: HttpStreamModule) {
            if (context == null) return
            synchronized(instancesLock) {
                val bucket = instancesByContext.getOrPut(context) {
                    Collections.newSetFromMap(WeakHashMap())
                }
                bucket.add(module)
            }
        }

        private fun unregisterInstance(context: LynxContext?, module: HttpStreamModule) {
            if (context == null) return
            synchronized(instancesLock) {
                val bucket = instancesByContext[context] ?: return
                bucket.remove(module)
                if (bucket.isEmpty()) {
                    instancesByContext.remove(context)
                }
            }
        }

        /** Cancels all active HTTP streams belonging to [context] before its LynxView tears down. */
        fun destroyForContext(context: LynxContext?) {
            if (context == null) return
            val modules = synchronized(instancesLock) {
                instancesByContext.remove(context)?.toList().orEmpty()
            }
            modules.forEach { module ->
                runCatching { module.destroy() }
            }
        }
    }
}
