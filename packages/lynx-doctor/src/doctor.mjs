import fs from 'node:fs'
import path from 'node:path'

export const DOCTOR_VERSION = '1.2.2'
export const NATIVE_SDK_VERSION = '1.2.0'
export const REQUIRED_SDK_RANGE = '>=1.2.0 <2.0.0'

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'build',
  '.gradle',
  'Pods',
  'DerivedData',
  'dist',
  'dist-external-bundle',
  '.cxx',
])

const IOS_CAPACITOR_REQUIRED_PLIST_KEYS = {
  Media: [
    'NSCameraUsageDescription',
    'NSMicrophoneUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSPhotoLibraryAddUsageDescription',
  ],
  Location: ['NSLocationWhenInUseUsageDescription', 'NSMotionUsageDescription'],
  Biometrics: ['NSFaceIDUsageDescription'],
  Bluetooth: ['NSBluetoothAlwaysUsageDescription'],
  NFC: ['NFCReaderUsageDescription'],
  ContactsCalendar: ['NSContactsUsageDescription', 'NSCalendarsUsageDescription'],
  Tracking: ['NSUserTrackingUsageDescription'],
}

const IOS_PLIST_FIX_HINTS = {
  NSCameraUsageDescription: '用于拍照、扫码与上传图片/视频内容。',
  NSMicrophoneUsageDescription: '用于录制语音与视频声音。',
  NSPhotoLibraryUsageDescription: '用于从相册选择图片或视频。',
  NSPhotoLibraryAddUsageDescription: '用于将图片或视频保存到系统相册。',
  NSLocationWhenInUseUsageDescription: '用于在使用期间提供地图展示与定位服务。',
  NSMotionUsageDescription: '用于读取设备运动姿态与计步器数据。',
  NSFaceIDUsageDescription: '用于面容 ID 身份校验与快捷登录。',
  NSBluetoothAlwaysUsageDescription: '用于扫描和连接附近的蓝牙外设。',
  NFCReaderUsageDescription: '用于读取附近的 NFC 标签信息。',
  NSContactsUsageDescription: '用于选择或保存联系人信息。',
  NSCalendarsUsageDescription: '用于读取和创建日程提醒。',
  NSUserTrackingUsageDescription: '用于经您授权后提供归因分析与个性化体验。',
}

export function parseSemver(raw) {
  if (!raw) return null
  const match = String(raw).match(/(\d+)\.(\d+)\.(\d+)/)
  if (!match) return null
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  }
}

function parseMajorVersion(raw) {
  if (!raw) return null
  const trimmed = String(raw).trim()
  if (/^workspace:/i.test(trimmed)) return null
  const match = trimmed.match(/^(?:[~^>=<=\s]*)(\d+)(?:\.\d+(?:\.\d+)?)?/)
  if (!match) return null
  return Number(match[1])
}

export function satisfiesSdkRange(rawVersion) {
  if (!rawVersion) return false
  const trimmed = String(rawVersion).trim()
  if (/^workspace:/i.test(trimmed)) return true
  const parsed = parseSemver(trimmed)
  if (!parsed) return false
  if (parsed.major !== 1) return false
  return parsed.minor >= 2
}

function walkFiles(dir, predicate, results = []) {
  if (!fs.existsSync(dir)) return results
  let entries
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return results
  }
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkFiles(fullPath, predicate, results)
    } else if (entry.isFile() && predicate(fullPath, entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8')
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1')
}

function stripRubyComments(source) {
  return source
    .split('\n')
    .map((line) => {
      const idx = line.indexOf('#')
      return idx >= 0 ? line.slice(0, idx) : line
    })
    .join('\n')
}

function parsePodfileEntries(podfileContent) {
  const cleaned = stripRubyComments(podfileContent)
  const pods = {}
  const podRegex =
    /^\s*pod\s+['"]([^'"]+)['"](?:([^#\n]*))?$/gm
  let match
  while ((match = podRegex.exec(cleaned)) !== null) {
    const rawName = match[1]
    const rest = match[2] ?? ''
    const [baseName, explicitSubspec] = rawName.split('/')
    if (!pods[baseName]) {
      pods[baseName] = {
        name: baseName,
        versions: [],
        subspecs: new Set(),
        hasPath: false,
      }
    }
    if (explicitSubspec) {
      pods[baseName].subspecs.add(explicitSubspec)
    }
    if (/:path\s*=>/.test(rest)) {
      pods[baseName].hasPath = true
    }

    // Extract version specifiers like '~> 1.2.0', '1.2.0', '>= 1.2.0'
    const versionMatches = [...rest.matchAll(/,\s*['"]((?:~>|>=|<=|>|<|=)?\s*\d+\.\d+(?:\.\d+)?)['"]/g)]
    for (const vm of versionMatches) {
      pods[baseName].versions.push(vm[1].trim())
    }

    // Extract :subspecs => ['Core', 'Media']
    const subspecsMatch = rest.match(/:subspecs\s*=>\s*\[([^\]]*)\]/)
    if (subspecsMatch) {
      for (const sm of subspecsMatch[1].matchAll(/['"]([^'"]+)['"]/g)) {
        pods[baseName].subspecs.add(sm[1].trim())
      }
    }
  }

  return pods
}

function parsePlistStrings(plistContent) {
  const map = new Map()
  const pairRegex = /<key>\s*([^<]+?)\s*<\/key>\s*<string>([\s\S]*?)<\/string>/g
  let match
  while ((match = pairRegex.exec(plistContent)) !== null) {
    map.set(match[1].trim(), match[2].trim())
  }
  return map
}

function toRelPath(rootDir, targetPath) {
  if (!targetPath) return undefined
  const rel = path.isAbsolute(targetPath) ? path.relative(rootDir, targetPath) : targetPath
  return rel.split(path.sep).join('/')
}

function makeCheck({ id, category, status, title, detail, fix, snippet, targetFile, fixSnippet }) {
  const item = { id, category, status, title, detail }
  if (targetFile) item.targetFile = targetFile.split(path.sep).join('/')
  if (fix) item.fix = fix
  const resolvedSnippet = fixSnippet ?? snippet
  if (resolvedSnippet) {
    item.fixSnippet = resolvedSnippet
    item.snippet = snippet ?? resolvedSnippet
  }
  return item
}

function findPreferredGradleFile(gradleContents) {
  const appGradle = gradleContents.find((g) => /(?:^|\/)app\/build\.gradle(?:\.kts)?$/.test(g.rel))
  return appGradle?.rel ?? gradleContents[0]?.rel ?? 'android/app/build.gradle.kts'
}

function findPreferredApplicationFile(rootDir, sourceFiles) {
  const appFile = sourceFiles.find((f) => /Application\.(kt|java)$/.test(f))
  if (appFile) return toRelPath(rootDir, appFile)
  if (sourceFiles[0]) return toRelPath(rootDir, sourceFiles[0])
  return 'android/app/src/main/java/MainApplication.kt'
}

function checkWebVersions(rootDir) {
  const candidates = [
    path.join(rootDir, 'web', 'package.json'),
    path.join(rootDir, 'package.json'),
  ].filter((p) => fs.existsSync(p))

  if (candidates.length === 0) {
    return [
      makeCheck({
        id: 'version-web',
        category: 'version',
        status: 'WARN',
        title: 'Web package.json 版本对齐',
        detail: '未找到 web/package.json 或根 package.json，跳过前端 @aloka-lynx/* 版本核验。',
        targetFile: 'web/package.json',
        fix: '确保前端工程位于 web/package.json 并声明 @aloka-lynx/* 依赖（^1.2.0）。',
        fixSnippet: `{\n  "dependencies": {\n    "@aloka-lynx/bridge": "^${DOCTOR_VERSION}",\n    "@aloka-lynx/ui": "^${DOCTOR_VERSION}",\n    "@aloka-lynx/web-standards": "^${DOCTOR_VERSION}"\n  }\n}`,
      }),
    ]
  }

  const pkgPath = candidates[0]
  const pkgRel = toRelPath(rootDir, pkgPath)
  let pkg
  try {
    pkg = JSON.parse(readText(pkgPath))
  } catch (error) {
    return [
      makeCheck({
        id: 'version-web',
        category: 'version',
        status: 'FAIL',
        title: 'Web package.json 解析失败',
        detail: `无法解析 ${pkgRel}: ${error.message}`,
        targetFile: pkgRel,
        fix: '修复 package.json 的 JSON 语法错误。',
        fixSnippet: `{\n  "dependencies": {\n    "@aloka-lynx/bridge": "^${DOCTOR_VERSION}"\n  }\n}`,
      }),
    ]
  }

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
    ...(pkg.peerDependencies ?? {}),
  }
  const alokaEntries = Object.entries(allDeps).filter(([name]) => name.startsWith('@aloka-lynx/'))

  if (alokaEntries.length === 0) {
    return [
      makeCheck({
        id: 'version-web',
        category: 'version',
        status: 'WARN',
        title: 'Web @aloka-lynx/* 依赖检查',
        detail: `${pkgRel} 未声明任何 @aloka-lynx/* 依赖。`,
        targetFile: pkgRel,
        fix: '按需安装 @aloka-lynx/bridge（^1.2.0）等运行时包。',
        fixSnippet: `"dependencies": {\n  "@aloka-lynx/bridge": "^${DOCTOR_VERSION}"\n}`,
      }),
    ]
  }

  const invalid = alokaEntries.filter(([, ver]) => !satisfiesSdkRange(ver))
  if (invalid.length > 0) {
    return [
      makeCheck({
        id: 'version-web',
        category: 'version',
        status: 'FAIL',
        title: 'Web @aloka-lynx/* 版本与原生 SDK 不对齐',
        detail: `以下包不满足 ${REQUIRED_SDK_RANGE}: ${invalid.map(([k, v]) => `${k}@${v}`).join(', ')}`,
        targetFile: pkgRel,
        fix: `请将所有 @aloka-lynx/* 依赖升级到 ^${DOCTOR_VERSION}（满足 ${REQUIRED_SDK_RANGE}）。`,
        fixSnippet: invalid.map(([k]) => `"${k}": "^${DOCTOR_VERSION}"`).join(',\n'),
      }),
    ]
  }

  return [
    makeCheck({
      id: 'version-web',
      category: 'version',
      status: 'PASS',
      title: 'Web @aloka-lynx/* 版本对齐',
      detail: `${pkgRel} 中 ${alokaEntries.length} 个 @aloka-lynx/* 包均满足 ${REQUIRED_SDK_RANGE}。`,
      targetFile: pkgRel,
    }),
  ]
}

function checkWebLynxUiAndTesting(rootDir) {
  const candidates = [
    path.join(rootDir, 'web', 'package.json'),
    path.join(rootDir, 'package.json'),
  ].filter((p) => fs.existsSync(p))

  if (candidates.length === 0) return []

  const pkgPath = candidates[0]
  const pkgRel = toRelPath(rootDir, pkgPath)
  const webRoot = path.dirname(pkgPath)
  let pkg
  try {
    pkg = JSON.parse(readText(pkgPath))
  } catch {
    return []
  }

  const allDeps = {
    ...(pkg.dependencies ?? {}),
    ...(pkg.devDependencies ?? {}),
    ...(pkg.peerDependencies ?? {}),
  }

  const checks = []
  const hasLynxUi = Boolean(allDeps['@lynx-js/lynx-ui'])

  if (hasLynxUi) {
    // 1. web-lynx-ui-styling: FAIL on Tailwind v4, WARN if luna-styles / tailwindcss / tailwind-preset missing
    const twVersion = allDeps.tailwindcss
    const twMajor = parseMajorVersion(twVersion)
    const hasTw4 =
      (typeof twVersion === 'string' && /^(?:~|\^)?4(?:\.|$|\s|-)/.test(twVersion.trim())) ||
      (twMajor !== null && twMajor >= 4)

    if (hasTw4) {
      checks.push(
        makeCheck({
          id: 'web-lynx-ui-styling',
          category: 'web',
          status: 'FAIL',
          title: 'Tailwind CSS v4 与 Lynx 不兼容（必须锁定 v3.4.x）',
          detail: `${pkgRel} 中检测到 tailwindcss@${twVersion}。@lynx-js/tailwind-preset 与 @lynx-js/luna-tailwind 仅支持 tailwindcss@^3.4.0，Tailwind v4 会导致样式构建失败。`,
          targetFile: pkgRel,
          fix: '将 devDependencies 中的 tailwindcss 降级并锁定为 "^3.4.17"，并配合 @lynx-js/tailwind-preset 与 @lynx-js/luna-tailwind 使用。',
          fixSnippet: `"devDependencies": {\n  "tailwindcss": "^3.4.17",\n  "@lynx-js/tailwind-preset": "^0.6.0",\n  "@lynx-js/luna-tailwind": "^0.2.3"\n}`,
        }),
      )
    } else {
      const missingStyling = []
      if (!allDeps['@lynx-js/luna-styles']) missingStyling.push('@lynx-js/luna-styles')
      if (!twVersion) missingStyling.push('tailwindcss')
      if (!allDeps['@lynx-js/tailwind-preset']) missingStyling.push('@lynx-js/tailwind-preset')

      if (missingStyling.length > 0) {
        checks.push(
          makeCheck({
            id: 'web-lynx-ui-styling',
            category: 'web',
            status: 'WARN',
            title: '@lynx-js/lynx-ui 缺少样式层依赖（无默认视觉皮肤）',
            detail: `${pkgRel} 已安装 @lynx-js/lynx-ui，但缺少样式依赖: ${missingStyling.join(', ')}。@lynx-js/lynx-ui 为 100% headless 无样式原语，未接入 Luna 主题与 Tailwind v3 时组件无默认外观。`,
            targetFile: pkgRel,
            fix: '安装 @lynx-js/luna-styles（dependencies）与 tailwindcss@^3.4.17 + @lynx-js/tailwind-preset + @lynx-js/luna-tailwind（devDependencies）。',
            fixSnippet: `"dependencies": {\n  "@lynx-js/luna-styles": "^0.2.3"\n},\n"devDependencies": {\n  "tailwindcss": "^3.4.17",\n  "@lynx-js/tailwind-preset": "^0.6.0",\n  "@lynx-js/luna-tailwind": "^0.2.3"\n}`,
          }),
        )
      } else {
        checks.push(
          makeCheck({
            id: 'web-lynx-ui-styling',
            category: 'web',
            status: 'PASS',
            title: '@lynx-js/lynx-ui 样式层配置合规（Luna + Tailwind v3）',
            detail: `${pkgRel} 已配置 @lynx-js/luna-styles、@lynx-js/tailwind-preset 与 tailwindcss@${twVersion}。`,
            targetFile: pkgRel,
          }),
        )
      }
    }

    // 2. web-lynx-ui-gesture: WARN if web/lynx.config.{ts,mjs,js} lacks enableNewGesture: true
    const configCandidates = ['lynx.config.ts', 'lynx.config.mjs', 'lynx.config.js']
      .map((name) => path.join(webRoot, name))
      .filter((p) => fs.existsSync(p))

    if (configCandidates.length === 0) {
      const defaultConfigRel = toRelPath(rootDir, path.join(webRoot, 'lynx.config.ts'))
      checks.push(
        makeCheck({
          id: 'web-lynx-ui-gesture',
          category: 'web',
          status: 'WARN',
          title: '@lynx-js/lynx-ui 缺少 lynx.config enableNewGesture: true 配置',
          detail: `未在 ${toRelPath(rootDir, webRoot)} 中找到 lynx.config.{ts,mjs,js}，无法确认是否已为 @lynx-js/lynx-ui 开启 enableNewGesture: true。`,
          targetFile: defaultConfigRel,
          fix: '在 lynx.config.ts 的 pluginReactLynx(...) 中启用 enableNewGesture: true。',
          fixSnippet: `pluginReactLynx({\n  engineVersion: '4.3.0',\n  enableNewGesture: true,\n})`,
        }),
      )
    } else {
      const cfgPath = configCandidates[0]
      const cfgRel = toRelPath(rootDir, cfgPath)
      const cfgContent = stripComments(readText(cfgPath))
      if (!/\benableNewGesture\s*:\s*true\b/.test(cfgContent)) {
        checks.push(
          makeCheck({
            id: 'web-lynx-ui-gesture',
            category: 'web',
            status: 'WARN',
            title: '@lynx-js/lynx-ui 未开启 enableNewGesture: true',
            detail: `${cfgRel} 未包含 enableNewGesture: true。@lynx-js/lynx-ui 的 Sheet/Slider/Swiper 等手势交互依赖新版主线程手势运行时。`,
            targetFile: cfgRel,
            fix: `在 ${cfgRel} 的 pluginReactLynx(...) 选项中添加 enableNewGesture: true。`,
            fixSnippet: `pluginReactLynx({\n  engineVersion: '4.3.0',\n  enableNewGesture: true,\n})`,
          }),
        )
      } else {
        checks.push(
          makeCheck({
            id: 'web-lynx-ui-gesture',
            category: 'web',
            status: 'PASS',
            title: '@lynx-js/lynx-ui 手势运行时已开启',
            detail: `${cfgRel} 已正确声明 enableNewGesture: true。`,
            targetFile: cfgRel,
          }),
        )
      }
    }

    // 3. web-lynx-ui-types: WARN if @types/react is missing when @lynx-js/lynx-ui is installed
    if (!allDeps['@types/react']) {
      checks.push(
        makeCheck({
          id: 'web-lynx-ui-types',
          category: 'web',
          status: 'WARN',
          title: '@lynx-js/lynx-ui 缺少 @types/react 类型依赖',
          detail: `${pkgRel} 已安装 @lynx-js/lynx-ui，但缺少 @types/react，可能导致 TypeScript 校验 JSX/组件 Props 类型失败。`,
          targetFile: pkgRel,
          fix: '在 devDependencies 中补充 "@types/react": "^18.3.28"。',
          fixSnippet: `"devDependencies": {\n  "@types/react": "^18.3.28"\n}`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'web-lynx-ui-types',
          category: 'web',
          status: 'PASS',
          title: '@lynx-js/lynx-ui 类型依赖完备',
          detail: `${pkgRel} 已声明 @types/react@${allDeps['@types/react']}。`,
          targetFile: pkgRel,
        }),
      )
    }
  }

  // 4. web-vitest-version: If both vitest and @lynx-js/react are in web/package.json, FAIL if vitest major >= 4
  if (allDeps.vitest && allDeps['@lynx-js/react']) {
    const vitestVer = allDeps.vitest
    const vitestMajor = parseMajorVersion(vitestVer)
    if (vitestMajor !== null && vitestMajor >= 4) {
      checks.push(
        makeCheck({
          id: 'web-vitest-version',
          category: 'web',
          status: 'FAIL',
          title: 'Vitest 主版本不兼容 @lynx-js/react/testing-library（必须锁定 v3.2.x）',
          detail: `${pkgRel} 中同时声明了 @lynx-js/react 与 vitest@${vitestVer}。@lynx-js/react/testing-library 依赖 Vitest v3 内部环境 API，Vitest v4+ 会导致测试运行失败。`,
          targetFile: pkgRel,
          fix: '将 devDependencies 中的 vitest 锁定为 "^3.2.7"（配合 @aloka-lynx/testing 使用）。',
          fixSnippet: `"devDependencies": {\n  "vitest": "^3.2.7"\n}`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'web-vitest-version',
          category: 'web',
          status: 'PASS',
          title: 'Vitest 版本与 @lynx-js/react/testing-library 兼容',
          detail: `${pkgRel} 中 vitest@${vitestVer} 满足 Vitest v3.x 兼容要求。`,
          targetFile: pkgRel,
        }),
      )
    }
  }

  // 5. android-keyboard-double-shift: Scan web/src/** and WARN if BOTH KeyboardAwareRoot AND keyboardBehavior=resize appear together
  const webSrcDir = path.join(webRoot, 'src')
  const webSrcFiles = fs.existsSync(webSrcDir)
    ? walkFiles(webSrcDir, (_full, name) => /\.(?:[cm]?[jt]sx?)$/.test(name))
    : []

  const keyboardAwareFiles = []
  const resizeParamFiles = []
  const combinedFiles = []

  for (const sf of webSrcFiles) {
    const cleaned = stripComments(readText(sf))
    const hasKeyboardAware = /\bKeyboardAwareRoot\b/.test(cleaned)
    const hasResizeParam =
      /\bkeyboardBehavior\s*=\s*resize\b/i.test(cleaned) ||
      /\bkeyboardBehavior\s*[:=]\s*['"]resize['"]/i.test(cleaned)
    const rel = toRelPath(rootDir, sf)
    if (hasKeyboardAware) keyboardAwareFiles.push(rel)
    if (hasResizeParam) resizeParamFiles.push(rel)
    if (hasKeyboardAware && hasResizeParam) combinedFiles.push(rel)
  }

  if (keyboardAwareFiles.length > 0 && resizeParamFiles.length > 0) {
    const target = combinedFiles[0] ?? resizeParamFiles[0]
    const detail =
      combinedFiles.length > 0
        ? `以下源码同时使用了 KeyboardAwareRoot 与 keyboardBehavior=resize: ${combinedFiles.join(', ')}。Android 全屏 LynxShellActivity 页面会同时触发原生 imeBottom padding 与 KeyboardAwareRoot 位移，导致 2x 键盘双重顶起。`
        : `检测到 web/src 中同时存在 KeyboardAwareRoot (${keyboardAwareFiles.join(', ')}) 与 keyboardBehavior=resize (${resizeParamFiles.join(', ')})，若落在同一 Android 全屏页面会导致 2x 键盘双重顶起。`
    checks.push(
      makeCheck({
        id: 'android-keyboard-double-shift',
        category: 'android',
        status: 'WARN',
        title: 'Android 键盘双重顶起风险（KeyboardAwareRoot + keyboardBehavior=resize）',
        detail,
        targetFile: target,
        fix: '使用 KeyboardAwareRoot 的页面请移除路由参数 keyboardBehavior=resize（保持默认 system 或 keyboardBehavior=nothing）；仅在未引入 KeyboardAwareRoot 的普通页面使用 ?keyboardBehavior=resize。',
        fixSnippet: `// KeyboardAwareRoot 页面不要传 ?keyboardBehavior=resize\nnavigate({ path: 'chat.lynx.bundle' })`,
      }),
    )
  } else if (hasLynxUi && webSrcFiles.length > 0) {
    checks.push(
      makeCheck({
        id: 'android-keyboard-double-shift',
        category: 'android',
        status: 'PASS',
        title: 'Android 键盘避让配置无双重顶起冲突',
        detail: `已扫描 ${webSrcFiles.length} 个前端源码文件，未发现 KeyboardAwareRoot 与 keyboardBehavior=resize 冲突混用。`,
        targetFile: toRelPath(rootDir, webSrcDir),
      }),
    )
  }

  return checks
}

function checkAndroid(rootDir) {
  const androidDir = path.join(rootDir, 'android')
  if (!fs.existsSync(androidDir)) {
    return [
      makeCheck({
        id: 'android-present',
        category: 'android',
        status: 'WARN',
        title: 'Android 工程目录检查',
        detail: '未检测到 android/ 目录，跳过 Android 合规与构建检查。',
        targetFile: 'android/app/build.gradle.kts',
        fix: '如集成 Android 宿主，请创建 android/ 工程并引入 com.aloka.lynx:lynx-bom:1.2.0。',
        fixSnippet: `dependencies {\n    implementation(platform("com.aloka.lynx:lynx-bom:1.2.0"))\n    implementation("com.aloka.lynx:lynx-shell-android")\n}`,
      }),
    ]
  }

  const checks = []
  const gradleFiles = walkFiles(
    androidDir,
    (_full, name) => name === 'build.gradle.kts' || name === 'build.gradle',
  )
  const gradleContents = gradleFiles.map((f) => ({
    file: f,
    rel: toRelPath(rootDir, f),
    content: stripComments(readText(f)),
  }))
  const preferredGradle = findPreferredGradleFile(gradleContents)

  // 1. minSdk >= 26
  const minSdkValues = []
  for (const g of gradleContents) {
    for (const m of g.content.matchAll(/\bminSdk(?:Version)?\s*(?:=|\s)\s*(\d+)/g)) {
      minSdkValues.push({ file: g.rel, value: Number(m[1]) })
    }
  }
  if (minSdkValues.length === 0) {
    checks.push(
      makeCheck({
        id: 'android-min-sdk',
        category: 'android',
        status: 'FAIL',
        title: 'Android minSdk 检查',
        detail: '未在 android/**/build.gradle* 中找到 minSdk 声明。',
        targetFile: preferredGradle,
        fix: '在 app/build.gradle.kts 的 defaultConfig 中设置 minSdk = 26。',
        fixSnippet: `android {\n    defaultConfig {\n        minSdk = 26\n    }\n}`,
      }),
    )
  } else {
    const tooLow = minSdkValues.filter((item) => item.value < 26)
    if (tooLow.length > 0) {
      checks.push(
        makeCheck({
          id: 'android-min-sdk',
          category: 'android',
          status: 'FAIL',
          title: 'Android minSdk 低于 26',
          detail: `检测到低于 26 的 minSdk: ${tooLow.map((x) => `${x.file} (minSdk=${x.value})`).join(', ')}`,
          targetFile: tooLow[0].file,
          fix: 'Aloka Lynx Android SDK v1.2.0 要求 minSdk >= 26，请升级 defaultConfig.minSdk。',
          fixSnippet: `defaultConfig {\n    minSdk = 26\n}`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'android-min-sdk',
          category: 'android',
          status: 'PASS',
          title: 'Android minSdk 合规',
          detail: `检测到 ${minSdkValues.map((x) => `${x.file} (minSdk=${x.value})`).join(', ')}，均满足 >= 26。`,
          targetFile: minSdkValues[0].file,
        }),
      )
    }
  }

  // 2. com.aloka.lynx BOM & version alignment
  const bomMatches = []
  const directCoords = []
  for (const g of gradleContents) {
    for (const m of g.content.matchAll(
      /platform\(\s*["']com\.aloka\.lynx:lynx-bom:([^"']+)["']\s*\)/g,
    )) {
      bomMatches.push({ file: g.rel, version: m[1].trim() })
    }
    for (const m of g.content.matchAll(
      /["']com\.aloka\.lynx:([a-z0-9-]+)(?::([^"']+))?["']/g,
    )) {
      if (m[1] === 'lynx-bom') continue
      directCoords.push({ file: g.rel, artifact: m[1], version: m[2]?.trim() ?? null })
    }
  }

  if (bomMatches.length === 0 && directCoords.length === 0) {
    checks.push(
      makeCheck({
        id: 'version-android',
        category: 'version',
        status: 'WARN',
        title: 'Android com.aloka.lynx 依赖检查',
        detail: '未在 android/**/build.gradle* 中检测到 com.aloka.lynx:* 坐标。',
        targetFile: preferredGradle,
        fix: `引入 com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION} 与 com.aloka.lynx:lynx-shell-android。`,
        fixSnippet: `dependencies {\n    implementation(platform("com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION}"))\n    implementation("com.aloka.lynx:lynx-shell-android")\n}`,
      }),
    )
  } else {
    const badBom = bomMatches.filter((b) => !satisfiesSdkRange(b.version))
    const badDirect = directCoords.filter((c) => c.version && !satisfiesSdkRange(c.version))
    if (badBom.length > 0 || badDirect.length > 0) {
      const badList = [
        ...badBom.map((b) => `lynx-bom:${b.version}`),
        ...badDirect.map((c) => `${c.artifact}:${c.version}`),
      ]
      const targetGradle = (badBom[0] ?? badDirect[0])?.file ?? preferredGradle
      checks.push(
        makeCheck({
          id: 'version-android',
          category: 'version',
          status: 'FAIL',
          title: 'Android SDK 版本与契约不对齐',
          detail: `以下 Android 坐标不满足 ${REQUIRED_SDK_RANGE}: ${badList.join(', ')}`,
          targetFile: targetGradle,
          fix: `使用 com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION} 统一锁定所有模块版本。`,
          fixSnippet: `dependencies {\n    implementation(platform("com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION}"))\n    implementation("com.aloka.lynx:lynx-shell-android")\n}`,
        }),
      )
    } else if (bomMatches.length === 0) {
      checks.push(
        makeCheck({
          id: 'version-android',
          category: 'version',
          status: 'WARN',
          title: 'Android 建议使用 lynx-bom 统一版本',
          detail: `检测到直接版本声明 (${directCoords.map((c) => `${c.artifact}:${c.version ?? 'unspecified'}`).join(', ')})，未使用 com.aloka.lynx:lynx-bom。`,
          targetFile: directCoords[0].file,
          fix: `推荐改用 implementation(platform("com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION}")) 管理所有模块版本。`,
          fixSnippet: `implementation(platform("com.aloka.lynx:lynx-bom:${NATIVE_SDK_VERSION}"))\nimplementation("com.aloka.lynx:lynx-shell-android")`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'version-android',
          category: 'version',
          status: 'PASS',
          title: 'Android BOM 与版本对齐',
          detail: `已通过 com.aloka.lynx:lynx-bom:${bomMatches[0].version} 对齐 ${directCoords.length} 个模块。`,
          targetFile: bomMatches[0].file,
        }),
      )
    }
  }

  // 3. AndroidManifest.xml: LynxShellActivity must NOT be exported="true"
  const manifestFiles = walkFiles(androidDir, (_full, name) => name === 'AndroidManifest.xml')
  const exposedActivities = []
  for (const mf of manifestFiles) {
    const content = readText(mf)
    const activityRegex = /<activity\b[^>]*>/g
    let match
    while ((match = activityRegex.exec(content)) !== null) {
      const tag = match[0]
      if (
        /android:name\s*=\s*["'][^"']*LynxShellActivity["']/.test(tag) &&
        /android:exported\s*=\s*["']true["']/.test(tag)
      ) {
        exposedActivities.push(toRelPath(rootDir, mf))
      }
    }
  }
  if (exposedActivities.length > 0) {
    checks.push(
      makeCheck({
        id: 'android-manifest-exported',
        category: 'android',
        status: 'FAIL',
        title: 'LynxShellActivity 不得设为 android:exported="true"',
        detail: `以下 Manifest 将 LynxShellActivity 对外暴露: ${exposedActivities.join(', ')}`,
        targetFile: exposedActivities[0],
        fix: '移除对 LynxShellActivity 的 android:exported="true" 覆写，或显式保持 android:exported="false" 以防止外部恶意拉起任意 URL。',
        fixSnippet: `<activity\n    android:name="com.example.lynxshell.LynxShellActivity"\n    android:exported="false" />`,
      }),
    )
  } else {
    checks.push(
      makeCheck({
        id: 'android-manifest-exported',
        category: 'android',
        status: 'PASS',
        title: 'AndroidManifest LynxShellActivity 安全隔离',
        detail: `已扫描 ${manifestFiles.length} 份 AndroidManifest.xml，未将 LynxShellActivity 误设为 exported="true"。`,
        targetFile: manifestFiles[0] ? toRelPath(rootDir, manifestFiles[0]) : 'android/app/src/main/AndroidManifest.xml',
      }),
    )
  }

  // 4. Privacy initialization: must not bypass LynxHost.prepare by calling legacy LynxRouter.install directly
  const sourceFiles = walkFiles(
    androidDir,
    (_full, name) => name.endsWith('.kt') || name.endsWith('.java'),
  )
  const legacyBypassFiles = []
  let prepareFile = null
  for (const sf of sourceFiles) {
    const content = stripComments(readText(sf))
    const usesPrepare = /\bLynxHost\.prepare\s*\(/.test(content)
    const usesLegacyInstall = /\bLynxRouter\.install\s*\(/.test(content)
    if (usesPrepare && !prepareFile) prepareFile = toRelPath(rootDir, sf)
    if (usesLegacyInstall && !usesPrepare) {
      legacyBypassFiles.push(toRelPath(rootDir, sf))
    }
  }

  if (legacyBypassFiles.length > 0) {
    checks.push(
      makeCheck({
        id: 'android-privacy-init',
        category: 'android',
        status: 'FAIL',
        title: 'Android 隐私合规初始化检查失败',
        detail: `检测到绕过 LynxHost.prepare 直接调用旧 LynxRouter.install: ${legacyBypassFiles.join(', ')}`,
        targetFile: legacyBypassFiles[0],
        fix: '请在 Application.onCreate() 中调用 LynxHost.prepare(this)，并在用户同意隐私政策后调用 LynxHost.activate(LynxPrivacyConsent(...))。',
        fixSnippet: `LynxHost.prepare(this) { autoDiscoverPlugins = true }\n// 用户同意隐私协议后再激活：\nLynxHost.activate(LynxPrivacyConsent(core = true, ota = true))`,
      }),
    )
  } else if (sourceFiles.length > 0 && !prepareFile) {
    checks.push(
      makeCheck({
        id: 'android-privacy-init',
        category: 'android',
        status: 'WARN',
        title: '未检测到 LynxHost.prepare 初始化入口',
        detail: '在 Android 源码中未找到 LynxHost.prepare(...) 调用。',
        targetFile: findPreferredApplicationFile(rootDir, sourceFiles),
        fix: '建议在 Application.onCreate() 中使用两阶段 LynxHost.prepare / LynxHost.activate。',
        fixSnippet: `LynxHost.prepare(this) { autoDiscoverPlugins = true }\n// 用户同意隐私协议后再激活：\nLynxHost.activate(LynxPrivacyConsent(core = true, ota = true))`,
      }),
    )
  } else {
    checks.push(
      makeCheck({
        id: 'android-privacy-init',
        category: 'android',
        status: 'PASS',
        title: 'Android 两阶段隐私初始化合规',
        detail: '已使用 LynxHost.prepare(...) 且未发现绕过门面直接调用旧 LynxRouter.install。',
        targetFile: prepareFile ?? findPreferredApplicationFile(rootDir, sourceFiles),
      }),
    )
  }

  // 5. Hardcoded API key scan across Gradle, Manifest, Kotlin/Java
  const hardcodedFindings = []
  for (const mf of manifestFiles) {
    const content = readText(mf)
    const metaRegex =
      /android:name\s*=\s*["']com\.amap\.api\.v2\.apikey["'][^>]*android:value\s*=\s*["']([^"']+)["']/g
    for (const m of content.matchAll(metaRegex)) {
      const val = m[1].trim()
      if (val && !val.startsWith('${') && !val.startsWith('@string/')) {
        const rel = toRelPath(rootDir, mf)
        hardcodedFindings.push({ file: rel, label: `${rel} (com.amap.api.v2.apikey)` })
      }
    }
  }
  for (const sf of sourceFiles) {
    const content = stripComments(readText(sf))
    const amapCallRegex = /\bamap\s*\([^)]*apiKey\s*=\s*["']([A-Za-z0-9_-]{16,})["']/g
    if (amapCallRegex.test(content)) {
      const rel = toRelPath(rootDir, sf)
      hardcodedFindings.push({ file: rel, label: `${rel} (amap apiKey literal)` })
    }
  }
  for (const g of gradleContents) {
    const literalKeyRegex =
      /buildConfigField\(\s*["']String["']\s*,\s*["']AMAP_API_KEY["']\s*,\s*["']\\"[A-Za-z0-9_-]{16,}\\"["']\s*\)/g
    if (literalKeyRegex.test(g.content)) {
      hardcodedFindings.push({ file: g.rel, label: `${g.rel} (AMAP_API_KEY buildConfigField literal)` })
    }
  }

  if (hardcodedFindings.length > 0) {
    checks.push(
      makeCheck({
        id: 'android-no-hardcoded-apikey',
        category: 'android',
        status: 'FAIL',
        title: '检测到硬编码 API Key',
        detail: `请勿将高德等第三方 API Key 硬编码进源码/清单: ${hardcodedFindings.map((f) => f.label).join(', ')}`,
        targetFile: hardcodedFindings[0].file,
        fix: '改为通过环境变量 AMAP_API_KEY 或被 .gitignore 忽略的 local.properties 注入 BuildConfig，并在 LynxHost.prepare 中传入。',
        fixSnippet: `val amapApiKey = providers.environmentVariable("AMAP_API_KEY").orElse("").get()\nbuildConfigField("String", "AMAP_API_KEY", "\\"$amapApiKey\\"")`,
      }),
    )
  } else {
    checks.push(
      makeCheck({
        id: 'android-no-hardcoded-apikey',
        category: 'android',
        status: 'PASS',
        title: 'Android 无硬编码 API Key',
        detail: '未在 Android 清单、Gradle 或源码中发现硬编码 API Key。',
        targetFile: preferredGradle,
      }),
    )
  }

  return checks
}

function checkIos(rootDir) {
  const iosDir = path.join(rootDir, 'ios')
  const rootPackageSwift = path.join(rootDir, 'Package.swift')
  const iosPackageSwift = path.join(iosDir, 'Package.swift')
  const podfilePath = path.join(iosDir, 'Podfile')

  if (!fs.existsSync(iosDir) && !fs.existsSync(rootPackageSwift)) {
    return [
      makeCheck({
        id: 'ios-present',
        category: 'ios',
        status: 'WARN',
        title: 'iOS 工程目录检查',
        detail: '未检测到 ios/ 目录或 Package.swift，跳过 iOS 合规检查。',
        targetFile: 'ios/Podfile',
        fix: `如集成 iOS 宿主，请创建 ios/Podfile 并声明 LynxShellKit (~> ${NATIVE_SDK_VERSION})。`,
        fixSnippet: `platform :ios, '14.0'\nuse_frameworks! :linkage => :static\n\npod 'LynxShellKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']`,
      }),
    ]
  }

  const checks = []
  let pods = {}

  if (fs.existsSync(podfilePath)) {
    const podfileContent = readText(podfilePath)
    const cleanedPodfile = stripRubyComments(podfileContent)
    pods = parsePodfileEntries(podfileContent)

    // 1. iOS Pod version alignment
    const alokaPodNames = ['LynxShellKit', 'LynxCapacitorKit', 'LynxShellDebugKit', 'LynxMapKit']
    const detectedPods = alokaPodNames.map((n) => pods[n]).filter(Boolean)

    if (detectedPods.length === 0) {
      checks.push(
        makeCheck({
          id: 'version-ios',
          category: 'version',
          status: 'WARN',
          title: 'iOS Podfile 依赖检查',
          detail: 'ios/Podfile 中未找到 LynxShellKit / LynxCapacitorKit 依赖声明。',
          targetFile: 'ios/Podfile',
          fix: `在 Podfile 中添加 pod 'LynxShellKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']。`,
          fixSnippet: `pod 'LynxShellKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']`,
        }),
      )
    } else {
      const badVersions = []
      for (const pod of detectedPods) {
        if (pod.versions.length > 0) {
          for (const v of pod.versions) {
            if (!satisfiesSdkRange(v)) {
              badVersions.push(`${pod.name} (${v})`)
            }
          }
        } else if (!pod.hasPath) {
          badVersions.push(`${pod.name} (未锁定版本)`)
        }
      }

      if (badVersions.length > 0) {
        checks.push(
          makeCheck({
            id: 'version-ios',
            category: 'version',
            status: 'FAIL',
            title: 'iOS Pod 版本与契约不对齐',
            detail: `以下 Pod 版本不满足 ${REQUIRED_SDK_RANGE}: ${badVersions.join(', ')}`,
            targetFile: 'ios/Podfile',
            fix: `请将 LynxShellKit / LynxCapacitorKit / LynxShellDebugKit 版本锁定至 '~> ${NATIVE_SDK_VERSION}'。`,
            fixSnippet: `pod 'LynxShellKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']\npod 'LynxCapacitorKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']`,
          }),
        )
      } else {
        checks.push(
          makeCheck({
            id: 'version-ios',
            category: 'version',
            status: 'PASS',
            title: 'iOS Pod 版本对齐',
            detail: `已检测到 ${detectedPods.map((p) => `${p.name}(${p.versions.join(',') || ':path'})`).join(', ')}，满足 ${REQUIRED_SDK_RANGE}。`,
            targetFile: 'ios/Podfile',
          }),
        )
      }
    }

    // 2. Check dynamic use_frameworks! without :linkage => :static
    const useFrameworksMatches = [...cleanedPodfile.matchAll(/^\s*use_frameworks!(.*)$/gm)]
    const hasDynamicFrameworks = useFrameworksMatches.some((m) => {
      const opts = m[1] ?? ''
      if (/:linkage\s*=>\s*:dynamic/.test(opts)) return true
      if (/:linkage\s*=>\s*:static/.test(opts)) return false
      return true
    })

    if (hasDynamicFrameworks) {
      checks.push(
        makeCheck({
          id: 'ios-static-linkage',
          category: 'ios',
          status: 'FAIL',
          title: 'iOS Podfile 禁止误用动态 use_frameworks!',
          detail: '检测到未指定 :linkage => :static 的 use_frameworks!，会导致 Lynx/PrimJS 静态库重复符号或动态库启动劣化。',
          targetFile: 'ios/Podfile',
          fix: '改为 use_frameworks! :linkage => :static（或改用 use_modular_headers!）。',
          fixSnippet: `platform :ios, '14.0'\nuse_frameworks! :linkage => :static`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'ios-static-linkage',
          category: 'ios',
          status: 'PASS',
          title: 'iOS Podfile 静态链接配置合规',
          detail: 'Podfile 已采用静态链接策略（use_frameworks! :linkage => :static 或非动态模式）。',
          targetFile: 'ios/Podfile',
        }),
      )
    }
  } else if (fs.existsSync(iosPackageSwift) || fs.existsSync(rootPackageSwift)) {
    const pkgSwiftPath = fs.existsSync(iosPackageSwift) ? iosPackageSwift : rootPackageSwift
    const pkgSwiftRel = toRelPath(rootDir, pkgSwiftPath)
    const content = readText(pkgSwiftPath)
    const verMatch = content.match(/AlokaLynx[^)]*from:\s*"([^"]+)"/)
    if (verMatch && !satisfiesSdkRange(verMatch[1])) {
      checks.push(
        makeCheck({
          id: 'version-ios',
          category: 'version',
          status: 'FAIL',
          title: 'SwiftPM AlokaLynx 版本不对齐',
          detail: `${pkgSwiftRel} 中版本 "${verMatch[1]}" 不满足 ${REQUIRED_SDK_RANGE}。`,
          targetFile: pkgSwiftRel,
          fix: `将 Package.swift 中 AlokaLynx 依赖版本更新为 from: "${NATIVE_SDK_VERSION}"。`,
          fixSnippet: `.package(url: "...", from: "${NATIVE_SDK_VERSION}")`,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'version-ios',
          category: 'version',
          status: 'PASS',
          title: 'iOS SwiftPM 配置检查',
          detail: `检测到 ${pkgSwiftRel}。`,
          targetFile: pkgSwiftRel,
        }),
      )
    }
  } else {
    checks.push(
      makeCheck({
        id: 'version-ios',
        category: 'version',
        status: 'WARN',
        title: 'iOS 依赖清单缺失',
        detail: '未找到 ios/Podfile 或 Package.swift。',
        targetFile: 'ios/Podfile',
        fix: `创建 ios/Podfile 并声明 LynxShellKit (~> ${NATIVE_SDK_VERSION})。`,
        fixSnippet: `platform :ios, '14.0'\nuse_frameworks! :linkage => :static\n\npod 'LynxShellKit', '~> ${NATIVE_SDK_VERSION}', :subspecs => ['Core']`,
      }),
    )
  }

  // 3. Required NS*UsageDescription keys based on enabled Podfile subspecs
  const requiredKeys = new Map() // key -> Set<sourceSubspec>
  const capPod = pods.LynxCapacitorKit
  if (capPod) {
    const enabledCapSubspecs = capPod.subspecs.has('All')
      ? Object.keys(IOS_CAPACITOR_REQUIRED_PLIST_KEYS)
      : [...capPod.subspecs]
    for (const subspec of enabledCapSubspecs) {
      for (const key of IOS_CAPACITOR_REQUIRED_PLIST_KEYS[subspec] ?? []) {
        if (!requiredKeys.has(key)) requiredKeys.set(key, new Set())
        requiredKeys.get(key).add(`LynxCapacitorKit/${subspec}`)
      }
    }
  }
  const shellPod = pods.LynxShellKit
  if (shellPod && shellPod.subspecs.has('Map')) {
    if (!requiredKeys.has('NSLocationWhenInUseUsageDescription')) {
      requiredKeys.set('NSLocationWhenInUseUsageDescription', new Set())
    }
    requiredKeys.get('NSLocationWhenInUseUsageDescription').add('LynxShellKit/Map')
  }

  const plistFiles = fs.existsSync(iosDir)
    ? walkFiles(iosDir, (_full, name) => name === 'Info.plist')
    : []

  if (requiredKeys.size === 0) {
    checks.push(
      makeCheck({
        id: 'ios-usage-descriptions',
        category: 'ios',
        status: 'PASS',
        title: 'iOS Info.plist 敏感权限文案检查',
        detail: '当前仅启用 Core 零敏感权限模块，无需额外 NS*UsageDescription 声明。',
        targetFile: plistFiles[0] ? toRelPath(rootDir, plistFiles[0]) : 'ios/App/Info.plist',
      }),
    )
  } else if (plistFiles.length === 0) {
    const missingKeys = [...requiredKeys.keys()]
    checks.push(
      makeCheck({
        id: 'ios-usage-descriptions',
        category: 'ios',
        status: 'FAIL',
        title: 'iOS Info.plist 缺失（App Store ITMS-90683 风险）',
        detail: `已启用敏感权限 Subspec，但未找到 ios/**/Info.plist，缺少: ${missingKeys.join(', ')}`,
        targetFile: 'ios/App/Info.plist',
        fix: '创建 ios/App/Info.plist 并声明对应 NS*UsageDescription 隐私用途说明。',
        fixSnippet: missingKeys
          .map(
            (k) => `<key>${k}</key>\n<string>${IOS_PLIST_FIX_HINTS[k] ?? '请填写权限使用说明'}</string>`,
          )
          .join('\n'),
      }),
    )
  } else {
    const mergedKeys = new Map()
    for (const pf of plistFiles) {
      const parsed = parsePlistStrings(readText(pf))
      for (const [k, v] of parsed.entries()) {
        if (v) mergedKeys.set(k, v)
      }
    }

    const missing = []
    for (const [key, sources] of requiredKeys.entries()) {
      const val = mergedKeys.get(key)
      if (!val || !val.trim()) {
        missing.push({ key, sources: [...sources] })
      }
    }

    const primaryPlistRel = toRelPath(rootDir, plistFiles[0])
    if (missing.length > 0) {
      checks.push(
        makeCheck({
          id: 'ios-usage-descriptions',
          category: 'ios',
          status: 'FAIL',
          title: 'iOS Info.plist 缺少必需的 NS*UsageDescription（App Store 拒审拦截）',
          detail: `以下隐私文案缺失或为空: ${missing.map((m) => `${m.key} (需要于 ${m.sources.join('+')})`).join('; ')}`,
          targetFile: primaryPlistRel,
          fix: `在 ${primaryPlistRel} 中补齐缺失的权限用途文案，避免 App Store ITMS-90683 拒审。`,
          fixSnippet: missing
            .map(
              (m) =>
                `<key>${m.key}</key>\n<string>${IOS_PLIST_FIX_HINTS[m.key] ?? '请填写清晰的中文/英文权限用途说明'}</string>`,
            )
            .join('\n'),
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'ios-usage-descriptions',
          category: 'ios',
          status: 'PASS',
          title: 'iOS Info.plist 敏感权限文案完备',
          detail: `已核验 ${requiredKeys.size} 项必需 NS*UsageDescription 文案，全部声明且非空。`,
          targetFile: primaryPlistRel,
        }),
      )
    }
  }

  // 4. PrivacyInfo.xcprivacy presence
  const privacyManifests = fs.existsSync(iosDir)
    ? walkFiles(iosDir, (_full, name) => name === 'PrivacyInfo.xcprivacy')
    : []

  const privacyFixSnippet = `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n  <key>NSPrivacyTracking</key>\n  <false/>\n  <key>NSPrivacyAccessedAPITypes</key>\n  <array/>\n</dict>\n</plist>`

  if (privacyManifests.length === 0) {
    checks.push(
      makeCheck({
        id: 'ios-privacy-manifest',
        category: 'ios',
        status: 'FAIL',
        title: 'iOS PrivacyInfo.xcprivacy 缺失',
        detail: '未在 ios/ 目录下找到 PrivacyInfo.xcprivacy，App Store 提审要求包含隐私清单。',
        targetFile: 'ios/App/PrivacyInfo.xcprivacy',
        fix: '在 ios/App/PrivacyInfo.xcprivacy 添加 Apple Privacy Manifest 并加入 Xcode Target Resources。',
        fixSnippet: privacyFixSnippet,
      }),
    )
  } else {
    const manifestRel = toRelPath(rootDir, privacyManifests[0])
    const content = readText(privacyManifests[0])
    const validPlist = /<plist\b/.test(content) && /NSPrivacy/.test(content)
    checks.push(
      makeCheck({
        id: 'ios-privacy-manifest',
        category: 'ios',
        status: validPlist ? 'PASS' : 'FAIL',
        title: validPlist ? 'iOS PrivacyInfo.xcprivacy 合规' : 'iOS PrivacyInfo.xcprivacy 格式异常',
        detail: validPlist
          ? `检测到有效隐私清单: ${manifestRel}。`
          : `${manifestRel} 不是合法的 Apple PrivacyInfo plist。`,
        targetFile: manifestRel,
        ...(validPlist
          ? {}
          : {
              fix: '请补全标准 XML plist 根节点与 NSPrivacyAccessedAPITypes 键。',
              fixSnippet: privacyFixSnippet,
            }),
      }),
    )
  }

  return checks
}

function normalizeSemverString(raw) {
  const parsed = parseSemver(raw)
  if (!parsed) return null
  return `${parsed.major}.${parsed.minor}.${parsed.patch}`
}

function collectProjectSdkVersions(rootDir) {
  const byPlatform = {
    web: new Set(),
    android: new Set(),
    ios: new Set(),
  }

  // Web
  const webCandidates = [
    path.join(rootDir, 'web', 'package.json'),
    path.join(rootDir, 'package.json'),
  ].filter((p) => fs.existsSync(p))
  if (webCandidates.length > 0) {
    try {
      const pkg = JSON.parse(readText(webCandidates[0]))
      const allDeps = {
        ...(pkg.dependencies ?? {}),
        ...(pkg.devDependencies ?? {}),
        ...(pkg.peerDependencies ?? {}),
      }
      for (const [name, ver] of Object.entries(allDeps)) {
        if (!name.startsWith('@aloka-lynx/')) continue
        const normalized = normalizeSemverString(ver)
        if (normalized) byPlatform.web.add(normalized)
      }
    } catch {
      // handled by checkWebVersions
    }
  }

  // Android
  const androidDir = path.join(rootDir, 'android')
  if (fs.existsSync(androidDir)) {
    const gradleFiles = walkFiles(
      androidDir,
      (_full, name) => name === 'build.gradle.kts' || name === 'build.gradle',
    )
    for (const gf of gradleFiles) {
      const content = stripComments(readText(gf))
      for (const m of content.matchAll(
        /platform\(\s*["']com\.aloka\.lynx:lynx-bom:([^"']+)["']\s*\)/g,
      )) {
        const normalized = normalizeSemverString(m[1])
        if (normalized) byPlatform.android.add(normalized)
      }
      for (const m of content.matchAll(
        /["']com\.aloka\.lynx:([a-z0-9-]+):([^"']+)["']/g,
      )) {
        if (m[1] === 'lynx-bom') continue
        const normalized = normalizeSemverString(m[2])
        if (normalized) byPlatform.android.add(normalized)
      }
    }
  }

  // iOS
  const iosDir = path.join(rootDir, 'ios')
  const podfilePath = path.join(iosDir, 'Podfile')
  const iosPackageSwift = path.join(iosDir, 'Package.swift')
  const rootPackageSwift = path.join(rootDir, 'Package.swift')
  if (fs.existsSync(podfilePath)) {
    const pods = parsePodfileEntries(readText(podfilePath))
    for (const podName of ['LynxShellKit', 'LynxCapacitorKit', 'LynxShellDebugKit', 'LynxMapKit']) {
      const pod = pods[podName]
      if (!pod) continue
      for (const v of pod.versions) {
        const normalized = normalizeSemverString(v)
        if (normalized) byPlatform.ios.add(normalized)
      }
    }
  } else if (fs.existsSync(iosPackageSwift) || fs.existsSync(rootPackageSwift)) {
    const pkgSwiftPath = fs.existsSync(iosPackageSwift) ? iosPackageSwift : rootPackageSwift
    const content = readText(pkgSwiftPath)
    const verMatch = content.match(/AlokaLynx[^)]*from:\s*"([^"]+)"/)
    if (verMatch) {
      const normalized = normalizeSemverString(verMatch[1])
      if (normalized) byPlatform.ios.add(normalized)
    }
  }

  const allVersions = new Set([
    ...byPlatform.web,
    ...byPlatform.android,
    ...byPlatform.ios,
  ])

  return { byPlatform, allVersions }
}

function extractAiDocSdkVersions(content) {
  const versions = new Set()
  const patterns = [
    /\b(?:Aloka\s+Lynx(?:\s+SDK)?|com\.aloka\.lynx|lynx-bom)\b[\s:*`()\/-]{0,20}\bv?(\d+\.\d+\.\d+)\b/gi,
    /["']com\.aloka\.lynx:[a-z0-9-]+:(\d+\.\d+\.\d+)["']/gi,
    /pod\s+['"]Lynx(?:ShellKit|CapacitorKit|ShellDebugKit|MapKit)['"]\s*,\s*['"](?:~>|>=|=)?\s*(\d+\.\d+\.\d+)['"]/gi,
    /['"]@aloka-lynx\/[a-z0-9-]+['"]\s*:\s*['"][^0-9\n]*(\d+\.\d+\.\d+)['"]/gi,
    /@aloka-lynx\/[a-z0-9-]+@\^?(\d+\.\d+\.\d+)\b/gi,
    /(?:Aloka\s+)?SDK\s*(?:Version|版本)\s*[:：]\s*[`*]*v?(\d+\.\d+\.\d+)/gi,
  ]

  for (const pattern of patterns) {
    for (const match of content.matchAll(pattern)) {
      const normalized = normalizeSemverString(match[1])
      if (normalized) versions.add(normalized)
    }
  }

  return [...versions]
}

function pickCanonicalVersion(allVersions) {
  if (allVersions.size === 0) return DOCTOR_VERSION
  const sorted = [...allVersions].sort((a, b) => {
    const pa = parseSemver(a)
    const pb = parseSemver(b)
    if (!pa || !pb) return a.localeCompare(b)
    if (pa.major !== pb.major) return pb.major - pa.major
    if (pa.minor !== pb.minor) return pb.minor - pa.minor
    return pb.patch - pa.patch
  })
  return sorted[0]
}

function checkAiReadiness(rootDir) {
  const checks = []
  const projectVersions = collectProjectSdkVersions(rootDir)
  const expectedVersion = pickCanonicalVersion(projectVersions.allVersions)

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'aloka-lynx': {
          command: 'npx',
          args: ['-y', '@aloka-lynx/mcp'],
        },
      },
    },
    null,
    2,
  )

  const agentsSnippet = `# AGENTS.md\n\n- **Aloka Lynx SDK**: \`v${expectedVersion}\` (\`peerNativeSdk: "${REQUIRED_SDK_RANGE}"\`)\n- Verify after changes: \`npx @aloka-lynx/doctor --dir . --strict --check-ai\`\n`

  const skillSnippet = `---\nname: aloka-lynx\ndescription: Project Aloka Lynx SDK v${expectedVersion} workflows and compliance rules.\n---\n\n# Aloka Lynx Project Skill (v${expectedVersion})\n\n- SDK Version: \`Aloka Lynx SDK v${expectedVersion}\`\n- Verify with: \`npx @aloka-lynx/doctor --dir . --strict --check-ai\`\n`

  // 1. AGENTS.md
  const agentsPath = path.join(rootDir, 'AGENTS.md')
  if (!fs.existsSync(agentsPath)) {
    checks.push(
      makeCheck({
        id: 'ai-agents-md',
        category: 'ai',
        status: 'FAIL',
        title: 'AI 协作入口 AGENTS.md 缺失',
        detail: '项目根目录未找到 AGENTS.md，AI Agent 无法获取工程定制架构、PrimJS 避坑规则与校验命令。',
        targetFile: 'AGENTS.md',
        fix: '在项目根目录创建 AGENTS.md，或使用 create-aloka-lynx 默认 AI-Ready 模板生成。',
        fixSnippet: agentsSnippet,
      }),
    )
  } else {
    const content = readText(agentsPath).trim()
    if (!content) {
      checks.push(
        makeCheck({
          id: 'ai-agents-md',
          category: 'ai',
          status: 'FAIL',
          title: 'AGENTS.md 内容为空',
          detail: '项目根目录的 AGENTS.md 为空文件，无法为 AI Agent 提供上下文。',
          targetFile: 'AGENTS.md',
          fix: '补充工程架构、Aloka Lynx SDK 版本、PrimJS 规范与 lynx-doctor 校验命令。',
          fixSnippet: agentsSnippet,
        }),
      )
    } else {
      checks.push(
        makeCheck({
          id: 'ai-agents-md',
          category: 'ai',
          status: 'PASS',
          title: 'AGENTS.md 已就绪',
          detail: '检测到项目根目录存在非空 AGENTS.md。',
          targetFile: 'AGENTS.md',
        }),
      )
    }
  }

  // 2. .mcp.json
  const mcpPath = path.join(rootDir, '.mcp.json')
  if (!fs.existsSync(mcpPath)) {
    checks.push(
      makeCheck({
        id: 'ai-mcp-config',
        category: 'ai',
        status: 'FAIL',
        title: 'MCP 配置文件 .mcp.json 缺失',
        detail: '项目根目录未找到 .mcp.json，AI Agent 无法自动挂载 @aloka-lynx/mcp 服务。',
        targetFile: '.mcp.json',
        fix: '在项目根目录创建 .mcp.json 并配置 mcpServers["aloka-lynx"] 指向 @aloka-lynx/mcp。',
        fixSnippet: mcpSnippet,
      }),
    )
  } else {
    let mcpJson = null
    let parseErr = null
    try {
      mcpJson = JSON.parse(readText(mcpPath))
    } catch (error) {
      parseErr = error
    }

    if (parseErr || !mcpJson || typeof mcpJson !== 'object') {
      checks.push(
        makeCheck({
          id: 'ai-mcp-config',
          category: 'ai',
          status: 'FAIL',
          title: '.mcp.json 格式异常',
          detail: `无法解析 .mcp.json: ${parseErr ? parseErr.message : '根节点必须为 JSON 对象'}`,
          targetFile: '.mcp.json',
          fix: '修复 .mcp.json 语法并配置 aloka-lynx MCP Server。',
          fixSnippet: mcpSnippet,
        }),
      )
    } else {
      const servers = mcpJson.mcpServers && typeof mcpJson.mcpServers === 'object'
        ? mcpJson.mcpServers
        : {}
      const alokaEntry = Object.entries(servers).find(([key, cfg]) => {
        if (!cfg || typeof cfg !== 'object' || typeof cfg.command !== 'string') return false
        const argsStr = Array.isArray(cfg.args) ? cfg.args.join(' ') : ''
        return key === 'aloka-lynx' || /@aloka-lynx\/mcp/.test(argsStr) || /@aloka-lynx\/mcp/.test(cfg.command)
      })

      if (!alokaEntry) {
        checks.push(
          makeCheck({
            id: 'ai-mcp-config',
            category: 'ai',
            status: 'FAIL',
            title: '.mcp.json 未配置 aloka-lynx MCP Server',
            detail: '.mcp.json 中未找到指向 @aloka-lynx/mcp 的有效 mcpServers 配置。',
            targetFile: '.mcp.json',
            fix: '在 .mcp.json 的 mcpServers 中添加 aloka-lynx 服务定义。',
            fixSnippet: mcpSnippet,
          }),
        )
      } else {
        checks.push(
          makeCheck({
            id: 'ai-mcp-config',
            category: 'ai',
            status: 'PASS',
            title: '.mcp.json MCP Server 配置合规',
            detail: `已在 .mcp.json 中配置 MCP Server "${alokaEntry[0]}" (${alokaEntry[1].command}).`,
            targetFile: '.mcp.json',
          }),
        )
      }
    }
  }

  // 3. .agents/skills
  const skillsDir = path.join(rootDir, '.agents', 'skills')
  const skillFiles = fs.existsSync(skillsDir)
    ? walkFiles(skillsDir, (_full, name) => name === 'SKILL.md')
    : []

  if (skillFiles.length === 0) {
    checks.push(
      makeCheck({
        id: 'ai-skills-dir',
        category: 'ai',
        status: 'FAIL',
        title: '项目级 Skills 目录 .agents/skills 缺失或无 SKILL.md',
        detail: '未在 .agents/skills/ 下找到任何 SKILL.md，AI Agent 缺少项目专属工作流指引。',
        targetFile: '.agents/skills/aloka-lynx/SKILL.md',
        fix: '创建 .agents/skills/aloka-lynx/SKILL.md（或执行 npx @aloka-lynx/skills install --dir .）。',
        fixSnippet: skillSnippet,
      }),
    )
  } else {
    const primarySkillRel = toRelPath(rootDir, skillFiles[0])
    checks.push(
      makeCheck({
        id: 'ai-skills-dir',
        category: 'ai',
        status: 'PASS',
        title: '.agents/skills 项目级 Skill 已就绪',
        detail: `检测到 ${skillFiles.length} 个项目级 Skill: ${skillFiles.map((f) => toRelPath(rootDir, f)).join(', ')}。`,
        targetFile: primarySkillRel,
      }),
    )
  }

  // 4. SDK version alignment across AI docs vs actual web/android/ios SDK versions
  const aiDocCandidates = [
    path.join(rootDir, 'AGENTS.md'),
    path.join(rootDir, 'CLAUDE.md'),
    path.join(rootDir, '.cursor', 'rules', 'aloka-lynx.mdc'),
    ...skillFiles,
  ].filter((p) => fs.existsSync(p))

  const platformBreakdown = ['web', 'android', 'ios']
    .filter((k) => projectVersions.byPlatform[k].size > 0)
    .map((k) => `${k}=${[...projectVersions.byPlatform[k]].join('/')}`)
    .join(', ')

  if (aiDocCandidates.length === 0) {
    checks.push(
      makeCheck({
        id: 'ai-sdk-version-sync',
        category: 'ai',
        status: 'FAIL',
        title: 'AI 文档 SDK 版本与工程版本一致性检查失败',
        detail: '缺少 AGENTS.md 与 .agents/skills/**/SKILL.md，无法校验 AI 文档中的 Aloka SDK 版本。',
        targetFile: 'AGENTS.md',
        fix: `创建 AGENTS.md 并声明当前工程使用的 Aloka Lynx SDK v${expectedVersion}。`,
        fixSnippet: agentsSnippet,
      }),
    )
  } else {
    const docRecords = aiDocCandidates.map((filePath) => {
      const rel = toRelPath(rootDir, filePath)
      const versions = extractAiDocSdkVersions(readText(filePath))
      return { rel, versions }
    })

    const docsWithVersions = docRecords.filter((r) => r.versions.length > 0)

    if (docsWithVersions.length === 0) {
      checks.push(
        makeCheck({
          id: 'ai-sdk-version-sync',
          category: 'ai',
          status: 'FAIL',
          title: 'AI 文档未声明 Aloka SDK 版本',
          detail: `已检查 ${docRecords.map((r) => r.rel).join(', ')}，未找到明确的 Aloka Lynx SDK 版本号（当前工程版本: ${platformBreakdown || expectedVersion}）。`,
          targetFile: docRecords[0].rel,
          fix: `在 ${docRecords[0].rel} 中明确标注 Aloka Lynx SDK v${expectedVersion}，防止 Agent 按过期版本生成代码。`,
          fixSnippet: `- **Aloka Lynx SDK**: \`v${expectedVersion}\` (\`peerNativeSdk: "${REQUIRED_SDK_RANGE}"\`)`,
        }),
      )
    } else {
      const mismatched = []
      const actualSet = projectVersions.allVersions

      for (const rec of docsWithVersions) {
        for (const ver of rec.versions) {
          const matchesActual =
            actualSet.size > 0
              ? actualSet.has(ver) ||
                (actualSet.size > 1 && satisfiesSdkRange(ver))
              : satisfiesSdkRange(ver)
          if (!matchesActual) {
            mismatched.push({ file: rec.rel, version: ver })
          }
        }
      }

      if (mismatched.length > 0) {
        checks.push(
          makeCheck({
            id: 'ai-sdk-version-sync',
            category: 'ai',
            status: 'FAIL',
            title: 'AI 文档记录的 Aloka SDK 版本与工程实际版本不一致',
            detail: `工程实际版本 (${platformBreakdown || expectedVersion}) 与以下 AI 文档版本冲突: ${mismatched.map((m) => `${m.file} (${m.version})`).join(', ')}`,
            targetFile: mismatched[0].file,
            fix: `将 ${[...new Set(mismatched.map((m) => m.file))].join(', ')} 中记录的 Aloka Lynx SDK 版本同步更新为 v${expectedVersion}。`,
            fixSnippet: `- **Aloka Lynx SDK**: \`v${expectedVersion}\` (\`peerNativeSdk: "${REQUIRED_SDK_RANGE}"\`)`,
          }),
        )
      } else {
        const syncedVersions = [...new Set(docsWithVersions.flatMap((r) => r.versions))]
        checks.push(
          makeCheck({
            id: 'ai-sdk-version-sync',
            category: 'ai',
            status: 'PASS',
            title: 'AI 文档 Aloka SDK 版本与工程版本一致',
            detail: `${docsWithVersions.map((r) => r.rel).join(', ')} 记录的 SDK 版本 (${syncedVersions.join(', ')}) 与工程实际版本 (${platformBreakdown || expectedVersion}) 一致。`,
            targetFile: docsWithVersions[0].rel,
          }),
        )
      }
    }
  }

  return checks
}

export function runDoctor({ dir, strict = false, checkAi = false }) {
  const rootDir = path.resolve(dir || '.')
  if (!fs.existsSync(rootDir)) {
    throw new Error(`Project directory does not exist: ${rootDir}`)
  }

  const checks = [
    ...checkWebVersions(rootDir),
    ...checkWebLynxUiAndTesting(rootDir),
    ...checkAndroid(rootDir),
    ...checkIos(rootDir),
    ...(checkAi ? checkAiReadiness(rootDir) : []),
  ]

  const summary = {
    pass: checks.filter((c) => c.status === 'PASS').length,
    warn: checks.filter((c) => c.status === 'WARN').length,
    fail: checks.filter((c) => c.status === 'FAIL').length,
    total: checks.length,
  }

  const ok = summary.fail === 0 && (!strict || summary.warn === 0)

  return {
    doctorVersion: DOCTOR_VERSION,
    requiredSdkRange: REQUIRED_SDK_RANGE,
    projectDir: rootDir,
    strict,
    checkAi,
    ok,
    summary,
    checks,
  }
}

export function formatDoctorReport(report) {
  const lines = []
  lines.push(`Aloka Lynx Doctor v${report.doctorVersion} (${report.projectDir})`)
  lines.push(`Expected Native SDK Range: ${report.requiredSdkRange}`)
  lines.push('')

  for (const check of report.checks) {
    const tag = `[${check.status}]`
    lines.push(`${tag.padEnd(7)} ${check.title} (${check.id})`)
    lines.push(`        ${check.detail}`)
    if (check.targetFile && check.status !== 'PASS') {
      lines.push(`        目标文件: ${check.targetFile}`)
    }
    if (check.fix) {
      lines.push(`        修复建议: ${check.fix}`)
    }
    const snippetText = check.fixSnippet ?? check.snippet
    if (snippetText) {
      lines.push('        参考片段:')
      for (const sLine of snippetText.split('\n')) {
        lines.push(`          ${sLine}`)
      }
    }
  }

  lines.push('')
  lines.push(
    `Summary: ${report.summary.pass} PASS, ${report.summary.warn} WARN, ${report.summary.fail} FAIL` +
      (report.strict ? ' (strict mode)' : '') +
      (report.checkAi ? ' [check-ai]' : ''),
  )
  return lines.join('\n')
}
