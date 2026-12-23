package com.aloka.lynx

import android.app.Activity
import android.app.Application
import android.content.Context
import android.content.Intent
import com.lynx.tasm.LynxView
import com.lynx.tasm.LynxViewBuilder

/**
 * Aloka Lynx 原生能力解耦 SPI。
 *
 * 可选能力模块（如 `:lynx-map`、`:lynx-capacitor` 或业务自定义扩展）通过
 * `META-INF/services/com.aloka.lynx.LynxPlugin` 自动注册，或通过 [LynxHostConfig.Builder.plugin] 显式注入。
 */
interface LynxPlugin {
    /** 唯一插件标识（例如 `"map"`、`"capacitor"`）。 */
    val id: String

    /**
     * Stage 0（隐私同意前）：纯内存记录宿主配置。
     * 严禁在此阶段执行磁盘 I/O、网络请求、设备信息采集或第三方 SDK 初始化。
     */
    fun onPrepare(application: Application, config: LynxHostConfig) = Unit

    /**
     * Stage 1（隐私同意后）：按 [consent] 细粒度开关激活运行时模块与能力。
     */
    fun onActivate(application: Application, consent: LynxPrivacyConsent) = Unit

    /** 为每个新建的 [LynxViewBuilder] 安装插件专属 UI Behavior 与 Context Module。 */
    fun onConfigureViewBuilder(builder: LynxViewBuilder) = Unit

    /** 页面获得前台焦点时回调（用于更新当前 Activity 的活跃 LynxView / 系统 UI owner）。 */
    fun onViewActive(activity: Activity, view: LynxView) = Unit

    /** 页面对应的 `LynxContext` 销毁时释放插件资源。 */
    fun onViewDestroy(context: Context) = Unit

    /** 转发容器 Activity 的 `onActivityResult`。 */
    fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) = Unit

    /** 转发容器 Activity 的 `onRequestPermissionsResult`。 */
    fun onRequestPermissionsResult(
        activity: Activity,
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) = Unit

    /** 转发容器或宿主入口 Activity 的 `onNewIntent`（通知点击、OAuth 回调、深链等）。 */
    fun onNewIntent(activity: Activity, intent: Intent) = Unit

    /** 返回结构化健康诊断字段，供 [LynxHost.diagnose] 与 Debug `Doctor` 面板渲染。 */
    fun diagnose(): Map<String, Any?> = mapOf(
        "id" to id,
        "ready" to true,
    )
}
