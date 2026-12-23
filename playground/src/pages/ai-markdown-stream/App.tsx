import { useCallback, useEffect, useRef, useState } from '@lynx-js/react'

import {
  LynxEventSource,
  LynxReadableStream,
  LynxTextDecoder,
  LynxTextEncoder,
} from '../../lib/web-standards/index.js'
import '../../native-elements/map/map-elements.d.ts'
import type { LynxMarkdownStyleMap } from '../../native-elements/map/map-elements.d.ts'
import { resolveLynxRuntime } from '../../native-elements/map/index.js'
import { getSafeAreaInsetsFromGlobalProps } from '../../utils/safeAreaInsets.js'
import {
  AI_MARKDOWN_PRESETS,
  buildCustomPromptMarkdown,
  extractSseMarkdownDelta,
  resolveSseUrlFromGlobalProps,
  splitUtf8AcrossBoundaries,
  type MarkdownPresetId,
} from './streamHelpers.js'
import './App.css'

type StreamMode = 'SSE' | 'ReadableStream'
type StreamStatus = 'idle' | 'streaming' | 'paused' | 'complete' | 'stopped' | 'error'
type SpeedKey = '1x' | '2x' | 'instant'

const MARKDOWN_ELEMENT_ID = 'ai-stream-markdown'

const MARKDOWN_STYLE: LynxMarkdownStyleMap = {
  normalText: {
    fontSize: 15,
    lineHeight: 24,
    color: '#1e293b',
    paragraphSpace: 10,
  },
  h1: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: 'bold',
    color: '#0f172a',
    marginTop: 4,
    marginBottom: 8,
  },
  h2: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: 'bold',
    color: '#0f172a',
    marginTop: 12,
    marginBottom: 6,
  },
  h3: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: 'bold',
    color: '#1d4ed8',
    marginTop: 10,
    marginBottom: 4,
  },
  inlineCode: {
    fontSize: 13,
    color: '#be123c',
    backgroundColor: '#fff1f2',
    borderRadius: 4,
    paddingLeft: 4,
    paddingRight: 4,
  },
  codeBlock: {
    fontSize: 13,
    lineHeight: 20,
    color: '#e2e8f0',
    backgroundColor: '#0f172a',
    borderRadius: 10,
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 12,
    paddingRight: 12,
    marginTop: 8,
    marginBottom: 8,
    scrollX: true,
  },
  quote: {
    fontSize: 14,
    lineHeight: 22,
    color: '#334155',
    backgroundColor: '#f1f5f9',
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 12,
    paddingRight: 12,
    marginTop: 8,
    marginBottom: 8,
    borderRadius: 8,
  },
  quoteBorderLine: {
    width: 3,
    color: '#2563eb',
  },
  table: {
    borderType: 'solid',
    borderColor: '#cbd5e1',
    borderWidth: 1,
    borderRadius: 8,
    marginTop: 8,
    marginBottom: 8,
    scrollX: true,
  },
  tableHeader: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: 'bold',
    color: '#0f172a',
    backgroundColor: '#eff6ff',
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 8,
    paddingRight: 8,
  },
  tableCell: {
    fontSize: 13,
    lineHeight: 20,
    color: '#334155',
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 8,
    paddingRight: 8,
  },
  orderedList: {
    marginTop: 4,
    marginBottom: 8,
  },
  unorderedList: {
    marginTop: 4,
    marginBottom: 8,
  },
  link: {
    color: '#2563eb',
  },
}

function invokeMarkdownMethod(
  method: 'pauseAnimation' | 'resumeAnimation',
  params: Record<string, unknown> = {},
): Promise<{ ok: boolean; animationStep?: number }> {
  const runtime = resolveLynxRuntime()
  if (!runtime || typeof runtime.createSelectorQuery !== 'function') {
    return Promise.resolve({ ok: false })
  }
  return new Promise((resolve) => {
    try {
      runtime
        .createSelectorQuery!()
        .select(`#${MARKDOWN_ELEMENT_ID}`)
        .invoke({
          method,
          params,
          success: (res: unknown) => {
            const record = (res && typeof res === 'object' ? res : {}) as Record<string, unknown>
            const payload =
              record.data && typeof record.data === 'object'
                ? (record.data as Record<string, unknown>)
                : record
            const step =
              typeof payload.animationStep === 'number' ? payload.animationStep : undefined
            resolve({ ok: true, animationStep: step })
          },
          fail: () => resolve({ ok: false }),
        })
        .exec()
    } catch {
      resolve({ ok: false })
    }
  })
}

export function App() {
  const rawProps = (lynx.__globalProps || {}) as unknown as Record<string, unknown>
  const insets = getSafeAreaInsetsFromGlobalProps(rawProps)
  const queryItems = (rawProps.queryItems || {}) as Record<string, unknown>
  const hasNativeNavBar =
    String(queryItems.hide_nav_bar ?? '') === '0' ||
    String(queryItems.fullscreen ?? '') === '0' ||
    String(queryItems.showToolbar ?? '') === '1' ||
    String(queryItems.showNavigationBar ?? '') === '1'
  const isAndroid = String(rawProps.os ?? rawProps.platform ?? '').toLowerCase() === 'android'
  const topInset = isAndroid && hasNativeNavBar ? 0 : insets.top

  const sseUrl = resolveSseUrlFromGlobalProps(rawProps)

  const [activePreset, setActivePreset] = useState<MarkdownPresetId>('tokyo-kyoto')
  const [promptInput, setPromptInput] = useState<string>('')
  const [activeTopicLabel, setActiveTopicLabel] = useState<string>(
    sseUrl ? '实时 SSE 流式通道' : AI_MARKDOWN_PRESETS[0].label,
  )
  const [streamMode, setStreamMode] = useState<StreamMode>(sseUrl ? 'SSE' : 'ReadableStream')
  const [streamStatus, setStreamStatus] = useState<StreamStatus>('idle')
  const [speedKey, setSpeedKey] = useState<SpeedKey>('1x')
  const [markdownContent, setMarkdownContent] = useState<string>('')
  const [contentId, setContentId] = useState<string>('stream-0')
  const [chunkCount, setChunkCount] = useState<number>(0)
  const [byteCount, setByteCount] = useState<number>(0)
  const [charCount, setCharCount] = useState<number>(0)
  const [statusNote, setStatusNote] = useState<string>(
    sseUrl ? `准备连接 ${sseUrl}` : '准备启动 UTF-8 跨边界分片流',
  )

  const sessionIdRef = useRef<number>(0)
  const cancelActiveStreamRef = useRef<(() => void) | null>(null)
  const pausedRef = useRef<boolean>(false)
  const pausedStepRef = useRef<number | undefined>(undefined)
  const resumeResolversRef = useRef<Array<() => void>>([])
  const speedKeyRef = useRef<SpeedKey>('1x')
  const encoderRef = useRef<LynxTextEncoder>(new LynxTextEncoder())

  const instantMode = speedKey === 'instant'
  // ServalMarkdown animation-velocity is measured in characters/second (1.0 = 1 char/s).
  const velocity = speedKey === '2x' ? 260 : 120

  const releasePausedWaiters = useCallback(() => {
    const waiters = resumeResolversRef.current.splice(0, resumeResolversRef.current.length)
    for (let i = 0; i < waiters.length; i += 1) {
      waiters[i]()
    }
  }, [])

  const waitWhilePaused = useCallback((sessionId: number): Promise<boolean> => {
    if (!pausedRef.current) return Promise.resolve(sessionId === sessionIdRef.current)
    return new Promise<boolean>((resolve) => {
      resumeResolversRef.current.push(() => {
        resolve(sessionId === sessionIdRef.current)
      })
    })
  }, [])

  const abortCurrentStream = useCallback(() => {
    sessionIdRef.current += 1
    pausedRef.current = false
    pausedStepRef.current = undefined
    releasePausedWaiters()
    if (cancelActiveStreamRef.current) {
      try {
        cancelActiveStreamRef.current()
      } catch {
        // Ignore cleanup errors.
      }
      cancelActiveStreamRef.current = null
    }
  }, [releasePausedWaiters])

  const startOfflineReadableStream = useCallback(
    (sourceMarkdown: string, topicLabel: string) => {
      abortCurrentStream()
      const sessionId = sessionIdRef.current
      const encoded = encoderRef.current.encode(sourceMarkdown)
      const splitChunks = splitUtf8AcrossBoundaries(encoded)

      setStreamMode('ReadableStream')
      setActiveTopicLabel(topicLabel)
      setContentId(`offline-${sessionId}`)
      setMarkdownContent('')
      setChunkCount(0)
      setByteCount(0)
      setCharCount(0)
      setStreamStatus('streaming')
      setStatusNote(`UTF-8 分片 ${splitChunks.length} 段（跨中文/Emoji 字节边界）`)

      let timerId: ReturnType<typeof setTimeout> | null = null
      let cancelled = false
      let index = 0

      const readable = new LynxReadableStream<Uint8Array>({
        pull(controller) {
          return new Promise<void>((resolve) => {
            const enqueueNext = async () => {
              if (cancelled || sessionId !== sessionIdRef.current) {
                resolve()
                return
              }
              const alive = await waitWhilePaused(sessionId)
              if (!alive || cancelled) {
                resolve()
                return
              }
              if (index >= splitChunks.length) {
                try {
                  controller.close()
                } catch {
                  // Stream already closed.
                }
                resolve()
                return
              }
              const chunk = splitChunks[index]
              index += 1
              const delayMs =
                speedKeyRef.current === 'instant'
                  ? 4
                  : speedKeyRef.current === '2x'
                    ? 18
                    : 42
              timerId = setTimeout(() => {
                timerId = null
                if (cancelled || sessionId !== sessionIdRef.current) {
                  resolve()
                  return
                }
                try {
                  controller.enqueue(chunk)
                } catch {
                  // Stream cancelled concurrently.
                }
                resolve()
              }, delayMs)
            }
            void enqueueNext()
          })
        },
        cancel() {
          cancelled = true
          if (timerId !== null) {
            clearTimeout(timerId)
            timerId = null
          }
        },
      })

      const reader = readable.getReader()
      const decoder = new LynxTextDecoder('utf-8')
      let accumulated = ''
      let totalChunks = 0
      let totalBytes = 0

      cancelActiveStreamRef.current = () => {
        cancelled = true
        if (timerId !== null) {
          clearTimeout(timerId)
          timerId = null
        }
        void reader.cancel('stopped')
      }

      const consume = async () => {
        try {
          while (!cancelled && sessionId === sessionIdRef.current) {
            const step = await reader.read()
            if (step.done) break
            if (!step.value) continue
            totalChunks += 1
            totalBytes += step.value.byteLength
            const piece = decoder.decode(step.value, { stream: true })
            if (piece.length > 0) {
              accumulated += piece
              setMarkdownContent(accumulated)
              setCharCount(accumulated.length)
            }
            setChunkCount(totalChunks)
            setByteCount(totalBytes)
          }

          if (cancelled || sessionId !== sessionIdRef.current) return
          const tail = decoder.decode()
          if (tail.length > 0) {
            accumulated += tail
            setMarkdownContent(accumulated)
            setCharCount(accumulated.length)
          }
          const hasReplacement = accumulated.includes('\uFFFD')
          setStreamStatus('complete')
          setStatusNote(
            hasReplacement
              ? '解码完成（检测到替换字符）'
              : `解码完成 · ${totalBytes}B / ${totalChunks} 分片零乱码`,
          )
        } catch (error) {
          if (cancelled || sessionId !== sessionIdRef.current) return
          setStreamStatus('error')
          setStatusNote(`流式读取异常: ${String(error)}`)
        } finally {
          if (sessionId === sessionIdRef.current) {
            cancelActiveStreamRef.current = null
          }
        }
      }

      void consume()
    },
    [abortCurrentStream, waitWhilePaused],
  )

  const startLiveSseStream = useCallback(
    (endpoint: string) => {
      abortCurrentStream()
      const sessionId = sessionIdRef.current

      setStreamMode('SSE')
      setActiveTopicLabel('Live SSE 实时流')
      setContentId(`sse-${sessionId}`)
      setMarkdownContent('')
      setChunkCount(0)
      setByteCount(0)
      setCharCount(0)
      setStreamStatus('streaming')
      setStatusNote(`正在连接 ${endpoint}`)

      let accumulated = ''
      let totalChunks = 0
      let totalBytes = 0
      let closedByUs = false
      let es: LynxEventSource

      try {
        es = new LynxEventSource(endpoint)
      } catch (error) {
        setStreamStatus('error')
        setStatusNote(`EventSource 初始化失败: ${String(error)}`)
        return
      }

      const finishSse = (status: StreamStatus, note: string) => {
        if (sessionId !== sessionIdRef.current) return
        closedByUs = true
        try {
          es.close()
        } catch {
          // Ignore close error.
        }
        cancelActiveStreamRef.current = null
        setStreamStatus(status)
        setStatusNote(note)
      }

      cancelActiveStreamRef.current = () => {
        closedByUs = true
        try {
          es.close()
        } catch {
          // Ignore close error.
        }
      }

      const handleEventData = (raw: unknown) => {
        if (closedByUs || sessionId !== sessionIdRef.current) return
        const text = typeof raw === 'string' ? raw : String(raw ?? '')
        const parsed = extractSseMarkdownDelta(text)
        if (parsed.delta.length > 0) {
          totalChunks += 1
          totalBytes += encoderRef.current.encode(parsed.delta).byteLength
          accumulated += parsed.delta
          setMarkdownContent(accumulated)
          setChunkCount(totalChunks)
          setByteCount(totalBytes)
          setCharCount(accumulated.length)
        }
        if (parsed.done) {
          finishSse('complete', `SSE 接收完成 · ${totalChunks} events / ${totalBytes}B`)
        }
      }

      es.onopen = () => {
        if (sessionId !== sessionIdRef.current) return
        setStatusNote(`SSE 已建立连接 · 等待分片`)
      }

      es.onmessage = (event: { data?: unknown }) => {
        handleEventData(event?.data)
      }

      es.addEventListener('token', (event: { data?: unknown }) => {
        handleEventData(event?.data)
      })
      es.addEventListener('delta', (event: { data?: unknown }) => {
        handleEventData(event?.data)
      })
      es.addEventListener('chunk', (event: { data?: unknown }) => {
        handleEventData(event?.data)
      })
      es.addEventListener('done', () => {
        finishSse('complete', `SSE done 事件 · ${totalChunks} events / ${totalBytes}B`)
      })

      es.onerror = () => {
        if (closedByUs || sessionId !== sessionIdRef.current) return
        if (totalChunks > 0) {
          finishSse('complete', `SSE 流结束 · 已接收 ${totalChunks} events`)
        } else {
          finishSse('error', `SSE 连接失败，请检查 ${endpoint}`)
        }
      }
    },
    [abortCurrentStream],
  )

  useEffect(() => {
    if (sseUrl) {
      startLiveSseStream(sseUrl)
    } else {
      const preset = AI_MARKDOWN_PRESETS[0]
      startOfflineReadableStream(preset.markdown, preset.label)
    }
    return () => {
      abortCurrentStream()
    }
  }, [sseUrl, startLiveSseStream, startOfflineReadableStream, abortCurrentStream])

  const handleSelectPreset = useCallback(
    (presetId: MarkdownPresetId) => {
      'background only'
      const target = AI_MARKDOWN_PRESETS.find((item) => item.id === presetId)
      if (!target) return
      setActivePreset(presetId)
      startOfflineReadableStream(target.markdown, target.label)
    },
    [startOfflineReadableStream],
  )

  const handleSendPrompt = useCallback(() => {
    'background only'
    const text = promptInput.trim()
    if (!text) return
    const generated = buildCustomPromptMarkdown(text)
    setPromptInput('')
    startOfflineReadableStream(generated, `自定义提问: ${text.slice(0, 18)}`)
  }, [promptInput, startOfflineReadableStream])

  const handlePause = useCallback(() => {
    'background only'
    pausedRef.current = true
    setStreamStatus('paused')
    invokeMarkdownMethod('pauseAnimation').then((res) => {
      if (typeof res.animationStep === 'number') {
        pausedStepRef.current = res.animationStep
      }
      setStatusNote(
        res.ok
          ? `已调用 pauseAnimation (step=${res.animationStep ?? '-'})`
          : '已暂停流式输入',
      )
    })
  }, [])

  const handleResume = useCallback(() => {
    'background only'
    pausedRef.current = false
    setStreamStatus('streaming')
    const params =
      typeof pausedStepRef.current === 'number'
        ? { animationStep: pausedStepRef.current }
        : {}
    pausedStepRef.current = undefined
    releasePausedWaiters()
    invokeMarkdownMethod('resumeAnimation', params).then((res) => {
      setStatusNote(res.ok ? '已调用 resumeAnimation 继续打字' : '已继续流式输出')
    })
  }, [releasePausedWaiters])

  const handleStop = useCallback(() => {
    'background only'
    abortCurrentStream()
    setStreamStatus('stopped')
    setStatusNote('已手动停止流式输出')
  }, [abortCurrentStream])

  const handleSpeedChange = useCallback((nextSpeed: SpeedKey) => {
    'background only'
    speedKeyRef.current = nextSpeed
    setSpeedKey(nextSpeed)
  }, [])

  const handlePromptInput = useCallback((e: { detail?: { value?: string } }) => {
    'background only'
    setPromptInput(e?.detail?.value ?? '')
  }, [])

  const isComplete = streamStatus === 'complete' || streamStatus === 'stopped'

  return (
    <view
      className="ams-page"
      style={{
        paddingTop: `${topInset}px`,
        paddingBottom: `${insets.bottom}px`,
      }}
    >
      {/* Header & Real-time Telemetry */}
      <view className="ams-header">
        <view className="ams-header-top">
          <view className="ams-title-wrap">
            <text className="ams-eyebrow" flatten={false}>
              LYNX 4.3 NATIVE &lt;MARKDOWN&gt; · STREAMING AI
            </text>
            <text className="ams-title" flatten={false}>
              AI 流式助手 · 打字机引擎
            </text>
          </view>
          <view className={`ams-status-pill ams-status-pill--${streamStatus}`}>
            <text className="ams-status-pill-text" flatten={false}>
              {streamStatus.toUpperCase()}
            </text>
          </view>
        </view>

        <view className="ams-telemetry-grid">
          <view
            className="ams-metric"
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
          >
            <text className="ams-metric-label" flatten={false}>
              MODE
            </text>
            <text className="ams-metric-val" flatten={false}>
              {streamMode}
            </text>
          </view>
          <view
            className="ams-metric"
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
          >
            <text className="ams-metric-label" flatten={false}>
              CHUNKS
            </text>
            <text className="ams-metric-val" flatten={false}>
              {chunkCount}
            </text>
          </view>
          <view
            className="ams-metric"
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
          >
            <text className="ams-metric-label" flatten={false}>
              UTF-8 B
            </text>
            <text className="ams-metric-val" flatten={false}>
              {byteCount}
            </text>
          </view>
          <view
            className="ams-metric"
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
          >
            <text className="ams-metric-label" flatten={false}>
              CHARS
            </text>
            <text className="ams-metric-val" flatten={false}>
              {charCount}
            </text>
          </view>
        </view>

        <text className="ams-note-line" flatten={false}>
          {activeTopicLabel} · {statusNote}
        </text>
      </view>

      {/* Preset Selector Chips */}
      <view className="ams-presets-bar">
        {AI_MARKDOWN_PRESETS.map((preset) => {
          const active = activePreset === preset.id && streamMode === 'ReadableStream'
          return (
            <view
              key={preset.id}
              className={`ams-preset-chip ${active ? 'ams-preset-chip--active' : ''}`}
              style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
              bindtap={() => handleSelectPreset(preset.id)}
            >
              <text
                className={`ams-preset-chip-text ${active ? 'ams-preset-chip-text--active' : ''}`}
                flatten={false}
              >
                {preset.shortLabel}
              </text>
            </view>
          )
        })}
        {sseUrl ? (
          <view
            className={`ams-preset-chip ${streamMode === 'SSE' ? 'ams-preset-chip--sse' : ''}`}
            bindtap={() => startLiveSseStream(sseUrl)}
          >
            <text
              className={`ams-preset-chip-text ${streamMode === 'SSE' ? 'ams-preset-chip-text--active' : ''}`}
              flatten={false}
            >
              重连 SSE
            </text>
          </view>
        ) : null}
      </view>

      {/* Native <markdown> Streaming Output Viewport */}
      <scroll-view
        className="ams-scroll"
        scroll-orientation="vertical"
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
      >
        <view className="ams-md-shell">
          <view className="ams-md-card">
            <view className="ams-md-card-head">
              <text className="ams-md-card-badge" flatten={false}>
                Native &lt;markdown&gt; · {instantMode ? 'instant' : `typewriter ${speedKey} (${velocity} cps)`}
              </text>
              <text className="ams-md-card-meta" flatten={false}>
                text-selection: ON
              </text>
            </view>

            <markdown
              id={MARKDOWN_ELEMENT_ID}
              className="ams-markdown"
              content={markdownContent}
              content-id={contentId}
              animation-type={instantMode ? 'none' : 'typewriter'}
              animation-velocity={velocity}
              typewriter-dynamic-height={true}
              content-complete={isComplete}
              text-selection={true}
              markdown-style={MARKDOWN_STYLE}
            />
          </view>
        </view>
      </scroll-view>

      {/* Playback Controls, Speed Switcher & Custom Prompt Input */}
      <view className="ams-footer">
        <view className="ams-control-row">
          <view className="ams-ctrl-group">
            <view className="ams-ctrl-btn ams-ctrl-btn--amber" bindtap={handlePause}>
              <text className="ams-ctrl-btn-text" flatten={false}>
                暂停打字
              </text>
            </view>
            <view className="ams-ctrl-btn ams-ctrl-btn--green" bindtap={handleResume}>
              <text className="ams-ctrl-btn-text" flatten={false}>
                继续
              </text>
            </view>
            <view className="ams-ctrl-btn ams-ctrl-btn--red" bindtap={handleStop}>
              <text className="ams-ctrl-btn-text" flatten={false}>
                停止
              </text>
            </view>
          </view>

          <view className="ams-speed-group">
            {(
              [
                { key: '1x', label: '1x' },
                { key: '2x', label: '2x' },
                { key: 'instant', label: '瞬时' },
              ] as const
            ).map((item) => (
              <view
                key={item.key}
                className={`ams-speed-btn ${speedKey === item.key ? 'ams-speed-btn--active' : ''}`}
                bindtap={() => handleSpeedChange(item.key)}
              >
                <text
                  className={`ams-speed-text ${speedKey === item.key ? 'ams-speed-text--active' : ''}`}
                  flatten={false}
                >
                  {item.label}
                </text>
              </view>
            ))}
          </view>
        </view>

        <view className="ams-input-row">
          <input
            className="ams-input"
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
            placeholder="输入自定义 Prompt，体验流式 Markdown 回复..."
            value={promptInput}
            bindinput={handlePromptInput}
          />
          <view className="ams-send-btn" bindtap={handleSendPrompt}>
            <text className="ams-send-btn-text" flatten={false}>
              发送
            </text>
          </view>
        </view>
      </view>
    </view>
  )
}
