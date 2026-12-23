package com.example.lynxshell.web

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.os.Handler
import android.os.Looper
import com.lynx.jsbridge.LynxContextModule
import com.lynx.jsbridge.LynxMethod
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.behavior.LynxContext
import java.util.WeakHashMap

/**
 * Host governance module (`AngularLynxShell`) for memory pressure trim,
 * startup completion reporting, splash screen handoff, and per-context back
 * handler state.
 */
class AngularLynxShellModule : LynxContextModule {
    constructor(context: LynxContext) : super(context)
    constructor(context: LynxContext, param: Any?) : super(context, param)

    private val main by lazy { Handler(Looper.getMainLooper()) }

    /** Triggers a moderate Lynx memory trim on the main thread. */
    @LynxMethod
    fun collectGarbage() {
        main.post {
            runCatching { LynxEnv.inst().trimMemory(MEMORY_PRESSURE_MODERATE) }
        }
    }

    /** Safe splash-screen handoff hook compatible with the AngularLynx shell contract. */
    @LynxMethod
    fun hideSplashScreen() {
        val hook = onHideSplashScreen ?: return
        main.post { runCatching { hook.invoke() } }
    }

    /** Reports Activity.reportFullyDrawn() safely on the UI thread. */
    @LynxMethod
    fun reportFullyDrawn() {
        val activity = findActivity(mLynxContext) ?: findActivity(mLynxContext?.getContext()) ?: return
        main.post {
            if (!activity.isFinishing && !activity.isDestroyed) {
                runCatching { activity.reportFullyDrawn() }
            }
        }
    }

    /** Stores per-context back-handler enabled state safely. */
    @LynxMethod
    fun setBackHandlerEnabled(enabled: Boolean) {
        val context = mLynxContext ?: return
        synchronized(backStateLock) {
            backHandlerEnabledByContext[context] = enabled
        }
    }

    override fun destroy() {
        val context = mLynxContext
        if (context != null) {
            synchronized(backStateLock) {
                backHandlerEnabledByContext.remove(context)
            }
        }
        super.destroy()
    }

    private fun findActivity(context: Context?): Activity? {
        var current = context
        while (current is ContextWrapper) {
            if (current is Activity) return current
            current = current.baseContext
        }
        return current as? Activity
    }

    companion object {
        const val NAME = "AngularLynxShell"
        const val MEMORY_PRESSURE_MODERATE = 1
        const val MEMORY_PRESSURE_CRITICAL = 2

        /** Optional host callback invoked when JS requests hiding the splash screen. */
        @Volatile
        var onHideSplashScreen: (() -> Unit)? = null

        private val backStateLock = Any()
        private val backHandlerEnabledByContext = WeakHashMap<LynxContext, Boolean>()

        /** Reads the per-context back-handler state recorded by [setBackHandlerEnabled]. */
        fun isBackHandlerEnabled(context: LynxContext?): Boolean {
            if (context == null) return false
            synchronized(backStateLock) {
                return backHandlerEnabledByContext[context] == true
            }
        }
    }
}
