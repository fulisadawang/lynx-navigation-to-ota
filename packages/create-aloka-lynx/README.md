# `create-aloka-lynx`

One-command zero-dependency project scaffolder for **Aloka Lynx SDK (`com.aloka.lynx` `v1.2.0`)** — generates a ready-to-build **Android + iOS + ReactLynx Web + AI-Ready** workspace in seconds.

## Quick Start

```bash
# Interactive or one-shot non-interactive scaffold
npx create-aloka-lynx my-app \
  --package com.acme.myapp \
  --features core,webgl,media \
  --yes
```

Verify your generated project immediately with `@aloka-lynx/doctor`:

```bash
npx @aloka-lynx/doctor --dir my-app --strict --check-ai
```

## CLI Options

| Flag | Description |
| --- | --- |
| `<dir>` | Target directory to create |
| `--name <AppName>` | Display / Xcode target name (defaults to directory name) |
| `--package <reverse.dns>` | Android `applicationId` & iOS `CFBundleIdentifier` (e.g. `com.acme.myapp`) |
| `--features <list>` | Comma-separated feature flags (default: `core`, or `all`) |
| `--no-ai` | Skip generating AI collaboration files (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules/`, `.mcp.json`, `.agents/skills/`) |
| `-y, --yes` | Non-interactive mode using defaults |

## Supported `--features`

| Feature | Android Artifact (`com.aloka.lynx`) | iOS CocoaPods Subspec | Frontend Package (`@aloka-lynx/*`) |
| --- | --- | --- | --- |
| `core` | `lynx-bom:1.2.0` + `lynx-shell-android` | `LynxShellKit/Core` | `@aloka-lynx/bridge`, `@aloka-lynx/ui`, `@aloka-lynx/web-standards` |
| `map` | `lynx-map-android` | `LynxShellKit/Map` | `@aloka-lynx/map` |
| `webgl` | Built-in GLES3 | `LynxShellKit/WebGL` (ANGLE Metal) | `@aloka-lynx/canvas` |
| `media` | `lynx-capacitor-android` + Camera/Photo perms | `LynxCapacitorKit/Media` | `@aloka-lynx/capabilities` |
| `location` | `lynx-capacitor-android` + Location perms | `LynxCapacitorKit/Location` | `@aloka-lynx/capabilities` |
| `biometrics` | `lynx-capacitor-android` | `LynxCapacitorKit/Biometrics` | `@aloka-lynx/capabilities` |
| `bluetooth` | `lynx-capacitor-android` | `LynxCapacitorKit/Bluetooth` | `@aloka-lynx/capabilities` |
| `nfc` | `lynx-capacitor-android` | `LynxCapacitorKit/NFC` | `@aloka-lynx/capabilities` |
| `contacts` | `lynx-capacitor-android` | `LynxCapacitorKit/ContactsCalendar` | `@aloka-lynx/capabilities` |
| `accounts` | `lynx-capacitor-android` | `LynxCapacitorKit/Accounts` | `@aloka-lynx/capabilities` |
| `tracking` | `lynx-capacitor-android` | `LynxCapacitorKit/Tracking` | `@aloka-lynx/capabilities` |

## What Gets Generated

- **`android/`**: Zero-token public Maven (`cdn.jsdelivr.net/gh/fulisadawang/lynx-navigation-to-ota@native-maven`), BOM `com.aloka.lynx:lynx-bom:1.2.0`, two-stage privacy-compliant `LynxHost.prepare()` / `LynxHost.activate()`, Deep Link `<intent-filter>` (`aloka-<slug>://`) + `LynxHost.onNewIntent(this, intent)`, and minimal permissions.
- **`ios/`**: Modular `Podfile` (`use_frameworks! :linkage => :static`), `CFBundleURLTypes` (`aloka-<slug>://`), 1:1 `Info.plist` `NS*UsageDescription` keys (App Store `ITMS-90683` safe), `PrivacyInfo.xcprivacy`, and `LynxHost.prepare/activate` + `LynxHost.handleOpenURL(url)` in `AppDelegate.swift`.
- **`web/`**: ReactLynx 4.3 (`engineVersion: '4.3.0'`, `enableNewGesture: true`) + Rspeedy multi-entry (`main.lynx.bundle`, `details.lynx.bundle`) setup with `@lynx-js/lynx-ui`, `@lynx-js/luna-styles`, Tailwind CSS v3 (`@lynx-js/tailwind-preset`, `@lynx-js/luna-tailwind`), 8 local Luna-styled UI wrappers under `web/src/components/ui/`, `<LunaThemeProvider>`, `installWebStandards()`, `vitest@^3.2.7` + `@aloka-lynx/testing` starter test, and automatic native bundle syncing.
- **AI-Ready files** (enabled by default): `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/aloka-lynx.mdc`, `.mcp.json` (`@aloka-lynx/mcp`), and `.agents/skills/aloka-lynx/SKILL.md` documenting the 2-layer UI architecture, Android keyboard double-shift rule, Deep Link scheme, and testing workflow.

## Documentation & Source

- Repository: https://github.com/fulisadawang/lynx-navigation-to-ota
- Quickstart Guide: https://github.com/fulisadawang/lynx-navigation-to-ota/blob/main/docs/ALOKA_LYNX_QUICKSTART.md
