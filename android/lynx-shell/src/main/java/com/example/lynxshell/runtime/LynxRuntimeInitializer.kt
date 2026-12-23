package com.example.lynxshell.runtime

import android.app.Application
import com.aloka.lynx.LynxHost
import com.example.lynxshell.bridge.LynxShellModule
import com.example.lynxshell.resource.ShellTemplateProvider
import com.example.lynxshell.web.ShellHttpService
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.cache.MemoryCacheParams
import com.facebook.imagepipeline.core.ImagePipelineConfig
import com.facebook.imagepipeline.memory.PoolConfig
import com.facebook.imagepipeline.memory.PoolFactory
import com.lynx.service.image.LynxImageService
import com.lynx.service.log.LynxLogService
import com.lynx.tasm.LynxEnv
import com.lynx.tasm.service.ILynxHttpService
import com.lynx.tasm.service.LynxServiceCenter
import java.util.concurrent.atomic.AtomicBoolean

/** Lynx 运行时一次性初始化器。 */
object LynxRuntimeInitializer {
    const val MAX_BITMAP_CACHE_MB: Int = 16
    const val MAX_ENCODED_CACHE_MB: Int = 4
    private const val MAX_BITMAP_CACHE_BYTES: Int = MAX_BITMAP_CACHE_MB * 1024 * 1024
    private const val MAX_ENCODED_CACHE_BYTES: Int = MAX_ENCODED_CACHE_MB * 1024 * 1024

    private val initialized = AtomicBoolean(false)

    fun isInitialized(): Boolean = initialized.get()

    fun initialize(application: Application) {
        if (!initialized.compareAndSet(false, true)) return

        // Image Service 依赖 Fresco：硬锁 Bitmap <= 16MB、Encoded <= 4MB，开启 Downsample 防止大图撑爆宿主内存。
        if (!Fresco.hasBeenInitialized()) {
            val bitmapCacheParams = MemoryCacheParams(
                MAX_BITMAP_CACHE_BYTES,
                128,
                MAX_BITMAP_CACHE_BYTES / 2,
                64,
                MAX_BITMAP_CACHE_BYTES / 4,
            )
            val encodedCacheParams = MemoryCacheParams(
                MAX_ENCODED_CACHE_BYTES,
                128,
                MAX_ENCODED_CACHE_BYTES / 2,
                64,
                MAX_ENCODED_CACHE_BYTES / 2,
            )
            val poolFactory = PoolFactory(PoolConfig.newBuilder().build())
            val imageConfig = ImagePipelineConfig.newBuilder(application)
                .setPoolFactory(poolFactory)
                .setBitmapMemoryCacheParamsSupplier { bitmapCacheParams }
                .setEncodedMemoryCacheParamsSupplier { encodedCacheParams }
                .setDownsampleEnabled(true)
                .build()
            Fresco.initialize(application, imageConfig)
        }

        val installGlobalCookies = LynxHost.installGlobalCookieHandler()
        // 先初始化持久化 CookieJar（默认不劫持全局 CookieHandler），再注册 HTTP Service 与 LynxEnv。
        WebStandardsRuntime.initializeCookies(application, installGlobalCookies)

        // Lynx Service 需要宿主主动注入；若 Debug Tool 已先行注册 HTTP 观察包装层则保留。
        LynxServiceCenter.inst().registerService(LynxImageService.getInstance())
        LynxServiceCenter.inst().registerService(LynxLogService)
        if (LynxServiceCenter.inst().getService(ILynxHttpService::class.java) == null) {
            LynxServiceCenter.inst().registerService(ShellHttpService)
        }

        val env = LynxEnv.inst()
        val wasDebugEnabled = env.isLynxDebugEnabled
        val wasDevtoolEnabled = env.isDevtoolEnabled
        val wasLogBoxEnabled = env.isLogBoxEnabled

        // 全局 Provider 作为兜底；每个页面仍会注入带错误监听的 Provider。
        env.init(
            application,
            null,
            ShellTemplateProvider(application),
            null,
        )

        if (wasDebugEnabled) {
            env.enableLynxDebug(true)
            if (wasDevtoolEnabled) env.enableDevtool(true)
            if (wasLogBoxEnabled) env.enableLogBox(true)
        }

        // 模块名必须与 Lynx 页面侧 NativeModules 声明完全一致。
        env.registerModule(LynxShellModule.MODULE_NAME, LynxShellModule::class.java)
        WebStandardsRuntime.initialize(application, installGlobalCookies)
    }

    /** 释放 Fresco 内存缓存池（在系统低内存回调或最后一页 Lynx 页面关闭时触发）。 */
    fun clearImageMemoryCaches() {
        runCatching {
            if (Fresco.hasBeenInitialized()) {
                Fresco.getImagePipeline().clearMemoryCaches()
            }
        }
    }
}
