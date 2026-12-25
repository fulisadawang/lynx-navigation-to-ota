# `@aloka-lynx/doctor` (`v1.2.2`)

Zero-dependency static diagnostics, privacy/App Store compliance verifier, Lynx UI / Testing guard, and AI-readiness checker for **Aloka Lynx SDK (`com.aloka.lynx` `v1.2.0`, `peerNativeSdk: ">=1.2.0 <2.0.0"`)**.

## Quick Usage

```bash
# Standard Android + iOS + Web compliance check
npx @aloka-lynx/doctor --dir . --strict

# Include AI collaboration checks (AGENTS.md, .mcp.json, .agents/skills/) & machine-readable JSON fixes
npx @aloka-lynx/doctor --dir . --strict --check-ai --json
```

## CLI Flags

| Flag | Description |
| --- | --- |
| `--dir <path>` | Target project root directory (default: current directory `.`) |
| `--strict` | Exit with non-zero code on any `FAIL` or `WARN` (recommended in CI) |
| `--check-ai` | Verify `AGENTS.md`, `.mcp.json` (`@aloka-lynx/mcp`), `.agents/skills/`, and AI doc SDK version sync |
| `--json` | Output structured JSON report including `targetFile`, `fix`, and drop-in `fixSnippet` for AI self-healing loops |

## What `@aloka-lynx/doctor` Checks

- **Cross-Platform Version Alignment**: Verifies `@aloka-lynx/*` web dependencies, Android `com.aloka.lynx:lynx-bom`, and iOS `Podfile` / `Package.swift` all satisfy `>=1.2.0 <2.0.0`.
- **Web `@lynx-js/lynx-ui` & Testing Guards (Conditional)**:
  - `web-lynx-ui-styling`: Fails if `tailwindcss` is v4+ (must pin `tailwindcss@^3.4.0` for `@lynx-js/tailwind-preset` & `@lynx-js/luna-tailwind`); warns if `@lynx-js/luna-styles`, `tailwindcss`, or `@lynx-js/tailwind-preset` is missing.
  - `web-lynx-ui-gesture`: Warns if `web/lynx.config.{ts,mjs,js}` omits `enableNewGesture: true`.
  - `web-lynx-ui-types`: Warns if `@types/react` is missing when `@lynx-js/lynx-ui` is installed.
  - `web-vitest-version`: Fails if `vitest` major version is `>= 4` alongside `@lynx-js/react` (must pin `vitest@^3.2.7` for `@lynx-js/react/testing-library`).
  - `android-keyboard-double-shift`: Scans `web/src/**` and warns if `KeyboardAwareRoot` is combined with `keyboardBehavior=resize` (causes 2x double-shift on Android fullscreen pages).
- **Android Host Compliance**: Checks `minSdk >= 26`, two-stage `LynxHost.prepare()` / `LynxHost.activate()` (flags legacy `LynxRouter.install` bypass), non-exported `LynxShellActivity`, `debugImplementation` isolation for `lynx-debug-tool-android`, and zero hardcoded AMap/API keys.
- **iOS Host & App Store `ITMS-90683` Gate**: Verifies `use_frameworks! :linkage => :static`, `LynxShellDebugKit` debug-only isolation, `PrivacyInfo.xcprivacy`, and **1:1 matching between enabled `LynxCapacitorKit` subspecs and `Info.plist` `NS*UsageDescription` keys**.
- **AI Collaboration Health (`--check-ai`)**: Validates `AGENTS.md`, `.mcp.json`, project skills, and version consistency.

## Programmatic API

```js
import { runDoctor } from '@aloka-lynx/doctor'

const report = runDoctor({ dir: './my-app', strict: true, checkAi: true })
console.log(report.ok, report.summary)
```

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- AI Agent Integration Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/AI_AGENT_INTEGRATION.md
