package com.example.lynxcapacitormodule.angularlynx

import android.content.Context
import android.content.Intent
import android.net.Uri
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import java.util.concurrent.atomic.AtomicReference

/**
 * Android OAuth Custom Tabs 会话模块 (`NativeModules.AngularLynxWebAuth`)。
 * 打开 Custom Tabs 并监听 redirect 回调；用户主动关闭浏览器未完成授权时返回 `canceled`。
 */
class AngularLynxWebAuthModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun start(options: ReadableMap?, callback: Callback) {
        val url = options.optString("url").trim()
        val callbackScheme = options.optString(
            "callbackURLScheme",
            options.optString("callbackScheme", options.optString("redirectScheme")),
        ).trim()
        val redirectUri = options.optString("redirectUri").trim()
        val toolbarColor = options.optString("toolbarColor").trim()

        if (url.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "url is required")
            return
        }
        val expectedScheme = callbackScheme.ifBlank {
            runCatching { Uri.parse(redirectUri).scheme.orEmpty() }.getOrDefault("")
        }

        val session = ActiveAuthSession(
            expectedScheme = expectedScheme,
            callback = callback,
        )
        val previous = activeSession.getAndSet(session)
        previous?.cancel("Superseded by a new WebAuth session")

        val bridgeId = AngularLynxActivityBridge.launchCustomTab(
            context = mContext,
            url = url,
            toolbarColorHex = toolbarColor,
            onError = { throwable ->
                if (activeSession.compareAndSet(session, null)) {
                    AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Unable to launch Custom Tab")
                }
            },
            onClosed = {
                if (activeSession.compareAndSet(session, null)) {
                    AngularLynxBridge.respondError(callback, "canceled", "User closed authentication browser")
                }
            },
        )
        session.bridgeRequestId = bridgeId
    }

    private class ActiveAuthSession(
        val expectedScheme: String,
        val callback: Callback,
        @Volatile var bridgeRequestId: String = "",
    ) {
        fun complete(url: String) {
            if (bridgeRequestId.isNotEmpty()) {
                AngularLynxActivityBridge.consumeCustomTab(bridgeRequestId)
            }
            AngularLynxBridge.respond(callback, mapOf("url" to url))
        }

        fun cancel(message: String) {
            if (bridgeRequestId.isNotEmpty()) {
                AngularLynxActivityBridge.consumeCustomTab(bridgeRequestId)
            }
            AngularLynxBridge.respondError(callback, "canceled", message)
        }
    }

    companion object {
        const val NAME = "AngularLynxWebAuth"
        private val activeSession = AtomicReference<ActiveAuthSession?>(null)

        /** 宿主 Activity onNewIntent 收到 OAuth redirect URI 时调用，匹配当前会话并回传给 JS。 */
        fun handleRedirectUrl(url: String): Boolean {
            val session = activeSession.get() ?: return false
            val incomingScheme = runCatching { Uri.parse(url).scheme.orEmpty() }.getOrDefault("")
            if (session.expectedScheme.isNotEmpty() && !incomingScheme.equals(session.expectedScheme, ignoreCase = true)) {
                return false
            }
            if (!activeSession.compareAndSet(session, null)) return false
            session.complete(url)
            return true
        }
    }
}

/**
 * Android 应用商店评分引导模块 (`NativeModules.AngularLynxStoreReview`)。
 * 使用标准 market:// 与 HTTPS 兜底 Intent，不引入 Google Play Core 依赖，兼容 AOSP / 国产 ROM。
 */
class AngularLynxStoreReviewModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun request(callback: Callback) {
        AngularLynxBridge.onMain {
            val appContext = mContext.applicationContext
            val pkg = appContext.packageName
            val marketIntent = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val webIntent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=$pkg"),
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

            val opened = runCatching { appContext.startActivity(marketIntent) }.isSuccess ||
                runCatching { appContext.startActivity(webIntent) }.isSuccess
            if (opened) {
                AngularLynxBridge.respond(callback, mapOf("requested" to true))
            } else {
                AngularLynxBridge.respondError(callback, "unavailable", "No store or browser available to open app review page")
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxStoreReview"
    }
}

/**
 * Android 广告追踪状态查询模块 (`NativeModules.AngularLynxTracking`)。
 * Android 无 iOS AppTrackingTransparency 强制弹窗；不引入 GMS Ads 依赖。
 */
class AngularLynxTrackingModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun status(callback: Callback) {
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "status" to "notRequired",
                "authorized" to true,
                "platform" to "android",
            ),
        )
    }

    @LynxMethod
    fun request(callback: Callback) = status(callback)

    @LynxMethod
    fun requestPermission(callback: Callback) = status(callback)

    @LynxMethod
    fun advertisingId(callback: Callback) {
        AngularLynxBridge.respondError(
            callback,
            "unavailable",
            "Advertising ID is not bundled without Google Play Services Ads SDK",
        )
    }

    companion object {
        const val NAME = "AngularLynxTracking"
    }
}

/**
 * Android Sign in with Apple 占位模块 (`NativeModules.AngularLynxAppleSignIn`)。
 * 明确返回结构化 `unsupported`，引导 Android 端使用 AngularLynxWebAuth OAuth 流程。
 */
class AngularLynxAppleSignInModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun signIn(options: ReadableMap?, callback: Callback) {
        AngularLynxBridge.respondError(
            callback,
            "unsupported",
            "Native Sign in with Apple is only available on iOS; use AngularLynxWebAuth on Android",
        )
    }

    @LynxMethod
    fun credentialState(userId: String?, callback: Callback) {
        AngularLynxBridge.respondError(
            callback,
            "unsupported",
            "Native Sign in with Apple credentialState is only available on iOS",
        )
    }

    companion object {
        const val NAME = "AngularLynxAppleSignIn"
    }
}

/**
 * 宿主可插拔 Google Sign-In Provider SPI（不直接引入 GoogleID / GMS 依赖）。
 */
interface AngularLynxGoogleSignInProvider {
    fun signIn(context: Context, options: Map<String, Any?>, onResult: (Map<String, Any?>) -> Unit)
    fun signOut(context: Context, onResult: (Map<String, Any?>) -> Unit)
}

/**
 * Android Google Sign-In 模块 (`NativeModules.AngularLynxGoogleSignIn`)。
 */
class AngularLynxGoogleSignInModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun available(callback: Callback) {
        AngularLynxBridge.respond(callback, mapOf("available" to (provider != null)))
    }

    @LynxMethod
    fun signIn(options: ReadableMap?, callback: Callback) {
        val active = provider
        if (active == null) {
            AngularLynxBridge.respondError(
                callback,
                "unavailable",
                "Google Sign-In provider is not configured on this host",
            )
            return
        }
        active.signIn(mContext.applicationContext, AngularLynxBridge.toKotlinMap(options)) { result ->
            AngularLynxBridge.respond(callback, result)
        }
    }

    @LynxMethod
    fun signOut(callback: Callback) {
        val active = provider
        if (active == null) {
            AngularLynxBridge.respondError(
                callback,
                "unavailable",
                "Google Sign-In provider is not configured on this host",
            )
            return
        }
        active.signOut(mContext.applicationContext) { result ->
            AngularLynxBridge.respond(callback, result)
        }
    }

    companion object {
        const val NAME = "AngularLynxGoogleSignIn"
        @Volatile private var provider: AngularLynxGoogleSignInProvider? = null

        fun setProvider(signInProvider: AngularLynxGoogleSignInProvider?) {
            provider = signInProvider
        }
    }
}

/**
 * 宿主可插拔应用内购 Provider SPI（不直接引入 Google Play Billing 依赖）。
 */
interface AngularLynxPurchasesProvider {
    fun products(context: Context, options: Map<String, Any?>, onResult: (Map<String, Any?>) -> Unit)
    fun purchase(context: Context, options: Map<String, Any?>, onResult: (Map<String, Any?>) -> Unit)
    fun finish(context: Context, options: Map<String, Any?>, onResult: (Map<String, Any?>) -> Unit)
    fun restore(context: Context, onResult: (Map<String, Any?>) -> Unit)
    fun entitlements(context: Context, onResult: (Map<String, Any?>) -> Unit)
}

/**
 * Android 应用内购模块 (`NativeModules.AngularLynxPurchases`)。
 */
class AngularLynxPurchasesModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun products(options: ReadableMap?, callback: Callback) {
        val active = provider ?: return unavailable(callback)
        active.products(mContext.applicationContext, AngularLynxBridge.toKotlinMap(options)) {
            AngularLynxBridge.respond(callback, it)
        }
    }

    @LynxMethod
    fun purchase(options: ReadableMap?, callback: Callback) {
        val active = provider ?: return unavailable(callback)
        active.purchase(mContext.applicationContext, AngularLynxBridge.toKotlinMap(options)) {
            AngularLynxBridge.respond(callback, it)
        }
    }

    @LynxMethod
    fun finish(options: ReadableMap?, callback: Callback) {
        val active = provider ?: return unavailable(callback)
        active.finish(mContext.applicationContext, AngularLynxBridge.toKotlinMap(options)) {
            AngularLynxBridge.respond(callback, it)
        }
    }

    @LynxMethod
    fun restore(callback: Callback) {
        val active = provider ?: return unavailable(callback)
        active.restore(mContext.applicationContext) {
            AngularLynxBridge.respond(callback, it)
        }
    }

    @LynxMethod
    fun entitlements(callback: Callback) {
        val active = provider ?: return unavailable(callback)
        active.entitlements(mContext.applicationContext) {
            AngularLynxBridge.respond(callback, it)
        }
    }

    private fun unavailable(callback: Callback) {
        AngularLynxBridge.respondError(
            callback,
            "unavailable",
            "In-app purchases provider is not configured on this host",
        )
    }

    companion object {
        const val NAME = "AngularLynxPurchases"
        @Volatile private var provider: AngularLynxPurchasesProvider? = null

        fun setProvider(purchasesProvider: AngularLynxPurchasesProvider?) {
            provider = purchasesProvider
        }
    }
}
