package com.example.lynxshell.web

import com.example.lynxshell.canvas.bytesFromWords
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.JavaOnlyMap
import okhttp3.Cookie
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.encodeUtf8
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.net.URI

/**
 * JVM unit tests covering Web Standards native modules:
 * - [CryptoModule] word packing and quota boundaries
 * - [CookieStore] and [JarCookieHandler] RFC 6265 persistence, matching, and expiry
 * - [WebSocketModule] / [WebSocketController] lifecycle, queue limits, and teardown
 * - [AngularLynxShellModule] public method contract
 */
class WebStandardsTest {
    @get:Rule
    val tempFolder = TemporaryFolder()

    @Test
    fun `CryptoModule encodes random words with exact length and clamps quota`() {
        assertEquals("AngularLynxCrypto", CryptoModule.NAME)
        val method = CryptoModule::class.java.getDeclaredMethod("getRandomValues", Int::class.javaPrimitiveType)
        assertTrue(method.isAnnotationPresent(LynxMethod::class.java))

        val empty = CryptoModule.randomWords(0)
        assertEquals(1, empty.size)
        assertEquals(0, empty.getInt(0))

        val negative = CryptoModule.randomWords(-12)
        assertEquals(1, negative.size)
        assertEquals(0, negative.getInt(0))

        val sample = CryptoModule.randomWords(17)
        // 17 bytes -> ceil(17 / 4) = 5 words + 1 trailing byte count.
        assertEquals(6, sample.size)
        assertEquals(17, sample.getInt(5))
        val decoded = bytesFromWords(sample)
        assertEquals(17, decoded.remaining())

        val sampleA = CryptoModule.randomWords(32)
        val sampleB = CryptoModule.randomWords(32)
        val bytesA = ByteArray(32).also { bytesFromWords(sampleA).get(it) }
        val bytesB = ByteArray(32).also { bytesFromWords(sampleB).get(it) }
        assertFalse("Two 32-byte SecureRandom outputs must not be identical", bytesA.contentEquals(bytesB))

        val clamped = CryptoModule.randomWords(CryptoModule.MAX_BYTES + 1024)
        assertEquals(CryptoModule.MAX_BYTES / 4 + 1, clamped.size)
        assertEquals(CryptoModule.MAX_BYTES, clamped.getInt(clamped.size - 1))
    }

    @Test
    fun `CookieStore persists non-session cookies, orders paths, and drops expired cookies`() {
        val cookieFile = File(tempFolder.root, "cookies.bin")
        val store = CookieStore { cookieFile }
        val baseUrl = "https://app.example.com/api/v1/items".toHttpUrl()
        val future = System.currentTimeMillis() + 600_000L

        val rootCookie = Cookie.Builder()
            .name("sid")
            .value("root-token")
            .domain("example.com")
            .path("/")
            .expiresAt(future)
            .build()
        val deepCookie = Cookie.Builder()
            .name("scope")
            .value("api-token")
            .hostOnlyDomain("app.example.com")
            .path("/api/v1")
            .expiresAt(future)
            .secure()
            .httpOnly()
            .build()
        val sessionCookie = Cookie.Builder()
            .name("ephemeral")
            .value("mem-only")
            .hostOnlyDomain("app.example.com")
            .path("/api")
            .build()
        val oversizedCookie = Cookie.Builder()
            .name("huge")
            .value("x".repeat(4096))
            .hostOnlyDomain("app.example.com")
            .path("/")
            .expiresAt(future)
            .build()

        store.saveFromResponse(baseUrl, listOf(rootCookie, deepCookie, sessionCookie, oversizedCookie))
        val loaded = store.loadForRequest(baseUrl)
        assertEquals(listOf("scope", "ephemeral", "sid"), loaded.map { it.name })

        // Host-only cookie must not leak to another subdomain; domain cookie should match.
        val otherSubdomain = "https://cdn.example.com/api/v1/items".toHttpUrl()
        assertEquals(listOf("sid"), store.loadForRequest(otherSubdomain).map { it.name })

        // Reload from disk in a fresh CookieStore: persistent cookies survive, session cookies do not.
        val reloaded = CookieStore { cookieFile }
        val persisted = reloaded.loadForRequest(baseUrl)
        assertEquals(listOf("scope", "sid"), persisted.map { it.name })
        assertTrue(persisted.first().secure)
        assertTrue(persisted.first().httpOnly)
        assertTrue(persisted.first().hostOnly)

        // Expiring a cookie removes it both in memory and on disk.
        val expired = Cookie.Builder()
            .name("scope")
            .value("")
            .hostOnlyDomain("app.example.com")
            .path("/api/v1")
            .expiresAt(System.currentTimeMillis() - 10_000L)
            .build()
        reloaded.saveFromResponse(baseUrl, listOf(expired))
        assertEquals(listOf("sid"), reloaded.loadForRequest(baseUrl).map { it.name })
        assertEquals(listOf("sid"), CookieStore { cookieFile }.loadForRequest(baseUrl).map { it.name })
    }

    @Test
    fun `JarCookieHandler bridges URI get and put with CookieStore`() {
        val store = CookieStore { null }
        val handler = JarCookieHandler(store)
        val uri = URI("https://auth.example.com/login")

        handler.put(
            uri,
            mapOf(
                null to listOf("HTTP/1.1 200 OK"),
                "Set-Cookie" to listOf("session=abc123; Path=/; HttpOnly"),
            ),
        )
        val headers = handler.get(URI("https://auth.example.com/profile"), emptyMap())
        assertEquals(listOf("session=abc123"), headers["Cookie"])
    }

    @Test
    fun `WebSocketController handles open, send, overflow, close, and destroy cleanup`() {
        assertEquals("AngularLynxWebSocket", WebSocketModule.NAME)
        val wsMethods = WebSocketModule::class.java.declaredMethods
            .filter { it.isAnnotationPresent(LynxMethod::class.java) }
            .map { it.name }
            .toSet()
        assertEquals(setOf("connect", "sendText", "sendBinary", "close", "bufferedAmount"), wsMethods)

        val shellMethods = AngularLynxShellModule::class.java.declaredMethods
            .filter { it.isAnnotationPresent(LynxMethod::class.java) }
            .map { it.name }
            .toSet()
        assertEquals(
            setOf("collectGarbage", "hideSplashScreen", "reportFullyDrawn", "setBackHandlerEnabled"),
            shellMethods,
        )

        val events = mutableListOf<JavaOnlyMap>()
        val scheduled = mutableListOf<Runnable>()
        val openedSockets = mutableListOf<Pair<FakeWebSocket, WebSocketListener>>()
        var cancelAllCount = 0

        val controller = WebSocketController(
            openSocket = { request, listener ->
                FakeWebSocket(request).also { openedSockets.add(it to listener) }
            },
            scheduleDeadline = { runnable, _ -> scheduled.add(runnable) },
            cancelDeadline = { runnable -> scheduled.remove(runnable) },
            cancelAllDeadlines = {
                cancelAllCount++
                scheduled.clear()
            },
            emitEvent = { events.add(it) },
        )

        // Invalid URL fails immediately with error + close(1006).
        controller.connect(1, "not a url", emptyList())
        assertEquals(2, events.size)
        assertEquals("error", events[0].getString("type"))
        assertEquals("close", events[1].getString("type"))
        assertEquals(WebSocketModule.ABNORMAL_CLOSURE, events[1].getInt("code"))
        assertFalse(events[1].getBoolean("wasClean"))
        events.clear()

        // Closing before open cancels the socket and emits error + close(1006).
        controller.connect(2, "https://ws.example.com/chat", listOf("chat.v1"))
        assertEquals(1, controller.activeCount)
        assertEquals(1, scheduled.size)
        controller.close(2, 1000, "abort")
        assertEquals(0, controller.activeCount)
        assertTrue(openedSockets[0].first.cancelled)
        assertEquals("error", events[0].getString("type"))
        assertEquals(WebSocketModule.ABNORMAL_CLOSURE, events[1].getInt("code"))
        events.clear()

        // Open socket, send text & binary, inspect bufferedAmount, and test overflow > 16 MiB.
        controller.connect(3, "https://ws.example.com/stream", listOf("json"))
        val (ws3, listener3) = openedSockets[1]
        val upgradeResponse = Response.Builder()
            .request(ws3.request())
            .protocol(Protocol.HTTP_1_1)
            .code(101)
            .message("Switching Protocols")
            .addHeader("Sec-WebSocket-Protocol", "json")
            .build()
        listener3.onOpen(ws3, upgradeResponse)
        assertEquals("open", events.single().getString("type"))
        assertEquals("json", events.single().getString("protocol"))
        events.clear()

        controller.sendText(3, "hello")
        controller.sendBinary(3, "AQID")
        assertEquals(listOf("hello"), ws3.sentTexts)
        assertArrayEquals(byteArrayOf(1, 2, 3), ws3.sentBinaries.single().toByteArray())
        assertEquals(8.0, controller.bufferedAmount(3), 0.0)

        // Simulate queue near 16 MiB so the next send overflows and aborts with 1006.
        ws3.simulatedQueueSize = WebSocketModule.MAX_QUEUE - 2L
        controller.sendText(3, "overflow")
        assertTrue(ws3.cancelled)
        assertEquals(0, controller.activeCount)
        assertEquals("error", events[0].getString("type"))
        assertEquals(WebSocketModule.ABNORMAL_CLOSURE, events[1].getInt("code"))
        events.clear()

        // Destroy closes open sockets with GOING_AWAY (1001) and cancels unopened sockets.
        controller.connect(4, "https://ws.example.com/open", emptyList())
        val (ws4, listener4) = openedSockets[2]
        listener4.onOpen(ws4, upgradeResponse)
        controller.connect(5, "https://ws.example.com/pending", emptyList())
        val (ws5, _) = openedSockets[3]

        controller.destroy()
        assertEquals(0, controller.activeCount)
        assertNotEquals(0, cancelAllCount)
        assertEquals(WebSocketModule.GOING_AWAY, ws4.closedCode)
        assertTrue(ws5.cancelled)
    }

    private class FakeWebSocket(private val req: Request) : WebSocket {
        val sentTexts = mutableListOf<String>()
        val sentBinaries = mutableListOf<ByteString>()
        var simulatedQueueSize: Long = 0L
        var cancelled: Boolean = false
        var closedCode: Int? = null
        var closedReason: String? = null

        override fun request(): Request = req
        override fun queueSize(): Long = simulatedQueueSize
        override fun send(text: String): Boolean {
            sentTexts.add(text)
            simulatedQueueSize += text.encodeUtf8().size.toLong()
            return true
        }

        override fun send(bytes: ByteString): Boolean {
            sentBinaries.add(bytes)
            simulatedQueueSize += bytes.size.toLong()
            return true
        }

        override fun close(code: Int, reason: String?): Boolean {
            closedCode = code
            closedReason = reason
            return true
        }

        override fun cancel() {
            cancelled = true
        }
    }
}
