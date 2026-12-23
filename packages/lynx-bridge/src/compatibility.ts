import { getLynxRuntime, tryGetShellModule } from './runtime.js'
import type { AppInfo } from './types.js'

export const PACKAGE_VERSION = '1.2.0'
export const PEER_NATIVE_SDK_RANGE = '>=1.2.0 <2.0.0'

export interface ParsedSemver {
  major: number
  minor: number
  patch: number
  prerelease?: string
}

export interface NativeSdkCompatibilityReport {
  compatible: boolean
  expectedRange: string
  detectedVersion: string | null
  source: 'explicit' | 'globalProps' | 'appInfo' | 'unknown'
  reason?: string
}

export class NativeSdkCompatibilityError extends Error {
  readonly report: NativeSdkCompatibilityReport

  constructor(report: NativeSdkCompatibilityReport) {
    super(
      report.reason ||
        `Aloka Native SDK version "${report.detectedVersion ?? 'unknown'}" does not satisfy "${report.expectedRange}"`,
    )
    this.name = 'NativeSdkCompatibilityError'
    this.report = report
  }
}

export function parseSemver(version: string): ParsedSemver | null {
  const match = String(version ?? '')
    .trim()
    .replace(/^v/i, '')
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/)
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4],
  }
}

export function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  return a.patch - b.patch
}

export function satisfiesNativeSdkRange(
  version: string,
  minVersion = '1.2.0',
  maxExclusiveMajor = 2,
): boolean {
  const parsed = parseSemver(version)
  const min = parseSemver(minVersion)
  if (!parsed || !min) return false
  if (compareSemver(parsed, min) < 0) return false
  if (parsed.major >= maxExclusiveMajor) return false
  return true
}

export function readHostSdkVersionFromGlobalProps(
  globalProps?: Record<string, unknown> | null,
): string | null {
  const gp = globalProps ?? getLynxRuntime()?.__globalProps
  if (!gp) return null
  const candidate =
    gp.alokaNativeSdkVersion ??
    gp.nativeSdkVersion ??
    gp.__alokaNativeSdkVersion ??
    (gp.__lynxShellHost as Record<string, unknown> | undefined)?.sdkVersion
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null
}

function readHostSdkVersionFromAppInfo(): Promise<string | null> {
  const shell = tryGetShellModule()
  if (!shell?.getAppInfo) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      shell.getAppInfo((info: AppInfo) => {
        const version = info?.nativeSdkVersion || info?.sdkVersion
        resolve(typeof version === 'string' && version.trim() ? version.trim() : null)
      })
    } catch {
      resolve(null)
    }
  })
}

export interface AssertNativeSdkOptions {
  /** Explicit host SDK version (useful in tests or when read from custom host API). */
  nativeSdkVersion?: string | null
  /** Explicit GlobalProps override. */
  globalProps?: Record<string, unknown> | null
  /** Minimum compatible version (default "1.2.0"). */
  minVersion?: string
  /** Exclusive upper major bound (default 2, i.e. <2.0.0). */
  maxExclusiveMajor?: number
  /** When true, missing version metadata is treated as incompatible (default false). */
  strict?: boolean
  /** When false, returns the report instead of throwing on mismatch (default true). */
  throwOnMismatch?: boolean
}

/**
 * Validates that the host native SDK version satisfies `>=1.2.0 <2.0.0`.
 */
export async function assertNativeSdkCompatibility(
  options: AssertNativeSdkOptions = {},
): Promise<NativeSdkCompatibilityReport> {
  const minVersion = options.minVersion ?? '1.2.0'
  const maxExclusiveMajor = options.maxExclusiveMajor ?? 2
  const expectedRange = `>=${minVersion} <${maxExclusiveMajor}.0.0`

  let detectedVersion: string | null = null
  let source: NativeSdkCompatibilityReport['source'] = 'unknown'

  if (typeof options.nativeSdkVersion === 'string' && options.nativeSdkVersion.trim()) {
    detectedVersion = options.nativeSdkVersion.trim()
    source = 'explicit'
  } else {
    const fromProps = readHostSdkVersionFromGlobalProps(options.globalProps)
    if (fromProps) {
      detectedVersion = fromProps
      source = 'globalProps'
    } else {
      const fromAppInfo = await readHostSdkVersionFromAppInfo()
      if (fromAppInfo) {
        detectedVersion = fromAppInfo
        source = 'appInfo'
      }
    }
  }

  if (!detectedVersion) {
    const report: NativeSdkCompatibilityReport = {
      compatible: !options.strict,
      expectedRange,
      detectedVersion: null,
      source: 'unknown',
      reason: options.strict
        ? `Unable to detect host native SDK version; expected ${expectedRange}`
        : 'Host native SDK version metadata not exposed; skipped strict check',
    }
    if (!report.compatible && options.throwOnMismatch !== false) {
      throw new NativeSdkCompatibilityError(report)
    }
    return report
  }

  const compatible = satisfiesNativeSdkRange(detectedVersion, minVersion, maxExclusiveMajor)
  const report: NativeSdkCompatibilityReport = {
    compatible,
    expectedRange,
    detectedVersion,
    source,
    reason: compatible
      ? undefined
      : `Host native SDK version ${detectedVersion} is incompatible with required range ${expectedRange}`,
  }

  if (!compatible && options.throwOnMismatch !== false) {
    throw new NativeSdkCompatibilityError(report)
  }
  return report
}
