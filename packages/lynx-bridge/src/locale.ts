import { getLynxRuntime, tryGetShellModule } from './runtime.js'
import type { LocaleSelection, LocaleState, NativeResult, SupportedLocale } from './types.js'

export const LOCALE_CHANGED_EVENT = 'lynxShellLocaleChanged'

const DEFAULT_LOCALE_STATE: LocaleState = {
  schemaVersion: 1,
  revision: 0,
  systemLocale: 'unknown',
  locale: 'zh-CN',
  effectiveLocale: 'zh-CN',
  language: 'zh',
  source: 'fallback',
  status: 'ready',
  direction: 'ltr',
}

function normalizeLocale(value: unknown): SupportedLocale | undefined {
  const normalized = String(value ?? '').trim().replace(/_/g, '-').toLowerCase()
  if (normalized === 'zh' || normalized.startsWith('zh-')) return 'zh-CN'
  if (normalized === 'en' || normalized.startsWith('en-')) return 'en-US'
  return undefined
}

function unwrapPayload(payload: unknown): Record<string, unknown> | undefined {
  let value = payload
  while (Array.isArray(value) && value.length > 0) value = value[0]
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

export function parseLocaleState(payload: unknown): LocaleState | undefined {
  if (typeof payload === 'string') {
    const locale = normalizeLocale(payload)
    if (!locale) return undefined
    return {
      ...DEFAULT_LOCALE_STATE,
      locale,
      effectiveLocale: locale,
      language: locale === 'en-US' ? 'en' : 'zh',
      source: 'route',
    }
  }
  const value = unwrapPayload(payload)
  if (!value) return undefined
  let source = value
  for (let depth = 0; depth < 3; depth += 1) {
    const nested = unwrapPayload(source.state) || unwrapPayload(source.data)
    if (!nested) break
    source = nested
  }
  const locale = normalizeLocale(source.locale ?? source.effectiveLocale ?? source.appLocale)
  if (!locale) return undefined
  const language = locale === 'en-US' ? 'en' : 'zh'
  const appLocale = normalizeLocale(source.appLocale)
  const appLocaleOverride = normalizeLocale(source.appLocaleOverride)
  return {
    schemaVersion: Number(source.schemaVersion) || 1,
    revision: Number(source.revision) || 0,
    systemLocale: String(source.systemLocale ?? 'unknown'),
    appLocale: source.appLocale === null ? null : appLocale,
    appLocaleOverride: source.appLocaleOverride === null ? null : appLocaleOverride,
    locale,
    effectiveLocale: locale,
    language,
    source: String(source.source ?? (source.appLocaleOverride || value.source ? 'app' : 'system')),
    status: String(source.status ?? 'ready'),
    direction: String(source.direction ?? 'ltr'),
  }
}

export function readInitialLocaleState(
  globalProps?: Record<string, unknown> | null,
): LocaleState {
  const gp = globalProps ?? getLynxRuntime()?.__globalProps ?? {}
  return (
    parseLocaleState(
      gp.__lynxShellLocale || {
        locale: gp.locale ?? gp.language,
        appLocale: gp.appLocale,
        appLocaleOverride: gp.appLocaleOverride,
        language: gp.language,
        systemLocale: gp.systemLocale,
        source: gp.localeSource,
        status: gp.localeStatus,
        revision: gp.localeRevision,
        direction: gp.direction,
      },
    ) ||
    parseLocaleState((gp.queryItems as Record<string, unknown> | undefined)?.locale) ||
    DEFAULT_LOCALE_STATE
  )
}

export function getLocale(): Promise<LocaleState> {
  const shell = tryGetShellModule()
  if (!shell?.getLocale) {
    return Promise.resolve(readInitialLocaleState())
  }
  return new Promise((resolve) => {
    shell.getLocale((result: NativeResult<LocaleState>) => {
      resolve(parseLocaleState(result?.data) ?? readInitialLocaleState())
    })
  })
}

export function setLocale(
  locale: LocaleSelection,
): Promise<NativeResult<LocaleState & { affectedCount?: number }>> {
  const shell = tryGetShellModule()
  if (!shell?.setLocale) {
    return Promise.resolve({ code: 1004, message: 'LynxShellModule.setLocale is unavailable' })
  }
  return new Promise((resolve) => {
    shell.setLocale(locale, (result) => resolve(result))
  })
}

export function onLocaleChanged(listener: (state: LocaleState) => void): () => void {
  const emitter = getLynxRuntime()?.getJSModule?.('GlobalEventEmitter')
  if (!emitter) return () => {}
  const handler = (payload: unknown) => {
    const next = parseLocaleState(payload)
    if (next) listener(next)
  }
  emitter.addListener(LOCALE_CHANGED_EVENT, handler)
  return () => emitter.removeListener(LOCALE_CHANGED_EVENT, handler)
}

export function localeLabel(locale: SupportedLocale): string {
  return locale === 'en-US' ? 'English (US)' : '简体中文'
}
