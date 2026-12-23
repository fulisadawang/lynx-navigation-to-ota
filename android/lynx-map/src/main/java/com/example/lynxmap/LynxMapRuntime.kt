package com.example.lynxmap

import android.content.Context
import android.os.RemoteException
import com.amap.api.location.AMapLocationClient
import com.amap.api.maps.MapsInitializer
import com.lynx.tasm.LynxViewBuilder

/** Android 地图 Module 的宿主接线边界；不把 Key 或 AMap 类型暴露给 Lynx 页面。 */
object LynxMapRuntime {
    @Volatile
    private var configured = false

    @JvmStatic
    fun configure(context: Context, apiKey: String, privacyAgreed: Boolean) {
        if (apiKey.isBlank() || !privacyAgreed) {
            configured = false
            return
        }
        val appContext = context.applicationContext ?: context
        MapsInitializer.setApiKey(apiKey)
        MapsInitializer.updatePrivacyShow(appContext, true, true)
        MapsInitializer.updatePrivacyAgree(appContext, true)
        AMapLocationClient.setApiKey(apiKey)
        AMapLocationClient.updatePrivacyShow(appContext, true, true)
        AMapLocationClient.updatePrivacyAgree(appContext, true)
        runCatching { MapsInitializer.initialize(appContext) }
        configured = true
    }

    @JvmStatic
    fun isConfigured(): Boolean = configured

    /** 每个 LynxViewBuilder 都必须安装地图 Behavior，Activity 和 Tab 共用此入口。 */
    @JvmStatic
    fun install(builder: LynxViewBuilder) {
        builder.addBehavior(LynxMapBehavior())
        builder.addBehavior(LynxMapMarkerBehavior())
        builder.registerModule("LynxMapLocationModule", LynxMapLocationModule::class.java)
        builder.registerModule("LynxMapSearchModule", LynxMapSearchModule::class.java)
    }

}
