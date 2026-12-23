# 版本与兼容性说明

## 默认组合

| 平台 | Lynx / PrimJS | Service / XElement | 默认启用 |
|---|---|---|---:|
| Android | Lynx/Service/XElement `4.3.0`；PrimJS `4.3.0` | 同左 | 是 |
| iOS | Lynx/Service/XElement `4.3.0`；PrimJS `4.3.0` | 同左 | 是 |
| HarmonyOS | Lynx/Service/XElement `4.2.0`；PrimJS `4.2.1` | OHPM 官方包 | 是 |
| Sparkling Playground UI | `main` 源码参考 | iOS 默认首页，重新构建为 Lynx 4.1 Bundle | 否 |
| Sparkling Native Runtime | `main` 源码参考 | 不加入默认主链路 | 否 |

HarmonyOS 当前使用官方 Lynx/Service/XElement `4.2.0` OHPM 包和 PrimJS `4.2.1`；模块依赖与根 `parameter.json` 保持同版，Gfx 由根工程 override 指向本地 HAR，不能把 Android Maven 坐标机械改写成不存在的 Harmony 包。

## Bundle、Runtime、Shell 与 OTA 边界

四层职责必须分开。`*.lynx.bundle` 是前端构建产物，Runtime（Lynx、PrimJS、Service）只负责
解析并执行已交付的字节，Shell 负责原生容器、生命周期、NativeModules 和页面栈，OTA
客户端负责选择和提交 Bundle。OTA Server/CI 只负责发布元数据与 CDN 字节，不能把 Admin
接口、发布凭证或回滚操作放进 App。

| 来源 | 业务输入 | 物理位置 | 是否进入 OTA Store |
|---|---|---|---:|
| Direct | `assets://`、`local://`、裸文件名或完整 HTTPS URL | App 资源或 URL | 否 |
| Embedded | `lynxAppId + bundleName`，命中随包 Manifest | APK assets、App Bundle 或 Harmony rawfile | 作为 baseline 注册，可在无远程配置时直接读取 |
| OTA | `lynxAppId + bundleName`，命中已提交 Release | App 私有 Store 的 current/previous/candidate | 是 |

Direct 的 HTTPS URL 即使带有 `appId` 查询参数也保持 Direct 语义。Embedded 的 `releaseId`、
`bundlePath`、size 与 SHA-256 来自随包 Manifest，Shell 不按目录扫描猜测业务身份。OTA
必须先完成 selection、Manifest、下载、size/SHA 校验和原子激活，Shell 才能把已确认资源交给
Runtime。路由层的延迟打开只表示页面何时解析 Bundle，不表示 OTA 分包、增量发布或独立
Store 版本。

版本字段的职责如下，不能互相推导或混用：

| 字段 | 所属层 | 作用 |
|---|---|---|
| `version` / `appVersion` / `versionName` | 宿主展示与诊断 | 人类可读的应用版本 |
| `versioncode` / `versionCode` | 宿主兼容选择 | 原生包单调构建码，十进制字符串 |
| `lynxSdkVersion` | Runtime 兼容选择 | 当前实际 Lynx Runtime 的稳定版本 |
| `appId` / `lynxAppId` | 业务 Bundle 身份 | OTA Store、Manifest 和灰度 scope 的隔离键 |
| `bundleName` | 页面资源逻辑地址 | Manifest 内的 Bundle 名称或相对 `bundlePath`，不是 URL 或文件绝对路径 |

`versioncode` 必须来自目标原生包，`lynxSdkVersion` 必须来自实际链接的 Runtime。发布或回滚
证据至少要同时保留目标 scope、releaseId/releaseSequence、policyRevision、平台构建码范围、
Bundle path、size、SHA-256，以及 latest/Manifest 回读和最终 current/previous State 回读。
构建成功或 CDN URL 可访问都不能单独证明 OTA 已发布或回滚成功。

## XElement 边界

- Android：`xelement` 聚合产物 + Input、Overlay、ViewPager、ScrollCoordinator、SVG、Markdown、Refresh、BlurView、WebView、Video；AnimaX 宿主接入由独立分支维护；官方聚合器可能携带其传递依赖。
- iOS：`Behavior` + 现有组件和 Video subspec；AnimaX 因 iOS 13/SSZipArchive 兼容问题延期；
- HarmonyOS：核心 Registry 加 BlurView、Input、Markdown、Overlay、Refresh、ScrollCoordinator、SVG、ViewPager、WebView、Video 共十类。

Video 是 4.1 的实验性组件，Android/iOS/HarmonyOS 均按官方依赖接入；AnimaX 不进入本升级分支，详见 [XELEMENT_INTEGRATION.md](XELEMENT_INTEGRATION.md)。

## HarmonyOS 工程边界

官方 Explorer 是源码仓内工程：包含本地模块 override、多个本地 `srcPath`、GN/Hvigor 插件和 CMake。当前业务壳使用已经发布的 OHPM 包，因此删除：

- `file:../../platform/harmony/...` override；
- Lynx Core 本地模块；
- `externalNativeOptions`；
- GN Bundle/Core 构建插件；
- Scanner、Recorder、UITest、Showcase。

保留的兼容基线：

- HarmonyOS SDK `5.0.1(13)`；
- Stage 模型；
- 建议 DevEco Studio `5.0.13.200+`；
- `@ohos/imageknifepro 1.0.9`。

## 为什么不直接编入 Sparkling main

本次不把 Sparkling iOS 原生依赖与 Lynx 4.1 混装。iOS 默认首页只复刻其 ReactLynx
页面结构，并使用当前工程锁定的 Lynx 4.1 前端工具链重新构建；原生能力全部直接调用
手写的 `NativeModules.LynxShellModule`。

`android/integration/sparkling` 与 `ios/Integration/Sparkling` 中的 `.sample` 不参与默认编译。HarmonyOS 当前没有复制一个未经官方验证的 Sparkling Runtime 适配层。
