# `@aloka-lynx/mcp` (`v1.2.2`)

Official **zero-dependency local Stdio Model Context Protocol (MCP) Server** for **Aloka Lynx SDK `v1.2.0`** (`peerNativeSdk: ">=1.2.0 <2.0.0"`).

Designed for **Claude Code**, **Cursor**, **Antigravity**, **Codex**, **Windsurf**, and any MCP `2024-11-05`-compliant AI coding agent—cold-starting in **< 50ms** on Node 20/22+ ESM with dual stdio framing support (**NDJSON** and **LSP `Content-Length`**).

## Quick Configuration

### Claude Code (`.mcp.json`) / Cursor (`.cursor/mcp.json`) / Antigravity (`mcp_config.json`)

```json
{
  "mcpServers": {
    "aloka-lynx": {
      "command": "npx",
      "args": ["-y", "@aloka-lynx/mcp"]
    }
  }
}
```

## Provided MCP Tools (7)

| Tool | Purpose |
| --- | --- |
| `aloka_search_docs` | Keyword-scored search across all `@aloka-lynx/*` packages (including `@aloka-lynx/bridge/react` and `@aloka-lynx/testing`), 2-layer `@lynx-js/lynx-ui` + Luna architecture, `LynxHost` Android/iOS APIs, CocoaPods Subspecs, components, 38 native modules, CLI tools, and PrimJS pitfalls. |
| `aloka_list_capabilities` | Lists all 38 `AngularLynx*` native modules + 40 `LynxCapacitor` domains (146 methods) with exact NPM imports, iOS `LynxCapacitorKit` Subspecs, `Info.plist` `NS*UsageDescription` keys, and Android permissions. |
| `aloka_get_component_spec` | Full props, events, imperative `UIMethods`, PrimJS notes, and copy-pasteable TSX examples for `<Canvas>`, `<LynxMap>`, `<LynxMapMarker>`, `<markdown>`, 6 SVG Charts, `GlassCard`/`GlassDock`/`GlassNavBar`, `LunaThemeProvider`, `StickToEnd`, `@aloka-lynx/bridge/react`, `@aloka-lynx/testing`, plus 2-layer routing specs for standard `@lynx-js/lynx-ui` primitives (`Button`, `Input`, `Dialog`, `Sheet`, `Tabs`, `Switch`, `Toast`, `Slider`, `Swiper`, `FeedList`, etc.). |
| `aloka_generate_host_integration` | Deterministic Android (`build.gradle.kts` BOM + `MainApplication.kt` `LynxHost.prepare/activate` + `MainActivity.kt` post-activation `LynxHost.onNewIntent` Deep Link forwarding + minimal `AndroidManifest.xml`) and iOS (`Podfile` Subspecs + `AppDelegate.swift` `LynxHost.handleOpenURL` + `Info.plist` `NS*UsageDescription` XML) host integration codegen. |
| `aloka_scaffold_project` | Generates a complete tri-platform Aloka Lynx project in `targetDir` via `create-aloka-lynx`. |
| `aloka_run_doctor` | Executes `@aloka-lynx/doctor` static compliance, Lynx UI / Vitest, and version diagnostics on `projectDir`, returning structured `PASS` / `WARN` / `FAIL` checks and fix snippets. |
| `aloka_check_primjs_code` | Statically scans ReactLynx TSX/TS code for 11 high-frequency PrimJS 4.3 / Lynx 4.3 runtime landmines (`new URL`, inline `flex: 1`, Android `insets.top` without `hasNativeNavBar`, `<markdown animation-velocity <= 10>`, `window`/`document`, rotated asymmetric `<LynxMapMarker>`, unshimmed ES2022 `Object.hasOwn`/`.at`/`.replaceAll`, hardcoded keys, `@angularlynx/*`/`@blotch/*` imports, unstyled headless `@lynx-js/lynx-ui` primitives, and `KeyboardAwareRoot` + `keyboardBehavior=resize` Android double-shift). |

## Provided MCP Resources (4)

- `aloka://docs/llms-txt` — `llms.txt` architectural & API index (`text/markdown`)
- `aloka://docs/quickstart` — Aloka Lynx `v1.2.0` dual-path Quickstart guide (`text/markdown`)
- `aloka://catalog/capabilities` — Complete 38-module + 40-domain JSON capability matrix (`application/json`)
- `aloka://catalog/primjs-pitfalls` — PrimJS 4.3 & ReactLynx runtime pitfalls guide (`text/markdown`)
