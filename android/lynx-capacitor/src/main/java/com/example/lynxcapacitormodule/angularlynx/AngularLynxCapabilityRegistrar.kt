package com.example.lynxcapacitormodule.angularlynx

import android.content.Context
import android.content.Intent
import com.lynx.jsbridge.LynxModule
import com.lynx.tasm.LynxEnv

/**
 * AngularLynx Android 原生能力统一注册与生命周期协调器。
 * 宿主只需调用 registerAll() / destroyForContext(context) / onNewIntent(context, intent)，
 * 即可在不修改 MainActivity 的前提下挂载全部 34 个 AngularLynx* NativeModule。
 */
object AngularLynxCapabilityRegistrar {
    /** 纯字符串模块名清单，供 JVM 单元测试与诊断工具在无 Lynx Runtime 类路径时直接校验。 */
    val REGISTERED_MODULE_NAMES: List<String> = listOf(
        // Storage (3)
        "AngularLynxSecureStorage",
        "AngularLynxLocalStorage",
        "AngularLynxSessionStorage",
        // Hardware (10)
        "AngularLynxBluetooth",
        "AngularLynxNfc",
        "AngularLynxWifi",
        "AngularLynxGeolocation",
        "AngularLynxMotion",
        "AngularLynxPedometer",
        "AngularLynxBiometrics",
        "AngularLynxBarcodeScanner",
        "AngularLynxAudioPlayer",
        "AngularLynxAudioRecorder",
        // Device / Media / Sharing (15)
        "AngularLynxNetwork",
        "AngularLynxHaptics",
        "AngularLynxClipboard",
        "AngularLynxImagePicker",
        "AngularLynxPhotoLibrary",
        "AngularLynxFilePicker",
        "AngularLynxContacts",
        "AngularLynxContactPicker",
        "AngularLynxCalendar",
        "AngularLynxNotifications",
        "AngularLynxPush",
        "AngularLynxShare",
        "AngularLynxShareTarget",
        "AngularLynxLinking",
        "AngularLynxShortcuts",
        // Accounts (6)
        "AngularLynxWebAuth",
        "AngularLynxStoreReview",
        "AngularLynxTracking",
        "AngularLynxAppleSignIn",
        "AngularLynxGoogleSignIn",
        "AngularLynxPurchases",
    )

    private const val PKG = "com.example.lynxcapacitormodule.angularlynx"

    /** 模块名到完整类名映射（不触发 LynxModule 类加载，便于 JVM 单测校验注册表完整性）。 */
    fun moduleClassNames(): Map<String, String> = linkedMapOf(
        "AngularLynxSecureStorage" to "$PKG.AngularLynxSecureStorageModule",
        "AngularLynxLocalStorage" to "$PKG.AngularLynxLocalStorageModule",
        "AngularLynxSessionStorage" to "$PKG.AngularLynxSessionStorageModule",
        "AngularLynxBluetooth" to "$PKG.AngularLynxBluetoothModule",
        "AngularLynxNfc" to "$PKG.AngularLynxNfcModule",
        "AngularLynxWifi" to "$PKG.AngularLynxWifiModule",
        "AngularLynxGeolocation" to "$PKG.AngularLynxGeolocationModule",
        "AngularLynxMotion" to "$PKG.AngularLynxMotionModule",
        "AngularLynxPedometer" to "$PKG.AngularLynxPedometerModule",
        "AngularLynxBiometrics" to "$PKG.AngularLynxBiometricsModule",
        "AngularLynxBarcodeScanner" to "$PKG.AngularLynxBarcodeScannerModule",
        "AngularLynxAudioPlayer" to "$PKG.AngularLynxAudioPlayerModule",
        "AngularLynxAudioRecorder" to "$PKG.AngularLynxAudioRecorderModule",
        "AngularLynxNetwork" to "$PKG.AngularLynxNetworkModule",
        "AngularLynxHaptics" to "$PKG.AngularLynxHapticsModule",
        "AngularLynxClipboard" to "$PKG.AngularLynxClipboardModule",
        "AngularLynxImagePicker" to "$PKG.AngularLynxImagePickerModule",
        "AngularLynxPhotoLibrary" to "$PKG.AngularLynxPhotoLibraryModule",
        "AngularLynxFilePicker" to "$PKG.AngularLynxFilePickerModule",
        "AngularLynxContacts" to "$PKG.AngularLynxContactsModule",
        "AngularLynxContactPicker" to "$PKG.AngularLynxContactPickerModule",
        "AngularLynxCalendar" to "$PKG.AngularLynxCalendarModule",
        "AngularLynxNotifications" to "$PKG.AngularLynxNotificationsModule",
        "AngularLynxPush" to "$PKG.AngularLynxPushModule",
        "AngularLynxShare" to "$PKG.AngularLynxShareModule",
        "AngularLynxShareTarget" to "$PKG.AngularLynxShareTargetModule",
        "AngularLynxLinking" to "$PKG.AngularLynxLinkingModule",
        "AngularLynxShortcuts" to "$PKG.AngularLynxShortcutsModule",
        "AngularLynxWebAuth" to "$PKG.AngularLynxWebAuthModule",
        "AngularLynxStoreReview" to "$PKG.AngularLynxStoreReviewModule",
        "AngularLynxTracking" to "$PKG.AngularLynxTrackingModule",
        "AngularLynxAppleSignIn" to "$PKG.AngularLynxAppleSignInModule",
        "AngularLynxGoogleSignIn" to "$PKG.AngularLynxGoogleSignInModule",
        "AngularLynxPurchases" to "$PKG.AngularLynxPurchasesModule",
    )

    /** 运行时向 LynxEnv 全局注册全部 34 个 AngularLynx* NativeModule。 */
    fun registerAll() {
        val env = LynxEnv.inst()
        val entries: List<Pair<String, Class<out LynxModule>>> = listOf(
            AngularLynxSecureStorageModule.NAME to AngularLynxSecureStorageModule::class.java,
            AngularLynxLocalStorageModule.NAME to AngularLynxLocalStorageModule::class.java,
            AngularLynxSessionStorageModule.NAME to AngularLynxSessionStorageModule::class.java,
            AngularLynxBluetoothModule.NAME to AngularLynxBluetoothModule::class.java,
            AngularLynxNfcModule.NAME to AngularLynxNfcModule::class.java,
            AngularLynxWifiModule.NAME to AngularLynxWifiModule::class.java,
            AngularLynxGeolocationModule.NAME to AngularLynxGeolocationModule::class.java,
            AngularLynxMotionModule.NAME to AngularLynxMotionModule::class.java,
            AngularLynxPedometerModule.NAME to AngularLynxPedometerModule::class.java,
            AngularLynxBiometricsModule.NAME to AngularLynxBiometricsModule::class.java,
            AngularLynxBarcodeScannerModule.NAME to AngularLynxBarcodeScannerModule::class.java,
            AngularLynxAudioPlayerModule.NAME to AngularLynxAudioPlayerModule::class.java,
            AngularLynxAudioRecorderModule.NAME to AngularLynxAudioRecorderModule::class.java,
            AngularLynxNetworkModule.NAME to AngularLynxNetworkModule::class.java,
            AngularLynxHapticsModule.NAME to AngularLynxHapticsModule::class.java,
            AngularLynxClipboardModule.NAME to AngularLynxClipboardModule::class.java,
            AngularLynxImagePickerModule.NAME to AngularLynxImagePickerModule::class.java,
            AngularLynxPhotoLibraryModule.NAME to AngularLynxPhotoLibraryModule::class.java,
            AngularLynxFilePickerModule.NAME to AngularLynxFilePickerModule::class.java,
            AngularLynxContactsModule.NAME to AngularLynxContactsModule::class.java,
            AngularLynxContactPickerModule.NAME to AngularLynxContactPickerModule::class.java,
            AngularLynxCalendarModule.NAME to AngularLynxCalendarModule::class.java,
            AngularLynxNotificationsModule.NAME to AngularLynxNotificationsModule::class.java,
            AngularLynxPushModule.NAME to AngularLynxPushModule::class.java,
            AngularLynxShareModule.NAME to AngularLynxShareModule::class.java,
            AngularLynxShareTargetModule.NAME to AngularLynxShareTargetModule::class.java,
            AngularLynxLinkingModule.NAME to AngularLynxLinkingModule::class.java,
            AngularLynxShortcutsModule.NAME to AngularLynxShortcutsModule::class.java,
            AngularLynxWebAuthModule.NAME to AngularLynxWebAuthModule::class.java,
            AngularLynxStoreReviewModule.NAME to AngularLynxStoreReviewModule::class.java,
            AngularLynxTrackingModule.NAME to AngularLynxTrackingModule::class.java,
            AngularLynxAppleSignInModule.NAME to AngularLynxAppleSignInModule::class.java,
            AngularLynxGoogleSignInModule.NAME to AngularLynxGoogleSignInModule::class.java,
            AngularLynxPurchasesModule.NAME to AngularLynxPurchasesModule::class.java,
        )
        entries.forEach { (name, clazz) ->
            env.registerModule(name, clazz)
        }
    }

    /** LynxView 销毁时释放该上下文挂载的全部长生命周期原生模块资源。 */
    fun destroyForContext(context: Context?) {
        AngularLynxContextRegistry.destroyForContext(context)
    }

    /** 转发宿主 Activity 新收到的 Intent（OAuth 回调、深链、动态快捷方式、外部传入分享）。 */
    fun onNewIntent(context: Context, intent: Intent) {
        val dataUrl = intent.dataString
        if (!dataUrl.isNullOrBlank()) {
            if (!AngularLynxWebAuthModule.handleRedirectUrl(dataUrl)) {
                AngularLynxLinkQueue.enqueue(dataUrl)
            }
        }
        AngularLynxShortcutQueue.enqueueIntent(intent)
        AngularLynxShareTargetQueue.enqueueIntent(context, intent)
    }
}
