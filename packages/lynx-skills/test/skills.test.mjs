import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  ALOKA_MCP_SERVER_ENTRY,
  ALOKA_MCP_SERVER_NAME,
  installSkills,
  listSkills,
  LYNX_UI_SKILL_GUIDANCE,
  mergeMcpConfigFile,
  OFFICIAL_SKILL_NAMES,
  parseSkillFrontmatter,
  SKILLS_VERSION,
} from '../src/index.mjs'

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url))
const PKG_ROOT = path.resolve(TEST_DIR, '..')
const REPO_ROOT = path.resolve(PKG_ROOT, '..', '..')
const CLI_PATH = path.join(PKG_ROOT, 'bin', 'cli.mjs')

function collectRelativeFiles(baseDir) {
  const results = []
  function walk(currentDir) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name === '.DS_Store') continue
      const fullPath = path.join(currentDir, entry.name)
      if (entry.isDirectory()) {
        walk(fullPath)
      } else if (entry.isFile()) {
        results.push(path.relative(baseDir, fullPath))
      }
    }
  }
  walk(baseDir)
  return results.sort()
}

test('all 4 official SKILL.md files have valid frontmatter, <= 220 lines, third-person descriptions, and existing references', () => {
  const skills = listSkills()
  assert.equal(skills.length, 4)
  assert.deepEqual(
    skills.map((s) => s.name),
    [...OFFICIAL_SKILL_NAMES],
  )

  for (const skill of skills) {
    assert.match(skill.name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.ok(
      skill.lineCount <= 220,
      `Expected ${skill.name}/SKILL.md <= 220 lines, got ${skill.lineCount}`,
    )
    assert.ok(
      skill.description.includes('Use when'),
      `Expected ${skill.name} description to contain explicit WHEN trigger ("Use when ...")`,
    )
    assert.ok(
      !/\b(I|you|your)\b/i.test(skill.description),
      `Expected ${skill.name} description to use strict third-person phrasing`,
    )
    assert.ok(
      skill.references.length >= 1,
      `Expected ${skill.name} to include progressive disclosure references/`,
    )

    const rawSkillMd = fs.readFileSync(path.join(skill.sourcePath, 'SKILL.md'), 'utf8')
    const parsed = parseSkillFrontmatter(rawSkillMd)
    assert.equal(parsed.name, skill.name)

    // Every relative markdown link to ./references/*.md must exist on disk
    const linkMatches = [...rawSkillMd.matchAll(/\]\(\.\/(references\/[^)]+\.md)\)/g)]
    assert.ok(
      linkMatches.length >= 1,
      `Expected ${skill.name}/SKILL.md to link to its ./references/*.md files`,
    )
    for (const m of linkMatches) {
      const refPath = path.join(skill.sourcePath, m[1])
      assert.ok(fs.existsSync(refPath), `Missing linked reference file: ${refPath}`)
    }
  }
})

test('skills/, .agents/skills/, plugins/aloka-lynx/skills/, and packages/lynx-skills/skills/ are byte-for-byte identical', () => {
  const canonicalSkillsRoot = path.join(REPO_ROOT, 'skills')
  const mirrorRoots = [
    path.join(REPO_ROOT, '.agents', 'skills'),
    path.join(REPO_ROOT, 'plugins', 'aloka-lynx', 'skills'),
    path.join(PKG_ROOT, 'skills'),
  ]

  for (const skillName of OFFICIAL_SKILL_NAMES) {
    const canonicalDir = path.join(canonicalSkillsRoot, skillName)
    assert.ok(fs.existsSync(canonicalDir), `Missing canonical skill dir: ${canonicalDir}`)
    const canonicalFiles = collectRelativeFiles(canonicalDir)
    assert.ok(canonicalFiles.includes('SKILL.md'))

    for (const mirrorRoot of mirrorRoots) {
      const mirrorDir = path.join(mirrorRoot, skillName)
      assert.ok(fs.existsSync(mirrorDir), `Missing mirror skill dir: ${mirrorDir}`)
      const mirrorFiles = collectRelativeFiles(mirrorDir)
      assert.deepEqual(
        mirrorFiles,
        canonicalFiles,
        `File tree mismatch between ${canonicalDir} and ${mirrorDir}`,
      )
      for (const relFile of canonicalFiles) {
        const expected = fs.readFileSync(path.join(canonicalDir, relFile), 'utf8')
        const actual = fs.readFileSync(path.join(mirrorDir, relFile), 'utf8')
        assert.equal(actual, expected, `Content mismatch for ${skillName}/${relFile} in ${mirrorRoot}`)
      }
    }
  }
})

test('plugins/aloka-lynx bundle satisfies Antigravity and Claude Code plugin specifications', () => {
  const pluginDir = path.join(REPO_ROOT, 'plugins', 'aloka-lynx')
  const agyManifest = JSON.parse(fs.readFileSync(path.join(pluginDir, 'plugin.json'), 'utf8'))
  assert.equal(agyManifest.name, 'aloka-lynx')
  assert.equal(agyManifest.displayName, 'Aloka Lynx SDK')
  assert.equal(agyManifest.version, '1.2.0')
  assert.equal(agyManifest.logo, 'assets/logo.svg')
  assert.ok(Array.isArray(agyManifest.suggestedPrompts))
  assert.equal(agyManifest.suggestedPrompts.length, 3)

  const logoContent = fs.readFileSync(path.join(pluginDir, agyManifest.logo), 'utf8')
  assert.match(logoContent, /<svg\b/)

  const claudeManifest = JSON.parse(
    fs.readFileSync(path.join(pluginDir, '.claude-plugin', 'plugin.json'), 'utf8'),
  )
  assert.equal(claudeManifest.name, 'aloka-lynx')
  assert.equal(claudeManifest.version, '1.2.0')

  const mcpConfig = JSON.parse(fs.readFileSync(path.join(pluginDir, 'mcp_config.json'), 'utf8'))
  assert.deepEqual(mcpConfig.mcpServers['aloka-lynx'], {
    command: 'npx',
    args: ['-y', '@aloka-lynx/mcp'],
  })

  const rulesAgentsMd = fs.readFileSync(path.join(pluginDir, 'rules', 'AGENTS.md'), 'utf8')
  assert.ok(
    !rulesAgentsMd.startsWith('---'),
    'plugins/aloka-lynx/rules/AGENTS.md must be pure Markdown without YAML frontmatter',
  )
  assert.match(rulesAgentsMd, /LynxHost\.prepare/)
  assert.match(rulesAgentsMd, /@aloka-lynx\/doctor/)
  assert.ok(fs.existsSync(path.join(pluginDir, 'README.md')))
})

test('aloka-lynx-skills CLI list outputs all 4 skills in text and JSON modes', () => {
  const textOut = execFileSync(process.execPath, [CLI_PATH, 'list'], {
    encoding: 'utf8',
  })
  assert.match(textOut, new RegExp(`@aloka-lynx/skills v${SKILLS_VERSION}`))
  for (const name of OFFICIAL_SKILL_NAMES) {
    assert.match(textOut, new RegExp(name))
  }

  const jsonOut = JSON.parse(
    execFileSync(process.execPath, [CLI_PATH, 'list', '--json'], {
      encoding: 'utf8',
    }),
  )
  assert.equal(jsonOut.version, SKILLS_VERSION)
  assert.equal(jsonOut.skills.length, 4)
})

test('install --agent all --with-mcp installs skills, references, Cursor .mdc rule, and losslessly merges existing .mcp.json', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aloka-lynx-skills-test-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

  // Seed pre-existing .mcp.json and .cursor/mcp.json with user-owned MCP servers & custom keys
  const existingRootMcp = {
    $schema: 'https://modelcontextprotocol.io/schema/mcp.json',
    mcpServers: {
      github: {
        command: 'npx',
        args: ['-y', '@modelcontextprotocol/server-github'],
      },
      'aloka-lynx': {
        command: 'node',
        args: ['old-local-script.js'],
      },
    },
    customWorkspaceFlag: true,
  }
  fs.writeFileSync(path.join(tmpDir, '.mcp.json'), JSON.stringify(existingRootMcp, null, 2))

  fs.mkdirSync(path.join(tmpDir, '.cursor'), { recursive: true })
  fs.writeFileSync(
    path.join(tmpDir, '.cursor', 'mcp.json'),
    JSON.stringify(
      {
        mcpServers: {
          postgres: { command: 'npx', args: ['-y', 'mcp-postgres'] },
        },
      },
      null,
      2,
    ),
  )

  execFileSync(
    process.execPath,
    [CLI_PATH, 'install', '--dir', tmpDir, '--agent', 'all', '--with-mcp'],
    { encoding: 'utf8' },
  )

  // Verify skills + references installed in .agents/skills, .claude/skills, and .cursor/skills
  for (const agentFolder of ['.agents', '.claude', '.cursor']) {
    for (const skillName of OFFICIAL_SKILL_NAMES) {
      const skillMd = path.join(tmpDir, agentFolder, 'skills', skillName, 'SKILL.md')
      const refsDir = path.join(tmpDir, agentFolder, 'skills', skillName, 'references')
      assert.ok(fs.existsSync(skillMd), `Expected ${skillMd} to exist`)
      assert.ok(
        fs.existsSync(refsDir) && fs.readdirSync(refsDir).length > 0,
        `Expected ${refsDir} to contain reference markdown files`,
      )
    }
  }

  // Verify Cursor MDC rule has valid frontmatter with alwaysApply: true
  const cursorRule = fs.readFileSync(
    path.join(tmpDir, '.cursor', 'rules', 'aloka-lynx.mdc'),
    'utf8',
  )
  assert.match(cursorRule, /^---\n[\s\S]*alwaysApply:\s*true[\s\S]*\n---\n/)

  // Verify lossless .mcp.json merge: github + customWorkspaceFlag preserved, aloka-lynx updated
  const mergedRootMcp = JSON.parse(fs.readFileSync(path.join(tmpDir, '.mcp.json'), 'utf8'))
  assert.equal(mergedRootMcp.$schema, 'https://modelcontextprotocol.io/schema/mcp.json')
  assert.equal(mergedRootMcp.customWorkspaceFlag, true)
  assert.deepEqual(mergedRootMcp.mcpServers.github, existingRootMcp.mcpServers.github)
  assert.deepEqual(mergedRootMcp.mcpServers[ALOKA_MCP_SERVER_NAME], ALOKA_MCP_SERVER_ENTRY)

  // Verify lossless .cursor/mcp.json merge: postgres preserved, aloka-lynx added
  const mergedCursorMcp = JSON.parse(
    fs.readFileSync(path.join(tmpDir, '.cursor', 'mcp.json'), 'utf8'),
  )
  assert.deepEqual(mergedCursorMcp.mcpServers.postgres, {
    command: 'npx',
    args: ['-y', 'mcp-postgres'],
  })
  assert.deepEqual(mergedCursorMcp.mcpServers[ALOKA_MCP_SERVER_NAME], ALOKA_MCP_SERVER_ENTRY)
})

test('selective --agent install only writes to the requested agent layout and rejects malformed JSON safely', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aloka-lynx-skills-selective-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

  const res = installSkills({
    dir: tmpDir,
    agent: 'antigravity',
    withMcp: true,
  })
  assert.deepEqual(res.agents, ['antigravity'])
  assert.ok(
    fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'aloka-lynx-host-integration', 'SKILL.md')),
  )
  assert.ok(!fs.existsSync(path.join(tmpDir, '.claude')))
  assert.ok(!fs.existsSync(path.join(tmpDir, '.cursor')))
  assert.ok(fs.existsSync(path.join(tmpDir, '.mcp.json')))

  // Verify mergeMcpConfigFile refuses to overwrite corrupted user JSON
  const brokenMcpPath = path.join(tmpDir, 'broken.mcp.json')
  fs.writeFileSync(brokenMcpPath, '{ invalid json ')
  assert.throws(() => mergeMcpConfigFile(brokenMcpPath), /invalid JSON/)
})

test('install --with-lynx-ui emits official @lynx-js/skill-lynx-ui pairing guidance in text and JSON while preserving default output', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aloka-lynx-skills-ui-'))
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }))

  // Without --with-lynx-ui: lynxUiGuidance is omitted for backward compatibility
  const defaultJson = JSON.parse(
    execFileSync(
      process.execPath,
      [CLI_PATH, 'install', '--dir', tmpDir, '--agent', 'codex', '--json'],
      { encoding: 'utf8' },
    ),
  )
  assert.equal(defaultJson.lynxUiGuidance, undefined)

  // With --with-lynx-ui: text output includes @lynx-js/skill-lynx-ui guidance
  const textOut = execFileSync(
    process.execPath,
    [CLI_PATH, 'install', '--dir', tmpDir, '--agent', 'codex', '--with-lynx-ui'],
    { encoding: 'utf8' },
  )
  assert.match(textOut, /@lynx-js\/skill-lynx-ui/)
  assert.match(textOut, /tailwindcss@\^3\.4\.17|Tailwind v4/)

  // With --with-lynx-ui --json: structured metadata matches LYNX_UI_SKILL_GUIDANCE
  const uiJson = JSON.parse(
    execFileSync(
      process.execPath,
      [CLI_PATH, 'install', '--dir', tmpDir, '--agent', 'codex', '--with-lynx-ui', '--json'],
      { encoding: 'utf8' },
    ),
  )
  assert.deepEqual(uiJson.lynxUiGuidance, LYNX_UI_SKILL_GUIDANCE)
})
