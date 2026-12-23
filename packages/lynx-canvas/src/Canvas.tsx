import type { StandardProps } from '@lynx-js/types'

export interface CanvasElementProps extends StandardProps {
  'canvas-id'?: string
  width?: number | string
  height?: number | string
  'main-thread:bindlayoutchange'?: (event: unknown) => void
  'main-thread:bindtouchstart'?: (event: unknown) => void
  'main-thread:bindtouchmove'?: (event: unknown) => void
  'main-thread:bindtouchend'?: (event: unknown) => void
  'main-thread:bindtouchcancel'?: (event: unknown) => void
}

declare module '@lynx-js/types' {
  interface IntrinsicElements {
    canvas: CanvasElementProps
  }
}

export interface CanvasProps extends CanvasElementProps {
  /** Convenience alias mapped to `canvas-id` when `canvas-id` is not explicitly provided. */
  canvasId?: string
}

/**
 * ReactLynx `<Canvas>` component backed by the native `AngularLynxWebGL` MTS module.
 */
export function Canvas(props: CanvasProps) {
  const { canvasId, 'canvas-id': explicitCanvasId, ...rest } = props
  const resolvedCanvasId = explicitCanvasId ?? canvasId
  return <canvas {...rest} canvas-id={resolvedCanvasId} />
}
