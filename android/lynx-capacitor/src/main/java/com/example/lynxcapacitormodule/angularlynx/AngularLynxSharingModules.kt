package com.example.lynxcapacitormodule.angularlynx

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.FileProvider
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import com.example.lynxcapacitormodule.NativeFileProviderContract
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableArray
import com.lynx.react.bridge.ReadableMap
import java.io.File
import java.util.ArrayDeque

/**
 * Android 系统分享模块 (`NativeModules.AngularLynxShare`)。
 * 本地文件统一通过模块独占 FileProvider 授权共享，禁止直接暴露 file:// URI。
 */
class AngularLynxShareModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun share(options: ReadableMap?, callback: Callback) {
        val text = options.optString("text", options.optString("message"))
        val title = options.optString("title", options.optString("subject"))
        val url = options.optString("url")
        val filePaths = buildList {
            val single = options.optString("file")
            if (single.isNotBlank()) add(single)
            val rawFiles = AngularLynxBridge.toKotlinMap(options)["files"] as? List<*>
            rawFiles?.forEach { entry ->
                when (entry) {
                    is String -> if (entry.isNotBlank()) add(entry)
                    is Map<*, *> -> {
                        val candidate = (entry["path"] ?: entry["uri"])?.toString()?.trim().orEmpty()
                        if (candidate.isNotBlank()) add(candidate)
                    }
                }
            }
        }
        val combinedText = listOf(text, url).filter { it.isNotBlank() }.joinToString("\n")
        if (combinedText.isBlank() && filePaths.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "Nothing to share")
            return
        }

        AngularLynxBridge.onMain {
            runCatching {
                val appContext = mContext.applicationContext
                val uris = ArrayList<Uri>()
                filePaths.forEach { raw ->
                    val uri = when {
                        raw.startsWith("content://") -> Uri.parse(raw)
                        else -> {
                            val file = File(raw.removePrefix("file://"))
                            if (!file.exists()) error("Share file does not exist: $raw")
                            FileProvider.getUriForFile(appContext, NativeFileProviderContract.authority(appContext), file)
                        }
                    }
                    uris.add(uri)
                }

                val sendIntent = if (uris.size > 1) {
                    Intent(Intent.ACTION_SEND_MULTIPLE).apply {
                        type = "*/*"
                        putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                } else if (uris.size == 1) {
                    Intent(Intent.ACTION_SEND).apply {
                        type = appContext.contentResolver.getType(uris.first()) ?: "*/*"
                        putExtra(Intent.EXTRA_STREAM, uris.first())
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                } else {
                    Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                    }
                }

                if (title.isNotBlank()) sendIntent.putExtra(Intent.EXTRA_SUBJECT, title)
                if (combinedText.isNotBlank()) sendIntent.putExtra(Intent.EXTRA_TEXT, combinedText)

                val chooser = Intent.createChooser(sendIntent, title.ifBlank { null })
                val host = AngularLynxBridge.activeActivity(mContext) ?: appContext
                if (host !is Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                host.startActivity(chooser)
                AngularLynxBridge.respond(callback, mapOf("shared" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "share_failed", throwable.message ?: "Unable to launch share sheet")
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxShare"
    }
}

/**
 * 进程级外部传入分享内容队列。
 */
object AngularLynxShareTargetQueue {
    private val queue = ArrayDeque<Map<String, Any?>>()

    fun enqueue(item: Map<String, Any?>) {
        synchronized(queue) { queue.addLast(item) }
    }

    fun enqueueIntent(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val mimeType = intent.type ?: "*/*"
        val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val uris = mutableListOf<String>()
        if (action == Intent.ACTION_SEND) {
            @Suppress("DEPRECATION")
            val stream = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            stream?.let { uris.add(it.toString()) }
        } else {
            @Suppress("DEPRECATION")
            val streams = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            streams?.forEach { uris.add(it.toString()) }
        }
        enqueue(
            mapOf(
                "mimeType" to mimeType,
                "text" to text,
                "subject" to subject,
                "uris" to uris,
            ),
        )
    }

    fun takeAll(): List<Map<String, Any?>> = synchronized(queue) {
        val out = queue.toList()
        queue.clear()
        out
    }
}

/**
 * Android 分享目标接收模块 (`NativeModules.AngularLynxShareTarget`)。
 */
class AngularLynxShareTargetModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun take(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("items" to AngularLynxShareTargetQueue.takeAll()))
    }

    companion object {
        const val NAME = "AngularLynxShareTarget"
    }
}

/**
 * 进程级深链 URL 队列。
 */
object AngularLynxLinkQueue {
    private val queue = ArrayDeque<String>()

    fun enqueue(url: String) {
        if (url.isBlank()) return
        synchronized(queue) { queue.addLast(url) }
    }

    fun takeAll(): List<String> = synchronized(queue) {
        val out = queue.toList()
        queue.clear()
        out
    }
}

/**
 * Android 外部链接、Custom Tabs、应用设置与邮件客户端拉起模块 (`NativeModules.AngularLynxLinking`)。
 */
class AngularLynxLinkingModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun openURL(url: String, callback: Callback) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "url is required")
            return
        }
        AngularLynxBridge.onMain {
            runCatching {
                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed))
                val host = AngularLynxBridge.activeActivity(mContext) ?: mContext.applicationContext
                if (host !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                host.startActivity(intent)
                AngularLynxBridge.respond(callback, mapOf("opened" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Cannot open URL")
            }
        }
    }

    @LynxMethod
    fun openInApp(url: String, options: ReadableMap?, callback: Callback) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "url is required")
            return
        }
        val toolbarColorHex = options.optString("toolbarColor")
        AngularLynxBridge.onMain {
            runCatching {
                val uri = Uri.parse(trimmed)
                val builder = CustomTabsIntent.Builder()
                if (toolbarColorHex.isNotBlank()) {
                    runCatching { Color.parseColor(toolbarColorHex) }.getOrNull()?.let { colorInt ->
                        builder.setDefaultColorSchemeParams(
                            CustomTabColorSchemeParams.Builder().setToolbarColor(colorInt).build(),
                        )
                    }
                }
                val customTabs = builder.build()
                val host = AngularLynxBridge.activeActivity(mContext) ?: mContext.applicationContext
                if (host !is Activity) customTabs.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                customTabs.launchUrl(host, uri)
                AngularLynxBridge.respond(callback, mapOf("opened" to true))
            }.onFailure {
                // 无 Custom Tabs 浏览器时安全回退到 ACTION_VIEW。
                openURL(trimmed, callback)
            }
        }
    }

    @LynxMethod
    fun canOpenURL(url: String, callback: Callback) {
        val trimmed = url.trim()
        if (trimmed.isEmpty()) {
            AngularLynxBridge.respond(callback, mapOf("value" to false, "canOpen" to false))
            return
        }
        val canOpen = runCatching {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(trimmed))
            intent.resolveActivity(mContext.applicationContext.packageManager) != null
        }.getOrDefault(false)
        AngularLynxBridge.respond(callback, mapOf("value" to canOpen, "canOpen" to canOpen))
    }

    @LynxMethod
    fun openAppSettings(callback: Callback) {
        AngularLynxBridge.onMain {
            runCatching {
                val appContext = mContext.applicationContext
                val intent = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", appContext.packageName, null),
                ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                appContext.startActivity(intent)
                AngularLynxBridge.respond(callback, mapOf("opened" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message)
            }
        }
    }

    @LynxMethod
    fun openMailApp(callback: Callback) {
        AngularLynxBridge.onMain {
            val appContext = mContext.applicationContext
            val primary = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_EMAIL)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val fallback = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val launched = runCatching { appContext.startActivity(primary) }.isSuccess ||
                runCatching { appContext.startActivity(fallback) }.isSuccess
            if (launched) {
                AngularLynxBridge.respond(callback, mapOf("opened" to true))
            } else {
                AngularLynxBridge.respondError(callback, "unavailable", "No email app installed")
            }
        }
    }

    @LynxMethod
    fun takeURLs(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("urls" to AngularLynxLinkQueue.takeAll()))
    }

    companion object {
        const val NAME = "AngularLynxLinking"
    }
}

/**
 * 进程级快捷方式触发队列。
 */
object AngularLynxShortcutQueue {
    const val EXTRA_SHORTCUT_ID = "com.example.lynxcapacitormodule.angularlynx.SHORTCUT_ID"
    const val EXTRA_SHORTCUT_ROUTE = "com.example.lynxcapacitormodule.angularlynx.SHORTCUT_ROUTE"
    private val queue = ArrayDeque<Map<String, Any?>>()

    fun enqueue(id: String, route: String? = null) {
        if (id.isBlank()) return
        val entry = LinkedHashMap<String, Any?>()
        entry["id"] = id
        if (!route.isNullOrBlank()) entry["route"] = route
        synchronized(queue) { queue.addLast(entry) }
    }

    fun enqueueIntent(intent: Intent) {
        val id = intent.getStringExtra(EXTRA_SHORTCUT_ID) ?: return
        enqueue(id, intent.getStringExtra(EXTRA_SHORTCUT_ROUTE))
    }

    fun takeAll(): List<Map<String, Any?>> = synchronized(queue) {
        val out = queue.toList()
        queue.clear()
        out
    }
}

/**
 * Android 桌面长按动态快捷方式模块 (`NativeModules.AngularLynxShortcuts`)。
 */
class AngularLynxShortcutsModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun setDynamic(shortcuts: ReadableArray?, callback: Callback) {
        val appContext = mContext.applicationContext
        val launchIntent = appContext.packageManager.getLaunchIntentForPackage(appContext.packageName)
        if (launchIntent == null) {
            AngularLynxBridge.respondError(callback, "unavailable", "Unable to resolve launcher intent")
            return
        }
        val items = AngularLynxBridge.toKotlinList(shortcuts)
        val built = ArrayList<ShortcutInfoCompat>()
        items.forEach { raw ->
            val map = raw as? Map<*, *> ?: return@forEach
            val id = map["id"]?.toString()?.trim().orEmpty()
            val title = (map["shortLabel"] ?: map["title"])?.toString()?.trim().orEmpty()
            if (id.isEmpty() || title.isEmpty()) return@forEach
            val longLabel = (map["longLabel"] ?: title).toString()
            val route = map["route"]?.toString()
            val intent = Intent(launchIntent).apply {
                action = Intent.ACTION_VIEW
                putExtra(AngularLynxShortcutQueue.EXTRA_SHORTCUT_ID, id)
                if (!route.isNullOrBlank()) putExtra(AngularLynxShortcutQueue.EXTRA_SHORTCUT_ROUTE, route)
            }
            built.add(
                ShortcutInfoCompat.Builder(appContext, id)
                    .setShortLabel(title)
                    .setLongLabel(longLabel)
                    .setIcon(IconCompat.createWithResource(appContext, appContext.applicationInfo.icon))
                    .setIntent(intent)
                    .build(),
            )
        }
        runCatching {
            ShortcutManagerCompat.setDynamicShortcuts(appContext, built)
            AngularLynxBridge.respond(callback, mapOf("count" to built.size))
        }.onFailure { throwable ->
            AngularLynxBridge.respondError(callback, "shortcuts_error", throwable.message)
        }
    }

    @LynxMethod
    fun take(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("shortcuts" to AngularLynxShortcutQueue.takeAll()))
    }

    companion object {
        const val NAME = "AngularLynxShortcuts"
    }
}
