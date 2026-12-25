#!/usr/bin/env node
import readline from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import {
  deriveAppName,
  deriveSlug,
  FEATURE_DESCRIPTIONS,
  parseCliArgs,
  scaffoldProject,
  SDK_VERSION,
  SUPPORTED_FEATURES,
} from '../src/scaffold.mjs'

function printHelp() {
  const featureLines = SUPPORTED_FEATURES.map(
    (f) => `    ${f.padEnd(12)} ${FEATURE_DESCRIPTIONS[f]}`,
  ).join('\n')
  console.log(`create-aloka-lynx v${SDK_VERSION}

Usage:
  create-aloka-lynx <target-dir> [options]

Options:
  --name <AppName>          Application display/target name
  --package <com.acme.app>  Android applicationId & iOS CFBundleIdentifier
  --features <list>         Comma-separated features (default: core)
  --no-ai                   Skip generating AI/Agent collaboration files (default: enabled)
  -y, --yes                 Skip interactive prompts and use defaults/flags
  -v, --version             Print CLI version
  -h, --help                Show this help message

Available features:
${featureLines}
`)
}

async function promptMissingOptions(parsed) {
  const rl = readline.createInterface({ input, output })
  try {
    let targetDir = parsed.targetDir
    if (!targetDir) {
      targetDir = (await rl.question('Target directory (e.g. my-aloka-app): ')).trim() || 'my-aloka-app'
    }
    const defaultName = deriveAppName(targetDir)
    const name =
      parsed.name ??
      ((await rl.question(`App name [${defaultName}]: `)).trim() || defaultName)

    const defaultPkg = `com.aloka.${deriveSlug(name).replace(/-/g, '')}`
    const packageId =
      parsed.packageId ??
      ((await rl.question(`Package / Bundle ID [${defaultPkg}]: `)).trim() || defaultPkg)

    const features =
      parsed.features ??
      ((
        await rl.question(
          `Features (${SUPPORTED_FEATURES.join(',')}) [core]: `,
        )
      ).trim() ||
        'core')

    return { targetDir, name, packageId, features, includeAi: parsed.includeAi }
  } finally {
    rl.close()
  }
}

async function main() {
  try {
    const parsed = parseCliArgs(process.argv.slice(2))
    if (parsed.help) {
      printHelp()
      return
    }
    if (parsed.version) {
      console.log(SDK_VERSION)
      return
    }

    const interactive = !parsed.yes && Boolean(input.isTTY && output.isTTY)
    const resolved = interactive
      ? await promptMissingOptions(parsed)
      : {
          targetDir: parsed.targetDir,
          name: parsed.name,
          packageId: parsed.packageId,
          features: parsed.features ?? 'core',
          includeAi: parsed.includeAi,
        }

    if (!resolved.targetDir) {
      printHelp()
      process.exitCode = 1
      return
    }

    const result = scaffoldProject(resolved)
    console.log(`Created Aloka Lynx project "${result.name}" at ${result.targetDir}`)
    console.log(`  Package ID : ${result.packageId}`)
    console.log(`  URL Scheme : ${result.urlScheme}://`)
    console.log(`  SDK Version: ${result.sdkVersion}`)
    console.log(`  Features   : ${result.features.join(', ')}`)
    console.log(`  AI Ready   : ${result.includeAi ? 'enabled (AGENTS.md, CLAUDE.md, .cursor/rules, .mcp.json, .agents/skills)' : 'disabled (--no-ai)'}`)
    console.log(`  Files      : ${result.files.length} generated`)
    console.log('')
    console.log('Next steps:')
    console.log(`  1. cd ${result.targetDir}/web && pnpm install && pnpm typecheck && pnpm test && pnpm build`)
    console.log(`  2. npx @aloka-lynx/doctor --dir ${result.targetDir} --strict${result.includeAi ? ' --check-ai' : ''}`)
  } catch (error) {
    console.error(`[create-aloka-lynx] Error: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}

await main()
