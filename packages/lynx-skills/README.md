# `@aloka-lynx/skills` (`v1.2.2`)

Zero-dependency installer CLI for the 4 official **Aloka Lynx (`com.aloka.lynx` `v1.2.0`)** Agent Skills, Cursor rules, `@aloka-lynx/mcp` server configuration, and companion `@lynx-js/skill-lynx-ui` pairing guidance.

## Usage

### List Official Skills
```bash
npx @aloka-lynx/skills list
```

### Install into an External Project
```bash
# Install for all supported coding agents (Antigravity, Codex, Claude Code, Cursor) + lossless MCP merge + official @lynx-js/skill-lynx-ui guidance
npx @aloka-lynx/skills install --dir ./my-app --agent all --with-mcp --with-lynx-ui

# Target a single coding agent
npx @aloka-lynx/skills install --dir ./my-app --agent cursor --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent claude --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent antigravity --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent codex
```

## Options

| Flag | Description |
| :--- | :--- |
| `--dir <path>` | Target project root directory (default: `.`) |
| `--agent <name>` | `all`, `antigravity`, `codex`, `claude`, or `cursor` |
| `--with-mcp` | Losslessly merge `@aloka-lynx/mcp` into `.mcp.json` / `.cursor/mcp.json` |
| `--with-lynx-ui` | Emit companion guidance & JSON metadata for pairing with official `@lynx-js/skill-lynx-ui` (`@lynx-js/lynx-ui` + `@lynx-js/luna-styles` + Tailwind v3.4) |
| `--json` | Emit machine-readable JSON output |

## Target Paths by `--agent`

| `--agent` | Skills Destination | Rules Destination | `--with-mcp` Destination (Lossless Merge) |
| :--- | :--- | :--- | :--- |
| `antigravity` | `.agents/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `codex` | `.agents/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `claude` | `.claude/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `cursor` | `.cursor/skills/aloka-lynx-*/` | `.cursor/rules/aloka-lynx.mdc` | `.cursor/mcp.json` |
| `all` (default) | `.agents/skills/`, `.claude/skills/`, `.cursor/skills/` | `.cursor/rules/aloka-lynx.mdc` | `.mcp.json` + `.cursor/mcp.json` |
