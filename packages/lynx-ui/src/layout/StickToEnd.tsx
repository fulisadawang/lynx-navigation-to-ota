import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
} from '@lynx-js/react'
import type {
  CSSProperties,
  ContentSizeChangedEvent,
  ScrollEvent,
  ScrollToLowerEvent,
} from '@lynx-js/types'

export interface StickToEndHandle {
  scrollToEnd(animated?: boolean): void
  isPinned(): boolean
}

export type StickToEndProps = {
  /** Optional explicit element id for the inner `<scroll-view>`. Auto-generated when omitted. */
  readonly id?: string
  /** Key/counter that changes when streaming content updates (e.g. token count or message count). */
  readonly contentKey?: string | number
  /** Distance from the bottom in px within which the viewport remains pinned (default `48`). */
  readonly pinThreshold?: number
  /** Whether the container starts pinned to the bottom (default `true`). */
  readonly initialPinned?: boolean
  /** Whether automatic streaming follow-scroll uses smooth animation (default `false`). */
  readonly smoothFollow?: boolean
  /** Fired whenever pinned state changes between `true` and `false`. */
  readonly onPinnedChange?: (pinned: boolean) => void
  /** Optional renderer for a "Jump to bottom" affordance displayed while unpinned. */
  readonly renderJumpToBottom?: (scrollToEnd: () => void) => ReactNode
  /** Whether to show scrollbars on `<scroll-view>` (default `false`). */
  readonly scrollBarEnable?: boolean
  /** Whether iOS bounce physics are enabled (default `true`). */
  readonly bounces?: boolean
  readonly className?: string
  readonly style?: Record<string, string | number | undefined>
  readonly scrollViewStyle?: Record<string, string | number | undefined>
  readonly contentStyle?: Record<string, string | number | undefined>
  readonly children?: ReactNode
}

let nextStickToEndSequence = 0

/**
 * Pure geometry check determining whether a vertical scroll container is
 * within `threshold` px of its trailing edge.
 */
export function isNearScrollEnd(
  scrollTop: number,
  scrollHeight: number,
  containerHeight: number,
  threshold = 48,
): boolean {
  if (!Number.isFinite(scrollHeight) || scrollHeight <= 0) {
    return true
  }
  if (!Number.isFinite(containerHeight) || containerHeight <= 0) {
    return true
  }
  if (scrollHeight <= containerHeight) {
    return true
  }
  const safeTop = Number.isFinite(scrollTop) ? Math.max(0, scrollTop) : 0
  const distanceFromBottom = scrollHeight - (safeTop + containerHeight)
  return distanceFromBottom <= Math.max(0, threshold)
}

interface SelectorQueryLike {
  select(selector: string): {
    invoke(options: {
      method: string
      params?: Record<string, unknown>
      success?: (res: unknown) => void
      fail?: (res: unknown) => void
    }): { exec(): void }
  }
}

function invokeScrollToEnd(
  elementId: string,
  offset: number,
  animated: boolean,
): void {
  const host = globalThis as unknown as {
    lynx?: { createSelectorQuery?: () => SelectorQueryLike }
  }
  const query = host.lynx?.createSelectorQuery?.()
  if (!query) return
  try {
    query
      .select(`#${elementId}`)
      .invoke({
        method: 'scrollTo',
        params: {
          offset: Math.max(0, offset),
          smooth: animated,
        },
      })
      .exec()
  } catch {
    // Ignore selector query errors on unsupported runtimes.
  }
}

function extractLayoutHeight(event: unknown): number | null {
  const source = event as {
    detail?: { height?: number }
    params?: { height?: number }
  }
  const height = source?.detail?.height ?? source?.params?.height
  return typeof height === 'number' && Number.isFinite(height) && height > 0
    ? height
    : null
}

/**
 * Streaming-friendly vertical scroll container for AI `<markdown>` / chat feeds.
 *
 * Automatically stays pinned to the bottom as new content arrives, unpins as
 * soon as the user scrolls up to read earlier messages, re-pins when scrolled
 * back to the bottom, and optionally renders a custom `renderJumpToBottom` action.
 */
export const StickToEnd: ForwardRefExoticComponent<
  StickToEndProps & RefAttributes<StickToEndHandle>
> = forwardRef<StickToEndHandle, StickToEndProps>(
  function StickToEnd(props, ref) {
    const {
      id,
      contentKey,
      pinThreshold = 48,
      initialPinned = true,
      smoothFollow = false,
      onPinnedChange,
      renderJumpToBottom,
      scrollBarEnable = false,
      bounces = true,
      className,
      style,
      scrollViewStyle,
      contentStyle,
      children,
    } = props

    const autoIdRef = useRef<string | null>(null)
    if (!autoIdRef.current) {
      nextStickToEndSequence += 1
      autoIdRef.current = `aloka-stick-to-end-${nextStickToEndSequence}`
    }
    const scrollViewId = id ?? autoIdRef.current

    const pinnedRef = useRef<boolean>(initialPinned)
    const [pinned, setPinnedState] = useState<boolean>(initialPinned)
    const containerHeightRef = useRef<number>(0)
    const lastScrollHeightRef = useRef<number>(0)

    const updatePinned = useCallback(
      (next: boolean) => {
        if (pinnedRef.current === next) return
        pinnedRef.current = next
        setPinnedState(next)
        onPinnedChange?.(next)
      },
      [onPinnedChange],
    )

    const scrollToEnd = useCallback(
      (animated = true) => {
        updatePinned(true)
        const targetOffset = Math.max(lastScrollHeightRef.current, 1_000_000)
        invokeScrollToEnd(scrollViewId, targetOffset, animated)
      },
      [scrollViewId, updatePinned],
    )

    useImperativeHandle(
      ref,
      () => ({
        scrollToEnd,
        isPinned: () => pinnedRef.current,
      }),
      [scrollToEnd],
    )

    useEffect(() => {
      if (pinnedRef.current) {
        const targetOffset = Math.max(lastScrollHeightRef.current, 1_000_000)
        invokeScrollToEnd(scrollViewId, targetOffset, smoothFollow)
      }
    }, [contentKey, children, scrollViewId, smoothFollow])

    const handleLayoutChange = useCallback((event: unknown) => {
      'background only'
      const height = extractLayoutHeight(event)
      if (height !== null) {
        containerHeightRef.current = height
      }
    }, [])

    const handleScroll = useCallback(
      (event: ScrollEvent) => {
        'background only'
        const detail = event?.detail
        if (!detail) return
        const scrollTop = Number(detail.scrollTop ?? 0)
        const scrollHeight = Number(detail.scrollHeight ?? 0)
        const deltaY = Number(detail.deltaY ?? 0)

        if (scrollHeight > 0) {
          lastScrollHeightRef.current = scrollHeight
        }

        if (containerHeightRef.current > 0 && scrollHeight > 0) {
          const nearEnd = isNearScrollEnd(
            scrollTop,
            scrollHeight,
            containerHeightRef.current,
            pinThreshold,
          )
          updatePinned(nearEnd)
        } else if (deltaY < -2) {
          updatePinned(false)
        }
      },
      [pinThreshold, updatePinned],
    )

    const handleScrollToLower = useCallback(
      (event: ScrollToLowerEvent) => {
        'background only'
        const scrollHeight = Number(event?.detail?.scrollHeight ?? 0)
        if (scrollHeight > 0) {
          lastScrollHeightRef.current = scrollHeight
        }
        updatePinned(true)
      },
      [updatePinned],
    )

    const handleContentSizeChanged = useCallback(
      (event: ContentSizeChangedEvent) => {
        'background only'
        const scrollHeight = Number(event?.detail?.scrollHeight ?? 0)
        if (scrollHeight > 0) {
          lastScrollHeightRef.current = scrollHeight
        }
        if (pinnedRef.current) {
          const targetOffset = Math.max(lastScrollHeightRef.current, 1_000_000)
          invokeScrollToEnd(scrollViewId, targetOffset, smoothFollow)
        }
      },
      [scrollViewId, smoothFollow],
    )

    const handleJumpToBottom = useCallback(() => {
      'background only'
      scrollToEnd(true)
    }, [scrollToEnd])

    return (
      <view
        className={className}
        style={
          {
            display: 'flex',
            flexDirection: 'column',
            flexGrow: 1,
            flexShrink: 1,
            flexBasis: '0%',
            position: 'relative',
            width: '100%',
            overflow: 'hidden',
            ...style,
          } as CSSProperties
        }
      >
        <scroll-view
          id={scrollViewId}
          scroll-orientation="vertical"
          scroll-bar-enable={scrollBarEnable}
          bounces={bounces}
          lower-threshold={pinThreshold}
          bindlayoutchange={handleLayoutChange}
          bindscroll={handleScroll}
          bindscrolltolower={handleScrollToLower}
          bindcontentsizechanged={handleContentSizeChanged}
          style={
            {
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: '0%',
              width: '100%',
              height: '100%',
              ...scrollViewStyle,
            } as CSSProperties
          }
        >
          <view
            style={
              {
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                ...contentStyle,
              } as CSSProperties
            }
          >
            {children}
          </view>
        </scroll-view>

        {!pinned && renderJumpToBottom ? (
          <view
            style={{
              position: 'absolute',
              right: '16px',
              bottom: '16px',
            }}
          >
            {renderJumpToBottom(handleJumpToBottom)}
          </view>
        ) : null}
      </view>
    )
  },
)
