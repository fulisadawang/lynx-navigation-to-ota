package com.example.lynxshell.web

import com.aloka.lynx.LynxHost
import com.aloka.lynx.LynxOkHttpClientFactory
import com.lynx.jsbridge.network.HttpRequest
import com.lynx.jsbridge.network.HttpResponse
import com.lynx.jsbridge.network.HttpStreamingDelegate
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.tasm.service.ILynxHttpService
import com.lynx.tasm.service.LynxHttpRequestCallback
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.Headers
import okhttp3.Headers.Companion.toHeaders
import okhttp3.HttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException

/**
 * Cookie-aware Lynx 4.3.0 [ILynxHttpService] implementation behind `fetch()` and
 * `XMLHttpRequest`.
 *
 * Lynx's default `LynxHttpService` builds an unconfigured `OkHttpClient` with
 * `CookieJar.NO_COOKIES`, dropping `Set-Cookie` responses and omitting stored
 * cookies on subsequent requests. Registering [ShellHttpService] restores
 * browser-parity cookie persistence via [Cookies.store].
 */
object ShellHttpService : ILynxHttpService {
    private const val CODE_FAILED_INTERNALLY = 499
    private const val DEPRECATED_STREAMING_FLAG = "useStreaming"

    // Dynamically delegates to Cookies.store so disk initialization order never strands an old jar.
    private val dynamicCookieJar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            Cookies.store.saveFromResponse(url, cookies)
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> =
            Cookies.store.loadForRequest(url)
    }

    @Volatile
    private var cachedFactory: LynxOkHttpClientFactory? = null

    @Volatile
    private var cachedClient: OkHttpClient? = null

    private fun resolveClient(): OkHttpClient {
        val factory = LynxHost.okHttpClientFactory()
        val existing = cachedClient
        if (existing != null && cachedFactory === factory) return existing
        return synchronized(this) {
            val current = cachedClient
            if (current != null && cachedFactory === factory) {
                current
            } else {
                val builder = factory?.create()?.newBuilder() ?: OkHttpClient.Builder()
                builder.cookieJar(dynamicCookieJar).build().also {
                    cachedFactory = factory
                    cachedClient = it
                }
            }
        }
    }

    override fun request(request: HttpRequest, callback: LynxHttpRequestCallback) {
        send(request, callback, null)
    }

    override fun requestStreaming(
        request: HttpRequest,
        callback: LynxHttpRequestCallback,
        delegate: HttpStreamingDelegate,
    ) {
        send(request, callback, delegate)
    }

    private fun send(
        request: HttpRequest,
        callback: LynxHttpRequestCallback,
        delegate: HttpStreamingDelegate?,
    ) {
        val body = if ("GET".equals(request.httpMethod, ignoreCase = true)) {
            null
        } else {
            val bytes = request.httpBody ?: byteArrayOf()
            bytes.toRequestBody(null, 0, bytes.size)
        }
        val headers = request.httpHeaders
            ?.asHashMap()
            ?.mapValues { it.value.toString() }
            ?.toHeaders()
            ?: Headers.headersOf()
        val okRequest = Request.Builder()
            .url(request.url)
            .method(request.httpMethod, body)
            .headers(headers)
            .build()

        val httpResponse = HttpResponse().also {
            it.url = request.url
            it.statusCode = CODE_FAILED_INTERNALLY
        }

        resolveClient().newCall(okRequest).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                callback.invoke(httpResponse.also { it.statusText = e.toString() })
            }

            override fun onResponse(call: Call, response: Response) {
                response.use {
                    val responseHeaders = JavaOnlyMap()
                    response.headers.toMultimap().forEach { (key, values) ->
                        responseHeaders.put(key, values.joinToString(", "))
                    }
                    callback.invoke(
                        httpResponse.also {
                            it.statusCode = response.code
                            it.statusText = response.message
                            it.httpHeaders = responseHeaders
                            if (delegate == null) {
                                it.httpBody = response.body?.bytes() ?: byteArrayOf()
                            }
                        },
                    )
                    if (delegate == null) return
                    val stream = response.body?.byteStream()
                    if (stream == null) {
                        delegate.onEnd()
                        return
                    }
                    stream.use { input ->
                        val useDeprecated = request.customConfig?.getBoolean(
                            DEPRECATED_STREAMING_FLAG,
                            false,
                        ) == true
                        if (useDeprecated) {
                            delegate.deprecatedChunkedStreamingBody(input)
                        } else {
                            delegate.streamingBody(input)
                        }
                        delegate.onEnd()
                    }
                }
            }
        })
    }
}
