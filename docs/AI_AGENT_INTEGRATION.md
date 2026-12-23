# AI Agent 接入指南：让你的 AI 助手瞬间精通 Aloka Lynx `v1.2.0`

Aloka Lynx `v1.2.0` 原生面向 AI 辅助研发设计，内置 **Agent Skills**、**零依赖本地 MCP Server**、**AI-Ready 项目脚手架** 以及 **`llms.txt` / `llms-full.txt`** 四层机器可读能力。无论团队使用 **Claude Code**、**Cursor**、**Antigravity**、**Codex** 还是任意通用 LLM，都可以通过以下 **4 种姿势**零幻觉完成双端接入、ReactLynx 页面开发与合规体检。

---

## 姿势 1：一键安装官方 Agent Skills（推荐所有存量项目）

官方在仓库内维护了 **4 套渐进式披露 Skill**（位于 `skills/`，并打包为可分发 Plugin `plugins/aloka-lynx/`）：

| Skill 名称 | 路径 | 覆盖场景 |
| --- | --- | --- |
| `aloka-lynx-host-integration` | [`skills/aloka-lynx-host-integration/SKILL.md`](../skills/aloka-lynx-host-integration/SKILL.md) | `create-aloka-lynx` 起新工程、Android BOM + `LynxHost.prepare/activate`、iOS 模块化 Subspec / SwiftPM + `NS*UsageDescription`、`lynx-doctor --strict` |
| `aloka-lynx-page-authoring` | [`skills/aloka-lynx-page-authoring/SKILL.md`](../skills/aloka-lynx-page-authoring/SKILL.md) | ReactLynx 4.3 + PrimJS 避坑、原生 `<markdown>` SSE 打字机、`@aloka/lynx-ui` 6 类 SVG 图表与 Glass UI、`@aloka/lynx-canvas` 2D/WebGL2/Three.js |
| `aloka-lynx-native-capabilities` | [`skills/aloka-lynx-native-capabilities/SKILL.md`](../skills/aloka-lynx-native-capabilities/SKILL.md) | 38 个 `AngularLynx*` 原生模块、`@aloka/lynx-bridge`（40 域/146 方法 Capacitor）与 `@aloka/lynx-map` 高德地图 + 自定义 JSX `<LynxMapMarker>` |
| `aloka-lynx-ota-and-doctor` | [`skills/aloka-lynx-ota-and-doctor/SKILL.md`](../skills/aloka-lynx-ota-and-doctor/SKILL.md) | `@aloka/lynx-doctor --json` 自动修复闭环、Debug `Doctor` Tab、OTA Store v3 与 App Store `ITMS-90683` / 隐私机审红线 |

### 安装命令（任选其一）

```bash
# 方式 A：通过通用 skills CLI 直接从 GitHub 安装全部官方 Skills
npx skills add fulisadawang/lynx-navigation-to-ota

# 方式 B：通过官方零依赖 CLI 安装到当前业务工程（支持 Claude Code / Cursor / Antigravity / Codex）
npx @aloka/lynx-skills install --dir .

# 同时自动写入/无损合并 .mcp.json 与 .cursor/mcp.json（不覆盖已有 MCP Server）
npx @aloka/lynx-skills install --dir . --agent all --with-mcp

# 仅针对单个 IDE 安装，或查看内置 Skill 列表
npx @aloka/lynx-skills list
npx @aloka/lynx-skills install --dir . --agent cursor --with-mcp
```

> 使用 **Antigravity** 或 **Claude Code Plugin** 的团队，也可以直接加载仓库中的 [`plugins/aloka-lynx/`](../plugins/aloka-lynx/README.md) 完整 Plugin Bundle（内置 4 套 Skills、`rules/AGENTS.md` 与 `mcp_config.json`）。

---

## 姿势 2：挂载官方 MCP Server（`@aloka/lynx-mcp`，零依赖 Stdio）

`@aloka/lynx-mcp` 是零第三方 npm 依赖的本地 Stdio MCP Server（Node 18/20/22+ ESM，冷启动 `< 50ms`，兼容 NDJSON 与 `Content-Length` 两种 stdio framing），让 Agent 可以**实时调用确定性工具**查能力、生成双端接入代码、跑 Doctor 与静态拦截 PrimJS 暗雷。

### 各客户端一键配置

#### Claude Code（项目根 `.mcp.json`）

```json
{
  "mcpServers": {
    "aloka-lynx": {
      "command": "npx",
      "args": ["-y", "@aloka/lynx-mcp"]
    }
  }
}
```

#### Cursor（项目根 `.cursor/mcp.json`）

```json
{
  "mcpServers": {
    "aloka-lynx": {
      "command": "npx",
      "args": ["-y", "@aloka/lynx-mcp"]
    }
  }
}
```

#### Antigravity（`mcp_config.json`）

```json
{
  "mcpServers": {
    "aloka-lynx": {
      "command": "npx",
      "args": ["-y", "@aloka/lynx-mcp"]
    }
  }
}
```

### 7 个 MCP Tools 速查表

| Tool 名称 | 核心输入参数 | 作用与确定性产出 |
| --- | --- | --- |
| `aloka_search_docs` | `{ query, limit? }` | 跨 `@aloka/lynx-*`、`LynxHost`、Subspecs、组件、38 原生模块、CLI 与 PrimJS 暗雷做打分检索 |
| `aloka_list_capabilities` | `{ category?, platform?, search? }` | 列出 38 个 `AngularLynx*` 与 40 域 Capacitor 概要，精确返回 NPM 导入、iOS Subspec、`NS*UsageDescription` 与 Android 权限 |
| `aloka_get_component_spec` | `{ component }` | 返回 `<Canvas>`、`<LynxMap>`、`<LynxMapMarker>`、`<markdown>`、6 类 SVG 图表、`GlassCard`/`GlassSurface` 的完整 Props/Events/UIMethods 与可粘贴 TSX |
| `aloka_generate_host_integration` | `{ platform, packageName, appName?, features }` | 针对 `"android" \| "ios" \| "both"` 确定性生成 BOM `build.gradle.kts`、`Application.kt`、最小权限 `AndroidManifest.xml`、模块化 `Podfile`、`AppDelegate.swift` 与 `Info.plist` XML |
| `aloka_scaffold_project` | `{ targetDir, appName?, packageName?, features? }` | 调用 `create-aloka-lynx` 在 `targetDir` 生成完整 Android + iOS + ReactLynx + AI-Ready 三端工程 |
| `aloka_run_doctor` | `{ projectDir, strict?, checkAi? }` | 调用 `@aloka/lynx-doctor` 静态体检，返回 PASS/WARN/FAIL 及可直接应用的 `targetFile` / `fixSnippet` |
| `aloka_check_primjs_code` | `{ code, filename? }` | 静态扫描 ReactLynx TSX/TS，精准拦截 8 类高频 PrimJS/Lynx 4.3 运行时暗雷与疑似硬编码密钥 |

### 4 个内置 MCP Resources

- `aloka://docs/llms-txt` — `llms.txt` 精简文档索引
- `aloka://docs/quickstart` — `docs/ALOKA_LYNX_QUICKSTART.md` 双模式上手手册
- `aloka://catalog/capabilities` — 38 个原生能力 + 40 域 Capacitor 结构化 JSON 全集
- `aloka://catalog/primjs-pitfalls` — PrimJS / ReactLynx 4.3 必避暗雷清单

---

## 姿势 3：一键生成 AI-Ready 新项目（`create-aloka-lynx`）

使用 `create-aloka-lynx` 初始化新项目时，**默认开启 AI-Ready 模式**（如不需要可追加 `--no-ai`）：

```bash
npx create-aloka-lynx my-app \
  --package com.myorg.app \
  --features core,map,media \
  --yes
```

脚手架会自动根据所选 `--features` 在目标工程根目录生成 **5 个定制化 AI 协作文件**：

```text
my-app/
├── AGENTS.md                           # 定制化架构索引：已选 features、LynxHost 位置、Podfile Subspecs、PrimJS 铁律
├── CLAUDE.md                           # Claude Code 极简入口，引导加载 AGENTS.md、专属 Skill 与 MCP
├── .cursor/rules/aloka-lynx.mdc        # Cursor 持久规则（alwaysApply: true）
├── .mcp.json                           # 预配置 @aloka/lynx-mcp MCP Server
├── .agents/skills/aloka-lynx/SKILL.md  # 项目级专属 Skill（含本工程特性速查与扩展流程）
├── android/
├── ios/
└── web/
```

随后可随时运行带 AI 体检与机器自愈 JSON 的 Doctor 闭环：

```bash
npx @aloka/lynx-doctor --dir my-app --strict --check-ai --json
```

每条异常检查都会输出 `targetFile` 与 `fixSnippet`，AI Agent 读取 JSON 后可直接定位文件并修复，直到返回 `ok: true`。

---

## 姿势 4：直接喂给任意 LLM / Cursor `@Docs` / Context7

如果所在环境无法安装 MCP 或 CLI（例如网页版 ChatGPT / Claude / Gemini、企业内网助手、Cursor `@Docs` 或 Context7），直接提供仓库根目录的两份标准文本索引即可：

- **精简导航索引（`llmstxt.org` 规范）**：[`llms.txt`](../llms.txt)
  - 远端直链：`https://raw.githubusercontent.com/fulisadawang/lynx-navigation-to-ota/main/llms.txt`
- **全量单文件 API 圣经（高密度机器可读）**：[`llms-full.txt`](../llms-full.txt)
  - 远端直链：`https://raw.githubusercontent.com/fulisadawang/lynx-navigation-to-ota/main/llms-full.txt`

在 Cursor 中通过 `Settings -> Features -> Docs -> Add new doc` 填入上述直链，对话时输入 `@Docs` 即可随时检索。

---

## 5 条即拷即用的高命中率 Agent Prompt 模板

### 模板 1：存量 Android + iOS 原生工程零胶水合规接入

```text
请使用 Aloka Lynx v1.2.0 为当前工程接入 Lynx 宿主能力（包名 com.myorg.app，需要特性：core, map, media）：
1. 先调用 aloka_generate_host_integration（或阅读 llms-full.txt）获取准确依赖与 API 签名；
2. Android 使用 com.aloka.lynx:lynx-bom:1.2.0 与两阶段 LynxHost.prepare/activate，严禁在隐私同意前触发网络、I/O 或高德初始化，并确保 LynxShellActivity 保持 exported=false；
3. iOS 使用模块化 Podfile（LynxShellKit Core+Map、LynxCapacitorKit Core+Media、Debug 专属 LynxShellDebugKit），同步补齐对应 Info.plist NS*UsageDescription，AppDelegate 使用真实的 config.navigationController / config.amap(apiKey:) / LynxHost.handleOpenURL(url)；
4. 所有 Key/Token 通过环境变量或 BuildConfig 注入，严禁硬编码；
5. 改完后运行 `npx @aloka/lynx-doctor --dir . --strict --json` 并自动修复所有 WARN/FAIL 直到全绿。
```

### 模板 2：开发 AI 流式对话页（原生 `<markdown>` 打字机 + SSE）

```text
请在 web/ 下基于 Aloka Lynx v1.2.0 新增一个 AI 流式对话页面：
1. 调用 aloka_get_component_spec({ component: "markdown" }) 确认原生 <markdown> 属性与 UIMethods；
2. 网络流使用 @aloka/lynx-web-standards 的 LynxEventSource 或 streamFetch + LynxTextDecoder；
3. <markdown> 开启 animation-type="typewriter"、animation-velocity={120}（单位 chars/s，严禁 <=10）、typewriter-dynamic-height={true}，并提供 pauseAnimation / resumeAnimation 控制按钮；
4. 顶部安全区使用 getSafeAreaInsetsFromGlobalProps() 且按 isAndroid && hasNativeNavBar ? 0 : insets.top 避免 Android 双重顶距；
5. 写完后调用 aloka_check_primjs_code 扫描页面 TSX，确认 0 PrimJS 暗雷。
```

### 模板 3：开发高德地图 + 自定义 JSX 气泡大头针页面

```text
请使用 @aloka/lynx-map 编写一个门店分布地图页：
1. 调用 aloka_get_component_spec({ component: "LynxMap" }) 与 aloka_get_component_spec({ component: "LynxMapMarker" })；
2. 使用 <LynxMap ref={mapRef}> 承载地图，并通过声明式子元素 <LynxMapMarker> 渲染自定义 JSX 价格气泡（保持 flatten={false}，严禁使用 rotate(45deg) 尖角以防 Android 离屏伪影）；
3. 点击卡片切换选中态后调用 markerRef.current?.refreshMarker() 刷新原生气泡快照，并通过 mapRef.current?.fitBounds(...) 居中视野；
4. 最后用 aloka_check_primjs_code 校验 TSX，确保无 inline flex:1 与无硬编码高德 Key。
```

### 模板 4：构建跨端数据看板与 Liquid Glass 悬浮卡片

```text
请基于 @aloka/lynx-ui 为当前 ReactLynx 工程构建一个收益趋势看板页：
1. 使用 AreaChart 与 BarChart 渲染纯 SVG 矢量图表（确保已加载 primjs-compat，不直接依赖未垫片的 ES2022 方法）；
2. 顶部切换栏使用 GlassPillBar，摘要指标卡片使用 GlassContainer + GlassCard（自适应 iOS 26+ Liquid Glass / iOS 15-25 毛玻璃 / Android 半透明降级）；
3. 所有布局 flex 均展开为 flexGrow: 1, flexShrink: 1, flexBasis: '0%'；
4. 完成后调用 aloka_check_primjs_code 验证无 PrimJS 兼容问题。
```

### 模板 5：存量工程一键自愈体检与 PrimJS 暗雷清零

```text
请对当前工程执行一次完整的 Aloka Lynx v1.2.0 健康体检与自动修复：
1. 调用 aloka_run_doctor({ projectDir: ".", strict: true, checkAi: true })（或执行 `npx @aloka/lynx-doctor --dir . --strict --check-ai --json`）；
2. 按每条 FAIL/WARN 返回的 targetFile 与 fixSnippet 逐项修复（重点核对跨端版本对齐、iOS NS*UsageDescription、PrivacyInfo.xcprivacy 与 Android 隐私两阶段初始化）；
3. 对 web/src/ 下的核心页面调用 aloka_check_primjs_code，修复所有 PrimJS 运行时隐患；
4. 重新运行 `npx @aloka/lynx-doctor --dir . --strict --check-ai` 确认退出码为 0 后汇报修改清单。
```

---

## 延伸阅读

- [Aloka Lynx v1.2.0 双模式快速上手指南](ALOKA_LYNX_QUICKSTART.md)
- [仓库根 AGENTS.md](../AGENTS.md)
- [llms.txt](../llms.txt) · [llms-full.txt](../llms-full.txt)
- [Lynx 线程契约（MTS / BTS）](lynx-threading-contract.md)
