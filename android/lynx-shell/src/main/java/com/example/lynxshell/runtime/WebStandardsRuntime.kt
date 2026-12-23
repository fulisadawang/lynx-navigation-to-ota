package com.example.lynxshell.runtime

import android.app.Application
import com.example.lynxshell.web.AngularLynxShellModule
import com.example.lynxshell.web.Cookies
import com.example.lynxshell.web.CryptoModule
import com.example.lynxshell.web.HttpStreamModule
import com.example.lynxshell.web.WebSocketModule
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.LynxViewBuilder

/**
 * Installs Web Standards native modules (`AngularLynxCrypto`,
 * `AngularLynxWebSocket`, `AngularLynxHttpStream`, `AngularLynxShell`) and
 * shared RFC 6265 cookie storage across the Android Lynx shell.
 */
object WebStandardsRuntime {
    /** Initializes process-level disk-backed cookie storage idempotently. */
    @JvmOverloads
    fun initializeCookies(application: Application, installGlobalCookieHandler: Boolean = false) {
        Cookies.init(application, installGlobalCookieHandler)
    }

    /** Initializes process-level cookie storage and registers the global crypto module. */
    @JvmOverloads
    fun initialize(application: Application, installGlobalCookieHandler: Boolean = false) {
        initializeCookies(application, installGlobalCookieHandler)
        LynxEnv.inst().registerModule(CryptoModule.NAME, CryptoModule::class.java)
    }

    /** Registers Web Standards and host governance modules on each LynxViewBuilder. */
    fun install(builder: LynxViewBuilder) {
        builder.setEnableMTSModule(true)
        builder.registerModule(CryptoModule.NAME, CryptoModule::class.java, null)
        builder.registerModule(WebSocketModule.NAME, WebSocketModule::class.java, null)
        builder.registerModule(HttpStreamModule.NAME, HttpStreamModule::class.java, null)
        builder.registerModule(AngularLynxShellModule.NAME, AngularLynxShellModule::class.java, null)
    }
}
