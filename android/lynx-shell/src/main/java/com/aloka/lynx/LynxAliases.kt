package com.aloka.lynx

/**
 * `com.aloka.lynx` 统一公开类型别名，外部宿主只需 `import com.aloka.lynx.*`，
 * 无需感知底层历史内部包路径。
 */
typealias LynxRouter = com.example.lynxshell.LynxRouter
typealias LynxShell = com.example.lynxshell.LynxShell
typealias LynxOtaConfig = com.example.lynxshell.ota.LynxOtaConfig
typealias LynxOtaRuntime = com.example.lynxshell.ota.LynxOtaRuntime
typealias ActivityBundleRuntime = com.example.lynxshell.ota.ActivityBundleRuntime
typealias LynxPageRequest = com.example.lynxshell.model.LynxPageRequest
typealias LynxNavigationOptions = com.example.lynxshell.routing.LynxNavigationOptions
typealias LynxNavigationResult = com.example.lynxshell.routing.LynxNavigationResult
typealias LynxLaunchMode = com.example.lynxshell.routing.LynxLaunchMode
typealias AppHomeHandler = com.example.lynxshell.routing.AppHomeHandler
typealias SessionExitHandler = com.example.lynxshell.routing.SessionExitHandler
typealias LynxTabFragment = com.example.lynxshell.tab.LynxTabFragment
typealias LynxTabSpec = com.example.lynxshell.tab.LynxTabSpec
typealias LynxMonitor = com.example.lynxshell.monitoring.LynxMonitor
typealias MonitorConfig = com.example.lynxshell.monitoring.MonitorConfig
typealias DiagnosticProvider = com.example.lynxshell.monitoring.DiagnosticProvider
