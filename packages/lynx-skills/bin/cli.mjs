#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  formatInstallReport,
  formatSkillList,
  installSkills,
  listSkills,
  SKILLS_VERSION,
  SUPPORTED_AGENTS,
} from '../src/index.mjs'

function printHelp() {
  console.log(`@aloka-lynx/skills v${SKILLS_VERSION}

Usage:
  aloka-lynx-skills list [--json]
  aloka-lynx-skills install [--dir <target>] [--agent ${SUPPORTED_AGENTS.join('|')}] [--with-mcp] [--with-lynx-ui] [--json]

Commands:
  list                 List the 4 official Aloka Lynx skills and their trigger descriptions
  install              Install skills, Cursor rules, and optional MCP server config into a project

Options:
  --dir <path>         Target project directory for install (default: current directory)
  --agent <name>       Target agent layout: ${SUPPORTED_AGENTS.join(', ')} (default: all)
  --with-mcp           Losslessly merge @aloka-lynx/mcp into .mcp.json / .cursor/mcp.json
  --with-lynx-ui       Include companion guidance/metadata for pairing with official @lynx-js/skill-lynx-ui
  --json               Emit machine-readable JSON output
  -v, --version        Print CLI version
  -h, --help           Show this help message
`)
}

export function parseCliArgs(argv) {
  const opts = {
    command: null,
    dir: '.',
    agent: 'all',
    withMcp: false,
    withLynxUi: false,
    json: false,
    help: false,
    version: false,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      opts.help = true
    } else if (arg === '-v' || arg === '--version') {
      opts.version = true
    } else if (arg === '--json') {
      opts.json = true
    } else if (arg === '--with-mcp') {
      opts.withMcp = true
    } else if (arg === '--with-lynx-ui') {
      opts.withLynxUi = true
    } else if (arg === '--dir') {
      const val = argv[++i]
      if (!val) throw new Error('Missing value for --dir')
      opts.dir = val
    } else if (arg.startsWith('--dir=')) {
      opts.dir = arg.slice('--dir='.length)
    } else if (arg === '--agent') {
      const val = argv[++i]
      if (!val) throw new Error('Missing value for --agent')
      opts.agent = val
    } else if (arg.startsWith('--agent=')) {
      opts.agent = arg.slice('--agent='.length)
    } else if (!arg.startsWith('-') && !opts.command) {
      opts.command = arg
    } else if (!arg.startsWith('-') && opts.command === 'install' && opts.dir === '.') {
      opts.dir = arg
    } else {
      throw new Error(`Unknown argument: ${arg}`)
    }
  }

  return opts
}

export function runCli(argv = process.argv.slice(2)) {
  try {
    const opts = parseCliArgs(argv)
    if (opts.version) {
      console.log(SKILLS_VERSION)
      return 0
    }
    if (opts.help || !opts.command) {
      printHelp()
      return 0
    }

    if (opts.command === 'list') {
      const skills = listSkills()
      if (opts.json) {
        console.log(JSON.stringify({ version: SKILLS_VERSION, skills }, null, 2))
      } else {
        console.log(formatSkillList(skills))
      }
      return 0
    }

    if (opts.command === 'install') {
      const result = installSkills({
        dir: opts.dir,
        agent: opts.agent,
        withMcp: opts.withMcp,
        withLynxUi: opts.withLynxUi,
      })
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2))
      } else {
        console.log(formatInstallReport(result))
      }
      return 0
    }

    throw new Error(`Unknown command "${opts.command}". Expected "list" or "install".`)
  } catch (error) {
    console.error(
      `[aloka-lynx-skills] Error: ${error instanceof Error ? error.message : String(error)}`,
    )
    return 1
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectExecution) {
  process.exitCode = runCli(process.argv.slice(2))
}
