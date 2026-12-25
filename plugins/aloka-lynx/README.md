# Aloka Lynx SDK Official Agent Plugin (`v1.2.0`)

Distributable multi-agent plugin bundle for **Aloka Lynx (`com.aloka.lynx` `v1.2.0`)**, compatible with **Antigravity** (`plugin.json` + `mcp_config.json` + `rules/AGENTS.md` + `skills/`) and **Claude Code** (`.claude-plugin/plugin.json`).

## Bundled Components

| Path | Purpose |
| :--- | :--- |
| `plugin.json` | Antigravity plugin manifest (`aloka-lynx` `v1.2.0`, logo, and 3 starter prompts) |
| `.claude-plugin/plugin.json` | Claude Code plugin manifest pointing to `./skills` and `./mcp_config.json` |
| `mcp_config.json` | Auto-mounts the `@aloka-lynx/mcp` stdio MCP server (`npx -y @aloka-lynx/mcp`) |
| `rules/AGENTS.md` | Always-on guardrails: two-phase privacy init, modular iOS subspecs, PrimJS pitfalls, and `@aloka-lynx/doctor --strict` gate |
| `skills/aloka-lynx-host-integration/` | Greenfield `create-aloka-lynx` & brownfield Android BOM / iOS CocoaPods Subspecs / SwiftPM `LynxHost` guide |
| `skills/aloka-lynx-page-authoring/` | ReactLynx 4.3 + PrimJS pitfalls, native `<markdown>` SSE typewriter, `@aloka-lynx/ui` charts/Glass, `@aloka-lynx/canvas` 2D/WebGL2/Three.js |
| `skills/aloka-lynx-native-capabilities/` | All 38 `AngularLynx*` modules, `LynxShellModule`, 40-domain Capacitor, and AMap `<LynxMap>` + `<LynxMapMarker>` |
| `skills/aloka-lynx-ota-and-doctor/` | `@aloka-lynx/doctor --json` self-healing loop, Debug `Doctor` Tab, OTA Store v3 `canvasCapabilityVersion`, and App Store `ITMS-90683` compliance |

## Quick Installation

### Option 1: Install Skills & MCP into Any Project via `@aloka-lynx/skills`
```bash
npx @aloka-lynx/skills install --dir /path/to/your-app --agent all --with-mcp
```

### Option 2: Antigravity / Claude Code Plugin Directory
Copy or symlink `plugins/aloka-lynx` into `.agents/plugins/aloka-lynx` (workspace) or `~/.gemini/config/plugins/aloka-lynx` (global).
