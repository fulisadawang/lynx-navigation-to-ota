package com.example.lynxshell.resource

import android.content.Context
import com.example.lynxshell.BuildConfig
import com.example.lynxshell.monitoring.LynxViewMonitor
import com.lynx.tasm.provider.AbsTemplateProvider
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Lynx Bundle 的唯一加载入口。
 *
 * - assets:// 与 Explorer 的 file://lynx?local:// 走 APK assets。
 * - https:// 优先读取应用私有的 Direct Bundle 缓存，并在本地命中后后台重新下载。
 * - http:// 仅 Debug 且页面明确允许时开放。
 * - 路径、响应码、最终重定向协议和最大体积都必须通过校验。
 * - Direct Bundle 缓存不进入 OTA Store，不参与 appId、Manifest、release 或回滚。
 * - Activity 重试或销毁时调用 [close]，旧请求不会再回调已销毁的 LynxView。
 */
class ShellTemplateProvider(
    context: Context,
    private val allowHttpInDebug: Boolean = false,
    private val onLoadError: ((url: String, message: String) -> Unit)? = null,
    /** prepareRoute 命中时只消费一次；URL 不匹配会继续走正常 Provider。 */
    private val preparedUrl: String? = null,
    preparedBytes: ByteArray? = null,
    /** ActivityBundleRuntime 返回的已校验文件；绝对路径不会从 Intent 进入。 */
    private val preparedFile: File? = null,
    private val monitoring: LynxViewMonitor? = null,
) : AbsTemplateProvider(), AutoCloseable {
    private val appContext = context.applicationContext
    private val closed = AtomicBoolean(false)
    private val preparedConsumed = AtomicBoolean(false)
    private val hasPreparedSource = preparedBytes != null || preparedFile != null
    @Volatile private var preparedBytes = preparedBytes
    @Volatile private var preparedBytesReleased = false
    private val activeCalls = ConcurrentHashMap.newKeySet<Call>()

    override fun loadTemplate(uri: String, callback: Callback) {
        if (closed.get()) return
        monitoring?.byteReadStarted()
        ioExecutor.execute {
            if (closed.get()) return@execute
            if (preparedBytesReleased && preparedFile == null && uri == preparedUrl) {
                val message = "本页预置字节已由 TemplateBundle 缓存消费"
                if (!closed.get()) {
                    callback.onFailed(message)
                    onLoadError?.invoke(uri, message)
                }
                return@execute
            }
            if (
                hasPreparedSource &&
                uri == preparedUrl &&
                preparedConsumed.compareAndSet(false, true)
            ) {
                val claimedBytes = preparedBytes
                preparedBytes = null
                if (closed.get() || (claimedBytes == null && preparedFile == null)) return@execute
                runCatching {
                    claimedBytes ?: loadFile(requireNotNull(preparedFile))
                }.onSuccess { bytes ->
                    if (!closed.get()) {
                        monitoring?.bytesResolved(bytes)
                        callback.onSuccess(bytes)
                    }
                }.onFailure { error ->
                    if (!closed.get()) {
                        val message = error.message ?: "已准备 Bundle 读取失败"
                        callback.onFailed(message)
                        onLoadError?.invoke(uri, message)
                    }
                }
                return@execute
            }
            runCatching { load(uri) }
                .onSuccess { bytes ->
                    if (!closed.get()) {
                        monitoring?.bytesResolved(bytes)
                        callback.onSuccess(bytes)
                    }
                }
                .onFailure { error ->
                    if (closed.get()) return@onFailure
                    val message = error.message ?: "Bundle 加载失败"
                    callback.onFailed(message)
                    onLoadError?.invoke(uri, message)
                }
        }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        preparedBytes = null
        activeCalls.forEach(Call::cancel)
        activeCalls.clear()
    }

    /** Group 已持有校验后的模板，命中时立即释放本页未消费的 Java 字节。 */
    internal fun releasePreparedBytes() { preparedBytesReleased = true; preparedBytes = null }

    private fun load(uri: String): ByteArray = when {
        uri.startsWith("https://", ignoreCase = true) -> loadRemote(uri)
        uri.startsWith("http://", ignoreCase = true) -> {
            require(BuildConfig.DEBUG && allowHttpInDebug) { "明文 HTTP Bundle 已被宿主拒绝" }
            downloadRemote(uri, trackForClose = true)
        }
        else -> loadAsset(uri)
    }

    private fun loadAsset(uri: String): ByteArray {
        val path = normalizeAssetPath(uri)
        require(path.isNotBlank()) { "本地 Bundle 路径为空" }
        require(!path.startsWith("/") && path.split('/').none { it == ".." }) {
            "本地 Bundle 路径不安全: $path"
        }

        val candidates = if ('/' in path) listOf(path) else listOf(path, "bundles/$path")
        val input = candidates.firstNotNullOfOrNull { candidate ->
            runCatching { appContext.assets.open(candidate) }.getOrNull()
        } ?: throw IllegalArgumentException("APK assets 中未找到 Bundle: $path")

        return input.use {
            ByteArrayOutputStream().use { output ->
                val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                var total = 0L
                while (true) {
                    check(!closed.get()) { "Bundle 加载已取消" }
                    val count = it.read(buffer)
                    if (count < 0) break
                    total += count
                    require(total <= MAX_BUNDLE_BYTES) { "Bundle 超过 ${MAX_BUNDLE_BYTES / 1024 / 1024}MB 限制" }
                    output.write(buffer, 0, count)
                }
                output.toByteArray()
            }
        }
    }

    /** 只读取 OTA runtime 已校验的普通文件，并再次检查大小与空文件边界。 */
    private fun loadFile(file: File): ByteArray {
        require(file.isFile && file.canRead()) { "已准备的 Bundle 不可读: ${file.absolutePath}" }
        val length = file.length()
        require(length <= MAX_BUNDLE_BYTES) {
            "Bundle 超过 ${MAX_BUNDLE_BYTES / 1024 / 1024}MB 限制"
        }
        require(length > 0L) { "Bundle 内容为空" }
        check(!closed.get()) { "Bundle 加载已取消" }
        val bytes = ByteArray(length.toInt())
        FileInputStream(file).use { input ->
            var offset = 0
            while (offset < bytes.size) {
                check(!closed.get()) { "Bundle 加载已取消" }
                val count = input.read(bytes, offset, minOf(DEFAULT_BUFFER_SIZE, bytes.size - offset))
                require(count >= 0) { "Bundle 读取期间长度发生变化" }
                offset += count
            }
            check(!closed.get()) { "Bundle 加载已取消" }
            require(input.read() < 0) { "Bundle 读取期间长度发生变化" }
        }
        return bytes
    }

    private fun loadRemote(uri: String): ByteArray {
        val cacheFile = remoteCacheFile(uri)
        readRemoteCache(cacheFile)?.let { bytes ->
            scheduleRemoteRefresh(uri, cacheFile)
            return bytes
        }

        val bytes = downloadRemote(uri, trackForClose = true)
        writeRemoteCache(cacheFile, bytes)
        return bytes
    }

    private fun downloadRemote(uri: String, trackForClose: Boolean): ByteArray {
        val request = Request.Builder().url(uri).get().build()

        val call = resolveHttpClient().newCall(request)
        if (trackForClose) activeCalls += call
        try {
            if (trackForClose && closed.get()) {
                call.cancel()
                error("Bundle 加载已取消")
            }
            call.execute().use { response ->
                val finalUrl = response.request.url
                require(response.isSuccessful) { "Bundle HTTP 状态码异常: ${response.code}" }
                require(
                    finalUrl.scheme == "https" ||
                        (BuildConfig.DEBUG && allowHttpInDebug && finalUrl.scheme == "http"),
                ) { "Bundle 重定向到了不安全协议: ${finalUrl.scheme}" }
                val body = requireNotNull(response.body) { "Bundle 响应体为空" }
                val declaredLength = body.contentLength()
                require(declaredLength < 0 || declaredLength <= MAX_BUNDLE_BYTES) {
                    "Bundle Content-Length 超过限制"
                }
                val bytes = body.bytes()
                require(bytes.isNotEmpty()) { "Bundle 内容为空" }
                require(bytes.size <= MAX_BUNDLE_BYTES) { "Bundle 实际大小超过限制" }
                return bytes
            }
        } finally {
            if (trackForClose) activeCalls -= call
        }
    }

    private fun remoteCacheFile(uri: String): File {
        val directory = File(appContext.filesDir, REMOTE_CACHE_DIRECTORY)
        return File(directory, "${urlCacheKey(uri)}.lynx.bundle")
    }

    /** 只用 URL 生成文件名；这里不计算、不校验 Bundle 内容 SHA-256。 */
    private fun urlCacheKey(uri: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(uri.toByteArray(Charsets.UTF_8))
        return digest.joinToString(separator = "") { byte -> "%02x".format(byte.toInt() and 0xff) }
    }

    private fun readRemoteCache(file: File): ByteArray? {
        if (!file.isFile) return null
        return runCatching { loadFile(file) }.getOrNull()
    }

    private fun scheduleRemoteRefresh(uri: String, file: File) {
        if (!refreshingRemoteUrls.add(uri)) return
        ioExecutor.execute {
            try {
                val bytes = downloadRemote(uri, trackForClose = false)
                writeRemoteCache(file, bytes)
            } catch (_: Exception) {
                // 后台刷新失败只保留当前缓存，不影响已经加载的页面。
            } finally {
                refreshingRemoteUrls.remove(uri)
            }
        }
    }

    /** 临时文件写完后再替换正式缓存；缓存失败不能阻断首次在线加载。 */
    private fun writeRemoteCache(file: File, bytes: ByteArray): Boolean {
        if (bytes.isEmpty() || bytes.size > MAX_BUNDLE_BYTES) return false
        val directory = file.parentFile ?: return false
        if (!directory.isDirectory && !directory.mkdirs() && !directory.isDirectory) return false
        val temporary = runCatching { File.createTempFile(".${file.name}.", ".part", directory) }.getOrNull()
            ?: return false
        return try {
            FileOutputStream(temporary, false).use { output ->
                output.write(bytes)
                output.fd.sync()
            }
            temporary.renameTo(file)
        } catch (_: Exception) {
            false
        } finally {
            if (temporary.exists()) temporary.delete()
        }
    }

    private fun normalizeAssetPath(uri: String): String {
        val raw = when {
            uri.startsWith(ASSET_PREFIX, ignoreCase = true) -> uri.substring(ASSET_PREFIX.length)
            uri.startsWith(EXPLORER_LOCAL_PREFIX, ignoreCase = true) -> uri.substring(EXPLORER_LOCAL_PREFIX.length)
            else -> uri
        }
        var path = raw.substringBefore('?').substringBefore('#').removePrefix("/").replace('\\', '/')
        while (path.startsWith("./")) path = path.removePrefix("./")
        return path
    }

    companion object {
        private const val ASSET_PREFIX = "assets://"
        private const val EXPLORER_LOCAL_PREFIX = "file://lynx?local://"
        private const val REMOTE_CACHE_DIRECTORY = "lynx-https-bundles"
        private const val MAX_BUNDLE_BYTES = 20L * 1024L * 1024L

        private val ioExecutor: ExecutorService = Executors.newCachedThreadPool { runnable ->
            Thread(runnable, "lynx-template-loader").apply { isDaemon = true }
        }
        private val refreshingRemoteUrls = ConcurrentHashMap.newKeySet<String>()

        private val defaultHttpClient: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()

        private fun resolveHttpClient(): OkHttpClient {
            val factory = com.aloka.lynx.LynxHost.okHttpClientFactory() ?: return defaultHttpClient
            return factory.create().newBuilder()
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .followRedirects(true)
                .build()
        }

        /**
         * prepareRoute 与真实页面加载复用完全相同的协议、域名、重定向和体积校验。
         *
         * 回调运行在 Provider IO 线程；NativeModule 必须切回主线程后再触发 JS callback。
         */
        fun prefetch(
            context: Context,
            uri: String,
            allowHttpInDebug: Boolean,
            callback: (Result<ByteArray>) -> Unit,
        ) {
            val provider = ShellTemplateProvider(
                context = context.applicationContext,
                allowHttpInDebug = allowHttpInDebug,
            )
            ioExecutor.execute {
                val result = runCatching { provider.load(uri) }
                provider.close()
                callback(result)
            }
        }
    }
}
