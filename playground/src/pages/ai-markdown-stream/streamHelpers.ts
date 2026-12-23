export type MarkdownPresetId = 'tokyo-kyoto' | 'map-marker-arch' | 'flight-assistant'

export interface MarkdownPreset {
  id: MarkdownPresetId
  label: string
  shortLabel: string
  subtitle: string
  markdown: string
}

export interface ParsedSseDelta {
  done: boolean
  delta: string
}

/**
 * Parses a single query parameter from a URL or query string without relying on
 * `globalThis.URL` (safe for PrimJS / QuickJS runtimes).
 */
export function parseQueryParam(rawUrl: string | undefined, key: string): string {
  if (!rawUrl || !key) return ''
  const hashIndex = rawUrl.indexOf('#')
  const withoutHash = hashIndex >= 0 ? rawUrl.slice(0, hashIndex) : rawUrl
  const queryIndex = withoutHash.indexOf('?')
  const queryPart = queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : withoutHash
  if (!queryPart) return ''

  const pairs = queryPart.split('&')
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i]
    if (!pair) continue
    const eqIndex = pair.indexOf('=')
    const rawKey = eqIndex >= 0 ? pair.slice(0, eqIndex) : pair
    let decodedKey = rawKey
    try {
      decodedKey = decodeURIComponent(rawKey.replace(/\+/g, ' '))
    } catch {
      decodedKey = rawKey
    }
    if (decodedKey !== key) continue
    const rawVal = eqIndex >= 0 ? pair.slice(eqIndex + 1) : ''
    try {
      return decodeURIComponent(rawVal.replace(/\+/g, ' ')).trim()
    } catch {
      return rawVal.trim()
    }
  }
  return ''
}

/**
 * Resolves `sseUrl` safely from `lynx.__globalProps` (`queryItems`, direct prop,
 * or raw page URL / schema string).
 */
export function resolveSseUrlFromGlobalProps(
  rawProps: Record<string, unknown> | undefined | null,
): string {
  if (!rawProps || typeof rawProps !== 'object') return ''
  const queryItems = rawProps.queryItems as Record<string, unknown> | undefined
  if (queryItems && typeof queryItems.sseUrl === 'string' && queryItems.sseUrl.trim()) {
    return queryItems.sseUrl.trim()
  }
  if (typeof rawProps.sseUrl === 'string' && rawProps.sseUrl.trim()) {
    return rawProps.sseUrl.trim()
  }
  const urlCandidates = [rawProps.url, rawProps.pageUrl, rawProps.schema, rawProps.uri]
  for (let i = 0; i < urlCandidates.length; i += 1) {
    const candidate = urlCandidates[i]
    if (typeof candidate === 'string' && candidate.includes('sseUrl=')) {
      const parsed = parseQueryParam(candidate, 'sseUrl')
      if (parsed) return parsed
    }
  }
  return ''
}

/**
 * Extracts a Markdown delta string from an SSE `data:` frame.
 * Supports OpenAI-compatible JSON frames, `{ delta / content / token / text }`,
 * `[DONE]` sentinels, and plain Markdown text chunks.
 */
export function extractSseMarkdownDelta(rawData: string): ParsedSseDelta {
  if (typeof rawData !== 'string') {
    return { done: false, delta: '' }
  }
  const trimmed = rawData.trim()
  if (trimmed === '[DONE]') {
    return { done: true, delta: '' }
  }
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>
      if (parsed.done === true || parsed.finish_reason === 'stop') {
        const tail =
          typeof parsed.delta === 'string'
            ? parsed.delta
            : typeof parsed.content === 'string'
              ? parsed.content
              : ''
        return { done: true, delta: tail }
      }
      if (Array.isArray(parsed.choices) && parsed.choices.length > 0) {
        const first = parsed.choices[0] as Record<string, unknown> | undefined
        const choiceDelta = first?.delta as Record<string, unknown> | undefined
        if (choiceDelta && typeof choiceDelta.content === 'string') {
          return { done: false, delta: choiceDelta.content }
        }
        if (first?.finish_reason === 'stop') {
          return { done: true, delta: '' }
        }
      }
      for (const field of ['delta', 'content', 'token', 'text', 'markdown', 'chunk']) {
        const value = parsed[field]
        if (typeof value === 'string') {
          return { done: false, delta: value }
        }
      }
    } catch {
      // Fall through to raw text chunk when payload is not valid JSON.
    }
  }
  return { done: false, delta: rawData }
}

const DEFAULT_SPLIT_PATTERN: readonly number[] = [7, 5, 11, 4, 8, 13, 2, 10]

/**
 * Splits a UTF-8 byte array into chunks using non-multiple-of-3 sizes so that
 * multi-byte Chinese characters and 4-byte emoji are intentionally split across
 * chunk boundaries to exercise streaming `LynxTextDecoder('utf-8', { stream: true })`.
 */
export function splitUtf8AcrossBoundaries(
  bytes: Uint8Array,
  pattern: readonly number[] = DEFAULT_SPLIT_PATTERN,
): Uint8Array[] {
  if (bytes.length === 0) return []
  const chunks: Uint8Array[] = []
  let offset = 0
  let stepIndex = 0
  while (offset < bytes.length) {
    const rawStep = pattern[stepIndex % pattern.length] ?? 7
    const step = Math.max(1, Math.floor(rawStep))
    const end = Math.min(offset + step, bytes.length)
    chunks.push(bytes.subarray(offset, end))
    offset = end
    stepIndex += 1
  }
  return chunks
}

export const AI_MARKDOWN_PRESETS: readonly MarkdownPreset[] = [
  {
    id: 'tokyo-kyoto',
    label: '东京/京都 3 日包车方案对比',
    shortLabel: '东京/京都包车',
    subtitle: '车型预算表 · 行程编排 · 费用公式',
    markdown: `# 东京 / 京都 3 日包车定制方案 🚐

为您整理 **东京市区 → 富士山河口湖 → 京都古都** 三日中文司导专车方案，已包含过路费、停车费与 10 小时每日服务时长。

## 车型与费用对比

| 车型等级 | 适用人数 | 行李箱容量 | 3日含税总价 | 推荐亮点 |
| --- | --- | --- | --- | --- |
| 舒适 5 座 SUV | 1-3 人 | 2×28寸 | ¥6,880 | 灵活穿行祇园小巷 |
| 豪华 7 座埃尔法 | 3-5 人 | 4×28寸 | ¥9,680 | 航空座椅 · 商务家庭首选 |
| 尊享 9 座海狮 | 5-8 人 | 8×28寸 | ¥10,980 | 大空间 · 滑雪/长途无忧 |

## 推荐行程节奏

1. **Day 1 东京深度**：浅草寺早拍 → 银座午餐 → 涩谷 SKY 日落展望台。
2. **Day 2 富士山专享**：河口湖大石公园 → 忍野八海 → 傍晚直达箱根温泉旅馆。
3. **Day 3 京都慢游**：伏见稻荷千本鸟居 → 清水寺二年坂 → 岚山渡月桥送回酒店。

\`\`\`ts
// 实时包车报价估算（含高速与跨城空驶补贴）
export function estimateCharterPrice(days: number, tierRate: number, crossCityKm: number) {
  const base = days * tierRate
  const highway = Math.round(crossCityKm * 1.45)
  return { totalCNY: base + highway, freeWaitMinutes: 90 }
}
\`\`\`

> **出行贴士**：富士山冬季早晨能见度最高，建议 Day 2 上午 **08:00** 从东京酒店出发；若携带儿童，可免费预约 1 套 ISOFIX 安全座椅。`,
  },
  {
    id: 'map-marker-arch',
    label: 'Lynx <LynxMapMarker> 双端架构解析',
    shortLabel: 'MapMarker 架构',
    subtitle: '离屏快照 · 零鬼影 · UIMethod 契约',
    markdown: `# Lynx \`<LynxMapMarker>\` 双端声明式架构 🗺️

传统地图大头针仅支持静态图标或受限模板；通过声明式 **\`<LynxMapMarker>\`**，业务可以直接用 ReactLynx JSX 编写价格气泡、评分角标与动态选中态，并实时光栅化为高德地图原生标注。

## iOS 与 Android 实现对照

| 架构维度 | iOS (\`LynxMapKit\`) | Android (\`lynx-map\`) |
| --- | --- | --- |
| 容器防鬼影 | \`0×0\` \`_markerStagingView\` (\`clipsToBounds=YES\`) | \`MarkerStagingLayout\` 重写空 \`dispatchDraw\` |
| 离屏光栅化 | \`UIGraphicsImageRenderer\` + \`renderInContext:\` | \`Bitmap.createBitmap\` + \`view.draw(Canvas)\` |
| 锚点映射 | \`centerOffset = ((0.5-ax)*w, (0.5-ay)*h)\` | \`AMap Marker.setAnchor(ax, ay)\` |
| 主动刷新 | \`LYNX_UI_METHOD(refreshMarker)\` | \`LynxMapMarkerUI$$MethodInvoker\` |

## ReactLynx 声明式用法

\`\`\`tsx
<LynxMap center={center} zoom={11} polylines={routes}>
  <LynxMapMarker
    ref={markerRef}
    id="marker-t3"
    position={{ latitude: 39.9802, longitude: 116.5912 }}
    anchor={[0.5, 1]}
    onClickMarker={(e) => selectStop(e.id)}
  >
    <view className="price-bubble">
      <text>首都机场 T3 · ¥288</text>
    </view>
  </LynxMapMarker>
</LynxMap>
\`\`\`

- **点击双通道**：命中自定义标注时同时触发子节点 \`clickmarker\` 与父地图 \`markertap\`。
- **动态重拍**：状态变化后调用 \`ref.current.refreshMarker()\`，原地更新现有原生标注图标，无闪烁重建。

> **性能红线**：自定义 JSX 标注适用于 1–50 个高信息密度气泡；超千点热力/网点仍走 \`mass-points\` 原生快车道。`,
  },
  {
    id: 'flight-assistant',
    label: '实时航班与出行提醒',
    shortLabel: '航班出行提醒',
    subtitle: '动态值机 · 接机协同 · Webhook 推送',
    markdown: `# 实时航班动态与接机协同播报 ✈️

已为您同步今日 **北京首都 T3 → 东京羽田 HND** 关联航班与落地接机状态，所有数据通过流式通道实时更新。

## 重点航班状态表

| 航班号 | 航线 | 计划起降 | 登机口 | 当前状态 |
| --- | --- | --- | --- | --- |
| **CA183** | PEK T3 → HND T3 | 17:10 - 21:30 | E19 | 🟢 准点 · 已开放值机 |
| **NH962** | PEK T3 → HND T2 | 15:25 - 19:50 | E08 | 🟡 预计延误 15 分钟 |
| **JL022** | PEK T3 → HND T3 | 16:40 - 21:00 | E24 | 🟢 准点 · 即将登机 |

## 落地衔接清单

- **专车接机联动**：系统已将 CA183 航班号同步给羽田接机司导，**免费等待 90 分钟**自实际落地时间起算。
- **入境通关建议**：提前截图 Visit Japan Web 海关二维码，落地后步行至到达大厅 B 口约 18 分钟。
- **漫游与网络**：eSIM 已配置就绪，滑行阶段关闭飞行模式即可自动接入 5G 信号。

\`\`\`json
{
  "flightNo": "CA183",
  "arrivalTerminal": "HND-T3",
  "driverAssigned": "佐藤 · 豪华埃尔法",
  "freeWaitMinutes": 90,
  "meetingPoint": "国际到达大厅 B 出口举牌"
}
\`\`\`

> **天气预警**：东京羽田今晚 **21:00** 局部微雨、气温 14°C，司导已在车内备好雨伞与恒温矿泉水，祝旅途顺利！`,
  },
]

export function buildCustomPromptMarkdown(prompt: string): string {
  const cleanPrompt = prompt.trim() || '帮我规划一次高效的跨端开发与出行方案'
  return `# AI 智能助手回复 ✨

针对您的问题：**「${cleanPrompt}」**，已通过流式引擎实时整理执行建议与结构化参考：

## 核心要点拆解

| 维度 | 推荐策略 | 预期收益 |
| --- | --- | --- |
| **响应体验** | 原生 \`<markdown>\` 打字机 + 动态增高 | 60fps 零抖动逐字呈现 |
| **流式传输** | \`LynxEventSource\` / \`LynxReadableStream\` | 首字延迟 < 150ms，断字无乱码 |
| **双端一致** | iOS ServalMarkdown + Android XElement | 表格、代码块与引用样式统一 |

## 行动清单

1. 明确核心目标：**${cleanPrompt}**，先验证端到端主流程。
2. 使用流式增量输出替代整段等待，支持随时 **暂停 / 继续 / 瞬时切换**。
3. 结合实机遥测监控 Chunk 数量、UTF-8 字节数与渲染状态。

\`\`\`ts
const responseMeta = {
  prompt: ${JSON.stringify(cleanPrompt)},
  streamMode: 'ReadableStream + TextDecoder(stream: true)',
  status: 'verified',
}
\`\`\`

> **提示**：可在页面 URL 携带 \`?sseUrl=http://host:port/sse\` 切换至真实后端 SSE 实时流式输出。`
}
