/**
 * @aloka-lynx/mcp - Static PrimJS 4.3 & ReactLynx Runtime Pitfall Scanner.
 *
 * Detects 11 high-frequency runtime landmines in ReactLynx TSX/TS source code:
 * 1. `primjs-no-new-url`: Direct `new URL(...)` usage
 * 2. `lynx-no-flex-shorthand`: Inline `style` numeric `flex: 1` shorthand
 * 3. `lynx-android-safe-area-top`: Using `insets.top` without `isAndroid && hasNativeNavBar` guard
 * 4. `lynx-markdown-velocity-unit`: `<markdown animation-velocity={...}>` <= 10 (unit is chars/s!)
 * 5. `lynx-no-browser-dom`: Direct `window.` / `document.` DOM access
 * 6. `lynx-map-marker-rotated-asymmetric`: `<LynxMapMarker>` flattened rotated asymmetric teardrop
 * 7. `primjs-unshimmed-es2022`: Unshimmed `Object.hasOwn` / `.at(` / `.replaceAll(`
 * 8. `security-hardcoded-api-key`: Hardcoded suspected AMap Key / secret token literal
 * 9. `no-angularlynx-imports`: Imports from `@angularlynx/*` or `@blotch/*`
 * 10. `lynx-ui-headless-unstyled`: Unstyled interactive `@lynx-js/lynx-ui` headless primitives
 * 11. `keyboard-aware-double-shift`: Combining `KeyboardAwareRoot` with `keyboardBehavior=resize`
 */

/**
 * Replaces JS/TS single-line and block comments with spaces while preserving
 * exact line breaks and column offsets so line/column numbers stay 100% accurate.
 */
function stripCommentsPreservingLayout(source) {
  const chars = [...source]
  const len = chars.length
  let i = 0
  let inSingle = false
  let inDouble = false
  let inTemplate = false

  while (i < len) {
    const ch = chars[i]
    const next = i + 1 < len ? chars[i + 1] : ''

    if (inSingle) {
      if (ch === '\\' && i + 1 < len) {
        i += 2
        continue
      }
      if (ch === "'" || ch === '\n') inSingle = false
      i += 1
      continue
    }

    if (inDouble) {
      if (ch === '\\' && i + 1 < len) {
        i += 2
        continue
      }
      if (ch === '"' || ch === '\n') inDouble = false
      i += 1
      continue
    }

    if (inTemplate) {
      if (ch === '\\' && i + 1 < len) {
        i += 2
        continue
      }
      if (ch === '`') inTemplate = false
      i += 1
      continue
    }

    if (ch === "'") {
      inSingle = true
      i += 1
      continue
    }
    if (ch === '"') {
      inDouble = true
      i += 1
      continue
    }
    if (ch === '`') {
      inTemplate = true
      i += 1
      continue
    }

    // Line comment
    if (ch === '/' && next === '/') {
      while (i < len && chars[i] !== '\n') {
        chars[i] = ' '
        i += 1
      }
      continue
    }

    // Block comment
    if (ch === '/' && next === '*') {
      chars[i] = ' '
      chars[i + 1] = ' '
      i += 2
      while (i < len) {
        if (chars[i] === '*' && i + 1 < len && chars[i + 1] === '/') {
          chars[i] = ' '
          chars[i + 1] = ' '
          i += 2
          break
        }
        if (chars[i] !== '\n') chars[i] = ' '
        i += 1
      }
      continue
    }

    i += 1
  }

  return chars.join('')
}

function buildLineStarts(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) starts.push(i + 1)
  }
  return starts
}

function offsetToLocation(lineStarts, offset) {
  let lo = 0
  let hi = lineStarts.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lineStarts[mid] <= offset) lo = mid + 1
    else hi = mid - 1
  }
  const lineIndex = Math.max(0, hi)
  return {
    line: lineIndex + 1,
    column: offset - lineStarts[lineIndex] + 1,
  }
}

export function checkPrimJsCode({ code, filename = 'Component.tsx' }) {
  const rawSource = String(code ?? '')
  const cleaned = stripCommentsPreservingLayout(rawSource)
  const rawLines = rawSource.split(/\r?\n/)
  const lineStarts = buildLineStarts(cleaned)
  const diagnostics = []

  const addDiagnostic = ({
    ruleId,
    severity,
    offset,
    message,
    fixSuggestion,
    fixSnippet,
  }) => {
    const loc = offsetToLocation(lineStarts, offset)
    const lineText = (rawLines[loc.line - 1] ?? '').trim()
    diagnostics.push({
      ruleId,
      severity,
      line: loc.line,
      column: loc.column,
      message,
      lineText,
      fixSuggestion,
      fixSnippet,
    })
  }

  // 1. Direct `new URL(...)` or `URL.canParse(...)`
  for (const match of cleaned.matchAll(/\bnew\s+URL\s*\(|\bURL\.canParse\s*\(/g)) {
    addDiagnostic({
      ruleId: 'primjs-no-new-url',
      severity: 'error',
      offset: match.index,
      message:
        'PrimJS globalThis.URL lacks complete WHATWG .protocol / .host / .searchParams implementation and will fail or return empty properties at runtime.',
      fixSuggestion:
        'Use parseHttpUrl(url) from @aloka-lynx/web-standards or an explicit regex parser instead of new URL(...).',
      fixSnippet: `import { parseHttpUrl } from '@aloka-lynx/web-standards'\nconst parsed = parseHttpUrl(rawUrl)`,
    })
  }

  // 2. Inline `style` numeric `flex: 1` shorthand
  for (const match of cleaned.matchAll(/\bflex\s*:\s*(\d+(?:\.\d+)?)\b/g)) {
    const num = match[1]
    addDiagnostic({
      ruleId: 'lynx-no-flex-shorthand',
      severity: 'warning',
      offset: match.index,
      message: `Inline style uses numeric shorthand \`flex: ${num}\`, which has flex-basis calculation quirks in ReactLynx layout.`,
      fixSuggestion: `Expand \`flex: ${num}\` into explicit \`flexGrow: ${num}, flexShrink: 1, flexBasis: '0%'\`.`,
      fixSnippet: `flexGrow: ${num}, flexShrink: 1, flexBasis: '0%'`,
    })
  }

  // 3. Using `insets.top` or `safeAreaInsets.top` without Android `hasNativeNavBar` guard
  const insetTopMatches = [
    ...cleaned.matchAll(/\b(?:insets|safeAreaInsets)\.top\b/g),
  ]
  if (insetTopMatches.length > 0) {
    const hasAndroidNavGuard =
      /\bhasNativeNavBar\b/.test(cleaned) ||
      (/\bisAndroid\b/.test(cleaned) && /\bnavBar|navigationBar|NativeNav/i.test(cleaned))
    if (!hasAndroidNavGuard) {
      addDiagnostic({
        ruleId: 'lynx-android-safe-area-top',
        severity: 'warning',
        offset: insetTopMatches[0].index,
        message:
          'Page reads `insets.top` without guarding `isAndroid && hasNativeNavBar ? 0 : insets.top`, causing double top padding when Android LynxShellActivity renders a native navigation bar.',
        fixSuggestion:
          'Compute `const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top` from `lynx.__globalProps`.',
        fixSnippet: `const gp = lynx.__globalProps ?? {}\nconst isAndroid = String(gp.os ?? '').toLowerCase() === 'android'\nconst hasNativeNavBar = Boolean(gp.hasNativeNavBar)\nconst topInset = isAndroid && hasNativeNavBar ? 0 : insets.top`,
      })
    }
  }

  // 4. `<markdown animation-velocity={...}>` <= 10 (ServalMarkdown unit is chars/s!)
  for (const match of cleaned.matchAll(
    /animation-velocity\s*(?:=|:)\s*\{?\s*["']?(\d+(?:\.\d+)?)["']?\s*\}?/g,
  )) {
    const velocity = Number(match[1])
    if (Number.isFinite(velocity) && velocity > 0 && velocity <= 10) {
      addDiagnostic({
        ruleId: 'lynx-markdown-velocity-unit',
        severity: 'error',
        offset: match.index,
        message: `<markdown animation-velocity={${velocity}}> passes a multiplier-scale number (<= 10). ServalMarkdown measures animation-velocity in chars/s, so ${velocity} crawls at ${velocity} chars/second.`,
        fixSuggestion:
          'Set animation-velocity in characters per second: 120 (normal streaming) or 260 (fast SSE).',
        fixSnippet: `animation-velocity={120}`,
      })
    }
  }

  // 5. Browser DOM globals `window.` / `document.`
  for (const match of cleaned.matchAll(
    /\b(window|document)\s*(?:\.\s*[A-Za-z_$][\w$]*|\?\.\s*[A-Za-z_$][\w$]*)/g,
  )) {
    // Ignore `typeof window` / `typeof document` safe feature-detection guards
    const prefix = cleaned.slice(Math.max(0, match.index - 20), match.index)
    if (/\btypeof\s+$/.test(prefix)) continue

    addDiagnostic({
      ruleId: 'lynx-no-browser-dom',
      severity: 'error',
      offset: match.index,
      message: `Direct browser DOM access \`${match[0].trim()}\` detected. ReactLynx runs on PrimJS + native Element PAPI with no browser \`window\` or \`document\`.`,
      fixSuggestion:
        'Use `lynx.__globalProps`, `lynx.createSelectorQuery()`, `@aloka-lynx/bridge`, or `@aloka-lynx/capabilities` instead of browser DOM globals.',
      fixSnippet: `// Replace window/document calls with @aloka-lynx/bridge or lynx.createSelectorQuery()`,
    })
  }

  // 6. `<LynxMapMarker>` / `<lynx-map-marker>` with rotated teardrop / asymmetric borders
  for (const markerMatch of cleaned.matchAll(
    /<(LynxMapMarker|lynx-map-marker)\b[\s\S]*?<\/\1>/g,
  )) {
    const block = markerMatch[0]
    const hasRotate45 = /rotate\(\s*-?\d+(?:\.\d+)?deg\s*\)/i.test(block)
    const hasAsymmetricCorner =
      /border(?:TopLeft|TopRight|BottomLeft|BottomRight)Radius\b|border-(?:top-left|top-right|bottom-left|bottom-right)-radius\b/i.test(
        block,
      )
    if (hasRotate45 && (hasAsymmetricCorner || !/flatten\s*=\s*\{\s*false\s*\}/.test(block))) {
      const rotateOffset = block.search(/rotate\(\s*-?\d+(?:\.\d+)?deg\s*\)/i)
      addDiagnostic({
        ruleId: 'lynx-map-marker-rotated-asymmetric',
        severity: 'warning',
        offset: markerMatch.index + Math.max(0, rotateOffset),
        message:
          'Rotated teardrop / asymmetric border node inside `<LynxMapMarker>` causes clipping and distortion artifacts in Android offscreen Software Canvas bitmap snapshots.',
        fixSuggestion:
          'Set `flatten={false}` on child `<view>` nodes and use a symmetric circular/ring bullseye marker (`borderRadius: "999px"`, `anchor={[0.5, 0.5]}`).',
        fixSnippet: `<view flatten={false} style={{ width: '28px', height: '28px', borderRadius: '999px' }} />`,
      })
    }
  }

  // 7. Unshimmed ES2022 `Object.hasOwn` / `.at(` / `.replaceAll(`
  const hasPrimJsCompatImport =
    /@aloka-lynx\/ui\b|primjs-compat|installPrimJsChartCompat/.test(cleaned)
  if (!hasPrimJsCompatImport) {
    for (const match of cleaned.matchAll(
      /\bObject\.hasOwn\s*\(|\.(?:at|replaceAll)\s*\(/g,
    )) {
      const token = match[0]
      let replacement = 'Import `installPrimJsChartCompat` from `@aloka-lynx/ui` or use ES2020 equivalents.'
      let snippet = `Object.prototype.hasOwnProperty.call(target, key)`
      if (token.includes('replaceAll')) {
        replacement = 'Use `str.split(search).join(replacement)` or import `@aloka-lynx/ui` PrimJS compat shim.'
        snippet = `str.split(search).join(replacement)`
      } else if (token.includes('.at')) {
        replacement = 'Use explicit index access `arr[arr.length - 1]` or import `@aloka-lynx/ui` PrimJS compat shim.'
        snippet = `items[items.length - 1]`
      }
      addDiagnostic({
        ruleId: 'primjs-unshimmed-es2022',
        severity: 'warning',
        offset: match.index,
        message: `Unshimmed ES2021/ES2022 API \`${token.trim()}\` used without \`primjs-compat\` guard; older PrimJS / QuickJS runtimes may throw TypeError.`,
        fixSuggestion: replacement,
        fixSnippet: snippet,
      })
    }
  }

  // 8. Hardcoded suspected AMap Key / API Token string literals
  const secretPatterns = [
    {
      regex:
        /\b(?:amapApiKey|amap_api_key|AMAP_API_KEY|amapKey|apiKey|clientToken|accessToken|secretKey)\s*(?:=|:)\s*["']([A-Za-z0-9_\-.]{20,})["']/g,
      label: 'API key / token assignment',
    },
    {
      regex: /["']([a-f0-9]{32})["']/gi,
      label: '32-char hex key literal (suspected AMap Web/SDK key)',
      contextCheck: (fullSource, idx) => {
        const windowText = fullSource.slice(Math.max(0, idx - 80), Math.min(fullSource.length, idx + 80))
        return /amap|key|token|secret|map|auth/i.test(windowText)
      },
    },
    {
      regex: /["'](Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+|sk-[A-Za-z0-9]{20,})["']/g,
      label: 'Bearer JWT / secret key literal',
    },
  ]

  const reportedSecretOffsets = new Set()
  for (const pat of secretPatterns) {
    for (const match of rawSource.matchAll(pat.regex)) {
      const candidate = match[1] ?? ''
      if (/^(?:YOUR_|REPLACE_|EXAMPLE_|PLACEHOLDER|\$\{|<)/i.test(candidate)) continue
      if (pat.contextCheck && !pat.contextCheck(rawSource, match.index)) continue
      if (reportedSecretOffsets.has(match.index)) continue
      reportedSecretOffsets.add(match.index)

      addDiagnostic({
        ruleId: 'security-hardcoded-api-key',
        severity: 'error',
        offset: match.index,
        message: `Hardcoded ${pat.label} detected in frontend/source code. Bundled JS assets can be trivially unpacked from APK/IPA or OTA bundles.`,
        fixSuggestion:
          'Remove hardcoded credentials from source code. Inject AMap keys natively via `AMAP_API_KEY` env / `local.properties` -> `BuildConfig.AMAP_API_KEY` (Android) or `Info.plist` (iOS), and issue short-lived tokens at runtime.',
        fixSnippet: `// Android build.gradle.kts:\n// val amapApiKey = providers.environmentVariable("AMAP_API_KEY").orElse("").get()`,
      })
    }
  }

  // 9. Disallowed `@angularlynx/*` or `@blotch/*` imports
  for (const match of cleaned.matchAll(
    /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)['"](@(?:angularlynx|blotch)\/[^'"]+)['"]/g,
  )) {
    const pkg = match[1]
    addDiagnostic({
      ruleId: 'no-angularlynx-imports',
      severity: 'error',
      offset: match.index,
      message: `Disallowed import from \`${pkg}\`. \`@angularlynx/*\` and \`@blotch/*\` packages are not part of Aloka Lynx SDK.`,
      fixSuggestion:
        'Replace with official `@aloka-lynx/*` packages (`@aloka-lynx/bridge`, `@aloka-lynx/capabilities`, `@aloka-lynx/ui`, `@aloka-lynx/canvas`, `@aloka-lynx/map`, `@aloka-lynx/web-standards`, `@aloka-lynx/testing`) or `@lynx-js/lynx-ui` + `@lynx-js/luna-styles` for standard UI primitives.',
      fixSnippet: `import { Button } from '@lynx-js/lynx-ui'\nimport { LunaThemeProvider, AreaChart } from '@aloka-lynx/ui'`,
    })
  }

  // 10. Unstyled headless interactive `@lynx-js/lynx-ui` primitives
  const importsLynxUi = /from\s+['"]@lynx-js\/lynx-ui(?:\/[^'"]*)?['"]/.test(cleaned)
  if (importsLynxUi) {
    const headlessTagRegex =
      /<(Button|Switch|Checkbox|DialogContent|SheetContent|Input|Slider)(?=[\s/>])/g
    for (const match of cleaned.matchAll(headlessTagRegex)) {
      const prevChar = match.index > 0 ? cleaned[match.index - 1] : ''
      if (/[A-Za-z0-9_$]/.test(prevChar)) continue // skip TS generics like useRef<Input>(null)

      const tagName = match[1]
      const attrStart = match.index + 1 + tagName.length
      let pos = attrStart
      let braceDepth = 0
      let quote = null
      while (pos < cleaned.length) {
        const ch = cleaned[pos]
        if (quote) {
          if (ch === '\\' && pos + 1 < cleaned.length) {
            pos += 2
            continue
          }
          if (ch === quote) quote = null
          pos += 1
          continue
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch
          pos += 1
          continue
        }
        if (ch === '{') {
          braceDepth += 1
          pos += 1
          continue
        }
        if (ch === '}') {
          braceDepth = Math.max(0, braceDepth - 1)
          pos += 1
          continue
        }
        if (braceDepth === 0 && ch === '>') {
          break
        }
        pos += 1
      }

      const attrSlice = cleaned.slice(attrStart, pos)
      const hasClassName = /\bclassName\s*=/.test(attrSlice)
      const hasStyle = /\bstyle\s*=/.test(attrSlice)
      if (!hasClassName && !hasStyle) {
        addDiagnostic({
          ruleId: 'lynx-ui-headless-unstyled',
          severity: 'warning',
          offset: match.index,
          message: `\`<${tagName}>\` from \`@lynx-js/lynx-ui\` is rendered with neither \`className\` nor \`style\`. \`@lynx-js/lynx-ui\` primitives are 100% headless and render with no visual skin by default.`,
          fixSuggestion:
            'Apply Tailwind v3 + `@lynx-js/luna-styles` utility classes via `className` (or explicit `style`), or wrap the primitive in a styled local component under `web/src/components/ui/`.',
          fixSnippet: `<${tagName} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" />`,
        })
      }
    }
  }

  // 11. Combining `KeyboardAwareRoot` with `keyboardBehavior=resize` (Android 2x double-shift)
  const hasKeyboardAwareRoot = /\bKeyboardAwareRoot\b/.test(cleaned)
  if (hasKeyboardAwareRoot) {
    const resizeMatch =
      cleaned.match(/\bkeyboardBehavior\s*=\s*resize\b/i) ??
      cleaned.match(/\bkeyboardBehavior\s*[:=]\s*['"]resize['"]/i)
    if (resizeMatch && typeof resizeMatch.index === 'number') {
      addDiagnostic({
        ruleId: 'keyboard-aware-double-shift',
        severity: 'warning',
        offset: resizeMatch.index,
        message:
          'File combines `KeyboardAwareRoot` with `keyboardBehavior=resize`. On Android fullscreen `LynxShellActivity` pages this triggers both native `imeBottom` padding and `KeyboardAwareRoot` translation (2x double-shift).',
        fixSuggestion:
          'Remove `keyboardBehavior=resize` on pages wrapped in `KeyboardAwareRoot` (keep default `system` or `keyboardBehavior=nothing`). Reserve `?keyboardBehavior=resize` strictly for plain pages without `KeyboardAwareRoot`.',
        fixSnippet: `// Omit keyboardBehavior=resize when using KeyboardAwareRoot:\nnavigate({ path: 'chat.lynx.bundle' })`,
      })
    }
  }

  diagnostics.sort((a, b) => a.line - b.line || a.column - b.column)

  const errors = diagnostics.filter((d) => d.severity === 'error').length
  const warnings = diagnostics.filter((d) => d.severity === 'warning').length

  return {
    filename,
    ok: errors === 0,
    clean: diagnostics.length === 0,
    summary: {
      errors,
      warnings,
      total: diagnostics.length,
    },
    diagnostics,
  }
}
