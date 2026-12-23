package com.example.lynxshell.sample

import android.app.Activity
import android.app.Application
import android.content.Intent
import com.aloka.lynx.LynxHost
import com.aloka.lynx.capacitor.LynxCapacitorPlugin

/**
 * 兼容既有 Sample Activity 与 instrumentation 测试入口的轻量门面；
 * 131 行胶水实现已全部内聚下沉至 `com.aloka.lynx.capacitor.LynxCapacitorPlugin`（ServiceLoader 自动装配）。
 */
object LynxCapacitorDemoHost {
    fun install(application: Application) {
        LynxCapacitorPlugin.installHostBridge(application)
    }

    fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        LynxHost.onActivityResult(activity, requestCode, resultCode, data)
    }

    fun onRequestPermissionsResult(
        activity: Activity,
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        LynxHost.onRequestPermissionsResult(activity, requestCode, permissions, grantResults)
    }

    fun onNewIntent(activity: Activity, intent: Intent) {
        LynxHost.onNewIntent(activity, intent)
    }
}
