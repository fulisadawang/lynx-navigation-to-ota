#!/usr/bin/env node
import { DOCTOR_VERSION, formatDoctorReport, runDoctor } from '../src/doctor.mjs'

function printHelp() {
  console.log(`@aloka/lynx-doctor v${DOCTOR_VERSION}

Usage:
  lynx-doctor --dir <project-root> [--json] [--strict] [--check-ai]

Options:
  --dir <path>   Project root directory to inspect (default: current directory)
  --json         Emit structured JSON diagnostics report (includes targetFile & fixSnippet)
  --strict       Treat warnings as errors (exit code 1)
  --check-ai     Verify AI/Agent files (AGENTS.md, .mcp.json, .agents/skills) & SDK version sync
  -v, --version  Print CLI version
  -h, --help     Show this help message
`)
}

function parseArgs(argv) {
  const opts = {
    dir: '.',
    json: false,
    strict: false,
    checkAi: false,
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
    } else if (arg === '--strict') {
      opts.strict = true
    } else if (arg === '--check-ai') {
      opts.checkAi = true
    } else if (arg === '--dir') {
      opts.dir = argv[++i] ?? '.'
    } else if (arg.startsWith('--dir=')) {
      opts.dir = arg.slice('--dir='.length)
    } else if (!arg.startsWith('-')) {
      opts.dir = arg
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }

  return opts
}

try {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    printHelp()
    process.exit(0)
  }
  if (opts.version) {
    console.log(DOCTOR_VERSION)
    process.exit(0)
  }

  const report = runDoctor({ dir: opts.dir, strict: opts.strict, checkAi: opts.checkAi })
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    console.log(formatDoctorReport(report))
  }
  process.exitCode = report.ok ? 0 : 1
} catch (error) {
  console.error(`[lynx-doctor] Error: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
