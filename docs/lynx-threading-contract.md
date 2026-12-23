# Lynx 双线程职责契约

本文冻结 Playground 与三端 Shell 在主线程、后台 JavaScript 线程和原生宿主之间的职责边界。
它服务于 P0-3 线程审查与后续验收，不新增 API、运行时门禁、错误码或状态转换。

## 1. 适用范围与证据等级

本契约以以下事实源为准

- `ARCHITECTURE.md` 规定容器、Router、Runtime、Native Element 和 OTA 的分层。
- `BRIDGE_CONTRACT.md` 规定 `LynxShellModule`、存储、媒体、导航和 OTA 健康回执。
- `NAVIGATION_README.md` 与 `TRANSITIONS_README.md` 规定原生导航和转场的线程所有权。
- `playground/src/typing.d.ts` 声明页面可见的 `NativeModules` ABI。
- `playground/src/lib/navigation.ts` 是页面导航 wrapper 的真实调用路径。
- `playground/src/native-elements/location/index.ts`、`search/index.ts` 使用 `background-only`。
- `playground/src/pages/transition-detail/App.tsx` 与 `map-bottom-sheet/App.tsx` 是双线程动画示例。

文档中的结论分为三类

| 标记 | 含义 |
| --- | --- |
| **契约** | 代码应遵守的职责边界。违反时需要回到对应线程或原生层处理。 |
| **静态证据** | 当前源码、类型声明或既有协议能直接支持的结论。 |
| **待运行验证** | 需要设备、模拟器、Trace、日志或真实 Bundle 才能确认的结论。本次文档任务不执行编译和设备运行。 |

源码中出现线程标记只构成静态线索。`import 'background-only'`、`'background only'`、`'main thread'`、`runOnBackground` 和 `runOnMainThread` 不能单独证明宿主已经在目标线程执行，运行结论必须有独立的运行态证据。

## 2. 线程模型

```text
Lynx UI / main thread
    ├─ main-thread 事件处理器
    ├─ MainThread.Element 引用与样式修改
    ├─ Native Element 宿主 View 的布局、手势和转场协调
    └─ 平台 UI / Router / LynxView 生命周期
              │  runOnBackground / callback / event
              ▼
后台 JavaScript runtime
    ├─ ReactLynx 组件逻辑与状态
    ├─ 低频事件、计时器和异步结果
    ├─ NativeModules wrapper
    ├─ SelectorQuery 对 Native Element 的方法调用
    └─ OTA 健康、导航和媒体业务信号
              │  JSON、字符串、数字、布尔值和数组/对象快照
              ▼
三端原生宿主
    ├─ NativeModule 参数解析与结果封装
    ├─ Router、转场、权限和系统 UI
    ├─ 网络、磁盘、SHA、媒体和地图 Provider 的异步任务
    └─ OTA Runtime / Store / lease / State
```

这里的主线程指 Lynx UI 线程以及其对应的平台 UI 主线程。后台 JavaScript runtime 指页面脚本执行异步业务逻辑的线程上下文。原生网络、磁盘、SHA、媒体和 OTA 任务可以继续使用各平台自己的工作线程或任务池，不能把这些任务等同于页面后台 JavaScript runtime。

## 3. 职责矩阵

| 领域 | 主线程职责 | 后台 JavaScript 职责 | 原生宿主职责 | 线程边界上的数据 |
| --- | --- | --- | --- | --- |
| ReactLynx 组件与状态 | 响应 Lynx UI 事件和布局调度 | 执行组件逻辑、React state、effect、计时器和低频事件回调 | 提供 LynxView 生命周期与 GlobalProps | 仅传递可序列化值和不可变快照 |
| 高频手势与页面动画 | 在 `main thread` handler 中读取触点、更新 `MainThread.Element` 样式和动画进度 | 在手势结束后提交业务状态或调用 `runOnBackground` | 承载平台 UI、原生手势和转场 coordinator | 触点数字、偏移量、布尔状态和有限字符串 |
| `NativeModules` | 禁止直接读取或调用 | 通过 wrapper 或明确的后台函数调用 `NativeModules.LynxShellModule`、定位、搜索和媒体 Module | 解析参数、切换到平台 UI/工作线程、执行能力并回调 | JSON 字符串、普通对象、数组、基本类型和错误码 |
| Native Elements | 维护宿主 View 布局、触摸、绘制和 UI 方法执行 | 通过 JSX props/events 和 `lynx.createSelectorQuery().invoke()` 使用 Native Element | 注册 Element、绑定 Provider、执行地图/媒体等平台 API | props、事件 detail、SelectorQuery 结果，不能传活体平台对象 |
| 页面导航 | 由平台主线程维护 Activity、UIViewController、NavDestination 和原生栈 | 组装 URL/options，发起 wrapper 调用，消费 callback 与终态事件 | 处理 launch mode、栈事务、结果、恢复、手势、转场和页面生命周期 | route/options JSON、entry/session/routeKey、一次性结果 |
| 网络与媒体 | 不执行网络、磁盘或大对象编码 | 发起异步 Module 调用并处理成功/失败结果 | Android 使用 OkHttp 等平台实现，iOS 使用 URLSession 等平台实现，Harmony 使用有界任务池，负责取消和生命周期 | URL/options JSON、文件路径或 URI、有限结果快照 |
| OTA | 只承载页面显示与必要的 UI 状态 | 在业务初始化完成后调用 `markOtaHealthy`，处理页面版本和错误展示 | 选择 current/candidate、下载校验、提交 State、lease、回滚和 GC | `lynxAppId`、`bundleName`、releaseId、健康结果与错误原因 |
| 声明式原生转场 | 测量元素、处理几何、快照、progress、手势取消和最终栈提交 | 只声明 selector/key/ready 和路由参数，不逐帧传坐标 | 由单一 coordinator 拥有 push、pop、fallback、系统 Back 和交互终态 | selector/key、transition descriptor、transactionID、终态事件 |
| 数据复制与生命周期 | 持有 UI 线程专属 Element 引用和动画临时状态 | 持有 React 状态、普通 ref 和跨线程参数快照 | 持有 LynxView、Provider、lease、平台对象和任务句柄 | 跨线程只复制可序列化快照，销毁后丢弃过期回调 |

## 4. 主线程规则

### 4.1 允许的操作

- 读取触摸事件中的有限数值，并更新 `useMainThreadRef` 指向的 `MainThread.Element` 样式。
- 执行不依赖 Bridge 的边界计算、吸附计算和动画进度计算。
- 让原生转场 coordinator 读取真实 Window/UIView/Activity 几何并提交栈终态。
- 通过 `runOnBackground` 把低频业务动作交给后台 JavaScript runtime。

`transition-detail` 的下拉关闭在主线程改变 surface 的 `transform`，手势完成后调用 `runOnBackground(scheduleHeroCloseAfterGesture)`。`map-bottom-sheet` 的吸附动画同样在主线程设置 transform，后台回调再提交 React 状态与地图 camera。

### 4.2 禁止的操作

- 主线程脚本不得读取或调用 `NativeModules`，包括导航、存储、媒体、定位、搜索和 OTA 方法。
- 主线程脚本不得把每一帧动画交给普通异步 NativeModule。`worklet:on-frame` 的同步语义不能由普通 callback 往返替代。
- 主线程脚本不得直接调用网络、磁盘、权限弹窗或业务 Router。
- 主线程脚本不得把 `LynxView`、UIKit View、Android View、ArkUI 对象、Provider 实例或可变原生句柄写入跨线程参数。

## 5. 后台 JavaScript 规则

- React state、effect、计时器、低频事件处理和异步 callback 在后台 JavaScript runtime 执行。
- `playground/src/lib/navigation.ts` 的 `navigate`、`open`、`back`、`prepareRoute`、`markTransitionReady` 等 wrapper 必须从后台调用。wrapper 负责 URL、OTA 身份和结果码归一化，NativeModule 仍由宿主执行。
- `playground/src/native-elements/location/index.ts` 与 `search/index.ts` 以 `import 'background-only'` 声明后台职责。定位、搜索和媒体调用必须沿同一边界执行。
- Native Element 的高层 props 和事件由后台 React 逻辑消费。地图 `LynxMapRef` 通过 `lynx.createSelectorQuery().select().invoke()` 调用宿主方法，结果以 Promise 快照返回。
- 后台收到原生 callback 后，应保留明确错误码和失败状态。不得以空对象、空数组或默认成功状态掩盖 Bridge 错误。

`typing.d.ts` 只声明全局 `NativeModules` 形状，它没有为所有调用点提供线程类型检查。因此主线程禁用规则依赖代码评审、静态扫描和运行 Trace，当前不把类型声明解释成运行时保护。

## 6. NativeModules 与 Native Elements

### 6.1 NativeModules

页面侧稳定边界是 `NativeModules.LynxShellModule`。Android、iOS 和 HarmonyOS 由宿主手工注册 Module，页面 wrapper 不依赖 Sparkling autolink、codegen 或普通 Web DOM。原始 Module 回调使用 `code=0` 表示成功，Playground wrapper 的导航结果再归一化为 `code=1`。

NativeModule 负责参数解析、原生 UI 线程切换、异步任务生命周期和结果封装。Bridge callback 只表示该方法约定的阶段已经完成。例如导航 callback 表示事务已执行或提交，转场终态仍通过 `onRouteDone` 或 `onTransitionSettled` 判断。业务事件的 queued 回执只表示 Core 已 append，Provider、SDK、网络和后台交付需要单独证据。

### 6.2 Native Elements

Native Element 是 Lynx 元素与平台 View/Provider 的契约。页面只传可序列化 props，使用事件 detail 或 SelectorQuery 结果读取状态。地图等平台对象留在原生 adapter 内，页面不持有或跨线程传递地图 SDK 实例。

`MainThread.Element` 引用只用于主线程同步的样式或布局操作。`LynxMapRef` 是后台侧的异步方法包装，两种引用不能互换，也不能把其中任一种写入 NativeModule 参数。

## 7. 导航、网络与 OTA

### 7.1 导航

页面 wrapper 负责生成 `hybrid://lynxview_page` 或其它受支持 scheme，补充 locale、`lynxAppId`、`bundleName`、`route_key` 和 options。Router 负责真实页面栈，业务页面不直接创建或操作 `LynxView`。

主线程负责栈和系统 UI，后台 JavaScript 负责发起命令与消费结果。`back`、`popTo`、`closeAll`、`redirect`、`reLaunch`、`prepareRoute` 和结果消费均遵守此方向。旧页面、过期 Module、非栈顶页面和失效来源由原生返回协议错误，页面不通过重试或伪造成功绕过来源约束。

### 7.2 网络与媒体

页面后台只发起能力调用。实际 HTTPS、文件、SHA、图片解码、相册/相机、上传下载和地图 Provider 工作由原生 adapter 的异步任务执行。主线程只接收必要的 UI 结果或触发系统 UI，不能等待大文件、网络或编码完成。

Android 的媒体 Bridge 使用 OkHttp 和 App cache，iOS 使用 URLSession 和 temporary directory，HarmonyOS 对大文件、编码、大结果使用有界 TaskPool。异步完成某个 native 网络任务不代表整段宿主逻辑自动离开 UI 线程，平台实现仍需有独立线程证据。

### 7.3 OTA

OTA 是发行层，页面栈保持原生 Router 语义。命中本地 current 时，宿主先创建页面，后台定向检查由宿主生命周期与门控负责。缺包或损坏时由原生 Loading、latest-list、staging、size/SHA 校验和原子 State 提交流程处理。

页面后台在业务初始化与首屏业务信号可用后调用可选的 `markOtaHealthy`。该回调只表达业务健康确认的协议结果，不能单独证明下载、Provider、首屏渲染、网络交付、candidate promote 或设备验收。过期页面、旧 epoch 回调和旧 lease 不能借新身份写入导航或 OTA 状态。

## 8. 动画所有权

一次导航或页面动画只能有一个视觉 owner。

| 场景 | 视觉 owner | 页面线程职责 | 原生职责 |
| --- | --- | --- | --- |
| 默认 `animated=true` | 平台系统导航或原生默认 driver | 发起命令，消费终态 | 执行页面栈转场 |
| `routeType` 或非 `default` transition | 原生 coordinator | 提供 selector/key 和一次性 ready | 测量、快照、几何、progress、取消、fallback、最终栈提交 |
| `heroSheet` | 页面 Lynx surface | 主线程更新 transform，后台提交 close 等业务动作 | 提供透明承载层，退出动画完成后无动画移除 |
| `map-bottom-sheet` | 页面 Lynx surface 与 Native Map 的协调路径 | 主线程更新面板 transform，后台提交 snap 和 camera | 执行地图 Native Element 方法与平台 camera |

原生转场不能再叠加第二段 Activity、UIKit 或 ArkUI 系统动画。页面不能逐帧调用 NativeModules，也不能把屏幕坐标、活体 Element 或任意 `routeBuilder` 传给原生。`markTransitionReady` 表示业务内容已经稳定，最终终态仍由原生首帧、layout 和 selector 条件决定。

## 9. 数据复制、快照与生命周期

跨线程和跨 Bridge 的数据必须满足以下约束

- 只传 string、number、boolean、`null`、数组和普通 JSON object。需要时先复制成不可变快照。
- 传递前完成 URL、options、属性和结果的 JSON 编码。对象型 Android callback 使用 `Arguments.makeNativeMap` 等可编码容器。
- `MainThread.Element`、React ref、回调函数、Promise、LynxView、平台 View、地图 SDK 对象、Provider 和 lease 句柄都属于线程或宿主专属对象，不能复制进另一线程或写入 JSON。
- 回调带有页面、entry、generation、epoch 或 transaction 语义时，宿主先验证来源仍然有效，页面销毁后丢弃过期回调。
- 大结果、媒体字节和 Bundle 字节留在原生文件或 Provider 层，页面只接收受边界约束的 URI、路径、元数据或状态快照。

数据复制的正确性需要结合静态检查与运行态观察。看到 JSON 可编码只能说明传输形状成立，不能推出线程切换、生命周期取消、原子 State 提交或 Native Element 释放已经成功。

## 10. 可执行检查与验收清单

### 10.1 静态检查

在仓库根目录执行以下命令。它们只检查源码和文档，不替代运行验收。

```bash
# 检查所有显式线程标记、Bridge 入口和 Native Element 调用点
git grep -nE "background-only|background only|main thread|runOnBackground|runOnMainThread|NativeModules|createSelectorQuery" -- playground/src

# 单独列出主线程处理器和 Bridge 调用，逐项确认没有同一调用路径
git grep -nE "'main thread'|NativeModules\.|shellModule\(\)|runOnBackground" -- playground/src

# 检查文档空白和冲突标记
git diff --check
```

静态审查的通过条件如下

- `main-thread` handler 只处理触点、引用、样式和纯计算，不调用 `NativeModules`、Router、网络或磁盘。
- Bridge、导航、媒体、定位、搜索、存储和 OTA 调用位于后台函数、effect、低频事件或后台 wrapper 路径。
- Native Element 方法和平台对象没有跨线程写入 JSON、props 或 callback。
- 导航和转场只有一个动画 owner，页面没有逐帧 Bridge 往返。

### 10.2 运行验收建议

授权运行后按平台记录线程标识、页面/Bundle 身份、entry/session、请求数量、transactionID 和终态事件。

- 触发 `heroSheet` 下拉完成与取消，确认 transform 由主线程跟手，`close` 在后台调用，原生栈只提交一次。
- 触发 `map-bottom-sheet` 三档吸附，确认面板动画和地图 camera 没有逐帧 NativeModule 往返，销毁页面后没有迟到回调改写状态。
- 触发共享元素、Open Container、Back 完成与取消，确认几何和 progress 在原生主线程，页面只收到终态事件。
- 触发媒体、定位、搜索和 OTA 健康流程，分别记录 callback 错误码、取消、页面销毁和版本身份。不要把 queued、ready 或 callback 接受解释为网络、Provider、渲染或设备验收成功。
- 在 Android、iOS、HarmonyOS 各自的宿主 Trace 中确认 UI/Router 操作落在平台 UI 线程，网络、磁盘、SHA 和大对象编码不阻塞该线程。

本次任务已执行文档范围的静态阅读与 `git diff --check`。未执行编译、TypeScript 检查、设备运行、Trace、OTA 发布或 Native Element 真机验收。

## 11. 剩余风险

- `typing.d.ts` 对 `NativeModules` 只有形状声明，主线程禁用规则当前依赖约定和静态审查，没有统一的编译期线程类型门禁。
- 现有源码标记能指出预期执行方向，不能证明所有宿主版本和所有事件入口都正确切线程。
- 普通 NativeModule callback 无法提供 Skyline `worklet:on-frame` 的同步每帧语义，任意业务每帧函数仍需独立的 UI-thread Worklet 或声明式协议设计。
- 本文没有改变 `BRIDGE_CONTRACT.md`、TypeScript ABI、导航协议、OTA Store 或任何平台实现。平台线程、生命周期、转场视觉和大对象性能仍需按平台验收清单单独取证。
