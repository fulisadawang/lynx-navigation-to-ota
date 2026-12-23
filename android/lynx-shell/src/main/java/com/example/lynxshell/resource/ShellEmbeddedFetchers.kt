package com.example.lynxshell.resource

import com.lynx.tasm.LynxBooleanOption
import com.lynx.tasm.LynxViewBuilder
import com.lynx.tasm.provider.AbsTemplateProvider
import com.lynx.tasm.provider.LynxProviderRegistry
import com.lynx.tasm.provider.LynxResourceCallback
import com.lynx.tasm.provider.LynxResourceProvider
import com.lynx.tasm.provider.LynxResourceRequest
import com.lynx.tasm.provider.LynxResourceResponse
import com.lynx.tasm.resourceprovider.LynxResourceCallback as FetcherCallback
import com.lynx.tasm.resourceprovider.LynxResourceRequest as FetcherRequest
import com.lynx.tasm.resourceprovider.LynxResourceResponse as FetcherResponse
import com.lynx.tasm.resourceprovider.template.LynxTemplateResourceFetcher
import com.lynx.tasm.resourceprovider.template.TemplateProviderResult
import java.io.IOException

/**
 * 让 Lynx 4.3 LazyBundleLoader 读取 APK 内置的 external section。
 * 普通首屏模板走 AbsTemplateProvider，lazy external section 走同一个同步来源。
 */
internal object ShellEmbeddedFetchers {
    fun install(builder: LynxViewBuilder, provider: ShellTemplateProvider) {
        builder.setEnableGenericResourceFetcher(LynxBooleanOption.TRUE)
        builder.setTemplateResourceFetcher(object : LynxTemplateResourceFetcher() {
            override fun fetchTemplate(
                request: FetcherRequest,
                callback: FetcherCallback<TemplateProviderResult>,
            ) {
                provider.loadTemplate(request.url, object : AbsTemplateProvider.Callback {
                    override fun onSuccess(data: ByteArray) {
                        callback.onResponse(FetcherResponse.onSuccess(TemplateProviderResult.fromBinary(data)))
                    }

                    override fun onFailed(message: String) {
                        callback.onResponse(
                            FetcherResponse.onFailed(IOException(message)) as FetcherResponse<TemplateProviderResult>,
                        )
                    }
                })
            }

            override fun fetchSSRData(
                request: FetcherRequest,
                callback: FetcherCallback<ByteArray>,
            ) {
                callback.onResponse(
                    FetcherResponse.onFailed(IOException("APK Bundle 没有 SSR 资源")) as FetcherResponse<ByteArray>,
                )
            }
        })

        val providerAdapter = object : LynxResourceProvider<String, ByteArray>() {
            override fun request(
                request: LynxResourceRequest<String>,
                callback: LynxResourceCallback<ByteArray>,
            ) {
                provider.loadTemplate(request.url, object : AbsTemplateProvider.Callback {
                    override fun onSuccess(data: ByteArray) {
                        callback.onResponse(LynxResourceResponse.success(data))
                    }

                    override fun onFailed(message: String) {
                        callback.onResponse(
                            LynxResourceResponse.failed(-1, IOException(message)) as LynxResourceResponse<ByteArray>,
                        )
                    }
                })
            }
        }
        builder.setResourceProvider(LynxProviderRegistry.LYNX_PROVIDER_TYPE_TEMPLATE, providerAdapter)
        builder.setResourceProvider(LynxProviderRegistry.LYNX_PROVIDER_TYPE_DYNAMIC_COMPONENT, providerAdapter)
    }
}
