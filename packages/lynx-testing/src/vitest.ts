/**
 * Vitest 3 preset & test lifecycle helpers (`@aloka-lynx/testing/vitest`).
 *
 * IMPORTANT: This module deliberately avoids top-level `import ... from 'vitest'`
 * so it can be safely imported inside `vitest.config.ts` without triggering
 * Vitest's "Vitest failed to access its internal state" guard.
 */

import {
  getAlokaTestHost,
  installAlokaTestHost,
  resetAlokaTestHost,
  type AlokaTestHost,
  type AlokaTestHostOptions,
} from './host.js'

/**
 * Options accepted by `@lynx-js/react/testing-library/plugins`'s
 * `vitestTestingLibraryPlugin(options)`.
 */
export interface AlokaTestingLibraryOptions {
  /** ReactLynx runtime package name. Defaults to `'@lynx-js/react'`. */
  runtimePkgName?: string
  /** Target Lynx engine version for the ReactLynx transform. Defaults to `''`. */
  engineVersion?: string
  /** Enable experimental React Compiler support. Defaults to `false`. */
  experimental_enableReactCompiler?: boolean
}

export interface AlokaVitestTestConfig {
  globals?: boolean
  environment?: string
  include?: string[]
  exclude?: string[]
  setupFiles?: string | string[]
  alias?: unknown
  server?: Record<string, unknown>
  [key: string]: unknown
}

export interface AlokaVitestConfig {
  root?: string
  plugins: unknown[]
  test: AlokaVitestTestConfig
  [key: string]: unknown
}

export interface AlokaVitestConfigOverrides {
  /** Options forwarded to `vitestTestingLibraryPlugin(options)`. */
  testingLibrary?: AlokaTestingLibraryOptions
  /**
   * Optional pre-imported `vitestTestingLibraryPlugin` factory. When omitted,
   * `@lynx-js/react/testing-library/plugins` is resolved automatically from
   * `overrides.root ?? process.cwd()` (with fallback to this package).
   */
  testingLibraryPlugin?: (options?: AlokaTestingLibraryOptions) => unknown
  /** Optional project root directory. Defaults to `process.cwd()`. */
  root?: string
  /** Additional Vite/Vitest plugins appended after `vitestTestingLibraryPlugin`. */
  plugins?: unknown[]
  /** Additional Vitest `test` options merged into the returned configuration. */
  test?: AlokaVitestTestConfig
  /** Any extra top-level Vite/Vitest configuration fields (e.g. `resolve`, `define`). */
  [key: string]: unknown
}

export interface AlokaVitestSetupOptions extends AlokaTestHostOptions {
  /** Optional explicit `beforeEach` hook (falls back to global `beforeEach`). */
  beforeEach?: (fn: () => void) => void
  /** Optional explicit `afterEach` hook (falls back to global `afterEach`). */
  afterEach?: (fn: () => void) => void
}

export interface AlokaVitestSetupHandle {
  /** Returns the active `AlokaTestHost` installed for the current test case. */
  getHost(): AlokaTestHost
  /** Manually re-installs the test host with the configured options. */
  install(extraOptions?: AlokaTestHostOptions): AlokaTestHost
  /** Manually resets/uninstalls the active test host. */
  reset(): void
}

type NodeProcessLike = {
  cwd?: () => string
  getBuiltinModule?: (id: string) => unknown
}

type NodeModuleBuiltinLike = {
  createRequire: (filename: string | URL) => (id: string) => unknown
}

function getNodeProcess(): NodeProcessLike | undefined {
  return (globalThis as unknown as { process?: NodeProcessLike }).process
}

function resolveVitestTestingLibraryPluginSync(
  rootDir?: string,
): (options?: AlokaTestingLibraryOptions) => unknown {
  const proc = getNodeProcess()
  const nodeModule = proc?.getBuiltinModule?.('node:module') as NodeModuleBuiltinLike | undefined
  if (!nodeModule || typeof nodeModule.createRequire !== 'function') {
    throw new Error(
      'Unable to synchronously load "@lynx-js/react/testing-library/plugins": ' +
        'Node 20.19+ / 22.12+ is required for sync createAlokaVitestConfig(), ' +
        'or use createAlokaVitestConfigAsync() / pass overrides.testingLibraryPlugin.',
    )
  }

  const candidates: Array<string | URL> = []
  const cwd = rootDir ?? proc?.cwd?.()
  if (cwd) {
    const normalized = cwd.endsWith('/') ? cwd : `${cwd}/`
    candidates.push(`${normalized}package.json`)
  }
  candidates.push(import.meta.url)

  let lastError: unknown
  for (const anchor of candidates) {
    try {
      const req = nodeModule.createRequire(anchor)
      const loaded = req('@lynx-js/react/testing-library/plugins') as {
        vitestTestingLibraryPlugin?: (options?: AlokaTestingLibraryOptions) => unknown
      }
      if (typeof loaded?.vitestTestingLibraryPlugin === 'function') {
        return loaded.vitestTestingLibraryPlugin
      }
    } catch (error) {
      lastError = error
    }
  }

  const detail = lastError instanceof Error ? lastError.message : String(lastError ?? 'not found')
  throw new Error(
    `Failed to load "vitestTestingLibraryPlugin" from "@lynx-js/react/testing-library/plugins" (${detail}). ` +
      'Ensure "@lynx-js/react" (>=0.100.0), "vitest" (^3.2.7), and "jsdom" are installed in your project.',
  )
}

const DEFAULT_INLINE_DEPS: ReadonlyArray<string | RegExp> = [
  /preact/,
  /@lynx-js\//,
  /@aloka-lynx\//,
]

function mergeServerConfig(
  userServer: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const existingDeps =
    userServer?.deps && typeof userServer.deps === 'object' && !Array.isArray(userServer.deps)
      ? (userServer.deps as Record<string, unknown>)
      : {}
  const userInline = existingDeps.inline
  let mergedInline: boolean | Array<string | RegExp>
  if (userInline === true) {
    mergedInline = true
  } else if (Array.isArray(userInline)) {
    mergedInline = [...DEFAULT_INLINE_DEPS, ...(userInline as Array<string | RegExp>)]
  } else {
    mergedInline = [...DEFAULT_INLINE_DEPS]
  }

  return {
    ...(userServer ?? {}),
    deps: {
      ...existingDeps,
      inline: mergedInline,
    },
  }
}

function buildConfig(
  pluginFactory: (options?: AlokaTestingLibraryOptions) => unknown,
  overrides: AlokaVitestConfigOverrides,
): AlokaVitestConfig {
  const {
    testingLibrary,
    testingLibraryPlugin: _ignoredPluginFactory,
    plugins: extraPlugins = [],
    test: testOverrides = {},
    root,
    ...rest
  } = overrides

  const lynxPlugin = pluginFactory(testingLibrary)

  const testConfig: AlokaVitestTestConfig = {
    globals: true,
    ...testOverrides,
    server: mergeServerConfig(testOverrides.server),
  }

  return {
    ...rest,
    ...(root ? { root } : {}),
    plugins: [lynxPlugin, ...extraPlugins],
    test: testConfig,
  }
}

/**
 * Builds a Vitest 3 configuration pre-wired with `@lynx-js/react`'s
 * `vitestTestingLibraryPlugin(...)` and Aloka-friendly defaults (`globals: true`).
 *
 * ```ts
 * // vitest.config.ts
 * import { createAlokaVitestConfig } from '@aloka-lynx/testing/vitest'
 *
 * export default createAlokaVitestConfig({
 *   test: { include: ['src/**\/*.test.{ts,tsx}'] },
 * })
 * ```
 */
export function createAlokaVitestConfig(
  overrides: AlokaVitestConfigOverrides = {},
): AlokaVitestConfig {
  const pluginFactory =
    overrides.testingLibraryPlugin ?? resolveVitestTestingLibraryPluginSync(overrides.root)
  return buildConfig(pluginFactory, overrides)
}

/**
 * Async variant of `createAlokaVitestConfig()` using native dynamic `import()`.
 * Compatible with all Node versions supported by Vitest 3.
 */
export async function createAlokaVitestConfigAsync(
  overrides: AlokaVitestConfigOverrides = {},
): Promise<AlokaVitestConfig> {
  if (overrides.testingLibraryPlugin) {
    return buildConfig(overrides.testingLibraryPlugin, overrides)
  }
  const specifier = '@lynx-js/react/testing-library/plugins'
  const loaded = (await import(specifier)) as {
    vitestTestingLibraryPlugin?: (options?: AlokaTestingLibraryOptions) => unknown
  }
  if (typeof loaded?.vitestTestingLibraryPlugin !== 'function') {
    throw new Error(
      'Module "@lynx-js/react/testing-library/plugins" did not export vitestTestingLibraryPlugin.',
    )
  }
  return buildConfig(loaded.vitestTestingLibraryPlugin, overrides)
}

/**
 * Registers Vitest `beforeEach` / `afterEach` lifecycle hooks that install a
 * fresh Aloka test host before every test and restore globals cleanly afterward.
 *
 * Can be called inside a Vitest `setupFiles` entry or at the top of a test file.
 */
export function setupAlokaVitest(
  options: AlokaVitestSetupOptions = {},
): AlokaVitestSetupHandle {
  const { beforeEach: explicitBeforeEach, afterEach: explicitAfterEach, ...hostOptions } = options

  const globalHooks = globalThis as unknown as {
    beforeEach?: (fn: () => void) => void
    afterEach?: (fn: () => void) => void
  }

  const registerBeforeEach = explicitBeforeEach ?? globalHooks.beforeEach
  const registerAfterEach = explicitAfterEach ?? globalHooks.afterEach

  if (typeof registerBeforeEach !== 'function' || typeof registerAfterEach !== 'function') {
    throw new Error(
      'setupAlokaVitest() requires Vitest globals (enabled automatically by createAlokaVitestConfig()) ' +
        'or explicit { beforeEach, afterEach } hooks passed in options.',
    )
  }

  registerBeforeEach(() => {
    installAlokaTestHost(hostOptions)
  })

  registerAfterEach(() => {
    resetAlokaTestHost()
  })

  return {
    getHost: getAlokaTestHost,
    install(extraOptions?: AlokaTestHostOptions) {
      return installAlokaTestHost({
        ...hostOptions,
        ...extraOptions,
        globalProps: {
          ...(hostOptions.globalProps ?? {}),
          ...(extraOptions?.globalProps ?? {}),
        },
      })
    },
    reset: resetAlokaTestHost,
  }
}
