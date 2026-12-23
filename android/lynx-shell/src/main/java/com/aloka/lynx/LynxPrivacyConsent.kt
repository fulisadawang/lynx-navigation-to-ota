package com.aloka.lynx

/**
 * 细粒度隐私合规授权载体。
 *
 * - [core]：核心 Lynx 容器与本地渲染授权（为 `false` 时拒绝进入 `ACTIVATED` 态）。
 * - [ota]：是否允许连接 OTA 服务同步远程 Bundle（为 `false` 时仅使用本地内置包）。
 * - [map]：是否允许初始化高德地图与定位 SDK（默认 `false`，需宿主显式同意后才触发高德隐私合规接口）。
 * - [capabilities]：是否启用原生系统能力扩展（`LynxCapacitorPlugin`）。
 * - [deviceId]：可选的宿主合规匿名设备标识（如 OAID/自有匿名 ID）；SDK 默认绝不私自读取 `ANDROID_ID`。
 */
data class LynxPrivacyConsent(
    val core: Boolean = true,
    val ota: Boolean = true,
    val map: Boolean = false,
    val capabilities: Boolean = true,
    val deviceId: String? = null,
)
