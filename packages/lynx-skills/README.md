# `@aloka-lynx/skills` (`v1.2.1`)

Zero-dependency installer CLI for the 4 official **Aloka Lynx (`com.aloka.lynx` `v1.2.0`)** Agent Skills, Cursor rules, and `@aloka-lynx/mcp` server configuration.

## Usage

### List Official Skills
```bash
npx @aloka-lynx/skills list
```

### Install into an External Project
```bash
# Install for all supported coding agents (Antigravity, Codex, Claude Code, Cursor) + lossless MCP merge
npx @aloka-lynx/skills install --dir ./my-app --agent all --with-mcp

# Target a single coding agent
npx @aloka-lynx/skills install --dir ./my-app --agent cursor --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent claude --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent antigravity --with-mcp
npx @aloka-lynx/skills install --dir ./my-app --agent codex
```

## Target Paths by `--agent`

| `--agent` | Skills Destination | Rules Destination | `--with-mcp` Destination (Lossless Merge) |
| :--- | :--- | :--- | :--- |
| `antigravity` | `.agents/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `codex` | `.agents/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `claude` | `.claude/skills/aloka-lynx-*/` | — | `.mcp.json` |
| `cursor` | `.cursor/skills/aloka-lynx-*/` | `.cursor/rules/aloka-lynx.mdc` | `.cursor/mcp.json` |
| `all` (default) | `.agents/skills/`, `.claude/skills/`, `.cursor/skills/` | `.cursor/rules/aloka-lynx.mdc` | `.mcp.json` + `.cursor/mcp.json` |
