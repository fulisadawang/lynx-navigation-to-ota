package com.example.lynxshell.web

import android.os.Handler
import android.os.Looper
import com.aloka.lynx.LynxHost
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.react.bridge.JavaOnlyArray
import com.lynx.react.bridge.JavaOnlyMap
import com.lynx.react.bridge.ReadableArray
import com.lynx.tasm.behavior.LynxContext
import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.decodeBase64
import okio.ByteString.Companion.encodeUtf8
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * Production WebSocket module (`AngularLynxWebSocket`) backed by OkHttp.
 *
 * Exposes `connect`, `sendText`, `sendBinary`, `close`, and `bufferedAmount`,
 * emitting `angularLynxWebSocket` global events (`open`, `message`, `error`,
 * `close`). Tracks live instances per [LynxContext] so [destroyForContext] and
 * [destroy] close all sockets cleanly when a LynxView is torn down.
 */
class WebSocketModule : LynxContextModule {
    constructor(context: LynxContext) : this(context, null)
    constructor(context: LynxContext, param: Any?) : super(context, param) {
        registerInstance(context, this)
    }

    private val client: OkHttpClient by lazy {
        val baseBuilder = LynxHost.okHttpClientFactory()?.create()?.newBuilder() ?: OkHttpClient.Builder()
        baseBuilder
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .followRedirects(false)
            .cookieJar(if (cookiesEnabled) Cookies.store else CookieJar.NO_COOKIES)
            .build()
    }

    private val deadlines by lazy { Handler(Looper.getMainLooper()) }

    private val controller = WebSocketController(
        openSocket = { request, listener -> client.newWebSocket(request, listener) },
        scheduleDeadline = { runnable, delayMs -> deadlines.postDelayed(runnable, delayMs) },
        cancelDeadline = { runnable -> deadlines.removeCallbacks(runnable) },
        cancelAllDeadlines = { deadlines.removeCallbacksAndMessages(null) },
        emitEvent = { payload ->
            mLynxContext?.sendGlobalEvent(
                EVENT,
                JavaOnlyArray().apply { pushMap(payload) },
            )
        },
    )

    @LynxMethod
    fun connect(socketID: Double, url: String, protocols: ReadableArray?) {
        val names = (0 until (protocols?.size() ?: 0)).mapNotNull { protocols?.getString(it) }
        controller.connect(socketID.toInt(), url, names)
    }

    @LynxMethod
    fun sendText(socketID: Double, text: String) {
        controller.sendText(socketID.toInt(), text)
    }

    @LynxMethod
    fun sendBinary(socketID: Double, base64: String) {
        controller.sendBinary(socketID.toInt(), base64)
    }

    @LynxMethod
    fun close(socketID: Double, code: Double, reason: String) {
        controller.close(socketID.toInt(), code.toInt(), reason)
    }

    @LynxMethod
    fun bufferedAmount(socketID: Double): Double = controller.bufferedAmount(socketID.toInt())

    override fun destroy() {
        unregisterInstance(mLynxContext, this)
        controller.destroy()
        super.destroy()
    }

    companion object {
        const val NAME = "AngularLynxWebSocket"
        internal const val EVENT = "angularLynxWebSocket"
        internal const val MAX_QUEUE = 16L * 1024 * 1024
        internal const val OPEN_WAIT_SECONDS = 240L
        internal const val NORMAL_CLOSURE = 1000
        internal const val GOING_AWAY = 1001
        internal const val ABNORMAL_CLOSURE = 1006

        /** Enables cookie sharing on WebSocket handshakes without requiring R.bool resources. */
        @Volatile
        var cookiesEnabled: Boolean = true

        private val instancesLock = Any()
        private val instancesByContext =
            WeakHashMap<LynxContext, MutableSet<WebSocketModule>>()

        private fun registerInstance(context: LynxContext?, module: WebSocketModule) {
            if (context == null) return
            synchronized(instancesLock) {
                val bucket = instancesByContext.getOrPut(context) {
                    Collections.newSetFromMap(WeakHashMap())
                }
                bucket.add(module)
            }
        }

        private fun unregisterInstance(context: LynxContext?, module: WebSocketModule) {
            if (context == null) return
            synchronized(instancesLock) {
                val bucket = instancesByContext[context] ?: return
                bucket.remove(module)
                if (bucket.isEmpty()) {
                    instancesByContext.remove(context)
                }
            }
        }

        /** Closes all active sockets belonging to [context] before its LynxView is destroyed. */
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

/**
 * Pure-JVM testable WebSocket state controller behind [WebSocketModule].
 *
 * Encapsulates socket tracking, 240s open deadline, 16 MiB queue overflow
 * protection, ordered close handling, and teardown cleanup.
 */
internal class WebSocketController(
    private val openSocket: (Request, WebSocketListener) -> WebSocket,
    private val scheduleDeadline: (Runnable, Long) -> Unit,
    private val cancelDeadline: (Runnable) -> Unit,
    private val cancelAllDeadlines: () -> Unit,
    private val emitEvent: (JavaOnlyMap) -> Unit,
) {
    private class Socket(val webSocket: WebSocket) {
        @Volatile var opened = false
        var deadline: Runnable? = null
    }

    private val sockets = ConcurrentHashMap<Int, Socket>()
    private val adding = Any()

    internal val activeCount: Int
        get() = sockets.size

    private fun live(id: Int, webSocket: WebSocket): Socket? =
        synchronized(adding) { sockets[id] }?.takeIf { it.webSocket === webSocket }

    private fun remove(id: Int, webSocket: WebSocket): Boolean {
        val socket = live(id, webSocket) ?: return false
        return forget(id, socket)
    }

    private fun forget(id: Int, socket: Socket): Boolean {
        if (!sockets.remove(id, socket)) return false
        socket.deadline?.let(cancelDeadline)
        return true
    }

    fun connect(id: Int, url: String, protocols: List<String>) {
        val request = try {
            Request.Builder()
                .url(url)
                .apply {
                    if (protocols.isNotEmpty()) {
                        addHeader("Sec-WebSocket-Protocol", protocols.joinToString(", "))
                    }
                }
                .build()
        } catch (error: IllegalArgumentException) {
            emitFailure(id, error.message ?: "$url is not a valid URL.")
            return
        }

        val listener = object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val socket = live(id, webSocket) ?: return
                synchronized(socket) {
                    if (sockets[id] !== socket) return
                    socket.opened = true
                }
                socket.deadline?.let(cancelDeadline)
                emitEvent(
                    JavaOnlyMap().apply {
                        putString("type", "open")
                        putInt("id", id)
                        putString("protocol", response.header("Sec-WebSocket-Protocol", null) ?: "")
                        putString("extensions", response.header("Sec-WebSocket-Extensions", null) ?: "")
                    },
                )
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (live(id, webSocket) == null) return
                emitEvent(
                    JavaOnlyMap().apply {
                        putString("type", "message")
                        putInt("id", id)
                        putString("data", text)
                    },
                )
            }

            override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                if (live(id, webSocket) == null) return
                emitEvent(
                    JavaOnlyMap().apply {
                        putString("type", "message")
                        putInt("id", id)
                        putBoolean("binary", true)
                        putString("data", bytes.base64())
                    },
                )
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                try {
                    webSocket.close(code, null)
                } catch (_: IllegalArgumentException) {
                    webSocket.close(WebSocketModule.NORMAL_CLOSURE, null)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                if (!remove(id, webSocket)) return
                emitClose(id, code, reason, true)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                if (!remove(id, webSocket)) return
                emitFailure(id, t.message ?: t.toString())
            }
        }

        synchronized(adding) {
            val socket = Socket(openSocket(request, listener))
            val deadline = Runnable {
                failUnopened(
                    id,
                    socket,
                    "The opening handshake didn't finish in ${WebSocketModule.OPEN_WAIT_SECONDS} seconds.",
                )
            }
            socket.deadline = deadline
            sockets[id] = socket
            scheduleDeadline(deadline, TimeUnit.SECONDS.toMillis(WebSocketModule.OPEN_WAIT_SECONDS))
        }
    }

    private fun failUnopened(id: Int, socket: Socket, message: String): Boolean {
        val failed = synchronized(socket) { !socket.opened && forget(id, socket) }
        if (!failed) return false
        socket.webSocket.cancel()
        emitFailure(id, message)
        return true
    }

    fun sendText(id: Int, text: String) {
        send(id, text.encodeUtf8().size.toLong()) { it.send(text) }
    }

    fun sendBinary(id: Int, base64: String) {
        val bytes = base64.decodeBase64() ?: ByteString.EMPTY
        send(id, bytes.size.toLong()) { it.send(bytes) }
    }

    private fun send(id: Int, size: Long, write: (WebSocket) -> Boolean) {
        val socket = sockets[id] ?: return
        if (socket.webSocket.queueSize() + size > WebSocketModule.MAX_QUEUE) {
            if (forget(id, socket)) {
                socket.webSocket.cancel()
                emitFailure(id, "The socket's send queue is full: more than 16 MiB waits to be written.")
            }
            return
        }
        write(socket.webSocket)
    }

    fun close(id: Int, code: Int, reason: String) {
        val socket = sockets[id] ?: return
        if (!failUnopened(id, socket, "The connection was closed before it opened.") && socket.opened) {
            socket.webSocket.close(code, reason.ifEmpty { null })
        }
    }

    fun bufferedAmount(id: Int): Double =
        (sockets[id]?.webSocket?.queueSize() ?: 0L).toDouble()

    fun destroy() {
        cancelAllDeadlines()
        val snapshot = sockets.values.toList()
        sockets.clear()
        snapshot.forEach { socket ->
            if (socket.opened) {
                socket.webSocket.close(WebSocketModule.GOING_AWAY, null)
            } else {
                socket.webSocket.cancel()
            }
        }
    }

    private fun emitFailure(id: Int, message: String) {
        emitEvent(
            JavaOnlyMap().apply {
                putString("type", "error")
                putInt("id", id)
                putString("message", message)
            },
        )
        emitClose(id, WebSocketModule.ABNORMAL_CLOSURE, "", false)
    }

    private fun emitClose(id: Int, code: Int, reason: String, wasClean: Boolean) {
        emitEvent(
            JavaOnlyMap().apply {
                putString("type", "close")
                putInt("id", id)
                putInt("code", code)
                putString("reason", reason)
                putBoolean("wasClean", wasClean)
            },
        )
    }
}
