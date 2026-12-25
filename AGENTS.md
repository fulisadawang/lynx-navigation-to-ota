# AGENTS.md — Aloka Lynx (`com.aloka.lynx` `v1.2.0`)

> 本文件是 `lynx-navigation-to-ota` 仓库根级 AI Agent 路由规则，同时服务于两类场景：
> - **A. 外部业务工程接入 Aloka Lynx SDK 的 AI Agent**
> - **B. 维护本仓库原生/前端/工具链源码的 AI Agent**
>
> 请先判断你当前所处的任务类型，再按对应分区执行。

---

## A. 外部接入 Aloka Lynx SDK 的 AI Agent（推荐工作流）

当你的任务是在**外部业务 App（Android / iOS / ReactLynx）**中集成或开发 Aloka Lynx `v1.2.0` 功能时：

### 1. 先加载知识与工具（零幻觉优先）
- **优先使用 MCP Server**（若已挂载 `@aloka-lynx/mcp`）：
  - 查文档与 API：`aloka_search_docs`
  - 查 38 个 `AngularLynx*` 原生能力与 40 域 Capacitor 对应的 Subspec / `Info.plist` / Android 权限：`aloka_list_capabilities`
  - 查 `<Canvas>` / `<LynxMap>` / `<LynxMapMarker>` / `<markdown>` / Charts / Glass 精确 Props：`aloka_get_component_spec`
  - 生成双端合规宿主胶水：`aloka_generate_host_integration`
  - 扫描 ReactLynx 页面代码拦截 PrimJS 暗雷：`aloka_check_primjs_code`
- **加载官方 Skills（位于 `skills/` 与 `.agents/skills/`）**：
  - 宿主接入 / 脚手架 / Subspecs：[skills/aloka-lynx-host-integration/SKILL.md](skills/aloka-lynx-host-integration/SKILL.md)
  - ReactLynx 页面 / PrimJS / `<markdown>` / Charts / Canvas：[skills/aloka-lynx-page-authoring/SKILL.md](skills/aloka-lynx-page-authoring/SKILL.md)
  - 38 原生能力 / Capacitor / 高德地图：[skills/aloka-lynx-native-capabilities/SKILL.md](skills/aloka-lynx-native-capabilities/SKILL.md)
  - OTA Store v3 / Doctor 排障 / 隐私与过审红线：[skills/aloka-lynx-ota-and-doctor/SKILL.md](skills/aloka-lynx-ota-and-doctor/SKILL.md)
- **直接阅读机器索引**：[llms.txt](llms.txt)（精简路由）与 [llms-full.txt](llms-full.txt)（全量单文件 API 圣经）。

### 2. 接入铁律（不可违反）
1. **两阶段隐私合规初始化**：
   - Android：隐私弹窗同意前仅调 `LynxHost.prepare(this) { ... }`（严格 0 I/O、0 网络、0 `ANDROID_ID`、0 AMap）；用户同意后再调 `LynxHost.activate(LynxPrivacyConsent(...))`。
   - iOS：隐私同意前仅调 `LynxHost.prepare { config in ... }`（真实属性为 `config.navigationController`、`config.amap(apiKey:)`、`config.configureOTA(...)`，**不存在** `navigationControllerProvider`）；同意后再调 `LynxHost.activate(consent:)`；`LynxHost.handleOpenURL(url)` 返回 `Void`。
2. **按需引入与防 App Store `ITMS-90683`**：
   - Android 使用 BOM `com.aloka.lynx:lynx-bom:1.2.0`，仅在需要地图的渠道添加 `lynx-map-android`，`lynx-debug-tool-android` 仅用 `debugImplementation`。
   - iOS 默认只装 `LynxShellKit/Core` + `LynxCapacitorKit/Core`；启用任何权限 Subspec（`Media`/`Location`/`Biometrics`/`Bluetooth`/`NFC`/`ContactsCalendar`/`Accounts`/`Tracking`）必须同步在 `Info.plist` 补齐对应 `NS*UsageDescription`；`LynxShellDebugKit` 仅限 `:configurations => ['Debug']`。
3. **版本对齐与 PrimJS 安全**：
   - 前端 `@aloka-lynx/*` 统一 `^1.2.0`（`peerNativeSdk: ">=1.2.0 <2.0.0"`）。
   - 严禁 `new URL(...)`、inline `flex: 1` 简写、`<markdown animation-velocity={<=10}>`、浏览器 `window`/`document`、`<LynxMapMarker>` 内 `rotate(45deg)` 尖角、未保护的 ES2022 API。
4. **每次改动后必须执行 Doctor 验收**：
   ```bash
   npx @aloka-lynx/doctor --dir <project-root> --strict
   # 若需自动机读修复：
   npx @aloka-lynx/doctor --dir <project-root> --strict --check-ai --json
   ```

---

## B. 维护本仓库源码的 AI Agent（子模块路由与全仓门禁）

当你直接修改本仓库源码时，**必须先读取对应子模块的局部 `AGENTS.md`**（局部规则细化各端编译、生命周期与协议边界；与本文件冲突时以本文件红线为准）：

| 子模块目录 | 局部规则文件 | 核心职责 |
| --- | --- | --- |
| `android/lynx-shell/` | [android/lynx-shell/AGENTS.md](android/lynx-shell/AGENTS.md) | Android `LynxHost`、Router、Activity 容器、OTA Store v3、转场、XElement |
| `android/lynx-capacitor/` | [android/lynx-capacitor/AGENTS.md](android/lynx-capacitor/AGENTS.md) | Android 40 域 / 146 方法 `LynxCapacitorModule` 与 `AngularLynx*` |
| `ios/LynxShellKit/` | [ios/LynxShellKit/AGENTS.md](ios/LynxShellKit/AGENTS.md) | iOS `LynxHost`、UIKit Router、容器、`OtaIOSSDK`、Canvas/WebGL |
| `ios/LynxMapKit/` | [ios/LynxMapKit/AGENTS.md](ios/LynxMapKit/AGENTS.md) | iOS 独立高德 `<lynx-map>` / `<lynx-map-marker>` 与搜索定位 Pod |
| `ios/LynxCapacitorKit/` | [ios/LynxCapacitorKit/AGENTS.md](ios/LynxCapacitorKit/AGENTS.md) | iOS 10-Subspec 权限隔离 `LynxCapacitorKit` 与 `AngularLynx*` |
| `harmony/lynx_shell_kit/` | [harmony/lynx_shell_kit/AGENTS.md](harmony/lynx_shell_kit/AGENTS.md) | HarmonyOS Shell HAR、ArkUI `LynxContainer`、OTA Store v3 |
| `harmony/lynx_capacitor_kit/` | [harmony/lynx_capacitor_kit/AGENTS.md](harmony/lynx_capacitor_kit/AGENTS.md) | HarmonyOS Capacitor HAR 原生能力实现 |

### 全仓静态门禁与自动化检查（按修改范围必跑）

```bash
# 1. 全仓三端 & Android/iOS 静态一致性门禁
python3 scripts/static_check.py
python3 scripts/static_check_android_ios.py

# 2. LynxCapacitor 40 域 / 146 方法语义与顺序门禁
python3 scripts/verify_lynx_capacitor_semantics.py

# 3. Debug Tool Release 生产剥离验证
python3 scripts/check_debug_tool_release.py

# 4. OTA Store v3 Golden Fixture 验证
node scripts/verify-ota-store-v3-fixture.mjs

# 5. CLI / Doctor / MCP / Skills 单元测试
node --test packages/create-aloka-lynx/test/cli.test.mjs \
            packages/lynx-doctor/test/doctor.test.mjs \
            packages/lynx-mcp/test/mcp.test.mjs \
            packages/lynx-skills/test/skills.test.mjs
```

### 仓库不可破坏红线（Hard Red Lines）

1. **冻结 OTA Bundle 与 Golden Fixture 不可破坏**：禁止随意改写已冻结的 OTA 测试 Bundle、Store v3 状态机语义与 `OTA_SERVER_API_CONTRACT.md` 线协议；任何 OTA 变更必须通过 `scripts/verify-ota-store-v3-fixture.mjs` 及三端 Store v3 单测。
2. **40 域 / 146 方法 canonical 顺序不可漂移**：`LynxCapacitorModule` 的 40 个域、146 个方法名与顺序在 Android、iOS、HarmonyOS 与 `packages/lynx-bridge/src/capacitor.ts` 中保持严格契约，禁止删改或重排既有域/方法。
3. **零密钥入库**：严禁将真实高德 API Key、OTA `clientToken`、GitHub PAT、阿里云 OSS 凭证、签名 keystore/证书写入任何源码、文档、测试或样例配置；示例一律使用占位符或环境变量。
4. **隐私两阶段零偷跑**：`LynxHost.prepare` 绝不允许触发 `LynxEnv`、Fresco、高德隐私/Key、磁盘 I/O、网络请求、读取 `ANDROID_ID` 或覆盖全局 `CookieHandler`。
5. **Debug 能力零泄漏至 Release**：`android/lynx-debug-tool` 与 `ios/LynxShellDebugKit` 必须保持编译期隔离，任何修改不得破坏 `scripts/check_debug_tool_release.py`。
6. **诚实汇报验证边界**：未在真实设备或对应构建工具链上实际编译/运行的改动（尤其是 HarmonyOS），不得宣称已完成真机验收。

---

## 关键索引文档

- 快速上手：[docs/ALOKA_LYNX_QUICKSTART.md](docs/ALOKA_LYNX_QUICKSTART.md)
- AI Agent 集成指南：[docs/AI_AGENT_INTEGRATION.md](docs/AI_AGENT_INTEGRATION.md)
- 架构与代码索引：[ARCHITECTURE.md](ARCHITECTURE.md) / [PROJECT_MAP.md](PROJECT_MAP.md)
- 验证手册：[VALIDATION.md](VALIDATION.md) / [SECURITY.md](SECURITY.md)
