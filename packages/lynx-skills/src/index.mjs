import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const SKILLS_VERSION = '1.2.2'

export const OFFICIAL_SKILL_NAMES = Object.freeze([
  'aloka-lynx-host-integration',
  'aloka-lynx-page-authoring',
  'aloka-lynx-native-capabilities',
  'aloka-lynx-ota-and-doctor',
])

export const SUPPORTED_AGENTS = Object.freeze([
  'all',
  'cursor',
  'claude',
  'antigravity',
  'codex',
])

export const ALOKA_MCP_SERVER_NAME = 'aloka-lynx'

export const ALOKA_MCP_SERVER_ENTRY = Object.freeze({
  command: 'npx',
  args: ['-y', '@aloka-lynx/mcp'],
})

export const LYNX_UI_SKILL_GUIDANCE = Object.freeze({
  officialSkillPackage: '@lynx-js/skill-lynx-ui',
  installCommand: 'npx skills add lynx-family/lynx-ui',
  recommendedPackages: Object.freeze({
    dependencies: Object.freeze([
      '@lynx-js/lynx-ui@^3.146.0',
      '@lynx-js/luna-styles@^0.2.3',
      '@lynx-js/react-use@^0.2.2',
      '@lynx-js/motion@^0.0.10',
    ]),
    devDependencies: Object.freeze([
      'tailwindcss@^3.4.17',
      '@lynx-js/tailwind-preset@^0.6.0',
      '@lynx-js/luna-tailwind@^0.2.3',
      'rsbuild-plugin-tailwindcss@^0.2.4',
      '@types/react@^18.3.28',
      'vitest@^3.2.7',
      '@aloka-lynx/testing@^1.2.0',
    ]),
  }),
  notes: Object.freeze([
    'Pair Aloka Lynx skills with official @lynx-js/skill-lynx-ui for headless @lynx-js/lynx-ui primitives (Button, Input, Dialog, Sheet, Tabs, Switch, Toast, Slider, FeedList, Swiper).',
    'Keep tailwindcss pinned to ^3.4.17 (Tailwind v4 is incompatible with @lynx-js/tailwind-preset and @lynx-js/luna-tailwind).',
    'Enable enableNewGesture: true in web/lynx.config.ts and style headless primitives via Luna + Tailwind v3 wrappers in web/src/components/ui/.',
  ]),
})

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/**
 * Resolves the directory containing the 4 official Aloka Lynx skills.
 * Prefers the bundled `packages/lynx-skills/skills` directory (so standalone
 * published npm tarballs work out of the box) and falls back to `../../skills`
 * in monorepo checkouts.
 */
export function resolveSkillsSourceDir(customSourceDir) {
  const candidates = [
    customSourceDir ? path.resolve(customSourceDir) : null,
    path.join(PACKAGE_ROOT, 'skills'),
    path.resolve(PACKAGE_ROOT, '..', '..', 'skills'),
  ].filter(Boolean)

  for (const candidate of candidates) {
    if (
      fs.existsSync(candidate) &&
      OFFICIAL_SKILL_NAMES.every((name) =>
        fs.existsSync(path.join(candidate, name, 'SKILL.md')),
      )
    ) {
      return candidate
    }
  }

  throw new Error(
    `Unable to locate official Aloka Lynx skills directory. Searched: ${candidates.join(', ')}`,
  )
}

/**
 * Parses standard YAML frontmatter (`name` and single-line or folded `description`)
 * from a `SKILL.md` document without external dependencies.
 */
export function parseSkillFrontmatter(markdown) {
  const normalized = String(markdown ?? '').replace(/\r\n/g, '\n')
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) {
    throw new Error('SKILL.md is missing valid leading YAML frontmatter delimited by ---')
  }

  const yamlBlock = match[1]
  const body = match[2]
  const lines = yamlBlock.split('\n')

  const fields = {}
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim() || line.trim().startsWith('#')) {
      i += 1
      continue
    }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (!kv) {
      throw new Error(`Invalid YAML frontmatter line: "${line}"`)
    }
    const key = kv[1]
    const rawVal = kv[2].trim()

    if (rawVal === '>-' || rawVal === '>' || rawVal === '|-' || rawVal === '|') {
      const folded = rawVal.startsWith('>')
      const chunks = []
      i += 1
      while (i < lines.length && (/^\s+/.test(lines[i]) || lines[i].trim() === '')) {
        chunks.push(lines[i].replace(/^\s+/, ''))
        i += 1
      }
      const joined = folded
        ? chunks.join(' ').replace(/\s+/g, ' ').trim()
        : chunks.join('\n').trim()
      fields[key] = joined
    } else {
      fields[key] = rawVal.replace(/^['"]|['"]$/g, '')
      i += 1
    }
  }

  if (!fields.name || typeof fields.name !== 'string') {
    throw new Error('SKILL.md frontmatter is missing required "name" field')
  }
  if (!fields.description || typeof fields.description !== 'string') {
    throw new Error('SKILL.md frontmatter is missing required "description" field')
  }

  return {
    name: fields.name.trim(),
    description: fields.description.trim(),
    body,
    lineCount: normalized.endsWith('\n')
      ? normalized.slice(0, -1).split('\n').length
      : normalized.split('\n').length,
  }
}

/**
 * Lists all 4 official Aloka Lynx skills with their parsed descriptions and reference files.
 */
export function listSkills({ sourceDir } = {}) {
  const resolvedSource = resolveSkillsSourceDir(sourceDir)
  return OFFICIAL_SKILL_NAMES.map((dirName) => {
    const skillDir = path.join(resolvedSource, dirName)
    const skillMdPath = path.join(skillDir, 'SKILL.md')
    const raw = fs.readFileSync(skillMdPath, 'utf8')
    const parsed = parseSkillFrontmatter(raw)
    const refsDir = path.join(skillDir, 'references')
    const references = fs.existsSync(refsDir)
      ? fs
          .readdirSync(refsDir)
          .filter((f) => f.endsWith('.md'))
          .sort()
          .map((f) => `references/${f}`)
      : []

    return {
      name: parsed.name,
      description: parsed.description,
      lineCount: parsed.lineCount,
      references,
      sourcePath: skillDir,
    }
  })
}

export function formatSkillList(skills) {
  const lines = [
    `@aloka-lynx/skills v${SKILLS_VERSION} — Official Agent Skills (${skills.length})`,
    '',
  ]
  for (const skill of skills) {
    lines.push(`• ${skill.name} (${skill.lineCount} lines, ${skill.references.length} refs)`)
    lines.push(`  ${skill.description}`)
    if (skill.references.length > 0) {
      lines.push(`  References: ${skill.references.join(', ')}`)
    }
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

function copyDirRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  const entries = fs.readdirSync(srcDir, { withFileTypes: true })
  const writtenFiles = []
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name)
    const destPath = path.join(destDir, entry.name)
    if (entry.isDirectory()) {
      writtenFiles.push(...copyDirRecursive(srcPath, destPath))
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath)
      writtenFiles.push(destPath)
    }
  }
  return writtenFiles
}

/**
 * Generates `.cursor/rules/aloka-lynx.mdc` with standard Cursor MDC frontmatter.
 */
export function buildCursorMdcRule() {
  return `---
description: Aloka Lynx v1.2.0 SDK guardrails for Android/iOS LynxHost two-phase privacy initialization, modular iOS subspecs, ReactLynx 4.3 PrimJS pitfalls, and @aloka-lynx/doctor verification.
globs:
alwaysApply: true
---

# Aloka Lynx (\`com.aloka.lynx\` \`v1.2.0\`) Project Rules

1. **Two-Phase Privacy Init**: Call \`LynxHost.prepare\` before privacy consent (0 I/O, 0 network, 0 \`ANDROID_ID\`, 0 AMap init, 0 global \`CookieHandler\`), and call \`LynxHost.activate\` only after user consent. Never hardcode AMap keys or OTA tokens.
2. **Modular Dependencies**:
   - Android (\`minSdk >= 26\`): \`implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))\` + \`lynx-shell-android\` / \`lynx-capacitor-android\`, optional \`lynx-map-android\`, and \`debugImplementation("com.aloka.lynx:lynx-debug-tool-android")\`. Never set \`LynxShellActivity\` to \`android:exported="true"\`.
   - iOS (\`14.0+\`): \`use_frameworks! :linkage => :static\`, \`OTHER_LDFLAGS = $(inherited) -ObjC\`, on-demand \`LynxShellKit\` (\`Core\`, \`WebGL\`, \`Map\`) and \`LynxCapacitorKit\` subspecs matched 1:1 with non-empty \`Info.plist\` \`NS*UsageDescription\` keys + \`PrivacyInfo.xcprivacy\`.
3. **ReactLynx 4.3, 2-Layer UI & PrimJS**:
   - **2-Layer UI Architecture**: Use official \`@lynx-js/lynx-ui\` (headless) + \`@lynx-js/luna-styles\` + \`tailwindcss@^3.4.17\` (\`@lynx-js/tailwind-preset\`, \`@lynx-js/luna-tailwind\`, NEVER Tailwind v4) + local \`web/src/components/ui/\` wrappers + \`enableNewGesture: true\` + \`@types/react\`. Use \`@aloka-lynx/ui\` for SVG Charts, Liquid Glass (\`GlassCard\`, \`GlassContainer\`, \`GlassPillBar\`, \`GlassDock\`, \`GlassNavBar\`), \`LunaThemeProvider\`, and \`StickToEnd\`. Never import \`@angularlynx/*\` or \`@blotch/*\`.
   - **7 Thin Runtime Hooks (\`@aloka-lynx/bridge/react\`)**: \`useTheme\`, \`useLocale\`, \`useViewport\`, \`useSafeArea\`, \`loadFont\`, \`prefetchResources\`, \`accessibility.announce\`.
   - **Testing (\`@aloka-lynx/testing\`)**: Pin \`vitest@^3.2.7\` + \`jsdom\` (Vitest v4+ breaks \`@lynx-js/react/testing-library\`).
   - **Android Keyboard Rule**: Never combine \`KeyboardAwareRoot\` with \`?keyboardBehavior=resize\` on Android fullscreen pages (causes 2x double-shift).
   - Never call \`new URL(...)\`; use \`parseHttpUrl()\` from \`@aloka-lynx/web-standards\`.
   - Never use inline \`style={{ flex: 1 }}\`; expand to \`{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }\` or use a CSS class.
   - Compute top safe area via \`topInset = isAndroid && hasNativeNavBar ? 0 : insets.top\` (\`getSafeAreaInsetsFromGlobalProps()\` or \`useSafeArea()\`).
   - Look up \`lynx\` and \`NativeModules\` lazily inside functions via \`globalThis\`, or use \`@aloka-lynx/bridge\` / \`@aloka-lynx/capabilities\`.
   - For \`<LynxMapMarker>\`, keep \`flatten={false}\`, use a symmetric 4-border circular ring anchor (\`anchor={[0.5, 1]}\`), and call \`refreshMarker()\` on dynamic updates.
4. **Doctor Gate**: Run \`npx @aloka-lynx/doctor --dir . --strict\` after host, dependency, manifest, or Podfile edits and resolve all FAIL/WARN items.
`
}

/**
 * Losslessly merges an MCP server entry into a JSON config file (`.mcp.json` or `.cursor/mcp.json`),
 * preserving every existing `mcpServers` key and all other top-level JSON fields.
 */
export function mergeMcpConfigFile(
  filePath,
  serverName = ALOKA_MCP_SERVER_NAME,
  serverConfig = ALOKA_MCP_SERVER_ENTRY,
) {
  let root = {}
  let existed = false

  if (fs.existsSync(filePath)) {
    existed = true
    const raw = fs.readFileSync(filePath, 'utf8').trim()
    if (raw.length > 0) {
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch (error) {
        throw new Error(`Cannot merge MCP config into invalid JSON file ${filePath}: ${error.message}`)
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Expected JSON object at root of ${filePath}`)
      }
      root = { ...parsed }
    }
  }

  const existingServers =
    root.mcpServers && typeof root.mcpServers === 'object' && !Array.isArray(root.mcpServers)
      ? { ...root.mcpServers }
      : {}

  existingServers[serverName] = {
    command: serverConfig.command,
    args: [...serverConfig.args],
    ...(serverConfig.env ? { env: { ...serverConfig.env } } : {}),
  }

  root.mcpServers = existingServers

  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(root, null, 2)}\n`, 'utf8')

  return {
    filePath,
    existed,
    preservedServers: Object.keys(existingServers).filter((k) => k !== serverName),
  }
}

export function normalizeAgentSelection(agentOption = 'all') {
  const tokens = String(agentOption || 'all')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)

  if (tokens.length === 0) return ['all']

  for (const token of tokens) {
    if (!SUPPORTED_AGENTS.includes(token)) {
      throw new Error(
        `Unsupported --agent "${token}". Expected one of: ${SUPPORTED_AGENTS.join(', ')}`,
      )
    }
  }

  if (tokens.includes('all')) {
    return ['antigravity', 'codex', 'claude', 'cursor']
  }
  return [...new Set(tokens)]
}

/**
 * Installs the 4 official Aloka Lynx skills (`SKILL.md` + `references/`),
 * optional Cursor rule (`.cursor/rules/aloka-lynx.mdc`), and optional lossless
 * MCP config (`.mcp.json` / `.cursor/mcp.json`) into `dir`.
 */
export function installSkills({
  dir = '.',
  agent = 'all',
  withMcp = false,
  withLynxUi = false,
  sourceDir,
} = {}) {
  const targetDir = path.resolve(dir)
  const resolvedSource = resolveSkillsSourceDir(sourceDir)
  const selectedAgents = normalizeAgentSelection(agent)

  fs.mkdirSync(targetDir, { recursive: true })

  // Determine unique skill destination roots so antigravity + codex share `.agents/skills` cleanly without duplicate work
  const skillRootRelPaths = new Set()
  for (const ag of selectedAgents) {
    if (ag === 'antigravity' || ag === 'codex') {
      skillRootRelPaths.add(path.join('.agents', 'skills'))
    } else if (ag === 'claude') {
      skillRootRelPaths.add(path.join('.claude', 'skills'))
    } else if (ag === 'cursor') {
      skillRootRelPaths.add(path.join('.cursor', 'skills'))
    }
  }

  const installedSkillDirs = []
  for (const relRoot of skillRootRelPaths) {
    for (const skillName of OFFICIAL_SKILL_NAMES) {
      const srcSkillDir = path.join(resolvedSource, skillName)
      const destSkillDir = path.join(targetDir, relRoot, skillName)
      copyDirRecursive(srcSkillDir, destSkillDir)
      installedSkillDirs.push(path.relative(targetDir, destSkillDir))
    }
  }

  const ruleFiles = []
  if (selectedAgents.includes('cursor')) {
    const cursorRulePath = path.join(targetDir, '.cursor', 'rules', 'aloka-lynx.mdc')
    fs.mkdirSync(path.dirname(cursorRulePath), { recursive: true })
    fs.writeFileSync(cursorRulePath, buildCursorMdcRule(), 'utf8')
    ruleFiles.push(path.relative(targetDir, cursorRulePath))
  }

  const mcpFiles = []
  if (withMcp) {
    const needsRootMcp = selectedAgents.some((ag) =>
      ['claude', 'antigravity', 'codex'].includes(ag),
    )
    const needsCursorMcp = selectedAgents.includes('cursor')

    if (needsRootMcp) {
      const merged = mergeMcpConfigFile(path.join(targetDir, '.mcp.json'))
      mcpFiles.push({
        path: path.relative(targetDir, merged.filePath),
        existed: merged.existed,
        preservedServers: merged.preservedServers,
      })
    }
    if (needsCursorMcp) {
      const merged = mergeMcpConfigFile(path.join(targetDir, '.cursor', 'mcp.json'))
      mcpFiles.push({
        path: path.relative(targetDir, merged.filePath),
        existed: merged.existed,
        preservedServers: merged.preservedServers,
      })
    }
  }

  return {
    version: SKILLS_VERSION,
    targetDir,
    agents: selectedAgents,
    skills: [...OFFICIAL_SKILL_NAMES],
    installedSkillDirs,
    ruleFiles,
    mcpFiles,
    ...(withLynxUi ? { lynxUiGuidance: LYNX_UI_SKILL_GUIDANCE } : {}),
  }
}

export function formatInstallReport(result) {
  const lines = [
    `Installed ${result.skills.length} Aloka Lynx v${result.version} skills into ${result.targetDir}`,
    `Agents: ${result.agents.join(', ')}`,
    '',
    'Skill directories:',
    ...result.installedSkillDirs.map((p) => `  + ${p}`),
  ]

  if (result.ruleFiles.length > 0) {
    lines.push('', 'Rules:', ...result.ruleFiles.map((p) => `  + ${p}`))
  }

  if (result.mcpFiles.length > 0) {
    lines.push('', 'MCP configuration (lossless merge):')
    for (const m of result.mcpFiles) {
      const preserved =
        m.preservedServers.length > 0
          ? ` (preserved existing: ${m.preservedServers.join(', ')})`
          : ''
      lines.push(`  + ${m.path}${preserved}`)
    }
  }

  if (result.lynxUiGuidance) {
    lines.push(
      '',
      `Official Lynx UI Skill Pairing (${result.lynxUiGuidance.officialSkillPackage}):`,
      `  • Install companion skill: ${result.lynxUiGuidance.installCommand}`,
      ...result.lynxUiGuidance.notes.map((n) => `  • ${n}`),
    )
  }

  return lines.join('\n')
}
