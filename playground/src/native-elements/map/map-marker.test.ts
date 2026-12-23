import { describe, expect, it, vi } from 'vitest'

import {
  DEFAULT_MARKER_ANCHOR,
  buildMarkerDomId,
  invokeRefreshMarker,
  normalizeMarkerAlpha,
  normalizeMarkerAnchor,
  normalizeMarkerPosition,
  normalizeMarkerProps,
  normalizeMarkerZIndex,
} from './marker-utils.js'
import {
  LynxReadableStream,
  LynxTextDecoder,
  LynxTextEncoder,
} from '../../lib/web-standards/index.js'
import {
  AI_MARKDOWN_PRESETS,
  buildCustomPromptMarkdown,
  extractSseMarkdownDelta,
  parseQueryParam,
  resolveSseUrlFromGlobalProps,
  splitUtf8AcrossBoundaries,
} from '../../pages/ai-markdown-stream/streamHelpers.js'

describe('LynxMapMarker props normalization', () => {
  it('applies default anchor [0.5, 1] and defaults for optional fields', () => {
    const normalized = normalizeMarkerProps({
      id: 'marker-t3',
      position: { latitude: 39.9802, longitude: 116.5912 },
    })
    expect(normalized.markerId).toBe('marker-t3')
    expect(normalized.domId).toBe('marker-t3')
    expect(normalized.anchor).toEqual([0.5, 1])
    expect(DEFAULT_MARKER_ANCHOR).toEqual([0.5, 1])
    expect(normalized.zIndex).toBe(0)
    expect(normalized.alpha).toBe(1)
    expect(normalized.enableClick).toBe(true)
    expect(normalized.draggable).toBe(false)
    expect(normalized.selected).toBe(false)
  })

  it('normalizes tuple and object anchors and rejects out-of-range values', () => {
    expect(normalizeMarkerAnchor(undefined)).toEqual([0.5, 1])
    expect(normalizeMarkerAnchor([0.25, 0.75])).toEqual([0.25, 0.75])
    expect(normalizeMarkerAnchor({ x: 0, y: 1 })).toEqual([0, 1])
    expect(() => normalizeMarkerAnchor([-0.1, 1])).toThrow()
    expect(() => normalizeMarkerAnchor([0.5, 1.2])).toThrow()
    expect(() => normalizeMarkerAnchor([Number.NaN, 0.5])).toThrow()
  })

  it('validates position, alpha, zIndex, and sanitizes unsafe domId characters', () => {
    expect(normalizeMarkerPosition({ latitude: 39.9, longitude: 116.4 })).toEqual({
      latitude: 39.9,
      longitude: 116.4,
    })
    expect(() => normalizeMarkerPosition({ latitude: 95, longitude: 116.4 })).toThrow()
    expect(() => normalizeMarkerPosition({ latitude: 39.9, longitude: 200 })).toThrow()

    expect(normalizeMarkerAlpha(undefined)).toBe(1)
    expect(normalizeMarkerAlpha(0.65)).toBe(0.65)
    expect(() => normalizeMarkerAlpha(-0.01)).toThrow()
    expect(() => normalizeMarkerAlpha(1.5)).toThrow()

    expect(normalizeMarkerZIndex(12.6)).toBe(13)
    expect(() => normalizeMarkerZIndex(999999)).toThrow()

    expect(buildMarkerDomId('marker-guomao')).toBe('marker-guomao')
    expect(buildMarkerDomId('123 stop #1')).toBe('lynx-map-marker-123-stop-1')
    expect(() =>
      normalizeMarkerProps({
        id: '   ',
        position: { latitude: 39.9, longitude: 116.4 },
      }),
    ).toThrow()
  })
})

describe('LynxMapMarker refreshMarker UIMethod', () => {
  it('invokes createSelectorQuery().select("#domId").invoke({ method: "refreshMarker" })', async () => {
    const exec = vi.fn()
    const invoke = vi.fn((opts: {
      method: string
      params?: Record<string, unknown>
      success?: (res: unknown) => void
    }) => {
      expect(opts.method).toBe('refreshMarker')
      opts.success?.({ code: 0, data: { ok: true, width: 138, height: 74 } })
      return { exec }
    })
    const select = vi.fn(() => ({ invoke }))
    const createSelectorQuery = vi.fn(() => ({ select }))

    const result = await invokeRefreshMarker('marker-t3', { createSelectorQuery })

    expect(createSelectorQuery).toHaveBeenCalledTimes(1)
    expect(select).toHaveBeenCalledWith('#marker-t3')
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(exec).toHaveBeenCalledTimes(1)
    expect(result).toEqual({ ok: true, width: 138, height: 74 })
  })

  it('handles direct payload shapes, non-zero error codes, and missing runtime safely', async () => {
    const directRuntime = {
      createSelectorQuery: () => ({
        select: () => ({
          invoke: (opts: { success?: (res: unknown) => void }) => {
            opts.success?.({ ok: true, width: 200, height: 100 })
            return { exec: () => {} }
          },
        }),
      }),
    }
    expect(await invokeRefreshMarker('marker-a', directRuntime)).toEqual({
      ok: true,
      width: 200,
      height: 100,
    })

    const failCodeRuntime = {
      createSelectorQuery: () => ({
        select: () => ({
          invoke: (opts: { success?: (res: unknown) => void }) => {
            opts.success?.({ code: 4, message: 'not found' })
            return { exec: () => {} }
          },
        }),
      }),
    }
    expect(await invokeRefreshMarker('marker-b', failCodeRuntime)).toEqual({ ok: false })

    const rejectRuntime = {
      createSelectorQuery: () => ({
        select: () => ({
          invoke: (opts: { fail?: (err: unknown) => void }) => {
            opts.fail?.(new Error('detached'))
            return { exec: () => {} }
          },
        }),
      }),
    }
    expect(await invokeRefreshMarker('marker-c', rejectRuntime)).toEqual({ ok: false })
    expect(await invokeRefreshMarker('marker-d', {})).toEqual({ ok: false })
  })
})

describe('AI Markdown SSE & UTF-8 stream helpers', () => {
  it('parses sseUrl query params safely without globalThis.URL', () => {
    const url =
      'hybrid://ai-markdown-stream?fullscreen=0&sseUrl=http%3A%2F%2F127.0.0.1%3A18765%2Fsse-md%3Ftopic%3Dtokyo#top'
    expect(parseQueryParam(url, 'sseUrl')).toBe('http://127.0.0.1:18765/sse-md?topic=tokyo')
    expect(parseQueryParam(url, 'fullscreen')).toBe('0')
    expect(parseQueryParam(url, 'missing')).toBe('')

    expect(
      resolveSseUrlFromGlobalProps({
        queryItems: { sseUrl: ' http://10.0.2.2:18765/sse ' },
      }),
    ).toBe('http://10.0.2.2:18765/sse')
    expect(resolveSseUrlFromGlobalProps({ url })).toBe(
      'http://127.0.0.1:18765/sse-md?topic=tokyo',
    )
    expect(resolveSseUrlFromGlobalProps({})).toBe('')
  })

  it('extracts Markdown deltas from OpenAI JSON, simple JSON, raw text, and [DONE]', () => {
    expect(extractSseMarkdownDelta('[DONE]')).toEqual({ done: true, delta: '' })
    expect(
      extractSseMarkdownDelta(
        JSON.stringify({ choices: [{ delta: { content: '## 东京行程\n' } }] }),
      ),
    ).toEqual({ done: false, delta: '## 东京行程\n' })
    expect(extractSseMarkdownDelta(JSON.stringify({ token: '**加粗**' }))).toEqual({
      done: false,
      delta: '**加粗**',
    })
    expect(extractSseMarkdownDelta(JSON.stringify({ done: true, delta: '完' }))).toEqual({
      done: true,
      delta: '完',
    })
    expect(extractSseMarkdownDelta('| 列1 | 列2 |\n')).toEqual({
      done: false,
      delta: '| 列1 | 列2 |\n',
    })
  })

  it('streams UTF-8 multi-byte Chinese & emoji presets across split byte boundaries cleanly', async () => {
    const encoder = new LynxTextEncoder()
    for (const preset of AI_MARKDOWN_PRESETS) {
      const encoded = encoder.encode(preset.markdown)
      const slices = splitUtf8AcrossBoundaries(encoded, [2, 5, 7, 1, 4])
      expect(slices.length).toBeGreaterThan(20)

      const stream = new LynxReadableStream<Uint8Array>({
        start(controller) {
          for (const slice of slices) {
            controller.enqueue(slice)
          }
          controller.close()
        },
      })
      const reader = stream.getReader()
      const decoder = new LynxTextDecoder('utf-8')
      let output = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) output += decoder.decode(value, { stream: true })
      }
      output += decoder.decode()

      expect(output).toBe(preset.markdown)
      expect(output.includes('\uFFFD')).toBe(false)
    }

    const custom = buildCustomPromptMarkdown('北京首都机场接机攻略')
    expect(custom).toContain('北京首都机场接机攻略')
    expect(custom).toContain('| 维度 | 推荐策略 | 预期收益 |')
  })
})
