package com.example.lynxshell.web

import android.content.Context
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.Headers
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.io.IOException
import java.net.CookieHandler
import java.net.URI

/**
 * Shared RFC 6265 cookie storage for Android Lynx HTTP (`ShellHttpService`),
 * WebSocket handshakes (`WebSocketModule`), and `HttpURLConnection` consumers.
 *
 * Persistent cookies are stored atomically under `context.filesDir` while
 * session cookies remain in memory for the lifetime of the process.
 */
object Cookies : CookieHandler() {
    /** Active RFC 6265 cookie jar; defaults to in-memory until [init] runs. */
    @Volatile
    var store: CookieStore = CookieStore { null }
        private set

    private const val FILE_NAME = "angular_lynx_cookies"

    /**
     * Initializes disk-backed cookie storage under `context.filesDir`.
     *
     * By default (`installGlobalCookieHandler = false`), does NOT call [CookieHandler.setDefault]
     * so the host application's global `HttpURLConnection` stack is never hijacked.
     */
    @JvmOverloads
    fun init(context: Context, installGlobalCookieHandler: Boolean = false) {
        val app = context.applicationContext ?: context
        store = CookieStore { File(app.filesDir, FILE_NAME) }
        if (installGlobalCookieHandler && CookieHandler.getDefault() == null) {
            CookieHandler.setDefault(this)
        }
    }

    override fun get(
        uri: URI,
        requestHeaders: Map<String?, List<String>?>,
    ): Map<String, List<String>> = JarCookieHandler(store).get(uri, requestHeaders)

    override fun put(
        uri: URI,
        responseHeaders: Map<String?, List<String>?>,
    ) {
        JarCookieHandler(store).put(uri, responseHeaders)
    }
}

/**
 * Disk-persisted RFC 6265 [CookieJar].
 *
 * Matching cookies are returned longest-path-first, then oldest-first per
 * RFC 6265 section 5.4. Cookies whose name + value exceed 4096 characters are
 * dropped, and persistent cookies are written atomically via a `.new` sibling
 * file renamed over the target.
 */
class CookieStore(private val file: () -> File?) : CookieJar {
    private val cookies = ArrayList<Cookie>()
    private var loaded = false

    @Synchronized
    override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
        load()
        val now = System.currentTimeMillis()
        var lasting = false
        for (cookie in cookies) {
            if (cookie.name.length + cookie.value.length > MAX_COOKIE_SIZE) continue
            val index = this.cookies.indexOfFirst {
                it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path
            }
            val old = this.cookies.getOrNull(index)
            lasting = lasting || cookie.persistent || old?.persistent == true
            when {
                cookie.expiresAt <= now -> if (old != null) this.cookies.removeAt(index)
                old != null -> this.cookies[index] = cookie
                else -> this.cookies.add(cookie)
            }
        }
        if (lasting) save()
    }

    @Synchronized
    override fun loadForRequest(url: HttpUrl): List<Cookie> {
        load()
        val now = System.currentTimeMillis()
        cookies.removeAll { it.expiresAt <= now }
        // sortedByDescending is stable, preserving insertion order for equal path lengths.
        return cookies.filter { it.matches(url) }.sortedByDescending { it.path.length }
    }

    /** Loads persistent cookies from disk once; corrupt or unreadable files reset cleanly. */
    private fun load() {
        if (loaded) return
        loaded = true
        val source = file()?.takeIf { it.exists() } ?: return
        val now = System.currentTimeMillis()
        try {
            DataInputStream(source.inputStream().buffered()).use { input ->
                if (input.readInt() != VERSION) return
                val count = input.readInt()
                repeat(count) {
                    val cookie = readCookie(input)
                    if (cookie.expiresAt > now) cookies.add(cookie)
                }
            }
        } catch (_: IOException) {
            cookies.clear()
        } catch (_: IllegalArgumentException) {
            cookies.clear()
        }
    }

    /** Atomically persists non-session cookies by writing `.new` and renaming over target. */
    private fun save() {
        val target = file() ?: return
        val lasting = cookies.filter { it.persistent }
        try {
            target.parentFile?.mkdirs()
            val next = File(target.path + ".new")
            DataOutputStream(next.outputStream().buffered()).use { output ->
                output.writeInt(VERSION)
                output.writeInt(lasting.size)
                lasting.forEach { writeCookie(output, it) }
            }
            if (!next.renameTo(target)) {
                // Fallback for platforms where renameTo does not overwrite an existing target.
                if (target.exists() && target.delete() && next.renameTo(target)) {
                    return
                }
                throw IOException("Couldn't replace $target")
            }
        } catch (_: IOException) {
            // Keep in-memory state; the next mutation will retry disk persistence.
        }
    }

    private fun writeCookie(output: DataOutputStream, cookie: Cookie) {
        output.writeUTF(cookie.name)
        output.writeUTF(cookie.value)
        output.writeLong(cookie.expiresAt)
        output.writeUTF(cookie.domain)
        output.writeUTF(cookie.path)
        output.writeBoolean(cookie.secure)
        output.writeBoolean(cookie.httpOnly)
        output.writeBoolean(cookie.hostOnly)
    }

    private fun readCookie(input: DataInputStream): Cookie {
        val builder = Cookie.Builder()
            .name(input.readUTF())
            .value(input.readUTF())
            .expiresAt(input.readLong())
        val domain = input.readUTF()
        builder.path(input.readUTF())
        if (input.readBoolean()) builder.secure()
        if (input.readBoolean()) builder.httpOnly()
        if (input.readBoolean()) builder.hostOnlyDomain(domain) else builder.domain(domain)
        return builder.build()
    }

    private companion object {
        const val VERSION = 1
        const val MAX_COOKIE_SIZE = 4096
    }
}

/**
 * Bridges an OkHttp [CookieJar] to `java.net.CookieHandler` so `HttpURLConnection`
 * requests share the same cookie store as `fetch()`, `XMLHttpRequest`, and `WebSocket`.
 */
internal class JarCookieHandler(private val jar: CookieJar) : CookieHandler() {
    override fun get(
        uri: URI,
        requestHeaders: Map<String?, List<String>?>,
    ): Map<String, List<String>> {
        val url = uri.toHttpUrlOrNull() ?: return emptyMap()
        val cookies = jar.loadForRequest(url)
        if (cookies.isEmpty()) return emptyMap()
        return mapOf("Cookie" to listOf(cookies.joinToString("; ") { "${it.name}=${it.value}" }))
    }

    override fun put(
        uri: URI,
        responseHeaders: Map<String?, List<String>?>,
    ) {
        val url = uri.toHttpUrlOrNull() ?: return
        val headers = Headers.Builder()
        for ((name, values) in responseHeaders) {
            if (name == null || !name.equals("Set-Cookie", ignoreCase = true)) continue
            values?.forEach { headers.addUnsafeNonAscii("Set-Cookie", it) }
        }
        val cookies = Cookie.parseAll(url, headers.build())
        if (cookies.isNotEmpty()) jar.saveFromResponse(url, cookies)
    }
}
